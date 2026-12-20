import AppIntents

struct ImportPochetteReceipt: AppIntent {
  static let title: LocalizedStringResource = "Import payment receipt"
  static let description = IntentDescription("Review payment text privately in Pochette.")
  static let openAppWhenRun = true
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication
  @Parameter(title: "Receipt text") var receipt: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    if receipt.isEmpty || receipt.utf16.count > PochetteSiriInbox.maxReceiptTextLength {
      return .result(dialog: "Provide up to 16,384 characters of receipt text.")
    }
    PochetteSiriInbox.shared.enqueue("capture-receipt", inputs: ["receipt": receipt])
    return .result(dialog: "Open Pochette to review the receipt.")
  }
}
