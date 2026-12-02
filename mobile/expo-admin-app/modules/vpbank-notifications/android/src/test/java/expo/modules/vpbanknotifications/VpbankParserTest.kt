package expo.modules.vpbanknotifications

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VpbankParserTest {
  @Test
  fun parsesSignedIncomingVndAndBalance() {
    assertEquals(
      ParsedTransaction("in", 1_250_000, 13_005_407, 42),
      VpbankParser.parse("Biến động số dư", "TK 123*** +1.250.000 VND. Số dư: 13.005.407 VND.", 42)
    )
  }

  @Test
  fun parsesOutgoingWithUnicodeMinusAndNegativeBalance() {
    assertEquals(
      ParsedTransaction("out", 275_000, -33_000, 42),
      VpbankParser.parse("Biến động số dư", "−275,000 VNĐ. Số dư khả dụng: -33,000 VNĐ.", 42)
    )
  }

  @Test
  fun parsesLabeledUnsignedOutgoingWithoutBalance() {
    assertEquals(
      ParsedTransaction("out", 25_000, null, 42),
      VpbankParser.parse("Chuyển tiền thành công", "Số tiền giao dịch: 25 000 ₫.", 42)
    )
  }

  @Test
  fun rejectsAmbiguousOrUnrelatedMessages() {
    assertNull(VpbankParser.parse("OTP", "Mã xác thực: 228588. Số tiền: +1.000 VND.", 42))
    assertNull(VpbankParser.parse("Khuyến mãi", "Nhận ưu đãi +100.000 VND.", 42))
    assertNull(VpbankParser.parse("Biến động số dư", "+125,50 VND", 42))
    assertNull(VpbankParser.parse("Nhận tiền", "Số tiền: -25.000 VND.", 42))
    assertNull(VpbankParser.parse("Biến động số dư", "Số dư hiện tại: 99.000 VND.", 42))
    assertNull(VpbankParser.parse("Chuyển tiền", "Số tiền: 250 USD.", 42))
  }
}
