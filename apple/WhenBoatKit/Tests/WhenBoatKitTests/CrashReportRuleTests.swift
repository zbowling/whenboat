import Testing

@testable import WhenBoatKit

/// When a crash may leave the device (docs/flows/sharing.md#send-crash-reports).
@Suite("Crash reports")
struct CrashReportRuleTests {
    let yes = SharingChoice().applying(.recommended)

    @Test func nothingStartsWithoutAYes() {
        var rule = CrashReportRule(saved: SharingChoice())
        for choice in [SharingChoice(), SharingChoice().applying(.nothing), SharingChoice().applying(.custom(["features"]))] {
            #expect(rule.follow(choice, .unknown) == nil)
        }
    }

    @Test func aNewYesDeletesWhatCameBefore() {
        var rule = CrashReportRule(saved: SharingChoice())
        #expect(rule.follow(yes, .unknown) == .delete)
    }

    @Test func anEarlierYesSendsOnceTheAgeIsKnown() {
        var rule = CrashReportRule(saved: yes)
        #expect(rule.follow(yes, .unanswered) == nil)
        #expect(rule.follow(yes, .adult) == .send)
    }

    @Test(arguments: [AgeGroup.child, .teen])
    func aRiderUnder18SendsNothing(_ group: AgeGroup) {
        var rule = CrashReportRule(saved: yes)
        #expect(rule.follow(yes, group) == nil)
    }

    @Test func aSecondYesInOneRunDecidesNothingAgain() {
        var rule = CrashReportRule(saved: yes)
        #expect(rule.follow(yes, .unknown) == .send)
        #expect(rule.follow(SharingChoice().applying(.nothing), .unknown) == nil)
        #expect(rule.follow(yes, .unknown) == nil)
    }
}
