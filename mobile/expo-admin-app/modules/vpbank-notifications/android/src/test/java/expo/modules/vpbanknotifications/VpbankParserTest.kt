package expo.modules.vpbanknotifications

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VpbankParserTest {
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
      VpbankParser.parse("- 50,000 ₫", body, 42)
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
  fun parsesSignedIncomingVndAndBalance() {
    assertEquals(
      ParsedTransaction(null, "in", 1_250_000, 13_005_407, null, 42),
      VpbankParser.parse("Biến động số dư", "TK 123*** +1.250.000 VND. Số dư: 13.005.407 VND.", 42)
    )
  }

  @Test
  fun parsesOutgoingWithUnicodeMinusAndNegativeBalance() {
    assertEquals(
      ParsedTransaction(null, "out", 275_000, -33_000, null, 42),
      VpbankParser.parse("Biến động số dư", "−275,000 VNĐ. Số dư khả dụng: -33,000 VNĐ.", 42)
    )
  }

  @Test
  fun parsesLabeledUnsignedOutgoingWithoutBalance() {
    assertEquals(
      ParsedTransaction(null, "out", 25_000, null, null, 42),
      VpbankParser.parse("Chuyển tiền thành công", "Số tiền giao dịch: 25 000 ₫.", 42)
    )
  }

  @Test
  fun rejectsAmbiguousOrUnrelatedMessages() {
    assertNull(VpbankParser.parse("OTP", "Mã xác thực: 228588. Số tiền: +1.000 VND.", 42))
    assertNull(VpbankParser.parse("Khuyến mãi", "Nhận ưu đãi +100.000 VND.", 42))
    assertNull(VpbankParser.parse("- 50,000 ₫", "Khuyến mãi giảm giá ngay hôm nay", 42))
    assertNull(VpbankParser.parse("Biến động số dư", "+125,50 VND", 42))
    assertNull(VpbankParser.parse("Nhận tiền", "Số tiền: -25.000 VND.", 42))
    assertNull(VpbankParser.parse("Biến động số dư", "Số dư hiện tại: 99.000 VND.", 42))
    assertNull(VpbankParser.parse("Chuyển tiền", "Số tiền: 250 USD.", 42))
  }
}
