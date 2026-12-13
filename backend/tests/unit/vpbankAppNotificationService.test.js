const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const {
  parseAccountMask,
  validateAndNormalizePayload,
} = require("@/domains/finance/services/vpbankAppNotificationService");
const { requireVpbankMobileIngestKey } = require("@/domains/webhooks/services/sepayAuth");
const { TABLES } = require("@/db");
const { resolveVpbankProductMappingInTrx, resolveVpbankAppProductInTrx } = require("@/domains/finance/services/vpbankAppProductService");

test("parseAccountMask parses prefix-suffix, suffix-only and exact account masks", () => {
  assert.deepEqual(parseAccountMask("03****63"), {
    kind: "PREFIX_SUFFIX",
    prefix: "03",
    suffix: "63",
    raw: "03****63",
  });
  assert.deepEqual(parseAccountMask("Tài khoản: 88xxxx99"), {
    kind: "PREFIX_SUFFIX",
    prefix: "88",
    suffix: "99",
    raw: "88xxxx99",
  });
  assert.deepEqual(parseAccountMask("****4963"), {
    kind: "SUFFIX",
    suffix: "4963",
    raw: "****4963",
  });
  assert.deepEqual(parseAccountMask("0378304963"), {
    kind: "EXACT",
    digits: "0378304963",
    raw: "0378304963",
  });
  assert.equal(parseAccountMask("••****••"), null);
  assert.equal(parseAccountMask(""), null);
});

test("VPBank identifies account and card aliases by kind, prefix and suffix", async () => {
  const rows = [
    { instrument_kind: "BANK_ACCOUNT", account_number: "00389002340", linked_financial_account_id: 1 },
    { instrument_kind: "DEBIT_CARD", masked_suffix: "4786*2340", linked_financial_account_id: 1 },
    { instrument_kind: "DEBIT_CARD", masked_suffix: "4211*2340", linked_financial_account_id: 2 },
  ];
  const trx = (table) => ({
    where() { return this; },
    whereRaw() { return this; },
    select() { return table === TABLES.BANK_INSTRUMENT_MAPPINGS ? rows : []; },
  });
  const route = (instrumentKind, mask) => resolveVpbankProductMappingInTrx(trx, {
    instrumentKind, parsedMask: parseAccountMask(mask),
  });
  assert.equal((await route("BANK_ACCOUNT", "00389\u20262340")).mapping.linked_financial_account_id, 1);
  assert.equal((await route("CARD", "4786\u20262340")).mapping.linked_financial_account_id, 1);
  assert.equal((await route("CARD", "*2340")).status, "AMBIGUOUS");
  assert.equal((await route("BANK_ACCOUNT", "4786\u20262340")).status, "UNMAPPED");
});

test("VPBank App identifies stored debt instruments without a dedicated mapping", async () => {
  const debts = [
    { id: 1, debt_kind: "OVERDRAFT", debt_account_number: "9180034998", card_last_digits: "8181" },
    { id: 2, debt_kind: "PERSONAL_EXTERNAL", card_last_digits: "2340" },
  ];
  const credits = [];
  const trx = (table) => {
    const filters = {};
    return {
      where(column, value) {
        if (typeof column === "function") column(this);
        else filters[column] = value;
        return this;
      },
      whereRaw() { return this; },
      select() { return table === TABLES.PERSONAL_DEBTS ? debts : []; },
      then(resolve) {
        resolve(credits.filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value)));
      },
    };
  };
  const route = (instrumentKind, mask) => resolveVpbankAppProductInTrx(trx, {
    instrumentKind, parsedMask: parseAccountMask(mask),
  });
  assert.equal((await route("BANK_ACCOUNT", "91****98")).status, "RESOLVED");
  assert.equal((await route("CARD", "4786********2340")).status, "RESOLVED");
  assert.equal((await route("CARD", "4786********8181")).status, "UNMAPPED");
  assert.equal((await route("BANK_ACCOUNT", "9180034798")).status, "UNMAPPED");

  credits.push(
    { id: 21, personal_debt_id: 1, product_kind: "OVERDRAFT", status: "ACTIVE" },
    { id: 22, personal_debt_id: 2, product_kind: "CREDIT_CARD", status: "ACTIVE" },
  );
  assert.equal((await route("BANK_ACCOUNT", "91****98")).creditAccount.id, 21);
  assert.equal((await route("BANK_ACCOUNT", "9180034998")).target, "OVERDRAFT");
  assert.equal((await route("CARD", "4786********2340")).creditAccount.id, 22);
  debts.push({ id: 3, debt_kind: "CREDIT_CARD", card_last_digits: "2340" });
  assert.equal((await route("CARD", "4786********2340")).status, "AMBIGUOUS");
});

