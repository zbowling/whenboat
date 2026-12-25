import FirebaseCore
import FirebaseCrashlytics
import Foundation
import WhenBoatKit

/// Crash reports over Firebase Crashlytics (docs/flows/sharing.md). Info.plist
/// turns its own collection off and this never turns it on, so it sends
/// nothing but the crashes `CrashReportRule` says to, and no record of app
/// starts. No custom keys, logs or user ID: a report holds what the library
/// puts in it.
@MainActor
enum CrashReporter {
    /// This build's Firebase settings (`WB_FIREBASE_*`), or nil when any is missing or
    /// the key is mistyped: Firebase ends the app over a key of the wrong shape.
    private static let options: FirebaseOptions? = {
        let info = Bundle.main.infoDictionary ?? [:]
        func value(_ key: String) -> String? { (info[key] as? String).flatMap { $0.isEmpty ? nil : $0 } }
        guard let project = value("WBFirebaseProject"), let sender = value("WBFirebaseSender"), let key = value("WBFirebaseKey"),
            let app = value("WBFirebaseApp"), key.wholeMatch(of: /A[A-Za-z0-9_-]{38}/) != nil
        else { return nil }
        let options = FirebaseOptions(googleAppID: app, gcmSenderID: sender)
        options.projectID = project
        options.apiKey = key
        return options
    }()

    /// Watches for a crash from now on, and sends or deletes the ones earlier runs kept.
    static func start(_ earlier: CrashReportRule.Start) {
        guard let options, FirebaseApp.app() == nil else { return }
        FirebaseApp.configure(options: options)
        switch earlier {
        case .send:
            // Only with a crash to send: without one, this call would still fetch Crashlytics' settings.
            Crashlytics.crashlytics().checkForUnsentReports { @Sendable found in
                if found { Crashlytics.crashlytics().sendUnsentReports() }
            }
        case .delete: Crashlytics.crashlytics().deleteUnsentReports()
        }
    }
}
