package expo.modules.vpbanknotifications

import java.text.Normalizer
import java.util.Locale

internal data class VpbankSample(
  val receivedAt: Long,
  val title: String?,
  val text: String?,
  val bigText: String?,
  val textLines: List<String>?
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "receivedAt" to receivedAt,
    "title" to title,
    "text" to text,
    "bigText" to bigText,
    "textLines" to textLines
  )

  fun sanitized(): VpbankSample? {
    val fields = sequenceOf(title, text, bigText).filterNotNull() + textLines.orEmpty().asSequence()
    return takeIf { fields.any(String::isNotBlank) && !containsAuthentication(fields) }
  }

  companion object {
    private val diacritics = Regex("\\p{M}+")
    private val fieldSpacing = Regex("[\\s\\p{Z}\\p{Cf}]+")
    private val authentication = Regex(
      "\\b(?:[a-z]*otp|o[ .-]+t[ .-]+p|ma (?:xac (?:thuc|nhan|minh)|bao mat|dang nhap|pin|kich hoat)|" +
        "(?:verification|security|authentication|confirmation|login|activation|one[ -]time) (?:code|password|pin)|" +
        "xac thuc|xac nhan thiet bi|dang nhap|mat khau|password|passcode|" +
        "log[ -]?in|sign[ -]?in|xacthuc|2fa|3d secure)\\b"
    )

    internal fun containsAuthentication(fields: Sequence<String>): Boolean {
      var previousTail = ""
      for (field in fields) {
        val normalized = normalizeForAuthentication(field)
        if (authentication.containsMatchIn("$previousTail $normalized")) return true
        previousTail = normalized.takeLast(32)
      }
      return false
    }

    private fun normalizeForAuthentication(value: String): String =
      Normalizer.normalize(value.lowercase(Locale.ROOT), Normalizer.Form.NFD)
        .replace(diacritics, "")
        .replace('\u0111', 'd')
        .replace(fieldSpacing, " ")
  }
}