test("validateAndNormalizePayload normalizes VPBank app payload and rejects invalid inputs", () => {
  const normalized = validateAndNormalizePayload({
    accountMask: "03****63",
    direction: "out",
    amount: 50000,
    balance: 1200000,
    content: "  CASHIN   ABC   123  ",
    receivedAt: 1796262248000,
  });

  assert.equal(normalized.direction, "OUTFLOW");
  assert.equal(normalized.amount, 50000);
  assert.equal(normalized.balance, 1200000);
  assert.equal(normalized.accountMask, "03****63");
  assert.equal(normalized.content, "CASHIN ABC 123");
  assert.equal(normalized.businessKey.startsWith("VPBANK_APP:"), true);

  assert.throws(() => validateAndNormalizePayload({ accountMask: "03****63", direction: "invalid", amount: 1000 }), {
    status: 400,
  });
  assert.throws(() => validateAndNormalizePayload({ accountMask: "03****63", direction: "in", amount: 0 }), {
    status: 400,
  });
  assert.throws(() => validateAndNormalizePayload({ accountMask: "••****••", direction: "in", amount: 1000, balance: 0 }), {
    status: 400,
  });
});

test("validateAndNormalizePayload requires a whole VND observed balance and accepts zero and overdraft", () => {
  const transaction = { accountMask: "03****63", direction: "out", amount: 1000, receivedAt: 1796262248000 };
  for (const balance of [undefined, null, "", " ", false, [], "0x10", 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => validateAndNormalizePayload({ ...transaction, balance }), { status: 400 });
  }
  assert.equal(validateAndNormalizePayload({ ...transaction, balance: 0 }).balance, 0);
  assert.equal(validateAndNormalizePayload({ ...transaction, balance: "-1000" }).balance, -1000);
});

test("validateAndNormalizePayload requires whole VND amounts and a timestamp and reads labeled bank references", () => {
  const transaction = { accountMask: "03****63", direction: "out", amount: 1000, balance: 0 };
  assert.throws(() => validateAndNormalizePayload(transaction), { status: 400 });
  const timed = { ...transaction, receivedAt: 1796262248000 };
  assert.throws(() => validateAndNormalizePayload({ ...timed, amount: 1000.5 }), { status: 400 });
  assert.equal(validateAndNormalizePayload({ ...timed, content: "Mã tham chiếu: VPB1000 [ID]" }).bankReference, "VPB1000");
  assert.equal(validateAndNormalizePayload({ ...timed, content: "Mã giao dịch: [ID]" }).bankReference, null);
  assert.equal(validateAndNormalizePayload({ ...timed, bankReference: "BANK_1000" }).bankReference, "BANK_1000");
});

test("requireVpbankMobileIngestKey enforces configured API key with timing-safe comparison", () => {
  const previous = process.env.VPBANK_MOBILE_INGEST_KEY;
  try {
    process.env.VPBANK_MOBILE_INGEST_KEY = "test-vpbank-mobile-secret";

    const runMiddleware = (headers) => {
      let calledNext = false;
      let statusCode = null;
      let jsonBody = null;
      const req = { get: (name) => headers[String(name).toLowerCase()] || "" };
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(body) {
          jsonBody = body;
          return this;
        },
      };
      requireVpbankMobileIngestKey(req, res, () => {
        calledNext = true;
      });
      return { calledNext, statusCode, jsonBody };
    };

    assert.deepEqual(runMiddleware({ "x-api-key": "test-vpbank-mobile-secret" }), {
      calledNext: true,
      statusCode: null,
      jsonBody: null,
    });
    assert.deepEqual(runMiddleware({ authorization: "Apikey test-vpbank-mobile-secret" }), {
      calledNext: true,
      statusCode: null,
      jsonBody: null,
    });
    assert.equal(runMiddleware({ "x-api-key": "wrong-key" }).statusCode, 401);
    assert.equal(runMiddleware({}).statusCode, 401);

    delete process.env.VPBANK_MOBILE_INGEST_KEY;
    assert.deepEqual(runMiddleware({ "x-api-key": "test-vpbank-mobile-secret" }), {
      calledNext: false,
      statusCode: 503,
      jsonBody: {
        error: "VPBANK_INGEST_UNCONFIGURED",
        message: "Máy chủ chưa cấu hình đồng bộ VPBank.",
      },
    });
  } finally {
    if (previous === undefined) delete process.env.VPBANK_MOBILE_INGEST_KEY;
    else process.env.VPBANK_MOBILE_INGEST_KEY = previous;
  }
});


test("manual observation reconciliation only exposes complete finite review values", () => {
  const { observationReconciliation, matchesAppBankAccount } = require("../../src/domains/finance/services/vpbankAppProductService");
  assert.equal(observationReconciliation({}), undefined);
  assert.equal(observationReconciliation({ reconciliation: { status: "REVIEW_REQUIRED", difference: "10000" } }), undefined);
  const reconciliation = { status: "REVIEW_REQUIRED", difference: 10000, internalDebtAfter: 24325652, observedDebt: 24335652 };
  assert.deepEqual(observationReconciliation({ reconciliation }), reconciliation);
  assert.equal(matchesAppBankAccount("9180034998", { kind: "PREFIX_SUFFIX", prefix: "9199", suffix: "98" }), false);
});
