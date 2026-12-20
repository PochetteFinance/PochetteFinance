import CryptoKit
import Foundation
import Security

// App Intents and the Expo bridge run in the app target. Keep this queue in a
// separate device-only keychain item so the importer never opens the ledger.
final class PochetteCaptureQueue: @unchecked Sendable {
  static let shared = PochetteCaptureQueue()
  private static let service = "com.pochette.smart-capture.automation"
  private static let installationKey = "pochette.capture.automation.installation"
  private static let maxAge: TimeInterval = 48 * 60 * 60
  private let lock = NSLock()

  private struct Record: Codable {
    let id: String
    let timestamp: TimeInterval
    let fingerprint: String
    let reference: String?
    var paymentKey: String? = nil
    var currency: String? = nil
    var sourceKey: String? = nil
    var candidate: Data?
  }

  private struct Inbox: Codable {
    let installation: String
    let owner: String
    var items: [Record]
  }

  enum Outcome { case queued, duplicate, disabled, full }
  private enum Failure: Error { case keychain(OSStatus), malformedCandidate }

  private var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: Self.service,
      kSecAttrAccount as String: "inbox",
    ]
  }

  private func locked<T>(_ work: () throws -> T) rethrows -> T {
    lock.lock()
    defer { lock.unlock() }
    return try work()
  }

  private func read() throws -> Inbox? {
    guard let installation = UserDefaults.standard.string(forKey: Self.installationKey) else { return nil }
    var options = query
    options[kSecReturnData as String] = true
    options[kSecMatchLimit as String] = kSecMatchLimitOne
    var value: CFTypeRef?
    let status = SecItemCopyMatching(options as CFDictionary, &value)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess else { throw Failure.keychain(status) }
    guard let data = value as? Data else { throw Failure.malformedCandidate }
    var inbox = try JSONDecoder().decode(Inbox.self, from: data)
    guard inbox.installation == installation else { return nil }
    let now = Date().timeIntervalSince1970
    let previousCount = inbox.items.count
    inbox.items = inbox.items.filter { (0...Self.maxAge).contains(now - $0.timestamp) }
    if inbox.items.count != previousCount { try write(inbox) }
    return inbox
  }

  private func write(_ inbox: Inbox) throws {
    let data = try JSONEncoder().encode(inbox)
    let fields = [kSecValueData as String: data]
    var status = SecItemUpdate(query as CFDictionary, fields as CFDictionary)
    if status == errSecItemNotFound {
      var options = query
      options[kSecValueData as String] = data
      options[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
      status = SecItemAdd(options as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw Failure.keychain(status) }
  }

  private func remove() throws {
    UserDefaults.standard.removeObject(forKey: Self.installationKey)
    let status = SecItemDelete(query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure.keychain(status) }
  }

  func enabled(for owner: String) throws -> Bool {
    try locked { try read()?.owner == owner }
  }

  func configure(owner: String, enabled: Bool) throws {
    try locked {
      let current = try read()
      if enabled, current?.owner != owner {
        let installation = UUID().uuidString
        try write(Inbox(installation: installation, owner: owner, items: []))
        UserDefaults.standard.set(installation, forKey: Self.installationKey)
      }
      if !enabled, current?.owner == owner { try remove() }
    }
  }

  func clear(owner: String? = nil) throws {
    try locked {
      if let owner, try read()?.owner != owner { return }
      try remove()
    }
  }

  func discard(owner: String) throws {
    try locked {
      guard var inbox = try read(), inbox.owner == owner else { return }
      inbox.items.removeAll()
      try write(inbox)
    }
  }

  func pending(owner: String) throws -> [[String: String]] {
    try locked {
      guard let inbox = try read(), inbox.owner == owner else { return [] }
      return inbox.items.compactMap { item in
        guard let candidate = item.candidate, let json = String(data: candidate, encoding: .utf8) else { return nil }
        return ["id": item.id, "candidateJson": json]
      }
    }
  }

  func acknowledge(owner: String, id: String) throws {
    try locked {
      guard var inbox = try read(), inbox.owner == owner,
            let index = inbox.items.firstIndex(where: { $0.id == id }) else { return }
      inbox.items[index].candidate = nil
      try write(inbox)
    }
  }

  func activeOwner() throws -> String? { try locked { try read()?.owner } }

  func enqueue(candidate: [String: Any], expectedOwner: String, exactInput: String, reference: String?) throws -> Outcome {
    try locked {
      guard var inbox = try read(), inbox.owner == expectedOwner else { return .disabled }
      let instant = Date().timeIntervalSince1970
      let fingerprint = digest([inbox.owner, exactInput])
      var normalized = candidate
      let safeReference = reference?.trimmingCharacters(in: .whitespacesAndNewlines)
      let referenceHash = (candidate["referenceHash"] as? String) ?? safeReference.flatMap {
        $0.range(of: #"^[A-Za-z0-9][A-Za-z0-9_./-]{5,79}$"#, options: .regularExpression) == nil
          ? nil : digest([inbox.owner, $0.uppercased()])
      }
      if let referenceHash { normalized["referenceHash"] = referenceHash }
      let referenceKey = referenceHash.map {
        digest([$0, "\(candidate["amountMinor"] ?? candidate["amount"] ?? "")", "\(candidate["currency"] ?? "")", "\(candidate["direction"] ?? "")"])
      }
      let currency = candidate["currency"] as? String
      let merchant = (candidate["merchant"] as? String ?? "")
        .precomposedStringWithCompatibilityMapping.lowercased()
        .replacingOccurrences(of: #"[^\p{L}\p{N}]+"#, with: " ", options: .regularExpression)
        .trimmingCharacters(in: .whitespaces)
      let paymentKey = (candidate["amount"] as? String).flatMap { Decimal(string: $0, locale: Locale(identifier: "en_US_POSIX")) }.map {
        digest([NSDecimalNumber(decimal: $0).stringValue, merchant,
          candidate["direction"] as? String ?? "", candidate["kind"] as? String ?? ""])
      }
      let sourceKey = (candidate["sourceApp"] as? String).map { digest([$0]) }
      if inbox.items.contains(where: { item in
        (item.fingerprint == fingerprint && instant - item.timestamp < 20) ||
        (referenceKey != nil && referenceKey == item.reference && instant - item.timestamp < 24 * 60 * 60) ||
        (paymentKey != nil && paymentKey == item.paymentKey &&
          Self.compatibleCurrency(currency, item.currency) &&
          (sourceKey == nil || item.sourceKey == nil || sourceKey == item.sourceKey) &&
          instant - item.timestamp < 10 * 60)
      }) { return .duplicate }
      guard inbox.items.filter({ $0.candidate != nil }).count < 24 else { return .full }
      let data = try JSONSerialization.data(withJSONObject: normalized)
      inbox.items.append(Record(id: UUID().uuidString, timestamp: instant, fingerprint: fingerprint,
        reference: referenceKey, paymentKey: paymentKey, currency: currency, sourceKey: sourceKey, candidate: data))
      while inbox.items.count > 60 {
        guard let index = inbox.items.firstIndex(where: { $0.candidate == nil }) else { break }
        inbox.items.remove(at: index)
      }
      try write(inbox)
      return .queued
    }
  }

  private static func compatibleCurrency(_ lhs: String?, _ rhs: String?) -> Bool {
    guard let lhs, let rhs else { return false }
    let dollarCodes = ["USD", "CAD", "AUD"]
    return lhs == rhs || (lhs == "$" && dollarCodes.contains(rhs)) || (rhs == "$" && dollarCodes.contains(lhs))
  }

  private func digest(_ fields: [String]) -> String {
    let data = (try? JSONEncoder().encode(fields)) ?? Data()
    return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }
}
