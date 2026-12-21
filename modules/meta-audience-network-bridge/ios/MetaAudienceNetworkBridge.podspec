require 'json'

Pod::Spec.new do |s|
  s.name           = 'MetaAudienceNetworkBridge'
  s.version        = '1.0.0'
  s.summary        = 'iOS ATT bridge for Meta Audience Network (FBAdSettings.setAdvertiserTrackingEnabled)'
  s.description    = 'Propagates the iOS App Tracking Transparency result to Meta Audience Network via Objective-C runtime lookup without hard-linking FBAudienceNetwork headers.'
  s.author         = 'DudoPost'
  s.homepage       = 'https://dudopost.app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
