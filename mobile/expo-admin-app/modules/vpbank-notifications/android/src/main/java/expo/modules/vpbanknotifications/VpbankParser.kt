package expo.modules.vpbanknotifications

import java.text.Normalizer
import java.util.Locale

internal data class ParsedTransaction(
  val direction: String,
  val amount: Long,
  val balance: Long?,
  val receivedAt: Long
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "direction" to direction,
    "amount" to amount,
    "balance" to balance,
    "receivedAt" to receivedAt
  )
}

internal object VpbankParser {
  private val diacritics = Regex("\\p{M}+")
  private val ignored = Regex("\\b(?:otp|ma xac thuc|verification code)\\b")
  private val balanceLabel = Regex("\\b(?:so du(?: kha dung| hien tai| con lai| sau giao dich)?|sdu|sd|(?:available )?balance)\\b\\s*[:=]?\\s*")
  private val amountLabel = Regex("\\b(?:so tien(?: giao dich)?|(?:transaction )?amount|bien dong(?: so du)?)\\b\\s*[:=]?\\s*")
  private val incoming = Regex("\\b(?:nhan tien|tien vao|ghi co|cong tien|da nhan|credited|credit amount|incoming transfer)\\b")
  private val outgoing = Regex("\\b(?:chuyen tien|tien ra|ghi no|tru tien|da chuyen|debit(?:ed| amount)|outgoing transfer)\\b")
  private val currency = Regex("(?<![\\d.,])([+-]?)\\s*(\\d+(?:[., ]\\d+)*)(?:\\s*)(?:vnd\\b|d\\b|₫)")
  private val grouped = Regex("\\d{1,3}([., ])\\d{3}(?:\\1\\d{3})*")
  private val plain = Regex("\\d+")

  fun parse(title: String, body: String, receivedAt: Long): ParsedTransaction? {
    val heading = normalize(title)
    val text = normalize(body)
    if (ignored.containsMatchIn(heading) || ignored.containsMatchIn(text)) return null

    val balanceMatch = balanceLabel.findAll(text).mapNotNull { label ->
      currency.matchAt(text, label.range.last + 1)?.let { label.range.first to it }
    }.firstOrNull()
    val transaction = balanceMatch?.let { text.substring(0, it.first) } ?: text
    val labeled = amountLabel.findAll(transaction).mapNotNull {
      currency.matchAt(transaction, it.range.last + 1)
    }.firstOrNull()
    val candidates = currency.findAll(transaction).toList()
    val signed = candidates.filter { it.groupValues[1].isNotEmpty() }
    val context = "$heading $transaction"
    val isIncoming = incoming.containsMatchIn(context)
    val isOutgoing = outgoing.containsMatchIn(context)
    if (isIncoming && isOutgoing) return null
    val hasTransactionContext = amountLabel.containsMatchIn(context) ||
      balanceMatch != null || isIncoming || isOutgoing
    val match = labeled
      ?: signed.singleOrNull()?.takeIf { hasTransactionContext }
      ?: candidates.singleOrNull()?.takeIf { isIncoming || isOutgoing }
      ?: return null
    val amount = parseVnd(match.groupValues[2])?.takeIf { it > 0 } ?: return null
    val direction = when (match.groupValues[1]) {
      "+" -> if (isOutgoing) return null else "in"
      "-" -> if (isIncoming) return null else "out"
      else -> when {
        isIncoming -> "in"
        isOutgoing -> "out"
        else -> return null
      }
    }
    val balance = balanceMatch?.second?.let {
      parseVnd(it.groupValues[2])?.let { value -> if (it.groupValues[1] == "-") -value else value }
    }
    return ParsedTransaction(direction, amount, balance, receivedAt)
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
