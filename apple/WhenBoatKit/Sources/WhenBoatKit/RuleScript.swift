// Runs the rules that came as a script in the app pack, with the system's own JavaScript
// engine (docs/domain/content-packs.md "The rules").

import Foundation

#if canImport(JavaScriptCore)
import JavaScriptCore
#endif

/// The script of one app pack. A rule takes one JSON object and gives one back:
/// the script has no clock, no network and no storage. Nil means the script gave
/// no answer the app can use, and the built-in rule decides. `RuleScript` on
/// Android does the same.
public final class RuleScript: Sendable {
    /// Longer than any rule takes, and shorter than anyone waits.
    static let limit: TimeInterval = 1

    private let script: String
    private let limit: TimeInterval
    /// A script that never ends keeps only this queue.
    private let queue = DispatchQueue(label: "rules", qos: .utility)
    private let state = State()

    init(_ script: String, limit: TimeInterval = RuleScript.limit) {
        self.script = script
        self.limit = limit
    }

    /// The rule's answer to `facts` as JSON; nil when it fails or takes too long. After that it isn't asked
    /// again until the app starts anew.
    /// Flow: docs/flows/app-content.md#ask-a-downloaded-rule
    func answer(_ rule: String, _ facts: some Encodable) async -> Data? {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .custom { date, encoder in
            var container = encoder.singleValueContainer()
            try container.encode(Int((date.timeIntervalSince1970 * 1000).rounded()))
        }
        guard !state.failed, let json = try? encoder.encode(facts), let facts = String(bytes: json, encoding: .utf8) else { return nil }
        let call = "\(script)\n;JSON.stringify(rules.\(rule)(\(facts)))"
        return await withCheckedContinuation { continuation in
            let reply = Reply(continuation, state)
            queue.async { reply.give(Self.run(call)) }
            DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + limit) { reply.give(nil) }
        }
    }

    private static func run(_ call: String) -> Data? {
        #if canImport(JavaScriptCore)
        guard let context = JSContext(), let value = context.evaluateScript(call), context.exception == nil, value.isString else {
            return nil
        }
        return value.toString().map { Data($0.utf8) }
        #else
        return nil
        #endif
    }

    private final class State: @unchecked Sendable {
        // @unchecked Sendable: `gaveNone` is only touched under `lock`.
        private let lock = NSLock()
        private var gaveNone = false

        var failed: Bool { lock.withLock { gaveNone } }
        func fail() { lock.withLock { gaveNone = true } }
    }

    /// Whichever comes first: the answer or the end of the wait.
    private final class Reply: @unchecked Sendable {
        // @unchecked Sendable: `continuation` is only touched under `lock`.
        private let lock = NSLock()
        private var continuation: CheckedContinuation<Data?, Never>?
        private let state: State

        init(_ continuation: CheckedContinuation<Data?, Never>, _ state: State) {
            self.continuation = continuation
            self.state = state
        }

        func give(_ answer: Data?) {
            let waiting = lock.withLock {
                defer { continuation = nil }
                return continuation
            }
            guard let waiting else { return }
            if answer == nil { state.fail() }
            waiting.resume(returning: answer)
        }
    }
}

extension RuleScript {
    private struct TripFacts: Encodable {
        var trip: TripCheck.Trip
        var now: Date

        private enum Keys: String, CodingKey { case now }

        func encode(to encoder: any Encoder) throws {
            try trip.encode(to: encoder)
            var container = encoder.container(keyedBy: Keys.self)
            try container.encode(now, forKey: .now)
        }
    }

    /// `TripCheck.rule` as the script has it.
    func tripCheck(_ trip: TripCheck.Trip, now: Date, lang: String) async -> TripCheck.Ruling? {
        await answer("tripCheck", TripFacts(trip: trip, now: now)).flatMap { Self.tripCheck($0, lang: lang) }
    }

    private struct TripAnswer: Decodable {
        var ask: Bool
        var afterMinutes: Int?
        var title: String?
        var body: String?
    }

    /// The decision in a script's answer; nil when the app can't use it (service/fixtures/content/rules.json).
    static func tripCheck(_ answer: Data, lang: String) -> TripCheck.Ruling? {
        guard let answer = try? JSONDecoder().decode(TripAnswer.self, from: answer) else { return nil }
        guard answer.ask else { return .nothing }
        guard let minutes = answer.afterMinutes, (0...60).contains(minutes),
            let title = answer.title, L10n.fits(title, lang, values: ["ferry"]),
            answer.body.map({ L10n.fits($0, lang) }) ?? true
        else { return nil }
        return TripCheck.Ruling(afterMinutes: minutes, title: title, body: answer.body)
    }
}
