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
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'Speech'
  s.source_files = '**/*.swift'
end
