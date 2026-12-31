import Foundation
import Testing

@testable import WhenBoatKit

// No Info.plist carries an App Transport Security exception. A build setting
// reaches the built Info.plist as a string, and ATS doesn't read the string
// `NO` as false: measured on macOS 27.2, `<false/>` blocks plain http to
// `localhost` and a `.local` host while `<string>NO</string>`,
// `<string>YES</string>`, `<true/>` and no key at all let it through. So
// `NSAllowsLocalNetworking` as a per-configuration setting does nothing.
// And an alert's `.timeSensitive` level needs its app's entitlement
// (each App ID's capabilities are in docs/platforms/apple.md).

@Suite("Project configuration")
struct ProjectConfigTests {
    static let plists = [
        "WhenBoat/Resources/Info.plist", "WhenBoatDirect/Info.plist", "WhenBoatWatch/Info.plist", "Woodstock/Resources/Info.plist",
    ]

    /// No App Transport Security exception anywhere: not as a build setting,
    /// not in the project spec, not in an Info.plist (where a value of the
    /// wrong type would pass a check of the key alone).
    @Test func noTransportSecurityException() throws {
        let config = try HereSourceChecks.read("Config/Base.xcconfig").split(separator: "\n").map(String.init)
            .filter { !$0.hasPrefix("//") }
        #expect(config.filter { $0.contains("LOCAL_NETWORKING") }.isEmpty)
        // Release talks https to the public API; only Debug names a plain-http host.
        #expect(config.contains("WB_API_BASE = https:/$()/api.whenboat.com"))
        #expect(config.filter { $0.contains("http:/") } == ["WB_API_BASE[config=Debug] = http:/$()/localhost:8787"])

        let spec = try HereSourceChecks.read("project.yml")
        for word in ["NSAppTransportSecurity", "NSAllows", "NSExceptionDomains"] { #expect(!spec.contains(word), "\(word)") }

        for path in Self.plists {
            let data = try Data(contentsOf: HereSourceChecks.apple.appendingPathComponent(path))
            let plist = try #require(try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
            #expect(plist["NSAppTransportSecurity"] == nil, "\(path)")
            // And nothing ATS reads anywhere else in it, of any type.
            let text = try #require(String(data: data, encoding: .utf8))
            #expect(!text.contains("NSAllows") && !text.contains("NSException"), "\(path)")
        }
    }

    /// Every app that sends a time-sensitive alert has the entitlement. Without it the system delivers an ordinary one.
    @Test func timeSensitiveAlertsHaveTheirEntitlement() throws {
        for path in [
            "WhenBoat/Resources/WhenBoat-iOS.entitlements", "WhenBoatWatch/WhenBoatWatch.entitlements",
            "Woodstock/Resources/Woodstock.entitlements",
        ] {
            let data = try Data(contentsOf: HereSourceChecks.apple.appendingPathComponent(path))
            let plist = try #require(try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
            #expect(plist["com.apple.developer.usernotifications.time-sensitive"] as? Bool == true, "\(path)")
        }
    }
}
