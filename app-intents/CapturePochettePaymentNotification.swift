import AppIntents
import CryptoKit
import Foundation
import JavaScriptCore
import UserNotifications

enum PochetteCaptureOrigin: String, AppEnum {
  case notification = "ios-notification"
  case message = "ios-message"
  case email = "ios-email"
  case applePay = "ios-apple-pay"

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Payment source"
  static let caseDisplayRepresentations: [Self: DisplayRepresentation] = [
    .notification: "Notification", .message: "Message", .email: "Email", .applePay: "Wallet transaction",
  ]
}

struct CapturePochettePaymentNotification: AppIntent {
  static let title: LocalizedStringResource = "Capture payment notification"
  static let description = IntentDescription("Detect a payment on this device and queue it for review in Pochette.")
  static let openAppWhenRun = false
  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { .background }

  // This action can only add a draft after explicit opt-in. Every ledger read
  // and confirmation stays behind the existing Pochette authentication gate.
  static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

  @Parameter(title: "Source", default: .notification) var origin: PochetteCaptureOrigin
  @Parameter(title: "Notification title") var notificationTitle: String?
  @Parameter(title: "Notification subtitle") var subtitle: String?
  @Parameter(title: "Message or body") var message: String?
  @Parameter(title: "Source app or sender") var sourceName: String?
  @Parameter(title: "Payment reference") var reference: String?
  @Parameter(title: "Wallet amount") var amount: String?
  @Parameter(title: "Wallet currency code") var currency: String?
  @Parameter(title: "Wallet merchant") var merchant: String?

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let inputs = [
      "origin": origin.rawValue, "title": notificationTitle, "subtitle": subtitle, "message": message,
      "sourceApp": sourceName, "amount": amount, "currency": currency, "merchant": merchant,
    ].compactMapValues { $0 }
    // Allow space for the trigger's source and Wallet metadata alongside the receipt.
    if inputs.values.reduce(0, { $0 + $1.utf16.count }) > PochetteSiriInbox.maxReceiptTextLength + 256 {
      return .result(dialog: "The payment input is too long.")
    }
    let queue = PochetteCaptureQueue.shared
    do {
      guard let owner = try queue.activeOwner() else {
        return .result(dialog: "Turn on iPhone automations in Pochette first.")
      }
      let detected = try detect(inputs)
      guard let candidate = detected else {
        return .result(dialog: "No clear completed payment was found.")
      }
      let encodedInput = try JSONSerialization.data(withJSONObject: inputs, options: [.sortedKeys])
      switch try queue.enqueue(candidate: candidate, expectedOwner: owner,
        exactInput: String(decoding: encodedInput, as: UTF8.self), reference: reference) {
      case .queued:
        NotificationCenter.default.post(name: PochetteCaptureAutomationModule.received, object: nil)
        await Self.notifyReview()
        return .result(dialog: "Payment ready to review in Pochette.")
      case .duplicate:
        return .result(dialog: "This payment alert was already checked.")
      case .disabled:
        return .result(dialog: "Turn on iPhone automations in Pochette first.")
      case .full:
        return .result(dialog: "Open Pochette to review your pending payments.")
      }
    } catch {
      return .result(dialog: "Pochette could not check this payment. Unlock the device and try again.")
    }
  }

  private func detect(_ input: [String: String]) throws -> [String: Any]? {
    guard let url = Bundle.main.url(forResource: "pochette-smart-capture", withExtension: "js"),
          let context = JSContext() else { throw CocoaError(.fileReadNoSuchFile) }
    let detector = try String(contentsOf: url, encoding: .utf8)
    context.evaluateScript(detector)
    guard context.exception == nil, let function = context.objectForKeyedSubscript("pochetteDetectApplePayment") else {
      throw CocoaError(.fileReadCorruptFile)
    }
    let result = function.call(withArguments: [input, Date().timeIntervalSince1970 * 1000])
    guard context.exception == nil else { throw CocoaError(.fileReadCorruptFile) }
    guard let result, !result.isNull, !result.isUndefined else { return nil }
    guard var candidate = result.toDictionary() as? [String: Any] else { return nil }
    let receipt = ["title", "subtitle", "message"].compactMap { input[$0] }.joined(separator: "\n")
    if let key = context.objectForKeyedSubscript("pochettePaymentReferenceKey")?.call(withArguments: [receipt]),
       key.isString, let value = key.toString() {
      candidate["referenceHash"] = SHA256.hash(data: Data(value.utf8)).map { String(format: "%02x", $0) }.joined()
    }
    return candidate
  }

  static let reviewNotification = "pochette.smart-capture.review"

  private static func notifyReview() async {
    let center = UNUserNotificationCenter.current()
    let authorization = await center.notificationSettings().authorizationStatus
    guard authorization == .authorized || authorization == .provisional else { return }
    let content = UNMutableNotificationContent()
    content.title = "Pochette"
    content.body = "A possible payment is ready to review."
    content.userInfo = ["pochetteCaptureReview": true]
    let request = UNNotificationRequest(
      identifier: reviewNotification, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
    )
    try? await center.add(request)
  }
}
