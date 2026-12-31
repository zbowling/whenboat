import Foundation
import Testing

@testable import WhenBoatKit

/// The App Shortcuts and Spotlight rules (docs/domain/siri.md), read from the
/// app sources: Apple's ten-shortcut limit, every phrase naming the app, one
/// parameter per phrase, Woodstock's own two phrases, terminals the only thing
/// in Spotlight, and every spoken word from the engine.
@Suite("App Shortcuts")
struct AppShortcutsTests {
    typealias Source = HereSourceChecks

    struct Provider {
        var file: String
        var shortcuts: Int
        var phrases: [String]
    }

    /// Each `AppShortcutsProvider` in the app sources, with its shortcuts and phrase literals.
    static func providers() throws -> [String: Provider] {
        var found: [String: Provider] = [:]
        for dir in ["WhenBoat", "Shared", "Woodstock"] {
            for f in Source.swiftFiles(under: dir) {
                let text = Source.code(try Source.read(f))
                guard let r = text.range(of: #"struct (\w+): AppShortcutsProvider"#, options: .regularExpression) else { continue }
                let name = String(text[r].dropFirst("struct ".count).prefix { $0 != ":" })
                let body = String(text[r.upperBound...])
                let shortcuts = body.components(separatedBy: "AppShortcut(").count - 1
                let phrases = body.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }
                    .filter { $0.hasPrefix("\"") && $0.hasSuffix("\",") }.map { String($0.dropFirst().dropLast(2)) }
                found[name] = Provider(file: f, shortcuts: shortcuts, phrases: phrases)
            }
        }
        return found
    }

