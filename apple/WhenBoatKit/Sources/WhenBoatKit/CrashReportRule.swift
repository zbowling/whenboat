/// When crash reports may leave the device (docs/flows/sharing.md). The
/// library that catches a crash keeps it on the device until told to send or
/// delete it, and this says which.
public struct CrashReportRule: Sendable {
    /// What to do with the crashes kept by earlier runs, once crashes are being watched for.
    public enum Start: Sendable, Equatable {
        case send, delete
    }

    private let chosenBefore: Bool
    private var started = false

    /// `saved` is the choice as the app started.
    public init(saved: SharingChoice) {
        // Read with an age that may share: the choice alone, even while the store hasn't answered.
        chosenBefore = saved.sends(.adult).contains(SharedKind.crashes.rawValue)
    }

    /// The choice or the age group, now. The first time both allow it, start
    /// watching for crashes and do this with what earlier runs kept: send it if
    /// the choice was already made when the app started. If it wasn't, those
    /// crashes are from before the yes and are deleted.
    /// Flow: docs/flows/sharing.md#send-crash-reports
    public mutating func follow(_ choice: SharingChoice, _ group: AgeGroup) -> Start? {
        guard !started, choice.sends(group).contains(SharedKind.crashes.rawValue) else { return nil }
        started = true
        return chosenBefore ? .send : .delete
    }
}
