import Foundation
import Testing

@testable import WhenBoatKit

// Review 2026-12-06 b (release blockers, item 7): App Transport Security's
// `NSAllowsLocalNetworking` was `true` in every configuration of WhenBoat,
// the watch app and Woodstock. The first fix made it a build setting
// (`YES` for Debug, `NO` otherwise), which reaches the built Info.plist as a
// string, and ATS doesn't read the string `NO` as false: measured on macOS
// 27.2, `<false/>` blocks plain http to `localhost` and a `.local` host while
// `<string>NO</string>`, `<string>YES</string>`, `<true/>` and no key at all
// let it through (third review 2026-12-06). So the key did nothing in either
// configuration. It is gone: no Info.plist carries an ATS exception.

@Suite("Project configuration")
struct ProjectConfigTests {
    static let plists = ["WhenBoat/Resources/Info.plist", "WhenBoatWatch/Info.plist", "Woodstock/Resources/Info.plist"]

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
}
