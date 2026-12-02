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
    var hasContent = false
    var previousTail = ""
    for (field in fields) {
      if (field.isNotBlank()) hasContent = true
      val normalized = Normalizer.normalize(field.lowercase(Locale.ROOT), Normalizer.Form.NFD)
        .replace(diacritics, "")
        .replace('đ', 'd')
        .replace(fieldSpacing, " ")
      if (authentication.containsMatchIn("$previousTail $normalized")) return null
      previousTail = normalized.takeLast(32)
    }
    if (!hasContent) return null

    return copy(
      title = title?.let(::mask),
      text = text?.let(::mask),
      bigText = bigText?.let(::mask),
      textLines = textLines?.take(MAX_LINES)?.map(::mask)
    )
  }

  companion object {
    private const val MAX_FIELD_LENGTH = 1024
    private const val MAX_LINES = 8
    private val diacritics = Regex("\\p{M}+")
    private val fieldSpacing = Regex("[\\s\\p{Z}\\p{Cf}]+")
    private val authentication = Regex(
      "\\b(?:[a-z]*otp|o[ .-]+t[ .-]+p|ma (?:xac (?:thuc|nhan|minh)|bao mat|dang nhap|pin|kich hoat)|" +
        "(?:verification|security|authentication|confirmation|login|activation|one[ -]time) (?:code|password|pin)|" +
        "xac thuc|xac nhan thiet bi|dang nhap|mat khau|password|passcode|" +
        "log[ -]?in|sign[ -]?in|xacthuc|2fa|3d secure)\\b"
    )
    private val email = Regex("[\\p{L}\\p{N}._%+*-]+@[\\p{L}\\p{N}.-]+\\.[\\p{L}]{2,}")
    private val url = Regex("(?i)(?:https?://|www\\.)[^\\s]+")
    private val labeledIdentifier = Regex(
      "(?iu)\\b((?:số tài khoản|so tai khoan|tài khoản|tai khoan|stk|tk|account(?:[ -](?:no|number))?|" +
        "số thẻ|so the|thẻ|the|card(?:[ -](?:no|number))?|mã giao dịch|ma giao dich|mã tham chiếu|ma tham chieu|" +
        "trace|ref(?:erence)?|transaction[ -]id)\\b[\\s:#=]*)([\\p{L}\\p{N}*•][\\p{L}\\p{N}*•._/-]*[\\p{N}*•][\\p{L}\\p{N}*•._/-]*)"
    )
    private val mixedIdentifier = Regex("(?i)(?<![\\p{L}\\p{N}])(?=[a-z\\d]{6,}\\b)(?=[a-z\\d]*[a-z])(?=[a-z\\d]*\\d)[a-z\\d]+")
    private val digit = Regex("\\p{Nd}")

    private fun mask(value: String): String = value
      .replace(url, "[URL]")
      .replace(email, "[EMAIL]")
      .replace(labeledIdentifier) { match ->
        match.groupValues[1] + match.groupValues[2].map {
          if (it.isLetterOrDigit()) '•' else it
        }.joinToString("")
      }
      .replace(mixedIdentifier, "[ID]")
      .replace(digit, "•")
      .take(MAX_FIELD_LENGTH)
  }
}
