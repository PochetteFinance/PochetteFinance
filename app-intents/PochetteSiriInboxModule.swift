public import ExpoModulesCore
import Foundation

// Only the latest invocation is retained, in the app process and for two minutes.
final class PochetteSiriInbox: @unchecked Sendable {
  static let shared = PochetteSiriInbox()
  static let maxReceiptTextLength = 16_384
  static let changed = Notification.Name("PochetteSiriInboxChanged")
  private let lock = NSLock()
  private var pending: (token: String, timestamp: TimeInterval, action: String, inputs: [String: String])?

  func enqueue(_ action: String, inputs: [String: String] = [:]) {
    lock.lock()
    pending = (UUID().uuidString, Date().timeIntervalSince1970, action,
      inputs.filter { key, value in
        !value.isEmpty && value.utf16.count <= (action == "capture-receipt" && key == "receipt" ? Self.maxReceiptTextLength : 120)
      })
    lock.unlock()
    NotificationCenter.default.post(name: Self.changed, object: nil)
  }

  func pendingToken() -> String? {
    lock.lock()
    defer { lock.unlock() }
    expire()
    return pending?.token
  }

  func isCapture(_ token: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    expire()
    return pending?.token == token && pending?.action == "capture-receipt"
  }

  func take(_ token: String) -> [String: Any]? {
    lock.lock()
    defer { lock.unlock() }
    expire()
    guard let request = pending, request.token == token else { return nil }
    pending = nil
    return ["action": request.action, "timestamp": request.timestamp * 1000, "inputs": request.inputs]
  }

  private func expire() {
    if let value = pending, abs(Date().timeIntervalSince1970 - value.timestamp) > 120 {
      pending = nil
    }
  }
}

public class PochetteSiriInboxModule: Module {
  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("PochetteSiriInbox")
    Events("onRequest")
    Function("pendingToken") { PochetteSiriInbox.shared.pendingToken() }
    Function("isCapture") { (token: String) in PochetteSiriInbox.shared.isCapture(token) }
    Function("takeRequest") { (token: String) in PochetteSiriInbox.shared.take(token) }
    OnCreate {
      DispatchQueue.main.async { PochetteAppShortcuts.updateAppShortcutParameters() }
    }
    OnStartObserving {
      self.observer = NotificationCenter.default.addObserver(
        forName: PochetteSiriInbox.changed, object: nil, queue: .main
      ) { [weak self] _ in self?.sendEvent("onRequest", [:]) }
    }
    OnStopObserving { self.removeObserver() }
    OnDestroy { self.removeObserver() }
  }

  private func removeObserver() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
  }
}
