package expo.modules.vpbanknotifications

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VpbankParserTest {
  @Test
  fun parsesMaskedCardAndReportsItsInstrumentKind() {
    val body = "Th\u1ebb: 4786 **** **** 2340\nS\u1ed1 d\u01b0: 16,864,033 VND\nGD qua VPBank NEO"
    assertEquals(
      ParsedTransaction("4786********2340", "in", 200_000, 16_864_033, "GD qua VPBank NEO", 42, "CARD"),
      VpbankParser.parse("+ 200,000 VND", body, 42)
    )
  }

  @Test
  fun parsesRealVpbankNeoOutgoingWithTitleAmountAccountBalanceAndContent() {
    val body = """
      Tài khoản: 03****63
      Số dư: 1,200,000 ₫
      CASHIN SAMPLE TRANSFER ABC123
    """.trimIndent()

    assertEquals(
      ParsedTransaction(
        accountMask = "03****63",
        direction = "out",
        amount = 50_000,
        balance = 1_200_000,
        content = "CASHIN SAMPLE TRANSFER ABC123",
        receivedAt = 42
      ),
      VpbankParser.parse("- 50,000 \u0111", body, 42)
    )
  }

  @Test
  fun parsesRealVpbankNeoIncomingZeroBalanceAndMultilineContent() {
    val body = """
      Tài khoản: 88****99
      Số dư: 0 ₫
      NHAN TIEN DON HANG
      MA GD 998877
    """.trimIndent()

    assertEquals(
      ParsedTransaction(
        accountMask = "88****99",
        direction = "in",
        amount = 250_000,
        balance = 0,
        content = "NHAN TIEN DON HANG\nMA GD 998877",
        receivedAt = 42
      ),
      VpbankParser.parse("+ 250,000 ₫", body, 42)
    )
  }

  @Test
  fun preservesContentExactlyAndHandlesUnicodeMinus() {
    val content = "  ABC123 Nhan tien  \r\n\r\nChi tiet  "
    assertEquals(
      ParsedTransaction("88****99", "out", 275_000, -33_000, content, 42),
      VpbankParser.parse("\u2212275,000 VN\u0110", "T\u00e0i kho\u1ea3n: 88****99\r\nS\u1ed1 d\u01b0: -33,000 VN\u0110\r\n$content", 42)
    )
  }

  @Test
  fun rejectsNotificationsOutsideTheVpbankNeoTransactionFormat() {
    val account = "T\u00e0i kho\u1ea3n: 03****63"
    val balance = "S\u1ed1 d\u01b0: 1,200,000 VND"
    val body = "$account\n$balance\nABC123"
    assertNull(VpbankParser.parse("OTP - 50,000 VND", body, 42))
    assertNull(VpbankParser.parse("- 50,000 VND", "$account\n$balance\nM\u00e3 \u0111\u0103ng nh\u1eadp: 123456", 42))
    assertNull(VpbankParser.parse("- 50,000 VND", "$account\n$balance\n  ", 42))
    assertNull(VpbankParser.parse("- 50,000 VND", "$balance\n$account\nABC123", 42))
    assertNull(VpbankParser.parse("- 50,000 VND", "$account\nS\u1ed1 d\u01b0: 12,34 VND\nABC123", 42))
    assertNull(VpbankParser.parse("- 50,000 VND", "$account\nABC123", 42))
    assertNull(VpbankParser.parse("50,000 VND", body, 42))
    assertNull(VpbankParser.parse("- 50,000 VND - VPBank", body, 42))
    assertNull(VpbankParser.parse("- 50,00 VND", body, 42))
    assertNull(VpbankParser.parse("+0 VND", body, 42))
    assertNull(VpbankParser.parse("- 50,000 USD", body, 42))
    assertNull(VpbankParser.parse("Chuyen tien", "$account\n- 50,000 VND\n$balance\nABC123", 42))
  }
}
