/* Scoped production repair: metadata only; never calls ingestion or payment services. */
require("module-alias/register");
const fs = require("node:fs");
const crypto = require("node:crypto");
const Module = require("node:module");
const { isDeepStrictEqual } = require("node:util");
const { ImapFlow } = require("imapflow");
const { simpleParser } = require("mailparser");
const { db, TABLES, COLS } = require("@/db");
const { EVENTS, recordEventInTrx } = require("@/events");
const { getRawConfig, buildImapOptions } = require("@/domains/finance/services/vpbankMailboxConfigService");

const approvedPairs = [[602,2],[607,6],[608,7],[609,8],[610,9],[614,11],[615,12],[616,13],[617,14],[618,15],[833,21],[834,22],[836,23],[841,35],[842,36],[843,37],[844,38],[848,47],[850,49],[852,51],[853,52],[854,53],[858,60],[859,61],[866,71],[868,73],[869,74]];
const L = COLS.PERSONAL_DEBIT_TRANSACTION_LOGS;
const E = COLS.EMAIL_INGESTION_RECEIPTS;
const A = COLS.FINANCIAL_ACCOUNTS;
const digest = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const refs = value => String(value || "").toUpperCase().split(/\s*\/\s*/);

// Compile the reviewed parser correction in memory without deploying application files.
function correctedParser() {
  const file = require.resolve("@/domains/finance/services/vpbankEmailParser");
  let source = fs.readFileSync(file, "utf8");
  source = source.replace('/^([\\d*xX]{6,25})(?=\\s|$)/', '/^(?=[a-z\\d*]{0,24}\\d)([a-z\\d*]{6,25})(?=\\s|$)/i');
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = module.paths;
  mod._compile(source, file);
  return mod.exports.parseVpbankEmail;
}

function matches(log, transfer, accounts) {
  const account = accounts.find(row => String(row[A.ID]) === String(log[L.FINANCIAL_ACCOUNT_ID]));
  const out = log[L.DIRECTION] === "OUTFLOW";
  const key = log[L.BUSINESS_KEY] || "";
  const reference = key.includes(":REF:") ? key.split(":REF:")[1]
    : key.startsWith("DEBIT_CARD:") ? key.split(":").at(-1) : null;
  return account && account[A.ACCOUNT_NUMBER] === (out ? transfer.sourceAccountNumber : transfer.destinationAccountNumber)
    && Number(log[L.AMOUNT]) === Number(out ? transfer.debitAmount : transfer.creditAmount)
    && Math.abs(new Date(log[L.OCCURRED_AT]) - new Date(transfer.occurredAt)) <= 10000
    && (!reference || refs(transfer.referenceCode).includes(reference.toUpperCase()));
}

async function financialSnapshot(trx) {
  const tables = [TABLES.FINANCIAL_ACCOUNTS, TABLES.FINANCIAL_ACCOUNT_LEDGER,
    TABLES.PAYMENT_RECEIPT, TABLES.PAYMENT_RECEIPT_ALLOCATIONS,
    TABLES.PERSONAL_DEBTS, TABLES.DEBT_PAYMENT_LOGS,
    TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS, TABLES.EMAIL_INGESTION_RECEIPTS];
  const state = {};
  for (const table of tables) {
    const rows = await trx(table).select("*").orderBy("id");
    if ([TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS, TABLES.EMAIL_INGESTION_RECEIPTS].includes(table)) {
      for (const row of rows) { delete row.metadata; delete row.updated_at; }
    }
    state[table] = { count: rows.length, hash: digest(rows) };
  }
  return state;
}

