package com.pochette.voice

import java.text.Normalizer
import java.util.Locale

/** Recognize only the fields allowed through the native notification queue. */
internal object CapturePaymentParser {
  data class Payment(val kind: String, val currency: String, val amount: String, val merchant: String?) {
    fun projection(): String {
      val cue = when (kind) {
        "refund" -> "Refunded"
        "deposit" -> "Credited"
        "fee" -> "Fee charged"
        else -> "Paid"
      }
      return listOfNotNull("$cue $currency $amount", merchant?.let { "at $it" }).joinToString(" ")
    }
  }

  private fun pattern(value: String) = Regex(value, RegexOption.IGNORE_CASE)
  private val blocked = pattern("""(?<!\p{L})(?:otp|passcode|password|pin|cvv|verification code|declined|failed|pending|authorization only|pre.?authorization|authorization hold|reversed|reversal|cancelled|canceled|unpaid|offer|promo(?:tion)?|payment due|insufficient funds|withdrawal|internal transfer|order confirmation|will be|not (?:paid|received|charged)|(?:payment|transfer) request(?:ed)?|refus[ée]e?|[ée]chou[ée]e?|annul[ée]e?|en attente)(?!\p{L})|رمز التحقق|مرفوض|فشلت|قيد الانتظار|تم إلغاء|عرض خاص|طلب دفع""")
  private val cues = listOf(
    "refund" to pattern("""(?<!\p{L})(?:refunded|refund (?:processed|completed|issued)|rembours[ée]e?|remboursement effectu[ée])(?!\p{L})|تم رد|تم استرداد"""),
    "deposit" to pattern("""(?<!\p{L})(?:credited|deposit received|salary deposit|payment received|received|virement re[çc]u|cr[ée]dit[ée]e?)(?!\p{L})|تم إيداع|تم استلام"""),
    "fee" to pattern("""(?<!\p{L})(?:fee (?:charged|debited)|frais d[ée]bit[ée]s)(?!\p{L})|تم خصم رسوم"""),
    "payment" to pattern("""(?<!\p{L})(?:paid|spent|purchase(?:d)?|payment (?:successful|completed|approved)|transaction approved|card charged|charged|debited|paiement (?:effectu[ée]|accept[ée])|achat effectu[ée]|d[ée]bit[ée]e?)(?!\p{L})|تم الدفع|عملية شراء ناجحة|تم خصم"""),
  )
  private val secondary = pattern("""(?<!\p{L})(?:available balance|remaining balance|balance|credit limit|tax(?:es)?|shipping|exchange rate|points|solde|tva)(?!\p{L})|الرصيد|الضريبة""")
  private val urls = pattern("""https?://\S+""")
  private val trailing = pattern("""\s+(?:on|using|with|card|ref|reference|from|le|avec|في|بتاريخ|رقم)(?=\s|[:#]|$)""")
  private val merchantText = """([\p{L}\p{M}][\p{L}\p{M} &'’.-]{0,47})(?![\p{L}\p{M}])"""
  private val merchantAfter = pattern("""^\s*(?:[,;·]\s*)?(?:at|chez|merchant\s*:|عند|لدى)\s+$merchantText""")
  private val merchantBefore = pattern("""(?:\s|^)(?:at|chez|merchant\s*:|عند|لدى)\s+$merchantText\s+(?:for|pour|بقيمة)?\s*$""")
  private val number = """\d(?:[\d.,٬٫ \u00a0\u202f]*\d)?"""
  private val currency = """(?:USD|LBP|EUR|GBP|AED|SAR|CAD|AUD|CHF|JPY|TRY|EGP|JOD|KWD|US[$]|CA[$]|AU[$]|[$€£]|ل\.ل\.?)"""
  private val money = pattern("""(?<![\p{L}\d.,+−-])(?:($currency)\s*($number)|($number)\s*($currency))(?![\p{L}\d]|[.,]\d)""")
  private val grouped = Regex("""\d{1,3}(?: \d{3})+(?:[.,]\d+)?""")
  private val triplet = Regex("""\d{3}""")
  private val leadingGroup = Regex("""\d{1,3}""")
  private val normalizedDecimal = Regex("""\d{1,14}(?:\.\d{1,3})?""")

  fun rejects(text: String) = blocked.containsMatchIn(normalize(text))