    @Test func eachAppHasItsOwnProviderWithinAppleLimits() throws {
        let p = try Self.providers()
        #expect(Set(p.keys) == ["WhenBoatShortcuts", "WoodstockShortcuts"])
        let whenBoat = try #require(p["WhenBoatShortcuts"])
        let woodstock = try #require(p["WoodstockShortcuts"])
        #expect(whenBoat.file.hasPrefix("WhenBoat/Intents/") && woodstock.file.hasPrefix("Woodstock/Intents/"))
        // Apple: at most ten App Shortcuts per app. WhenBoat five, Woodstock two.
        #expect(whenBoat.shortcuts == 5 && woodstock.shortcuts == 2)
        for provider in [whenBoat, woodstock] {
            #expect(provider.shortcuts <= 10)
            #expect(provider.phrases.count >= provider.shortcuts * 2)
            for phrase in provider.phrases {
                // Every phrase names the app (App Review 2.5.11; Siri matches on it).
                #expect(phrase.contains(#"\(.applicationName)"#), "\(phrase)")
                // One optional parameter per phrase (HIG, App Shortcuts).
                #expect(phrase.components(separatedBy: #"\(\.$"#).count - 1 <= 1, "\(phrase)")
            }
        }
        #expect(whenBoat.phrases.contains(#"Next ferry from \(\.$from) in \(.applicationName)"#))
        #expect(whenBoat.phrases.contains(#"Cancel my boat alert in \(.applicationName)"#))
        // Woodstock's phrases say shuttle; its answers keep the engine's `ferry` (woodstock.md, pending).
        #expect(woodstock.phrases.contains(#"When's the next shuttle in \(.applicationName)?"#))
        #expect(woodstock.phrases.contains(#"Remind me for the next shuttle in \(.applicationName)"#))
        // The remind phrase has no direction: the intent asks which way (never the way last shown).
        let remind = Source.code(try Source.read(woodstock.file))
        #expect(remind.contains("let whichWay = Voice.sentences(ctx.lang).whichWay"))
        #expect(remind.contains("$direction.requestDisambiguation(among: ways, dialog: IntentDialog(VoiceDialog.said(whichWay)))"))
        // Cancel asks before it removes anything (Apple: confirm destructive actions).
        let cancel = Source.code(try Source.read("WhenBoat/Intents/WhenToLeaveIntent.swift"))
        #expect(cancel.contains("requestConfirmation(actionName: .turnOff, dialog: IntentDialog(VoiceDialog.said(ask)))"))
        for phrase in woodstock.phrases { #expect(phrase.contains("shuttle") && !phrase.contains("ferry"), "\(phrase)") }
    }

    /// Woodstock gets its two intents and nothing else of WhenBoat's: no
    /// controls, Spotlight or WhenBoat intents, and one entity of its own (the
    /// remind intent's two ways), never indexed.
    @Test func woodstockCompilesOnlyItsOwnIntents() throws {
        let project = try Source.read("project.yml")
        let woodstock = try #require(project.range(of: "\n  Woodstock:\n"))
        let widgets = try #require(project.range(of: "\n  WoodstockWidgets:\n"))
        let sources = String(project[woodstock.upperBound..<widgets.lowerBound])
        #expect(sources.contains("- path: Shared/App/IntentSupport.swift"))
        for file in ["SharedIntents.swift", "WhenBoat/Intents", "LiveTripIntents.swift", "RemindControl.swift"] {
            #expect(!sources.contains(file), "\(file)")
        }
        var entities: [String] = []
        for f in Source.swiftFiles(under: "Woodstock") + ["Shared/App/IntentSupport.swift"] {
            let text = Source.code(try Source.read(f))
            for word in ["ControlWidget", "IndexedEntity", "CSSearchableIndex", "WhenToLeaveIntent", "NextFerriesIntent", "TerminalEntity"]
            {
                #expect(!text.contains(word), "\(f): \(word)")
            }
            for line in text.split(separator: "\n") where line.contains(": AppEntity") { entities.append(String(line)) }
        }
        #expect(entities == ["struct ShuttleDirectionEntity: AppEntity {"])
        // Its intents never read the trip memory either (`TripFileTests` covers WhenBoat's).
        for f in Source.swiftFiles(under: "Woodstock/Intents") + ["Shared/App/IntentSupport.swift"] {
            let text = Source.code(try Source.read(f))
            #expect(!text.contains("TripFiles.device") && !text.contains("TripDevice"), "\(f)")
        }
    }

    /// Spotlight holds terminals only: no sailing, time, trip, reminder or
    /// history is indexed or donated, by WhenBoat or Woodstock.
    @Test func spotlightIndexesTerminalsOnly() throws {
        var indexed: [String] = []
        for dir in ["WhenBoat", "Shared", "Woodstock", "WhenBoatWidgets", "WoodstockWidgets"] {
            for f in Source.swiftFiles(under: dir) {
                let text = Source.code(try Source.read(f))
                for word in ["CSSearchableItem(", "NSUserActivity", "isEligibleForSearch", "IntentDonationManager", ".donate("] {
                    #expect(!text.contains(word), "\(f): \(word)")
                }
                if text.contains("IndexedEntity") || text.contains("indexAppEntities") { indexed.append(f) }
            }
        }
        #expect(indexed == ["WhenBoat/Intents/Entities.swift"])
        let entities = Source.code(try Source.read("WhenBoat/Intents/Entities.swift"))
        #expect(entities.contains("struct TerminalEntity: AppEntity, IndexedEntity"))
        #expect(entities.contains("indexAppEntities(terminals.map(TerminalEntity.init))"))
        #expect(entities.components(separatedBy: "IndexedEntity").count - 1 == 1, "one indexed type")
        let sailing = Source.code(try Source.read("Shared/App/SharedIntents.swift"))
        #expect(sailing.contains("struct SailingEntity: AppEntity {"), "sailings are never indexed")
    }

    /// Siri's words come from the engine: no intent builds a route, a dialog
    /// or a failure sentence itself.
    @Test func everySpokenWordIsTheEngines() throws {
        let files =
            Source.swiftFiles(under: "WhenBoat/Intents") + Source.swiftFiles(under: "Woodstock/Intents") + [
                "Shared/App/SharedIntents.swift", "Shared/App/IntentSupport.swift",
            ]
        for f in files {
            let text = Source.code(try Source.read(f))
            for word in [
                "IntentDialog(stringLiteral", "dialog: \"", "shortName) →", "shortName). ", "no longer in the timetable",
                "Notifications are off", "Open WhenBoat once", ") ferry\"",
            ] {
                #expect(!text.contains(word), "\(f): \(word)")
            }
        }
        let support = Source.code(try Source.read("Shared/App/IntentSupport.swift"))
        for word in ["Voice.reminded(", "Voice.notificationsOff(", "Voice.minutesNeeded(", "Voice.cancelChoice(", "IntentAnswers.remind("] {
            #expect(support.contains(word), "\(word)")
        }
        let shared = Source.code(try Source.read("Shared/App/SharedIntents.swift"))
        #expect(shared.contains("Voice.sailingEntity(sailing, board: board, plan: plan,"))
    }

    /// The Mac's control never arms an alert from the widget extension: the
    /// intent opens the app there, and on iOS runs in it as a Live Activity intent.
    @Test func theRemindControlRunsInTheApp() throws {
        let control = Source.code(try Source.read("Shared/Widgets/RemindControl.swift"))
        #expect(control.contains("#if os(iOS) || os(macOS)") && control.contains("@available(iOS 18.0, macOS 26.0, *)"))
        let bundle = Source.code(try Source.read("Shared/Widgets/WhenBoatWidget.swift"))
        #expect(bundle.contains("if #available(macOS 26.0, *) { RemindNextBoatControl() }"))
        let intents = Source.code(try Source.read("Shared/App/SharedIntents.swift"))
        let remind = try #require(intents.range(of: "struct RemindMeToLeaveIntent"))
        let head = String(intents[remind.lowerBound...].prefix(600))
        #expect(head.contains("#if os(macOS)\n    static let openAppWhenRun = true"))
        #expect(intents.contains("extension RemindMeToLeaveIntent: LiveActivityIntent {}"))
    }

    /// With no leave time both remind intents open the app on the boat's sheet
    /// (`IntentAnswers.remind`); the intent that does is in no list of its own.
    @Test func remindingWithNoLeaveTimeOpensTheSheet() throws {
        let support = Source.code(try Source.read("Shared/App/IntentSupport.swift"))
        #expect(support.contains(".result(opensIntent: OpenReminderIntent(sailingId: open), dialog: dialog)"))
        let intent = try #require(support.range(of: "struct OpenReminderIntent: AppIntent {"))
        let head = String(support[intent.lowerBound...].prefix(400))
        #expect(head.contains("openAppWhenRun = true") && head.contains("isDiscoverable = false"))
        for f in ["Shared/App/SharedIntents.swift", "Woodstock/Intents/WoodstockIntents.swift"] {
            let text = Source.code(try Source.read(f))
            #expect(text.contains("some IntentResult & ProvidesDialog & OpensIntent"), "\(f)")
            #expect(text.contains("await ReminderActions.result("), "\(f)")
        }
    }
}
