/// The routine heads-up, a quiet notification before a commute's boat, is
/// retired (docs/domain/commute-model.md section 8) and none is planned.
/// Builds that had it leave requests pending under this prefix and the
/// sailing's reminder key.
public enum RetiredHeadsUp {
    public static let identifierPrefix = "routine|"
}
