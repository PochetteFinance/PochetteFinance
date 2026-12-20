import AVFoundation
import ExpoModulesCore
import Speech
import UIKit

private func installedVoices() -> [AVSpeechSynthesisVoice] {
  // Only use Apple's voices available on the device, never third-party providers.
  AVSpeechSynthesisVoice.speechVoices().filter {
    $0.language.hasPrefix("en-") && $0.identifier.hasPrefix("com.apple.")
  }.sorted {
    if $0.quality != $1.quality { return $0.quality.rawValue > $1.quality.rawValue }
    if $0.language != $1.language {
      if $0.language == "en-US" { return true }
      if $1.language == "en-US" { return false }
      return $0.language < $1.language
    }
    return $0.name < $1.name
  }
}

private final class VoiceOutput: NSObject, AVSpeechSynthesizerDelegate {
  private lazy var synthesizer: AVSpeechSynthesizer = {
    let result = AVSpeechSynthesizer()
    result.delegate = self
    return result
  }()
  private var current: AVSpeechUtterance?
  private var pending: Promise?

  override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self, selector: #selector(interrupted(_:)),
      name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance()
    )
  }

  @objc private func interrupted(_ notification: Notification) {
    if let value = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
       value == AVAudioSession.InterruptionType.began.rawValue {
      DispatchQueue.main.async { [weak self] in self?.stop() }
    }
  }

  @MainActor func speak(text: String, voice: AVSpeechSynthesisVoice?, speed: Float, promise: Promise) {
    stop()
    guard UIApplication.shared.applicationState == .active, let voice else {
      promise.resolve(false)
      return
    }
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
      try session.setActive(true)
    } catch {
      promise.resolve(false)
      return
    }
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = voice
    utterance.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate,
      AVSpeechUtteranceDefaultSpeechRate * speed))
    pending = promise
    current = utterance
    synthesizer.speak(utterance)
  }

  func stop() {
    guard let utterance = current else { return }
    synthesizer.stopSpeaking(at: .immediate)
    finish(utterance, success: false)
  }

  private func finish(_ utterance: AVSpeechUtterance, success: Bool) {
    guard current === utterance else { return }
    current = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    pending?.resolve(success)
    pending = nil
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    DispatchQueue.main.async { self.finish(utterance, success: true) }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    DispatchQueue.main.async { self.finish(utterance, success: false) }
  }
}

public final class PochetteVoiceModule: Module {
  private let output = VoiceOutput()
  private let kitten = PochetteKittenEngine()

  public func definition() -> ModuleDefinition {
    Name("PochetteVoice")

    AsyncFunction("recognitionLocale") { () -> String? in
      for identifier in ["en-US", "en-GB", "en-AU", "en-CA", "en-IN"] {
        if let recognizer = SFSpeechRecognizer(locale: Locale(identifier: identifier)),
           recognizer.supportsOnDeviceRecognition, recognizer.isAvailable {
          return identifier
        }
      }
      return nil
    }

    AsyncFunction("voices") { () -> [[String: String]] in
      var list = installedVoices().map { ["id": $0.identifier, "name": "\($0.name) · \($0.language)"] }
      if PochetteKittenEngine.isAvailable {
        list.insert(["id": pochetteKittenVoiceId, "name": pochetteKittenVoiceName], at: 0)
      }
      return list
    }

    AsyncFunction("speak") { (text: String, id: String?, speed: Double, promise: Promise) in
      let useKitten = (id == nil || id == pochetteKittenVoiceId) && PochetteKittenEngine.isAvailable
      let fallbackVoice = installedVoices().first { id == nil || id == pochetteKittenVoiceId || $0.identifier == id }
      DispatchQueue.main.async { [output = self.output, kitten = self.kitten] in
        if useKitten {
          output.stop()
          kitten.speak(text: text, speed: Float(speed), promise: promise) {
            output.speak(text: text, voice: fallbackVoice, speed: Float(speed), promise: promise)
          }
        } else {
          kitten.stop()
          output.speak(text: text, voice: fallbackVoice, speed: Float(speed), promise: promise)
        }
      }
    }

    AsyncFunction("stop") {
      DispatchQueue.main.async { [output = self.output, kitten = self.kitten] in
        kitten.stop()
        output.stop()
      }
    }
    OnAppEntersBackground {
      DispatchQueue.main.async { [output = self.output, kitten = self.kitten] in
        kitten.stop()
        output.stop()
      }
    }
    OnDestroy {
      DispatchQueue.main.async { [output = self.output, kitten = self.kitten] in
        kitten.stop()
        output.stop()
      }
    }
  }
}
