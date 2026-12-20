import AVFoundation
import ExpoModulesCore
import Foundation
import UIKit

#if canImport(SherpaOnnxC)
import SherpaOnnxC
#endif

let pochetteKittenVoiceId = "pochette-kitten-expr-voice-4-f"
let pochetteKittenVoiceName = "Pochette · American Female (Built-in)"
// Speaker ID 5 corresponds to expr-voice-4-f (American Female) in kitten-nano-en-v0_1-fp16.
private let pochetteKittenSpeakerId: Int32 = 5

final class PochetteKittenEngine: NSObject, AVAudioPlayerDelegate {
  private let worker = DispatchQueue(label: "com.pochette.voice.kitten", qos: .userInitiated)
  private var player: AVAudioPlayer?
  private var pending: Promise?
  private var generation: UInt64 = 0
  private var activeGeneration: UInt64 = 0

  #if canImport(SherpaOnnxC)
  private var ttsPtr: OpaquePointer?
  private var loadAttempted = false
  #endif

  override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self, selector: #selector(interrupted(_:)),
      name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance()
    )
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    #if canImport(SherpaOnnxC)
    if let ptr = ttsPtr {
      SherpaOnnxDestroyOfflineTts(ptr)
      ttsPtr = nil
    }
    #endif
  }

  @objc private func interrupted(_ notification: Notification) {
    if let value = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
       value == AVAudioSession.InterruptionType.began.rawValue {
      DispatchQueue.main.async { [weak self] in self?.stop() }
    }
  }

  private static func assetURL(name: String, ext: String) -> URL? {
    if let bundleURL = Bundle.main.url(forResource: "PochetteKittenVoice", withExtension: "bundle"),
       let resourceBundle = Bundle(url: bundleURL),
       let url = resourceBundle.url(forResource: name, withExtension: ext) {
      return url
    }
    return Bundle.main.url(forResource: name, withExtension: ext)
  }

  static var isAvailable: Bool {
    #if canImport(SherpaOnnxC)
    return assetURL(name: "model.fp16", ext: "onnx") != nil &&
      assetURL(name: "voices", ext: "bin") != nil &&
      assetURL(name: "tokens", ext: "txt") != nil &&
      assetURL(name: "lexicon-en-us", ext: "txt") != nil
    #else
    return false
    #endif
  }

  #if canImport(SherpaOnnxC)
  private func ensureEngine() -> OpaquePointer? {
    if let existing = ttsPtr { return existing }
    if loadAttempted { return nil }
    loadAttempted = true

    guard let modelURL = Self.assetURL(name: "model.fp16", ext: "onnx"),
          let voicesURL = Self.assetURL(name: "voices", ext: "bin"),
          let tokensURL = Self.assetURL(name: "tokens", ext: "txt"),
          let lexiconURL = Self.assetURL(name: "lexicon-en-us", ext: "txt") else {
      return nil
    }

    let created = modelURL.path.withCString { modelC in
      voicesURL.path.withCString { voicesC in
        tokensURL.path.withCString { tokensC in
          lexiconURL.path.withCString { lexiconC in
            "cpu".withCString { providerC in
              "".withCString { emptyC in
                var config = SherpaOnnxOfflineTtsConfig()
                config.model.kitten.model = modelC
                config.model.kitten.voices = voicesC
                config.model.kitten.tokens = tokensC
                config.model.kitten.data_dir = emptyC
                config.model.kitten.length_scale = 1.0
                config.model.kitten.lexicon = lexiconC
                config.model.num_threads = 2
                config.model.debug = 0
                config.model.provider = providerC
                config.rule_fsts = emptyC
                config.max_num_sentences = 2
                config.rule_fars = emptyC
                config.silence_scale = 0.2
                return SherpaOnnxCreateOfflineTts(&config)
              }
            }
          }
        }
      }
    }

    ttsPtr = created
    return created
  }
  #endif

  private static func makeWavData(samples: UnsafePointer<Float>, count: Int, sampleRate: Int32) -> Data {
    let dataSize = count * 2
    let chunkSize = 36 + dataSize
    var data = Data(capacity: 44 + dataSize)

    func appendUInt32LE(_ value: UInt32) {
      var le = value.littleEndian
      withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
    }
    func appendUInt16LE(_ value: UInt16) {
      var le = value.littleEndian
      withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
    }

    data.append(contentsOf: Array("RIFF".utf8))
    appendUInt32LE(UInt32(chunkSize))
    data.append(contentsOf: Array("WAVE".utf8))
    data.append(contentsOf: Array("fmt ".utf8))
    appendUInt32LE(16) // PCM subchunk size
    appendUInt16LE(1)  // Audio format: PCM
    appendUInt16LE(1)  // Channels: mono
    appendUInt32LE(UInt32(sampleRate))
    appendUInt32LE(UInt32(sampleRate * 2)) // Byte rate
    appendUInt16LE(2)  // Block align
    appendUInt16LE(16) // Bits per sample
    data.append(contentsOf: Array("data".utf8))
    appendUInt32LE(UInt32(dataSize))

    for i in 0..<count {
      let clamped = max(-1.0, min(1.0, samples[i]))
      var pcm = Int16(clamped * Float(Int16.max)).littleEndian
      withUnsafeBytes(of: &pcm) { data.append(contentsOf: $0) }
    }

    return data
  }

  @MainActor func speak(text: String, speed: Float, promise: Promise, onUnavailable: @escaping () -> Void) {
    stop()
    guard UIApplication.shared.applicationState == .active, Self.isAvailable else {
      onUnavailable()
      return
    }

    generation &+= 1
    let token = generation
    activeGeneration = token
    pending = promise

    let clampedSpeed = max(0.5, min(2.0, speed))

    worker.async { [weak self] in
      guard let self = self else { return }

      #if canImport(SherpaOnnxC)
      guard let engine = self.ensureEngine() else {
        DispatchQueue.main.async {
          guard self.activeGeneration == token else { return }
          self.pending = nil
          onUnavailable()
        }
        return
      }

      let generated: UnsafePointer<SherpaOnnxGeneratedAudio>? = text.withCString { textC in
        SherpaOnnxOfflineTtsGenerate(engine, textC, pochetteKittenSpeakerId, clampedSpeed)
      }

      guard let audio = generated else {
        DispatchQueue.main.async {
          guard self.activeGeneration == token else { return }
          self.pending = nil
          onUnavailable()
        }
        return
      }

      defer { SherpaOnnxDestroyOfflineTtsGeneratedAudio(audio) }

      let count = Int(audio.pointee.n)
      let sampleRate = audio.pointee.sample_rate
      guard count > 0, sampleRate > 0, let samples = audio.pointee.samples else {
        DispatchQueue.main.async {
          guard self.activeGeneration == token else { return }
          self.pending = nil
          onUnavailable()
        }
        return
      }

      let wavData = Self.makeWavData(samples: samples, count: count, sampleRate: sampleRate)

      DispatchQueue.main.async {
        guard self.activeGeneration == token,
              UIApplication.shared.applicationState == .active else {
          if self.activeGeneration == token {
            self.finish(success: false)
          }
          return
        }

        let session = AVAudioSession.sharedInstance()
        do {
          try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
          try session.setActive(true)
          let player = try AVAudioPlayer(data: wavData)
          player.delegate = self
          player.prepareToPlay()
          self.player = player
          if !player.play() {
            self.finish(success: false)
          }
        } catch {
          self.pending = nil
          onUnavailable()
        }
      }
      #else
      DispatchQueue.main.async {
        guard self.activeGeneration == token else { return }
        self.pending = nil
        onUnavailable()
      }
      #endif
    }
  }

  func stop() {
    generation &+= 1
    let hadPending = pending != nil
    if let player = player {
      player.stop()
      self.player = nil
    }
    if hadPending || activeGeneration != 0 {
      finish(success: false)
    }
  }

  private func finish(success: Bool) {
    activeGeneration = 0
    player = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    let p = pending
    pending = nil
    p?.resolve(success)
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self, self.player === player else { return }
      self.finish(success: flag)
    }
  }

  func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self, self.player === player else { return }
      self.finish(success: false)
    }
  }
}
