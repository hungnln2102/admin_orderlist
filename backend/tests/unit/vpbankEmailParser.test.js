const test = require("node:test");
const assert = require("node:assert/strict");
const { parseVpbankEmail, parseVNDAmount, parseDateTimeVN, extractCardSuffix } = require("../../src/domains/finance/services/vpbankEmailParser");

test("VPBank Email Parser Suite", async (t) => {
  await t.test("1. parseVNDAmount chuyển đổi chính xác các định dạng tiền tệ VNĐ", () => {
    assert.equal(parseVNDAmount("150,000 VND"), 150000);
    assert.equal(parseVNDAmount("1.500.000 đ"), 1500000);
    assert.equal(parseVNDAmount("- 350.000 VND"), 350000);
    assert.equal(parseVNDAmount("+ 1,451,834 đ"), 1451834);
    assert.equal(parseVNDAmount(null), null);
    assert.equal(parseVNDAmount("invalid"), null);
  });

  await t.test("2. parseDateTimeVN parse chính xác ngày giờ sang định dạng ISO GMT+7", () => {
    const iso = parseDateTimeVN("03/11/2026 18:39:41");
    assert.equal(iso, "2026-11-03T18:39:41+07:00");
  });

  await t.test("3. extractCardSuffix trích xuất đúng 4 số cuối thẻ", () => {
    assert.equal(extractCardSuffix("Thẻ VISA *2340 của Quý khách"), "2340");
    assert.equal(extractCardSuffix("Giao dịch thẻ 4541xxxx0985 thành công"), "0985");
    assert.equal(extractCardSuffix("Số tài khoản: 1234xxxx8181"), "8181");
  });

  await t.test("4. Bóc tách email chi tiêu thẻ tín dụng (CARD_SPEND)", () => {
    const email = {
      subject: "Thông báo giao dịch thẻ tín dụng quốc tế VPBank",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: `
        Kính gửi Quý khách,
        Thẻ tín dụng quốc tế VISA *2340 vừa phát sinh giao dịch:
        - Số tiền giao dịch: - 150,000 VND
        - Thời gian: 03/11/2026 18:39:41
        merchant: Foody
        - Mã chuẩn chi: 987654
        - Hạn mức khả dụng còn lại: 18,242,622 VND
        Trân trọng cảm ơn Quý khách!
      `,
    };

    const result = parseVpbankEmail(email);
    assert.equal(result.documentKind, "CREDIT_CARD_TRANSACTION");
    assert.equal(result.instrumentKind, "CREDIT_CARD");
    assert.equal(result.transactionKind, "CARD_SPEND");
    assert.equal(result.maskedSuffix, "2340");
    assert.equal(result.amount, 150000);
    assert.equal(result.occurredAt, "2026-11-03T18:39:41+07:00");
    assert.equal(result.merchantNormalized, "Foody");
    assert.equal(result.referenceCode, "987654");
    assert.equal(result.availableLimitObserved, 18242622);
    assert.equal(result.isFinancial, true);
    assert.equal(result.senderValid, true);
  });

  await t.test("5. Bóc tách email thanh toán dư nợ thẻ tín dụng (+ CARD_PAYMENT)", () => {
    const email = {
      subject: "Thông báo thanh toán thẻ tín dụng thành công",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: `
        Quý khách đã thanh toán thành công dư nợ thẻ tín dụng VISA *2340:
        Số tiền thanh toán: + 337,331 VND
        Thời gian giao dịch: 03/11/2026 00:25:10
        Mã giao dịch: VPB2611032491547559
        Hạn mức khả dụng sau thanh toán: 18,384,522 VND
      `,
    };

    const result = parseVpbankEmail(email);
    assert.equal(result.documentKind, "CREDIT_CARD_TRANSACTION");
    assert.equal(result.instrumentKind, "CREDIT_CARD");
    assert.equal(result.transactionKind, "CARD_PAYMENT");
    assert.equal(result.maskedSuffix, "2340");
    assert.equal(result.amount, 337331);
    assert.equal(result.referenceCode, "VPB2611032491547559");
    assert.equal(result.availableLimitObserved, 18384522);
    assert.equal(result.isFinancial, true);
  });

  await t.test("6. parses a Unicode VPBank debit balance notification", () => {
    const result = parseVpbankEmail({
      subject: "Th\u00f4ng b\u00e1o bi\u1ebfn \u0111\u1ed9ng s\u1ed1 d\u01b0 t\u00e0i kho\u1ea3n thanh to\u00e1n",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: ["T\u00e0i kho\u1ea3n 4541xxxx0985 bi\u1ebfn \u0111\u1ed9ng:", "- 2,000,000 VND", "S\u1ed1 ti\u1ec1n thay \u0111\u1ed5i / Changed Amount", "R\u00fat ti\u1ec1n ATM ACB Hai Ba Trung", "N\u1ed9i dung / Transaction Content", "02/11/2026 14:15:00", "Th\u1eddi gian / Time", "FT2611020019283", "M\u00e3 giao d\u1ecbch / Transaction Code", "4,888,568 VND", "S\u1ed1 d\u01b0 kh\u1ea3 d\u1ee5ng / Available Balance"].join("\n"),
    });
    assert.equal(result.documentKind, "DEBIT_CARD_TRANSACTION");
    assert.equal(result.instrumentKind, "DEBIT_CARD");
    assert.equal(result.direction, "OUTFLOW");
    assert.equal(result.maskedSuffix, "0985");
    assert.equal(result.amount, 2000000);
    assert.equal(result.merchantNormalized, "R\u00fat ti\u1ec1n ATM ACB Hai Ba Trung");
    assert.equal(result.referenceCode, "FT2611020019283");
    assert.equal(result.observedBalanceAfter, 4888568);
    assert.equal(result.isFinancial, true);
  });

  await t.test("7. recognizes a Unicode VPBank credit-card statement", () => {
    const result = parseVpbankEmail({
      subject: "VPBank - Th\u00f4ng b\u00e1o sao k\u00ea th\u1ebb t\u00edn d\u1ee5ng k\u1ef3 th\u00e1ng 10/2026",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: "K\u00ednh g\u1eedi Qu\u00fd kh\u00e1ch, VPBank xin g\u1eedi sao k\u00ea th\u1ebb t\u00edn d\u1ee5ng VISA *2340 chu k\u1ef3 25/09 \u0111\u1ebfn 25/10/2026...",
    });
    assert.equal(result.documentKind, "CREDIT_CARD_STATEMENT");
    assert.equal(result.instrumentKind, "CREDIT_CARD");
    assert.equal(result.maskedSuffix, "2340");
    assert.equal(result.requiresManualStatementImport, true);
    assert.equal(result.statementCycleStartDate, "2026-09-25");
    assert.equal(result.statementCycleEndDate, "2026-10-25");
    assert.equal(result.statementClosingBalance, null);
  });

  await t.test("parses signed closing balance from statement table cells", () => {
    const result = parseVpbankEmail({
      subject: "VPBank credit card statement",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      date: "2026-01-27T09:00:00+07:00",
      html: [
        "<p>VISA *2340</p>",
        "<p>Statement period: 26/12 to 25/01/2026</p>",
        "<table>",
        "<tr><td>Available limit</td><td>18,000,000 VND</td></tr>",
        "<tr><td>Closing balance</td><td>-1.234,56 VND</td></tr>",
        "<tr><td>Minimum due</td><td>0 VND</td></tr>",
        "</table>",
      ].join(""),
    });
    assert.equal(result.statementCycleStartDate, "2025-12-26");
    assert.equal(result.statementCycleEndDate, "2026-01-25");
    assert.equal(result.statementClosingBalance, -1234.56);
  });

  await t.test("leaves ambiguous closing balances and invalid statement dates unresolved", () => {
    const result = parseVpbankEmail({
      subject: "VPBank credit card statement",
      text: [
        "VISA *2340",
        "Statement period: 26/01 to 31/02/2026",
        "Closing balance: 100 VND",
        "Closing balance: 200 VND",
      ].join("\n"),
    });
    assert.equal(result.statementCycleStartDate, null);
    assert.equal(result.statementCycleEndDate, null);
    assert.equal(result.statementClosingBalance, null);
  });

  await t.test("pairs Gmail statement values with their following bilingual labels in text and HTML", () => {
    const fields = [
      "VISA *2340",
      "Từ 26/10/2026 đến 25/11/2026",
      "VND -9,247,250.00",
      "Số dư cuối kỳ / Outstanding Balance:",
      "VND 462,362.50",
      "Số tiền thanh toán tối thiểu / Minimum payment:",
    ];
    const formats = [
      { text: fields.join("\n") },
      { html: `<p>${fields[0]}</p><p>${fields[1]}</p><table><tr><td><strong>${fields[2]}</strong><br>${fields[3]}</td><td><strong>${fields[4]}</strong><br>${fields[5]}</td></tr></table>` },
    ];
    for (const body of formats) {
      const result = parseVpbankEmail({ subject: "VPBank credit card statement", ...body });
      assert.equal(result.statementCycleStartDate, "2026-10-26");
      assert.equal(result.statementCycleEndDate, "2026-11-25");
      assert.equal(result.statementClosingBalance, -9247250);
    }
  });

  await t.test("does not treat a date or an isolated year as a statement closing balance", () => {
    const result = parseVpbankEmail({
      subject: "VPBank credit card statement",
      text: ["VISA *2340", "Closing balance:", "2026", "Payment due date: 09/12/2026"].join("\n"),
    });
    assert.equal(result.statementClosingBalance, null);
    assert.equal(Object.hasOwn(result, "statementMinimumDue"), false);
  });

  await t.test("parses a VPBank overdraft interest debit and preserves its bank reference", () => {
    const result = parseVpbankEmail({
      subject: "VPBank transaction notification",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: [
        "Thẻ *8181",
        "Tài khoản trích nợ: 1234567890",
        "Số tiền trích nợ: 250.000 VND",
        "Nội dung: Thanh toán lãi thấu chi",
        "Mã giao dịch: FT2612030019283",
        "Thời gian: 03/12/2026 08:15:00",
      ].join("\n"),
    });
    assert.equal(result.documentKind, "OVERDRAFT_INTEREST_COLLECTION");
    assert.equal(result.transactionKind, "OVERDRAFT_INTEREST_COLLECTION");
    assert.equal(result.instrumentKind, "DEBIT_CARD");
    assert.equal(result.direction, "OUTFLOW");
    assert.equal(result.signedAmount, -250000);
    assert.equal(result.amount, 250000);
    assert.equal(result.maskedSuffix, "8181");
    assert.equal(result.sourceAccountNumber, "1234567890");
    assert.equal(result.referenceCode, "FT2612030019283");
    assert.equal(result.occurredAt, "2026-12-03T08:15:00+07:00");
  });

  await t.test("does not use the email date as the overdraft collection timestamp", () => {
    const result = parseVpbankEmail({
      subject: "VPBank transaction notification",
      date: "2026-12-04T00:00:00Z",
      text: "Thanh toán lãi thấu chi\nSố tiền: -250.000 VND",
    });
    assert.equal(result.documentKind, "OVERDRAFT_INTEREST_COLLECTION");
    assert.equal(result.signedAmount, -250000);
    assert.equal(result.occurredAt, null);
    assert.equal(result.confidence, "MEDIUM");
  });

  await t.test("8. Bóc tách email mã xác thực OTP / Non-transaction", () => {
    const email = {
      subject: "Mã xác thực OTP giao dịch trực tuyến VPBank",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: "Mã OTP của quý khách là 654321, có hiệu lực trong 2 phút.",
    };

    const result = parseVpbankEmail(email);
    assert.equal(result.documentKind, "NON_TRANSACTION");
    assert.equal(result.isFinancial, false);
  });

  await t.test("9. Cảnh báo sender giả mạo không thuộc tên miền VPBank", () => {
    const email = {
      subject: "Thông báo giao dịch thẻ tín dụng",
      from: "attacker@gmail.com",
      text: "Thẻ *2340 trừ tiền 100,000 VND",
    };

    const result = parseVpbankEmail(email);
    assert.equal(result.senderValid, false);
  });

  await t.test("9. rejects a spoofed suffix domain", () => {
    const result = parseVpbankEmail({
      subject: "VPBank credit card transaction",
      from: "customercare@care.vpb.com.vn.attacker.example",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: "Card *2340 charged 100,000 VND",
    });
    assert.equal(result.senderValid, false);
  });

  await t.test("10. rejects a From match without DKIM pass", () => {
    const result = parseVpbankEmail({
      subject: "VPBank credit card transaction",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=fail header.d=care.vpb.com.vn;",
      text: "Card *2340 charged 100,000 VND",
    });
    assert.equal(result.senderValid, false);

  });
  await t.test("11. parses VPBank available limit when the amount precedes its label", () => {
    const result = parseVpbankEmail({
      subject: "VPBank xin thong bao bien dong so du The tin dung cua Quy khach",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: ["- 63,550 VND", "S\u1ed1 ti\u1ec1n thay \u0111\u1ed5i / Changed Amount", "FOODY", "N\u1ed9i dung / Transaction Content", "17,870,822 VND", "H\u1ea1n m\u1ee9c c\u00f2n l\u1ea1i / Available Limit", "VISA *2340", "06/11/2026 13:13:37", "630906039965", "M\u00e3 giao d\u1ecbch / Transaction Code"].join("\n"),
    });
    assert.equal(result.documentKind, "CREDIT_CARD_TRANSACTION");
    assert.equal(result.transactionKind, "CARD_SPEND");
    assert.equal(result.amount, 63550);
    assert.equal(result.availableLimitObserved, 17870822);
    assert.equal(result.referenceCode, "630906039965");
  });

  await t.test("7. parses the full debit account number for transfer reconciliation", () => {
    const result = parseVpbankEmail({
      subject: "VPBank thong bao giao dich thanh cong",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: [
        "Ma giao dich: FT2631154771090/VPB2611062501127952",
        "Tai khoan trich no: 9183400998",
        "So tien trich no: 607,410 VND",
        "Ten nguoi huong: CTY CP SHOPEEPAY",
        "Noi dung chuyen tien: NGO LE NGOC HUNG chuyen tien",
        "Ngay, gio giao dich: 06/11/2026 18:36:01",
      ].join("\n"),
    });

    assert.equal(result.sourceAccountNumber, "9183400998");
    assert.equal(result.direction, "OUTFLOW");
    assert.equal(result.amount, 607410);
    assert.equal(result.referenceCode, "FT2631154771090");
    assert.equal(result.isFinancial, true);
  });

  await t.test("reads the transfer counterparty from HTML cells and inline text", () => {
    const fields = [
      ["Ma giao dich", "FT26343483063616"],
      ["Ngay, gio giao dich", "12/12/2026 23:21:46"],
      ["Tai khoan trich no", "0378304963"],
      ["So tien trich no", "10,000 VND"],
      ["Tai khoan ghi co", "4786XXXXXXXX2340"],
      ["So tien ghi co", "10,000 VND"],
      ["Ten nguoi huong", "LE VAN A"],
      ["Noi dung chuyen tien", "Thanh toan the tin dung"],
    ];
    const html = fields.map(([name, value]) => `<tr><td>${name}:</td><td><a>${value}</a></td></tr>`).join("");
    const text = fields.map(([name, value]) => `${name}: ${value}`).join("\n");
    for (const body of [{ html }, { text }]) {
      const result = parseVpbankEmail({ subject: "Transfer successful", ...body });
      assert.deepEqual(result.transferDetails, {
        sourceAccountNumber: "0378304963",
        destinationAccountNumber: "4786XXXXXXXX2340",
        beneficiaryName: "LE VAN A",
        debitAmount: 10000,
        creditAmount: 10000,
        occurredAt: "2026-12-12T16:21:46.000Z",
        referenceCode: "FT26343483063616",
      });
    }
  });

  await t.test("reads alphanumeric credit accounts from bilingual HTML and plain text", () => {
    const fields = [
      ["Mã giao dịch", "FT26348697732311/VPB2612132591981526"],
      ["Ngày, giờ giao dịch", "13/12/2026 20:31:17"],
      ["Tài khoản trích nợ", "0378304963"],
      ["Số tiền trích nợ", "69,000 VND"],
      ["Tài khoản ghi có", "PMC2600415500000014"],
      ["Số tiền ghi có", "69,000 VND"],
      ["Tên người hưởng", "TAP HOA CHI HANG LE THI HANG"],
      ["Nội dung chuyển tiền", "NGO LE NGOC HUNG chuyen tien"],
    ];
    const html = fields.map(([name, value]) => `<tr><td>${name}:</td><td>${value}</td></tr>`).join("")
      .replace("<tr><td>Số tiền ghi có:", "<tr><td><i>Credit Account</i></td></tr><tr><td>Số tiền ghi có:");
    const text = fields.map(([name, value]) => `${name}: ${value}`).join("\n");
    for (const body of [{ html }, { text }]) {
      const result = parseVpbankEmail({ subject: "Transfer successful", ...body });
      assert.deepEqual(result.transferDetails, {
        sourceAccountNumber: "0378304963",
        destinationAccountNumber: "PMC2600415500000014",
        beneficiaryName: "TAP HOA CHI HANG LE THI HANG",
        debitAmount: 69000,
        creditAmount: 69000,
        occurredAt: "2026-12-13T13:31:17.000Z",
        referenceCode: "FT26348697732311/VPB2612132591981526",
      });
    }
  });

  await t.test("rejects invalid credit-account tokens and preserves absent counterparty", () => {
    for (const value of ["", "Beneficiary Name", "XXXXXX", "PMC12", "PMC2600!123456", "PMC" + "1".repeat(23)]) {
      const result = parseVpbankEmail({ subject: "Transfer successful", text:
        `Debit Account: 0378304963\nDebit Amount: 69,000 VND\nCredit Account: ${value}\nCredit Amount: 69,000 VND\nBeneficiary Name: TEST\n13/12/2026 20:31:17` });
      assert.equal(result.transferDetails, null, value);
    }
  });
});



