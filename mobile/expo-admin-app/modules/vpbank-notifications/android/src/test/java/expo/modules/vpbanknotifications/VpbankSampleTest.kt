package expo.modules.vpbanknotifications

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VpbankSampleTest {
  @Test
  fun capturesUnknownFormatWithDistinctMaskedFields() {
    val sample = VpbankSample(
      42,
      "Thông báo mới",
      "TK: AB1234 +1.250.000 VND\nLiên hệ: example@vpbank.com.vn",
      "Mẫu chưa hỗ trợ | 094 555 1234",
      listOf("Ref: ABC123456", "Chi tiết tại https://example.com/123")
    )

    assertNull(VpbankParser.parse(sample.title.orEmpty(), sample.bigText.orEmpty(), sample.receivedAt))
    assertEquals(
      VpbankSample(
        42,
        "Thông báo mới",
        "TK: •••••• +•.•••.••• VND\nLiên hệ: [EMAIL]",
        "Mẫu chưa hỗ trợ | ••• ••• ••••",
        listOf("Ref: •••••••••", "Chi tiết tại [URL]")
      ),
      sample.sanitized()
    )
  }

  @Test
  fun rejectsAuthenticationMarkersInEveryFieldBeforeTruncating() {
    val sample = VpbankSample(42, "Tin mới", "Có biến động số dư", null, null)
    assertNull(sample.copy(title = "SmartOTP").sanitized())
    assertNull(sample.copy(text = "Mã đăng nhập: 123456").sanitized())
    assertNull(sample.copy(bigText = "a".repeat(1100) + " verification code: 123456").sanitized())
    assertNull(sample.copy(textLines = List(9) { "Tin mới" } + "MÃ XÁC THỰC: 123456").sanitized())
    assertNull(sample.copy(textLines = listOf("Mã", "xác nhận: 123456")).sanitized())
  }

  @Test
  fun boundsStoredFieldsAndPreservesMissingFields() {
    val sample = VpbankSample(42, null, null, "x".repeat(2048), List(10) { "Mẫu" })

    assertEquals(
      VpbankSample(42, null, null, "x".repeat(1024), List(8) { "Mẫu" }),
      sample.sanitized()
    )
    assertNull(VpbankSample(42, " ", null, "", emptyList()).sanitized())
  }
}
