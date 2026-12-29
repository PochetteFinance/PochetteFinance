Pod::Spec.new do |s|
  s.name = 'PochetteVoice'
  s.version = '1.0.0'
  s.summary = 'On-device voice support for Pochette'
  s.license = { :type => 'Proprietary' }
  s.author = 'Pochette'
  s.homepage = 'https://github.com/ghady7/money-expenses-tracker'
  s.source = { :git => 'https://github.com/ghady7/money-expenses-tracker.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.0'
  s.static_framework = true
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'OTHER_LDFLAGS' => '$(inherited) -lc++',
  }
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'Speech', 'CoreFoundation', 'Foundation', 'CoreML', 'Network'
  s.libraries = 'c++'
  s.source_files = '**/*.swift'

  s.prepare_command = <<-'CMD'
    set -euo pipefail
    VENDOR_DIR=".vendor"
    ASSETS_DIR="${VENDOR_DIR}/KittenAssets"
    mkdir -p "${ASSETS_DIR}"

    SHERPA_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/xcframework/sherpa-onnx-v2.0.4-ios-static.xcframework.zip"
    ORT_URL="https://github.com/csukuangfj/onnxruntime-libs/releases/download/v1.32.0/onnxruntime-ios-static-xcframework-1.32.0.xcframework.zip"
    KITTEN_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_1-fp16.tar.bz2"
    LEXICON_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/lexicon-en-us.txt"

    # 1. sherpa-onnx static XCFramework (inner framework is named SherpaOnnxC.framework)
    if [ ! -d "${VENDOR_DIR}/SherpaOnnxC.xcframework" ]; then
      rm -rf "${VENDOR_DIR}/sherpa-tmp" "${VENDOR_DIR}/sherpa-onnx.xcframework"
      mkdir -p "${VENDOR_DIR}/sherpa-tmp"
      curl -fSL "${SHERPA_URL}" -o "${VENDOR_DIR}/sherpa.zip"
      unzip -q "${VENDOR_DIR}/sherpa.zip" -d "${VENDOR_DIR}/sherpa-tmp"
      FOUND_SHERPA="$(find "${VENDOR_DIR}/sherpa-tmp" -maxdepth 3 -name 'sherpa-onnx.xcframework' -type d | head -n 1)"
      if [ -z "${FOUND_SHERPA}" ]; then
        FOUND_SHERPA="$(find "${VENDOR_DIR}/sherpa-tmp" -maxdepth 3 -name '*.xcframework' -type d | head -n 1)"
      fi
      mv "${FOUND_SHERPA}" "${VENDOR_DIR}/SherpaOnnxC.xcframework"
      rm -rf "${VENDOR_DIR}/sherpa-tmp" "${VENDOR_DIR}/sherpa.zip"
    fi

    # 2. onnxruntime static XCFramework
    if [ ! -d "${VENDOR_DIR}/onnxruntime.xcframework" ]; then
      rm -rf "${VENDOR_DIR}/ort-tmp"
      mkdir -p "${VENDOR_DIR}/ort-tmp"
      curl -fSL "${ORT_URL}" -o "${VENDOR_DIR}/ort.zip"
      unzip -q "${VENDOR_DIR}/ort.zip" -d "${VENDOR_DIR}/ort-tmp"
      FOUND_ORT="$(find "${VENDOR_DIR}/ort-tmp" -maxdepth 3 -name 'onnxruntime.xcframework' -type d | head -n 1)"
      if [ -z "${FOUND_ORT}" ]; then
        FOUND_ORT="$(find "${VENDOR_DIR}/ort-tmp" -maxdepth 3 -name '*.xcframework' -type d | head -n 1)"
      fi
      mv "${FOUND_ORT}" "${VENDOR_DIR}/onnxruntime.xcframework"
      rm -rf "${VENDOR_DIR}/ort-tmp" "${VENDOR_DIR}/ort.zip"
    fi

    # 3. KittenTTS nano en v0.1 fp16 model files (without unused espeak-ng-data)
    if [ ! -f "${ASSETS_DIR}/model.fp16.onnx" ] || [ ! -f "${ASSETS_DIR}/voices.bin" ] || [ ! -f "${ASSETS_DIR}/tokens.txt" ]; then
      rm -rf "${VENDOR_DIR}/kitten-tmp"
      mkdir -p "${VENDOR_DIR}/kitten-tmp"
      curl -fSL "${KITTEN_URL}" -o "${VENDOR_DIR}/kitten.tar.bz2"
      tar -xjf "${VENDOR_DIR}/kitten.tar.bz2" -C "${VENDOR_DIR}/kitten-tmp"
      MODEL_FILE="$(find "${VENDOR_DIR}/kitten-tmp" -name 'model.fp16.onnx' -type f | head -n 1)"
      VOICES_FILE="$(find "${VENDOR_DIR}/kitten-tmp" -name 'voices.bin' -type f | head -n 1)"
      TOKENS_FILE="$(find "${VENDOR_DIR}/kitten-tmp" -name 'tokens.txt' -type f | head -n 1)"
      cp "${MODEL_FILE}" "${ASSETS_DIR}/model.fp16.onnx"
      cp "${VOICES_FILE}" "${ASSETS_DIR}/voices.bin"
      cp "${TOKENS_FILE}" "${ASSETS_DIR}/tokens.txt"
      rm -rf "${VENDOR_DIR}/kitten-tmp" "${VENDOR_DIR}/kitten.tar.bz2"
    fi

    # 4. US English lexicon for sherpa-onnx v2.0+ (replaces deprecated espeak-ng-data)
    if [ ! -f "${ASSETS_DIR}/lexicon-en-us.txt" ]; then
      curl -fSL "${LEXICON_URL}" -o "${ASSETS_DIR}/lexicon-en-us.txt"
    fi
  CMD

  s.vendored_frameworks = '.vendor/SherpaOnnxC.xcframework', '.vendor/onnxruntime.xcframework'
  s.resource_bundles = {
    'PochetteKittenVoice' => ['.vendor/KittenAssets/*'],
  }
end
