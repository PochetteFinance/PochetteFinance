package com.pochette.voice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CapturePaymentParserTest {
  @Test
  fun readsFullReceiptsAndRejectsPlanPricesAndConflicts() {
    val title = "Welcome to Gemini Pro — Your subscription is active"
    val receipt = """
      Hi Alex,
      Your Gemini Pro subscription is now active on alex.mercer@example.com.
      Billing Summary
      Plan: Gemini Pro (Monthly)
      Amount Paid: $19.99
      Next Billing Date: January 15, 2027
      Order ID: #GP-849201
      Open App: https://app.pricescout-demo.com
      Need to update your payment method or cancel?
    """.trimIndent()
    val paid = CapturePaymentParser.detect(title, receipt)
    assertEquals("Paid $ 19.99 at Gemini Pro", paid?.projection())
    assertEquals("receipt-v1\ngemini pro\nGP-849201", paid?.referenceKey)
    assertEquals(paid, CapturePaymentParser.detect(title, receipt + "\nTotal Paid: $19.99"))
    for (text in listOf(
      "",
      "Plan: Gemini Pro (Monthly)\nAmount: $15\nNext Billing: January 15, 2027",
      receipt + "\nAmount: $15",
      receipt + "\nTotal Paid: CAD 19.99",
      receipt + "\nStatus: Refunded",
      receipt + "\nYou will be charged on January 15",
      receipt.replace("$19.99", "USD\n19.99"),
    )) assertNull(CapturePaymentParser.detect(title, text))
  }

  @Test
  fun extractsApprovedDebitAlertsWithoutUsingCardDigitsAsTheAmount() {
    val text = "Your Platinum Debit USD 5277****4733 has been accepted for USD 4.99 at GOOGLE *GOOGLE ONE MO UNTAIN VIEW US on 15/12/26 06:29:11"
    assertEquals("Paid USD 4.99 at GOOGLE *GOOGLE ONE MO UNTAIN VIEW US", CapturePaymentParser.detect("", text)?.projection())
    assertNull(CapturePaymentParser.detect("", text + " but payment failed"))
  }
  @Test
  fun projectsOnlyPaymentFields() {
    val payment = CapturePaymentParser.detect(
      "Card purchase", "Paid USD 12.50 at Example Shop on 2026-12-14. Available balance USD 940.00"
    )
    assertEquals(CapturePaymentParser.Payment("payment", "USD", "12.50", "Example Shop"), payment)
    assertEquals("Paid USD 12.50 at Example Shop", payment?.projection())
    assertEquals("Paid USD 12.50", CapturePaymentParser.detect("Purchase", "Paid USD 12.50 from card ending 1234")?.projection())
  }

  @Test
  fun handlesFrenchArabicAndInternationalFormatting() {
    assertEquals("Paid EUR 1234.56 at Monoprix",
      CapturePaymentParser.detect("", "Paiement effectué 1 234,56 EUR chez Monoprix.")?.projection())
    assertEquals("Paid LBP 125000 at متجر",
      CapturePaymentParser.detect("", "تم الدفع LBP ١٢٥٬٠٠٠ لدى متجر")?.projection())
    assertEquals("Paid USD 1234.56 at Example Shop",
      CapturePaymentParser.detect("Purchase approved", "USD 1,234.56 at Example Shop")?.projection())
    assertEquals("Refunded USD 12.50 at Example Shop",
      CapturePaymentParser.detect("Refund processed", "USD 12.50 from Example Shop")?.projection())
    assertEquals("Credited USD 500", CapturePaymentParser.detect("Payment received", "USD 500")?.projection())
  }

  @Test
  fun resolvesMatchingTitleAndBodyWithoutGuessingConflictingAmounts() {
    assertEquals("Paid USD 12.50 at Example Shop",
      CapturePaymentParser.detect("Payment approved USD 12.50", "Paid USD 12.50 at Example Shop")?.projection())
    assertNull(CapturePaymentParser.detect("Payment approved USD 99.50", "Paid USD 12.50 at Example Shop"))
  }

  @Test
  fun projectsBareDollarsWithoutInventingACurrency() {
    assertEquals("Paid $ 18500", CapturePaymentParser.detect("", "I paid for a Mazda3 18,500$")?.projection())
    assertEquals("Paid $ 22.50", CapturePaymentParser.detect("", "Paid $22.50")?.projection())
    assertNull(CapturePaymentParser.detect("", "Mazda3 18500$"))
    assertNull(CapturePaymentParser.detect("", "Purchase declined $22.50"))
  }

  @Test
  fun rejectsPendingNegatedUnrelatedAndAmbiguousPayments() {
    listOf(
      "Payment declined" to "Purchase USD 22.50",
      "Authorization hold" to "Purchase USD 22.50",
      "Card purchase" to "Pre-authorization USD 22.50",
      "Verification code" to "Your OTP for purchase USD 22.50 is 123456",
      "Order confirmation" to "Your purchase is USD 22.50",
      "Payment reversed" to "Paid USD 22.50",
      "Promotional offer" to "Purchase USD 22.50",
      "Payment approved" to "USD 22.50 – 30.00",
      "Payment approved" to "USD 22.50 and EUR 25.00",
      "Payment approved" to "Paid USD -22.50",
      "Payment approved" to "Paid LBP 22.50",
      "Payment approved" to "Paid JOD 1.250",
      "Pochette" to "Paid USD 1234.56789",
      "Notification" to "You have not paid USD 25",
      "Paiement refusé" to "Paiement effectué 12,50 EUR",
      "تم الدفع" to "LBP ١٢٥٬٠٠٠ قيد الانتظار",
    ).forEach { (title, body) -> assertNull("$title | $body", CapturePaymentParser.detect(title, body)) }
  }
}