async function main() {
  let client;
  try {
    const parse = correctedParser();
    const emails = await db.transaction(async trx => {
      await trx.raw("SET TRANSACTION READ ONLY");
      return trx(TABLES.EMAIL_INGESTION_RECEIPTS).whereIn(E.ID, approvedPairs.map(pair => pair[0])).select("*");
    });
    if (emails.length !== 27) throw new Error("Approved email set changed");
    client = new ImapFlow(buildImapOptions(await getRawConfig()));
    await client.connect();
    await client.mailboxOpen("INBOX", { readOnly: true });
    const evidence = new Map();
    for (const email of emails) {
      if (email[E.FOLDER_NAME] !== "INBOX" || String(email[E.UID_VALIDITY]) !== String(client.mailbox.uidValidity)) throw new Error("Mailbox identity changed");
    }
    for await (const message of client.fetch(emails.map(row => row[E.EMAIL_UID]).join(","), { uid: true, source: true }, { uid: true })) {
      const email = emails.find(row => Number(row[E.EMAIL_UID]) === message.uid);
      const mail = await simpleParser(message.source);
      if (email[E.MESSAGE_ID] && email[E.MESSAGE_ID] !== mail.messageId) throw new Error("Message identity changed");
      const parsed = parse({ ...mail, authenticationResults: mail.headers.get("authentication-results") || "" });
      if (!parsed.senderValid || !parsed.transferDetails) throw new Error(`Invalid evidence for email ${email[E.ID]}`);
      evidence.set(Number(email[E.ID]), parsed.transferDetails);
    }
    await client.logout();
    client = null;
    if (evidence.size !== 27) throw new Error("Incomplete original emails");
    const apply = process.argv.includes("--apply");
    await db.transaction(async trx => {
      if (!apply) await trx.raw("SET TRANSACTION READ ONLY");
      else {
        await trx.raw("SET LOCAL lock_timeout = '5s'");
        await trx.raw("SET LOCAL statement_timeout = '30s'");
        for (const table of [...new Set([TABLES.FINANCIAL_ACCOUNTS, TABLES.FINANCIAL_ACCOUNT_LEDGER,
          TABLES.PAYMENT_RECEIPT, TABLES.PAYMENT_RECEIPT_ALLOCATIONS, TABLES.PERSONAL_DEBTS,
          TABLES.DEBT_PAYMENT_LOGS, TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS, TABLES.EMAIL_INGESTION_RECEIPTS])].sort()) {
          await trx.raw("LOCK TABLE ?? IN SHARE ROW EXCLUSIVE MODE", [table]);
        }
      }
      const logs = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).select("*");
      const currentEmails = await trx(TABLES.EMAIL_INGESTION_RECEIPTS).whereIn(E.ID, [...evidence.keys()]).select("*");
      const accounts = await trx(TABLES.FINANCIAL_ACCOUNTS).select("*");
      const plans = [];
      for (const [emailId, logId] of approvedPairs) {
        const transfer = evidence.get(emailId);
        const email = currentEmails.find(row => Number(row[E.ID]) === emailId);
        const candidates = logs.filter(row => matches(row, transfer, accounts));
        if (candidates.length !== 1 || Number(candidates[0][L.ID]) !== logId) throw new Error(`Ambiguous log for email ${emailId}`);
        const log = candidates[0];
        if (log[L.METADATA]?.vpbankTransfer || email[E.METADATA]?.vpbankTransfer) throw new Error(`Metadata already populated: ${logId}`);
        if (email[E.PROVIDER] !== "VPBANK_GMAIL" || email[E.STATUS] === "REJECTED" || Number(email[E.AMOUNT]) !== Number(transfer.debitAmount)) throw new Error("Email state changed");
        plans.push({ emailId, logId, transfer, emailMetadata: email[E.METADATA], logMetadata: log[L.METADATA],
          emailUpdatedAt: email[E.UPDATED_AT], logUpdatedAt: log[L.UPDATED_AT] });
      }
      const before = await financialSnapshot(trx);
      if (!apply) { console.log(JSON.stringify({ mode: "READ_ONLY", approved: plans.length, before })); return; }
      const runId = `vpbank-counterparty-${new Date().toISOString().replace(/[:.]/g, "-")}`;
      const backupDir = "/var/backups/admin_orderlist";
      fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
      const backupPath = `${backupDir}/${runId}.json`;
      const backup = JSON.stringify({ runId, before, plans }, null, 2);
      fs.writeFileSync(backupPath, backup, { mode: 0o600, flag: "wx" });
      if (fs.readFileSync(backupPath, "utf8") !== backup) throw new Error("Backup verification failed");
      for (const plan of plans) {
        await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(E.ID, plan.emailId).update({
          [E.METADATA]: { ...plan.emailMetadata, vpbankTransfer: plan.transfer }, [E.UPDATED_AT]: trx.fn.now(),
        });
        await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(L.ID, plan.logId).update({
          [L.METADATA]: { ...plan.logMetadata, vpbankTransfer: { ...plan.transfer, emailReceiptId: plan.emailId } },
          [L.UPDATED_AT]: trx.fn.now(),
        });
        await recordEventInTrx(trx, {
          eventName: EVENTS.FINANCE_PERSONAL_DEBIT_TRANSACTION_SYNCED,
          aggregateType: "FINANCE_PERSONAL_DEBIT", aggregateId: plan.logId,
          action: "VPBANK_TRANSFER_DETAILS_LINKED", source: "APPROVED_METADATA_BACKFILL",
          correlationId: runId, reason: "User-approved historical counterparty enrichment; no financial posting",
          payload: { transactionId: plan.logId, emailReceiptId: plan.emailId },
        });
      }
      const after = await financialSnapshot(trx);
      if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("Financial invariant changed; rolling back");
      const patched = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).whereIn(L.ID, plans.map(plan => plan.logId)).select(L.ID, L.METADATA);
      for (const row of patched) {
        const plan = plans.find(plan => plan.logId === Number(row[L.ID]));
        if (!isDeepStrictEqual(row[L.METADATA].vpbankTransfer, { ...plan.transfer, emailReceiptId: plan.emailId })) throw new Error("Metadata verification failed");
      }
      console.log(JSON.stringify({ mode: "APPLY", updatedLogs: patched.length, updatedEmails: plans.length,
        backupPath, financialInvariantUnchanged: true, logIds: plans.map(plan => plan.logId), runId }));
    });
    console.log("TRANSACTION_COMPLETED");
  } finally {
    if (client?.usable) await client.logout();
    await db.destroy();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
