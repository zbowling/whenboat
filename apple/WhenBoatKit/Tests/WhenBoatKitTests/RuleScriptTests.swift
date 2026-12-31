import Foundation
import Testing

@testable import WhenBoatKit

// Rules that came as a script (docs/domain/content-packs.md#the-rules).
// Their decisions are pinned in TripCheckFixtureTests.

@Suite struct RuleScriptTests {
    nonisolated(unsafe) static let answers = Fixtures.json("content/rules.json")["tripCheck"]

    @Test(arguments: Fixtures.ids(answers))
    func answer(_ id: String) throws {
        let c = Fixtures.find(Self.answers, id)
        let answer = try JSONSerialization.data(withJSONObject: c["answer"]!, options: .fragmentsAllowed)
        let expect = (c["expect"] as? [String: Any]).map {
            $0["ask"] as! Bool
                ? TripCheck.Ruling(afterMinutes: $0["afterMinutes"] as? Int, title: $0["title"] as! String, body: $0["body"] as? String)
                : .nothing
        }
        for lang in engineLanguages { #expect(RuleScript.tripCheck(answer, lang: lang) == expect) }
    }

    #if canImport(JavaScriptCore)
    @Test(arguments: [
        "", "var rules = {};", "var rules = { twice: ({ n }) => { throw n } };", "var rules = { twice: () => undefined };", "}{",
        "var rules = { twice: () => { for (;;); } };",
    ])
    func noAnswer(_ script: String) async {
        let rules = RuleScript(script, limit: 0.3)
        #expect(await rules.answer("twice", ["n": 2]) == nil)
    }

    @Test func anAnswerAndNoneAfterAFailure() async {
        let rules = RuleScript("var rules = { twice: ({ n }) => { if (n > 9) throw n; return { n: 2 * n }; } };")
        #expect(await rules.answer("twice", ["n": 2]) == Data(#"{"n":4}"#.utf8))
        #expect(await rules.answer("twice", ["n": 10]) == nil)
        #expect(await rules.answer("twice", ["n": 2]) == nil)
    }
    #endif
}
