package expo.modules.vpbanknotifications

import java.text.Normalizer
import java.util.Locale

internal data class ParsedTransaction(
  val accountMask: String?,
  val direction: String,
  val amount: Long,
  val balance: Long?,
  val content: String?,
  val receivedAt: Long,
  val instrumentKind: String = "BANK_ACCOUNT"
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "accountMask" to accountMask,
    "direction" to direction,
    "amount" to amount,
    "balance" to balance,
    "content" to content,
    "receivedAt" to receivedAt,
    "instrumentKind" to instrumentKind
  )
}

internal object VpbankParser {
  private val diacritics = Regex("\\p{M}+")
  private val accountLabel = Regex("^tai khoan\\s*:")
  private val cardLabel = Regex("^the\\s*:")
  private val balanceLabel = Regex("^so du\\s*:")
  private val currency = "(?:vnd|d|\u20ab)"
  private val amountPattern = "(\\d+(?:[., ]\\d+)*)\\s*$currency"
  private val titleAmount = Regex("([+-])\\s*$amountPattern")
  private val balanceAmount = Regex("([+-]?)\\s*$amountPattern")
  private val lineBreak = Regex("\\r?\\n")
  private val accountSpacing = Regex("\\s+")
  private val grouped = Regex("\\d{1,3}([., ])\\d{3}(?:\\1\\d{3})*")
  private val plain = Regex("\\d+")

  fun parse(title: String, body: String, receivedAt: Long): ParsedTransaction? {
    if (VpbankSample.containsAuthentication(sequenceOf(title, body))) return null
    val heading = titleAmount.matchEntire(normalize(title).trim()) ?: return null
    val amount = parseVnd(heading.groupValues[2])?.takeIf { it > 0 } ?: return null
    val lines = body.trimStart().split(lineBreak, limit = 3)
    if (lines.size != 3 || lines[2].isBlank()) return null

    val instrumentLabel = normalize(lines[0]).trim()
    val instrumentKind = when {
      accountLabel.containsMatchIn(instrumentLabel) -> "BANK_ACCOUNT"
      cardLabel.containsMatchIn(instrumentLabel) -> "CARD"
      else -> return null
    }
    val accountMask = lines[0].substringAfter(':').replace(accountSpacing, "")
    if (accountMask.isEmpty()) return null

    val balanceLine = normalize(lines[1]).trim()
    val balancePrefix = balanceLabel.find(balanceLine) ?: return null
    val balanceMatch = balanceAmount.matchEntire(balanceLine.substring(balancePrefix.range.last + 1).trim()) ?: return null
    val balanceValue = parseVnd(balanceMatch.groupValues[2]) ?: return null
    val balance = if (balanceMatch.groupValues[1] == "-") -balanceValue else balanceValue

    return ParsedTransaction(
      accountMask = accountMask,
      direction = if (heading.groupValues[1] == "-") "out" else "in",
      amount = amount,
      balance = balance,
      content = lines[2],
      receivedAt = receivedAt,
      instrumentKind = instrumentKind
    )
  }

  private fun normalize(value: String): String = Normalizer.normalize(value.lowercase(Locale.ROOT), Normalizer.Form.NFD)
    .replace(diacritics, "")
    .replace("\u00a0", " ")
    .replace("\u202f", " ")
    .replace('\u2212', '-')
    .replace('đ', 'd')

  private fun parseVnd(value: String): Long? {
    if (!plain.matches(value) && !grouped.matches(value)) return null
    // VND is represented in JS as a number. Reject values that would lose integer precision.
    return value.filter(Char::isDigit).toLongOrNull()?.takeIf { it <= 9_007_199_254_740_991L }
  }
}
