package expo.modules.vpbanknotifications

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VpbankSyncClientTest {
  @Test
  fun transientResponsesAreRetried() {
    for (code in listOf(408, 429, 500, 502, 503, 504)) {
      assertTrue("HTTP $code", VpbankSyncClient.isRetryableHttp(code))
    }
  }

  @Test
  fun configurationAndPayloadErrorsAreTerminal() {
    for (code in listOf(400, 401, 403, 404, 422)) {
      assertFalse("HTTP $code", VpbankSyncClient.isRetryableHttp(code))
    }
  }
}
