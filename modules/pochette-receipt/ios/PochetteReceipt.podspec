Pod::Spec.new do |s|
  s.name = 'PochetteReceipt'
  s.version = '1.0.0'
  s.summary = 'On-device receipt text recognition for Pochette'
  s.license = { :type => 'Proprietary' }
  s.author = 'Pochette'
  s.homepage = 'https://github.com/ghady7/money-expenses-tracker'
  s.source = { :git => 'https://github.com/ghady7/money-expenses-tracker.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.0'
  s.static_framework = true
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.dependency 'ExpoModulesCore'
  s.dependency 'GoogleMLKit/TextRecognition', '8.0.0'
  s.source_files = '**/*.swift'
end
