/**
 * VPBank Email Parser Engine (Pure Function)
 *
 * Parses VPBank transaction notifications without accessing persistence.
 */

const TRUSTED_SENDER_ADDRESSES = Object.freeze([
  "customercare@care.vpb.com.vn",
  "vpbankonline@vpb.com.vn",
]);
const TRUSTED_SENDER_DKIM_DOMAINS = new Map([
  ["customercare@care.vpb.com.vn", /header\.(?:d|i)=@?care\.vpb\.com\.vn/],
  ["vpbankonline@vpb.com.vn", /header\.(?:d|i)=@?vpb\.com\.vn/],
]);

function normalizeHtmlToLines(htmlOrText) {
  if (!htmlOrText) return "";
  return String(htmlOrText)
    .replace(/<br\s*[\/]?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function normalizeForMatch(value) {
  const raw = String(value || "");
  let repaired = raw;
  if (/[\u00c2\u00c3\u00c4\u00c6]/.test(raw)) {
    try {
      const decoded = Buffer.from(raw, "latin1").toString("utf8");
      if (!decoded.includes("\ufffd")) repaired = decoded;
    } catch {
      repaired = raw;
    }
  }
  return repaired
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parseVNDAmount(raw) {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/[VNDvnd\u0111\u0110]/g, "")
    .replace(/[+\-]/g, "")
    .trim();

  let numStr = cleaned;
  if (numStr.includes(".") && numStr.includes(",")) {
    if (numStr.lastIndexOf(",") > numStr.lastIndexOf(".")) numStr = numStr.replace(/\./g, "").replace(",", ".");
    else numStr = numStr.replace(/,/g, "");
  } else if (numStr.includes(".")) numStr = numStr.replace(/\./g, "");
  else if (numStr.includes(",")) numStr = numStr.replace(/,/g, "");

  const num = parseFloat(numStr);
  return Number.isFinite(num) ? Math.abs(num) : null;
}

function parseSignedVNDAmount(raw) {
  if (!raw) return null;
  const compact = raw.replace(/\s+/g, "");
  const localized = /^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(compact);
  const english = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(compact);
  const plain = /^[+-]?\d+(?:[.,]\d{1,2})?$/.test(compact);
  if (!localized && !english && !plain) return null;
  const normalized = localized ? compact.replace(/\./g, "").replace(",", ".")
    : english ? compact.replace(/,/g, "") : compact.replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

function parseDateTimeVN(dateStr) {
  if (!dateStr) return null;
  const match = String(dateStr).match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (!match) {
    const date = new Date(dateStr);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  const [, day, month, year, hour = "00", minute = "00", second = "00"] = match;
  const pad = (value) => String(value).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}+07:00`;
}

function extractCardSuffix(text) {
  if (!text) return null;
  const value = String(text);
  const match = value.match(/(?:visa|mastercard|jcb|th\u1ebb|t\u00e0i kho\u1ea3n|tk)?\s*[\*xX]{1,12}(\d{4})\b/i)
    || value.match(/\b\d{4}[xX*]{2,8}(\d{4})\b/)
    || value.match(/(?:s\u1ed1 th\u1ebb|s\u1ed1 t\u00e0i kho\u1ea3n|card number|account number)[:\s]+[^\d\n]*(\d{4})\b/i)
    || value.match(/\b[\*xX]{1,12}(\d{4})\b/);
  return match ? match[1] : null;
}

function extractCardMask(text) {
  return String(text || "").match(
    /(?:^|[\s(])(?:s\u1ed1\s+th\u1ebb|th\u1ebb|card(?:\s+number)?|visa|mastercard|jcb)(?:[ \t]+(?:t\u00edn d\u1ee5ng|ghi n\u1ee3|credit|debit))?[ \t]*[:#-]?[ \t]*((?:\d{12,19}|\d{0,8}[*xX.\u2026\u2022]+\d{4}))(?!\d)/im
  )?.[1] || null;
}

function extractSenderAddress(sender) {
  if (!sender) return "";
  if (typeof sender === "object") return String(sender.value?.[0]?.address || sender.text || "").trim().toLowerCase();
  const match = String(sender).match(/<([^>]+)>/);
  return String(match?.[1] || sender).trim().toLowerCase();
}

function isSenderAuthenticated(sender, email) {
  const authenticationResults = String(email.authenticationResults || "").toLowerCase();
  const expectedDkimDomain = TRUSTED_SENDER_DKIM_DOMAINS.get(extractSenderAddress(sender));
  return /dkim=pass/.test(authenticationResults) && Boolean(expectedDkimDomain?.test(authenticationResults));
}

function isSenderValid(sender, email = {}) {
  return TRUSTED_SENDER_DKIM_DOMAINS.has(extractSenderAddress(sender)) && isSenderAuthenticated(sender, email);
}

function extractAmountCandidate(line) {
  const match = String(line || "").match(/([+\-]?\s*[\d.,]+\s*(?:VND|\u0111|USD))/i);
  return match ? match[1] : null;
}

function extractAdjacentAmount(lines, labelPattern) {
  for (let index = 0; index < lines.length; index += 1) {
    if (!labelPattern.test(normalizeForMatch(lines[index]))) continue;
    for (const candidateIndex of [index, index - 1, index + 1]) {
      if (candidateIndex < 0 || candidateIndex >= lines.length) continue;
      const amount = extractAmountCandidate(lines[candidateIndex]);
      if (amount) return amount;
    }
  }
  return null;
}

function extractStatementDateRange(text) {
  const match = normalizeForMatch(text).match(/(?:chu ky|ky sao ke|statement (?:period|cycle)|tu)\s*:?\s*(?:tu |from )?(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{4}))?\s*(?:den|to|[-–—])\s*(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})\b/);
  if (!match) return { start: null, end: null };
  const [, startDay, startMonth, startYear, endDay, endMonth, endYear] = match;
  const year = startYear || (Number(startMonth) > Number(endMonth) ? Number(endYear) - 1 : endYear);
  const start = parseDateTimeVN(`${startDay}/${startMonth}/${year}`).slice(0, 10);
  const end = parseDateTimeVN(`${endDay}/${endMonth}/${endYear}`).slice(0, 10);
  const isValidDate = (value) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  return isValidDate(start) && isValidDate(end) && start < end ? { start, end } : { start: null, end: null };
}

function extractStatementAmount(lines, label) {
  const beforePattern = /^vnd\s*([+-]?\s*\d[\d.,]*)$/;
  const afterPattern = /^([+-]?\s*\d[\d.,]*)\s*(?:vnd|d)$/;
  const amounts = new Set();
  for (const [index, line] of lines.entries()) {
    const normalized = normalizeForMatch(line).replace(/^[-•]\s*/, "");
    if (!label.test(normalized)) continue;
    const value = normalized.replace(label, "").replace(/^\s*:\s*/, "").trim();
    const previous = normalizeForMatch(lines[index - 1]);
    const next = normalizeForMatch(lines[index + 1]);
    const match = value
      ? value.match(beforePattern) || value.match(afterPattern)
      : previous.match(beforePattern) || next.match(beforePattern) || next.match(afterPattern);
    const amount = parseSignedVNDAmount(match?.[1]);
    if (amount !== null) amounts.add(amount);
  }
  return amounts.size === 1 ? [...amounts][0] : null;
}

function extractAdjacentReference(lines) {
  const labelPattern = /ma giao dich|ma chuan chi|so chuan chi|reference code|trace number|ma tham chieu|trans id|transaction code/;
  for (let index = 0; index < lines.length; index += 1) {
    if (!labelPattern.test(normalizeForMatch(lines[index]))) continue;
    for (const candidateIndex of [index, index - 1, index + 1]) {
      if (candidateIndex < 0 || candidateIndex >= lines.length) continue;
      const match = String(lines[candidateIndex]).match(/\b(?=[A-Z0-9_-]*\d)[A-Z0-9_-]{6,}\b/i);
      if (match) return match[0];
    }
  }
  return null;
}

function extractMerchant(lines, isCreditCard, isPaymentToCard) {
  const labels = /noi dung chuyen tien|don vi chap nhan thanh toan|noi giao dich|merchant|noi dung giao dich|noi dung|mo ta/;
  for (let index = 0; index < lines.length; index += 1) {
    const raw = String(lines[index] || "").trim();
    if (!labels.test(normalizeForMatch(raw))) continue;
    const afterColon = raw.split(/[:\-]/).slice(1).join(" ").trim();
    if (afterColon) return afterColon;
    for (const candidateIndex of [index - 1, index + 1]) {
      const candidate = String(lines[candidateIndex] || "").trim();
      if (!candidate || extractAmountCandidate(candidate)) continue;
      if (/\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|\b(?:FT|VPB)\d{6,}/i.test(candidate)) continue;
      return candidate;
    }
  }
  if (isPaymentToCard) return "Thanh toan du no the tin dung";
  if (isCreditCard) return "Chi tieu the tin dung";
  return "Giao dich the ghi no";
}

const DEBIT_ACCOUNT_LABEL = /^(?:tai khoan trich no|debit account)\b/;
const DEBIT_AMOUNT_LABEL = /^(?:so tien trich no|debit amount)\b/;
const CREDIT_ACCOUNT_LABEL = /^(?:tai khoan ghi co|credit account)\b/;
const CREDIT_AMOUNT_LABEL = /^(?:so tien ghi co|credit amount)\b/;
const BENEFICIARY_LABEL = /^(?:ten nguoi huong|beneficiary name)\b/;
const TRANSFER_REFERENCE_LABEL = /^(?:ma giao dich|transaction code)\b/;

function extractTransferValue(lines, label, pattern) {
  for (let index = 0; index < lines.length; index += 1) {
    const labelMatch = normalizeForMatch(lines[index]).match(label);
    if (!labelMatch) continue;
    const inline = lines[index].slice(labelMatch[0].length).replace(/^\s*:\s*/, "").trim();
    const match = inline.match(pattern) || (!inline && lines[index + 1]?.match(pattern));
    if (match) return match[1];
  }
  return null;
}
function parseVpbankEmail(email) {
  const subject = String(email.subject || "").trim();
  const rawSender = email.from ? (typeof email.from === "object" ? (email.from.text || email.from.value?.[0]?.address) : String(email.from)) : "";
  const linesText = normalizeHtmlToLines(email.text || email.html || "");
  const lines = linesText.split("\n").map((line) => line.trim()).filter(Boolean);
  const htmlCells = normalizeHtmlToLines(String(email.html || "").replace(/<\/(?:td|th)>/gi, "\n"))
    .split("\n").map((line) => line.trim()).filter(Boolean);
  const debitAccountPattern = /^(\d{6,20})\b/;
  const htmlDebitAccount = extractTransferValue(htmlCells, DEBIT_ACCOUNT_LABEL, debitAccountPattern);
  const debitLines = htmlDebitAccount ? htmlCells : lines;
  const sourceAccountNumber = htmlDebitAccount || extractTransferValue(lines, DEBIT_ACCOUNT_LABEL, debitAccountPattern);
  const fullContent = `${subject}\n${linesText}`;
  const normalizedContent = normalizeForMatch(fullContent);
  const normalizedSubject = normalizeForMatch(subject);
  const senderValid = isSenderValid(rawSender, email);

  if (/ma xac thuc|\botp\b|chuc mung|uu dai|khuyen mai|thong bao bao tri|canh giac/.test(normalizedSubject) || (!subject && !linesText)) {
    return { documentKind: "NON_TRANSACTION", instrumentKind: "UNKNOWN", confidence: senderValid ? "HIGH" : "LOW", senderValid, isFinancial: false };
  }

  const isStatement = /sao ke|statement/.test(normalizedSubject) || /thong bao sao ke|ky sao ke/.test(normalizedContent);
  if (isStatement) {
    const maskedSuffix = extractCardSuffix(fullContent);
    const cardMask = extractCardMask(fullContent);
    const isCredit = /the tin dung|credit/.test(normalizedContent);
    const statementLines = htmlCells.length ? htmlCells : lines;
    const cycle = extractStatementDateRange(isCredit ? `${subject}\n${statementLines.join("\n")}` : "");
    return {
      documentKind: isCredit ? "CREDIT_CARD_STATEMENT" : "DEBIT_ACCOUNT_STATEMENT",
      instrumentKind: isCredit ? "CREDIT_CARD" : "DEBIT_CARD",
      maskedSuffix,
      cardMask,
      ...(isCredit && {
        statementClosingBalance: extractStatementAmount(statementLines, /^(?:(?:du no cuoi ky|so du cuoi ky)(?:\s*\/\s*outstanding balance)?|closing balance|outstanding balance at statement date)\b/),
        statementCycleStartDate: cycle.start,
        statementCycleEndDate: cycle.end,
      }),
      confidence: "HIGH",
      senderValid,
      isFinancial: true,
      requiresManualStatementImport: true,
    };
  }

  const isCreditCard = /the tin dung|credit card|han muc kha dung|visa|mastercard|jcb/.test(normalizedContent);
  const isPaymentToCard = /thanh toan (thanh cong )?the|thanh toan du no|nap tien the|hoan tat thanh toan/.test(normalizedContent)
    || (isCreditCard && /\+\s*[\d.,]+\s*(?:vnd|\u0111)/i.test(fullContent));
  const debitAmountIndex = debitLines.findIndex((line) => DEBIT_AMOUNT_LABEL.test(normalizeForMatch(line)));
  let rawAmount = debitAmountIndex < 0 ? null
    : extractAmountCandidate(debitLines[debitAmountIndex]) || extractAmountCandidate(debitLines[debitAmountIndex + 1]);
  const hasDebitAmount = Boolean(rawAmount);
  rawAmount ||= extractAdjacentAmount(lines, /so tien|changed amount|amount/);
  if (!rawAmount) {
    const amountMatch = fullContent.match(/([+\-]\s*[\d.,]+\s*(?:VND|\u0111))/i);
    rawAmount = amountMatch ? amountMatch[1] : null;
  }
  const amount = parseVNDAmount(rawAmount);
  const dateMatch = fullContent.match(/(\d{1,2}[\/-]\d{1,2}[\/-]\d{4}\s+\d{1,2}:\d{1,2}(?::\d{1,2})?)/);
  const transactionTimestamp = parseDateTimeVN(dateMatch?.[1]);
  let referenceCode = extractAdjacentReference(lines);
  if (!referenceCode) {
    const referenceMatch = fullContent.match(/\b(VPB\d{14,20})\b/i) || fullContent.match(/\b(FT\d{12,18})\b/i);
    referenceCode = referenceMatch ? referenceMatch[1] : null;
  }
  const transferValue = (label, pattern) => extractTransferValue(htmlCells, label, pattern)
    || extractTransferValue(lines, label, pattern);
  const destinationAccountNumber = transferValue(CREDIT_ACCOUNT_LABEL, /^(?=[a-z\d*]{0,24}\d)([a-z\d*]{6,25})(?=\s|$)/i);
  const beneficiaryName = destinationAccountNumber
    ? transferValue(BENEFICIARY_LABEL, /^(.+?)(?=\s*(?:beneficiary name|loại phí|charge code|nội dung chuyển tiền|details of payment)\b|$)/iu)
    : null;
  const creditAmount = parseVNDAmount(transferValue(CREDIT_AMOUNT_LABEL, /^(\d[\d.,\s]*\s*(?:VND|đ|₫))/iu));
  const transferReference = transferValue(TRANSFER_REFERENCE_LABEL, /^([a-z0-9]{6,64}(?:\s*\/\s*[a-z0-9]{6,64})?)/i);
  const transferDetails = sourceAccountNumber && destinationAccountNumber && transactionTimestamp && hasDebitAmount
    ? {
      sourceAccountNumber, destinationAccountNumber, beneficiaryName,
      debitAmount: amount, creditAmount, occurredAt: new Date(transactionTimestamp).toISOString(),
      referenceCode: transferReference || referenceCode,
    }
    : null;
  const merchant = extractMerchant(lines, isCreditCard, isPaymentToCard).replace(/\s+/g, " ").trim();
  const maskedSuffix = extractCardSuffix(fullContent);
  const cardMask = extractCardMask(fullContent);
  const rawAvailable = extractAdjacentAmount(lines, /han muc kha dung sau thanh toan|han muc kha dung con lai|han muc sau thanh toan|han muc con lai|han muc kha dung|so du kha dung sau giao dich|so du kha dung con lai|so du kha dung|so du con lai|so du tai khoan|available limit|available balance/);
  const observedBalance = parseSignedVNDAmount(rawAvailable?.replace(/\s*(?:VND|\u0111|\u20ab)\s*$/i, ""));

  if (/\bthanh toan lai thau chi\b/.test(normalizedContent)) {
    const collectionAmount = parseSignedVNDAmount(rawAmount?.replace(/\s*(?:VND|\u0111)\s*$/i, ""));
    const signedAmount = hasDebitAmount && collectionAmount > 0 && !/^\s*\+/.test(rawAmount)
      ? -collectionAmount
      : collectionAmount;
    const direction = signedAmount < 0 ? "OUTFLOW" : signedAmount > 0 ? "INFLOW" : null;
    return {
      documentKind: "OVERDRAFT_INTEREST_COLLECTION",
      transactionKind: "OVERDRAFT_INTEREST_COLLECTION",
      instrumentKind: "DEBIT_CARD",
      maskedSuffix,
      sourceAccountNumber,
      amount: signedAmount === null ? null : Math.abs(signedAmount),
      signedAmount,
      direction,
      occurredAt: transactionTimestamp,
      merchantNormalized: merchant,
      referenceCode,
      observedBalanceAfter: observedBalance,
      availableLimitObserved: null,
      confidence: signedAmount < 0 && transactionTimestamp && (maskedSuffix || sourceAccountNumber) && referenceCode ? "HIGH" : "MEDIUM",
      senderValid,
      isFinancial: true,
    };
  }

  const occurredAt = transactionTimestamp || (email.date ? new Date(email.date).toISOString() : new Date().toISOString());
  if (isCreditCard) {
    const availableLimitObserved = parseSignedVNDAmount(rawAvailable?.replace(/\s*(?:VND|\u0111)\s*$/i, ""));
    const direction = isPaymentToCard || /^\s*\+/.test(rawAmount || "") ? "INFLOW" : "OUTFLOW";
    return { documentKind: "CREDIT_CARD_TRANSACTION", instrumentKind: "CREDIT_CARD", maskedSuffix, cardMask, sourceAccountNumber, transferDetails, transactionKind: isPaymentToCard ? "CARD_PAYMENT" : "CARD_SPEND", direction, amount, occurredAt, merchantNormalized: merchant, referenceCode: referenceCode || null, availableLimitObserved, observedBalanceAfter: null, confidence: amount && (cardMask || maskedSuffix || sourceAccountNumber) ? "HIGH" : "MEDIUM", senderValid, isFinancial: Boolean(amount && amount > 0) };
  }

  const isOutflow = /-\s*[\d.,]+/.test(rawAmount || "") || /rut tien|thanh toan|chuyen tien di|chi tieu/.test(normalizedContent);
  const direction = hasDebitAmount || /trich no/.test(normalizedContent) || isOutflow ? "OUTFLOW" : "INFLOW";
  return { documentKind: "DEBIT_CARD_TRANSACTION", instrumentKind: cardMask || maskedSuffix || sourceAccountNumber ? "DEBIT_CARD" : "UNKNOWN", maskedSuffix, cardMask, sourceAccountNumber, transferDetails, transactionKind: direction, direction, amount, occurredAt, merchantNormalized: merchant, referenceCode: referenceCode || null, observedBalanceAfter: observedBalance, availableLimitObserved: null, confidence: amount && (cardMask || maskedSuffix || sourceAccountNumber) ? "HIGH" : "MEDIUM", senderValid, isFinancial: Boolean(amount && amount > 0) };
}

module.exports = { TRUSTED_SENDER_ADDRESSES, extractCardSuffix, extractSenderAddress, isSenderValid, normalizeHtmlToLines, parseDateTimeVN, parseVNDAmount, parseVpbankEmail };
