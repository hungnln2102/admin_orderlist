const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const {
  parseAccountMask,
  validateAndNormalizePayload,
} = require("@/domains/finance/services/vpbankAppNotificationService");
const { requireVpbankMobileIngestKey } = require("@/domains/webhooks/services/sepayAuth");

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
