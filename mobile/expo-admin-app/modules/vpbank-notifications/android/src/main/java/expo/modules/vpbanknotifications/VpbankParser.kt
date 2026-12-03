package expo.modules.vpbanknotifications

import java.text.Normalizer
import java.util.Locale

internal data class ParsedTransaction(
  val accountMask: String?,
  val direction: String,
  val amount: Long,
  val balance: Long?,
  val content: String?,
  val receivedAt: Long
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "accountMask" to accountMask,
    "direction" to direction,
    "amount" to amount,
    "balance" to balance,
    "content" to content,
    "receivedAt" to receivedAt
  )
}

internal object VpbankParser {
  private val diacritics = Regex("\\p{M}+")
  private val ignored = Regex("\\b(otp|ma xac thuc|verification code)\\b")
  private val balanceLabel = Regex("\\b(so du( kha dung| hien tai| con lai| sau giao dich)?|sdu|sd|(available )?balance)\\b\\s*[:=]?\\s*")
  private val amountLabel = Regex("\\b(so tien( giao dich)?|(transaction )?amount|bien dong( so du)?)\\b\\s*[:=]?\\s*")
  private val incoming = Regex("\\b(nhan tien|tien vao|ghi co|cong tien|da nhan|credited|credit amount|incoming transfer)\\b")
  private val outgoing = Regex("\\b(chuyen tien|tien ra|ghi no|tru tien|da chuyen|debited|debit amount|outgoing transfer)\\b")
  private val accountLineLabel = Regex("^(?:so tai khoan|tai khoan|stk|tk|so the|the|account(?: number)?|card(?: number)?)\\s*[:=]\\s*(.+)$")
  private val currency = Regex("(?<![\\d.,])([+-]?)\\s*(\\d+(?:[., ]\\d+)*)(?:\\s*)(?:vnd\\b|d\\b|₫)")
  private val grouped = Regex("\\d{1,3}([., ])\\d{3}(?:\\1\\d{3})*")
  private val plain = Regex("\\d+")

  fun parse(title: String, body: String, receivedAt: Long): ParsedTransaction? {
    val heading = normalize(title)
    val text = normalize(body)
    if (ignored.containsMatchIn(heading) || ignored.containsMatchIn(text)) return null

    val rawLines = body.split(Regex("\\r?\\n"))
    val accountMask = extractAccountMask(rawLines)

    val balanceLineIndex = findBalanceLineIndex(rawLines)
    val balanceMatch = balanceLabel.findAll(text).mapNotNull { label ->
      currency.matchAt(text, label.range.last + 1)?.let { label.range.first to it }
    }.firstOrNull()

    val balance = balanceMatch?.second?.let {
      parseVnd(it.groupValues[2])?.let { value -> if (it.groupValues[1] == "-") -value else value }
    }

    val content = if (balanceLineIndex != null && balanceLineIndex + 1 < rawLines.size) {
      rawLines.subList(balanceLineIndex + 1, rawLines.size)
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .joinToString("\n")
        .takeIf { it.isNotEmpty() }
    } else {
      null
    }

    val beforeBalanceText = balanceMatch?.let { text.substring(0, it.first) } ?: text
    val context = "$heading $beforeBalanceText"
    val isIncoming = incoming.containsMatchIn(context)
    val isOutgoing = outgoing.containsMatchIn(context)
    if (isIncoming && isOutgoing) return null

    val hasAccountOrBalanceContext = accountMask != null || balanceMatch != null
    val hasTransactionContext = amountLabel.containsMatchIn(context) ||
      hasAccountOrBalanceContext || isIncoming || isOutgoing

    // 1. Ưu tiên đọc biến động cộng/trừ từ title (cấu trúc thật của VPBank NEO)
    val headingCandidates = currency.findAll(heading).toList()
    val headingMatch = headingCandidates.singleOrNull()?.takeIf { match ->
      hasAccountOrBalanceContext && (match.groupValues[1].isNotEmpty() || isIncoming || isOutgoing)
    }

    val match = if (headingMatch != null) {
      headingMatch
    } else {
      // 2. Fallback cho các mẫu biến động nằm trong body trước dòng Số dư
      val labeled = amountLabel.findAll(beforeBalanceText).mapNotNull {
        currency.matchAt(beforeBalanceText, it.range.last + 1)
      }.firstOrNull()
      val candidates = currency.findAll(beforeBalanceText).toList()
      val signed = candidates.filter { it.groupValues[1].isNotEmpty() }
      labeled
        ?: signed.singleOrNull()?.takeIf { hasTransactionContext }
        ?: candidates.singleOrNull()?.takeIf { isIncoming || isOutgoing }
        ?: return null
    }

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

    return ParsedTransaction(
      accountMask = accountMask,
      direction = direction,
      amount = amount,
      balance = balance,
      content = content,
      receivedAt = receivedAt
    )
  }

  private fun extractAccountMask(rawLines: List<String>): String? {
    for (line in rawLines) {
      val trimmed = line.trim()
      if (trimmed.isEmpty()) continue
      val colonIndex = trimmed.indexOf(':')
      val eqIndex = trimmed.indexOf('=')
      val sepIndex = listOf(colonIndex, eqIndex).filter { it > 0 }.minOrNull() ?: continue
      val labelNormalized = normalize(trimmed.substring(0, sepIndex))
      val valueRaw = trimmed.substring(sepIndex + 1).replace("\\s+".toRegex(), "")
      if (accountLineLabel.matches("$labelNormalized: $valueRaw") && valueRaw.isNotEmpty()) {
        return valueRaw
      }
    }
    return null
  }

  private fun findBalanceLineIndex(rawLines: List<String>): Int? {
    for ((index, line) in rawLines.withIndex()) {
      val norm = normalize(line)
      val matched = balanceLabel.findAll(norm).any { label ->
        currency.matchAt(norm, label.range.last + 1) != null
      }
      if (matched) return index
    }
    return null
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
