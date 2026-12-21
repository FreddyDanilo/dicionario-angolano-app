import ExpoModulesCore
import Foundation
import ObjectiveC.runtime

/**
 * Lightweight iOS bridge that forwards the App Tracking Transparency (ATT) consent state to
 * Meta Audience Network's `+[FBAdSettings setAdvertiserTrackingEnabled:]`.
 *
 * Uses Objective-C runtime lookup so it compiles cleanly under both static and dynamic CocoaPods
 * linkage without importing `FBAudienceNetwork` headers directly.
 */
public final class MetaAudienceNetworkBridgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MetaAudienceNetworkBridge")

    Function("setAdvertiserTrackingEnabled") { (enabled: Bool) -> Bool in
      guard let fbAdSettingsClass: AnyClass = NSClassFromString("FBAdSettings") else {
        return false
      }
      let selector = NSSelectorFromString("setAdvertiserTrackingEnabled:")
      guard let method = class_getClassMethod(fbAdSettingsClass, selector) else {
        return false
      }
      typealias SetterFunc = @convention(c) (AnyClass, Selector, ObjCBool) -> Void
      let impl = unsafeBitCast(method_getImplementation(method), to: SetterFunc.self)
      impl(fbAdSettingsClass, selector, ObjCBool(enabled))
      return true
    }
  }
}