  fun detect(title: String, body: String): Payment? {
    if (title.length + body.length > 3500 || rejects("$title $body")) return null
    val text = normalize(body)
    val header = normalize(title)
    val primary = text.substring(0, secondary.find(text)?.range?.first ?: text.length)
    val combined = "$header $primary"
    val moneyMatch = money.findAll(combined).toList()
    // Some providers repeat the amount in the notification title and expanded body.
    val bodyMatches = money.findAll(primary).toList()
    val titleMatches = money.findAll(header).toList()
    val searchIn = when {
      moneyMatch.size == 1 -> combined
      bodyMatches.size == 1 && titleMatches.size == 1 && extractMoney(bodyMatches[0]) != null &&
        extractMoney(bodyMatches[0]) == extractMoney(titleMatches[0]) -> primary
      else -> return null
    }
    val match = money.findAll(searchIn).singleOrNull() ?: return null
    val (currencyCode, amount) = extractMoney(match) ?: return null
    val detectedKinds = cues.filter { (_, cue) -> cue.containsMatchIn(combined) }.map { it.first }
    val kind = detectedKinds.firstOrNull() ?: return null
    if (kind == "deposit" && "payment" in detectedKinds) return null
    if (Regex("""\b(?:gift|points)\s+received\b""", RegexOption.IGNORE_CASE).containsMatchIn(combined)) return null
    val tail = searchIn.substring(match.range.last + 1)
    if (Regex("""^\s*[-\u2212\u2013\u2014]\s*\d""").containsMatchIn(tail)) return null
    val merchantTail = if (kind == "deposit" || kind == "refund") tail.replaceFirst(Regex("^\\s+from\\s+", RegexOption.IGNORE_CASE), " at ") else tail
    val merchant = merchantAfter.find(merchantTail)?.groupValues?.get(1)
      ?: merchantBefore.find(searchIn.substring(0, match.range.first))?.groupValues?.get(1)
    val cleanMerchant = merchant?.split(trailing, limit = 2)?.first()?.trim(' ', '.', '-')
      ?.takeIf { it.length >= 2 && !blocked.containsMatchIn(it) }
    return Payment(kind, currencyCode, amount, cleanMerchant)
  }

  private fun normalize(raw: String): String =
    urls.replace(Normalizer.normalize(raw, Normalizer.Form.NFKC), " ").map { char ->
      when (char) {
        in '٠'..'٩' -> '0' + (char - '٠')
        in '۰'..'۹' -> '0' + (char - '۰')
        else -> if (char.isWhitespace() || char in '\u200e'..'\u200f' || char in '\u202a'..'\u202e' || char in '\u2066'..'\u2069') ' ' else char
      }
    }.joinToString("").trim()

  private fun extractMoney(match: MatchResult): Pair<String, String>? {
    val label = (match.groups[1]?.value ?: match.groups[4]?.value)?.uppercase(Locale.ROOT) ?: return null
    val code = when (label) {
      "US$" -> "USD"
      "CA$" -> "CAD"
      "AU$" -> "AUD"
      "€" -> "EUR"
      "£" -> "GBP"
      "ل.ل", "ل.ل." -> "LBP"
      "$" -> return null
      else -> label
    }
    val precision = when (code) { "LBP", "JPY" -> 0; "JOD", "KWD" -> 3; else -> 2 }
    var number = (match.groups[2]?.value ?: match.groups[3]?.value ?: return null).replace('٬', ',').replace('٫', '.')
    if (' ' in number) {
      if (!grouped.matches(number)) return null
      number = number.replace(" ", "")
    }
    val separator = number.lastOrNull { it == '.' || it == ',' }
    if (separator != null) {
      val groups = number.split(separator)
      val allTriplets = leadingGroup.matches(groups.first()) && groups.drop(1).all(triplet::matches)
      number = when {
        allTriplets && (groups.size > 2 || precision < 3) -> groups.joinToString("")
        allTriplets || groups.size != 2 || groups[1].length !in 1..precision -> return null
        else -> {
          val integer = groups[0].split(if (separator == ',') '.' else ',')
          if (integer.size > 1 && (!leadingGroup.matches(integer.first()) || !integer.drop(1).all(triplet::matches))) return null
          integer.joinToString("") + "." + groups[1]
        }
      }
    }
    if (!normalizedDecimal.matches(number)) return null
    val parts = number.split('.')
    val minor = (parts[0] + parts.getOrElse(1) { "" }.padEnd(precision, '0')).toLongOrNull() ?: return null
    return if (minor in 1..9_007_199_254_740_991L) code to number else null
  }
}
