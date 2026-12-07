import Foundation
import Testing

@testable import WhenBoatKit

// Review 2026-12-06 b (release blockers, item 7): App Transport Security's
// `NSAllowsLocalNetworking` was `true` in every configuration of WhenBoat,
// the watch app and Woodstock. It is there for Debug builds, which talk to
// the local Worker on http://localhost:8787; a Release build has no use for
// plain http to the local network.

@Suite("Project configuration")
struct ProjectConfigTests {
    static let plists = ["WhenBoat/Resources/Info.plist", "WhenBoatWatch/Info.plist", "Woodstock/Resources/Info.plist"]

    /// Local networking is a build setting: off, and on for Debug only.
    @Test func localNetworkingIsDebugOnly() throws {
        let config = try HereSourceChecks.read("Config/Base.xcconfig").split(separator: "\n").map(String.init)
            .filter { !$0.hasPrefix("//") }
        let settings = config.filter { $0.hasPrefix("WB_ALLOW_LOCAL_NETWORKING") }
        #expect(settings == ["WB_ALLOW_LOCAL_NETWORKING = NO", "WB_ALLOW_LOCAL_NETWORKING[config=Debug] = YES"])
        // Release talks https to the public API; only Debug names a plain-http host.
        #expect(config.contains("WB_API_BASE = https:/$()/api.whenboat.com"))
        #expect(config.filter { $0.contains("http:/") } == ["WB_API_BASE[config=Debug] = http:/$()/localhost:8787"])

        let spec = try HereSourceChecks.read("project.yml")
        let lines = spec.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { $0.hasPrefix("NSAllows") }
        #expect(lines == Array(repeating: "NSAllowsLocalNetworking: $(WB_ALLOW_LOCAL_NETWORKING)", count: Self.plists.count))

        for path in Self.plists {
            let data = try Data(contentsOf: HereSourceChecks.apple.appendingPathComponent(path))
            let plist = try #require(try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
            let ats = try #require(plist["NSAppTransportSecurity"] as? [String: Any], "\(path)")
            #expect(ats.count == 1, "\(path): no other exception, in any configuration")
            #expect(ats["NSAllowsLocalNetworking"] as? String == "$(WB_ALLOW_LOCAL_NETWORKING)", "\(path)")
        }
    }
}
