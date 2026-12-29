public import ExpoModulesCore
import Foundation
import UserNotifications

public class PochetteCaptureAutomationModule: Module {
  static let received = Notification.Name("PochetteCaptureAutomationReceived")
  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("PochetteCaptureAutomation")
    Events("onCaptureChange")
    AsyncFunction("isEnabled") { (owner: String) in try PochetteCaptureQueue.shared.enabled(for: owner) }
    AsyncFunction("configure") { (owner: String, enabled: Bool) in
      try PochetteCaptureQueue.shared.configure(owner: owner, enabled: enabled)
      if !enabled { Self.clearAlert() }
    }
    AsyncFunction("clear") {
      try PochetteCaptureQueue.shared.clear()
      Self.clearAlert()
    }
    AsyncFunction("discard") { (owner: String) in
      try PochetteCaptureQueue.shared.discard(owner: owner)
      Self.clearAlert()
    }
    AsyncFunction("pendingCaptures") { (owner: String) in try PochetteCaptureQueue.shared.pending(owner: owner) }
    AsyncFunction("acknowledgeCapture") { (owner: String, id: String) in
      try PochetteCaptureQueue.shared.acknowledge(owner: owner, id: id)
    }
    OnStartObserving {
      self.observer = NotificationCenter.default.addObserver(
        forName: Self.received, object: nil, queue: .main
      ) { [weak self] _ in self?.sendEvent("onCaptureChange", [:]) }
    }
    OnStopObserving { self.removeObserver() }
    OnDestroy { self.removeObserver() }
  }

  private func removeObserver() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
  }

  private static func clearAlert() {
    let id = CapturePochettePaymentNotification.reviewNotification
    UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
  }
}
