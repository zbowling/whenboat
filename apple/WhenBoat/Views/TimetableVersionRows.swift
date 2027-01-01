// The timetable's last date, its version, the days saved on this device and `Update now`, in
// Settings → About of WhenBoat and Woodstock (docs/design/components.md "Settings", "About").

import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// How far ahead the timetable goes: `Verified through  Sun Feb 28`.
struct VerifiedThroughRow: View {
    @Environment(AppModel.self) private var model
    /// The last date with verified times.
    let date: String

    var body: some View { WBValueRow(String(localized: "Verified through"), value: WBTime.absoluteDate(date, lang: model.lang)) }
}

/// The timetable's version, which the support page asks for, the days saved
/// here, and `Update now`. A demo timetable has nothing to update.
struct TimetableVersionRows: View {
    let schedule: Manifest.Schedule

    var body: some View {
        WBValueRow(String(localized: "Timetable version"), value: schedule.version)
        DaysSavedRow()
        if !schedule.synthetic { UpdateNowRow() }
    }
}

/// With no timetable on the device: that, and `Update now`.
struct NoTimetableRows: View {
    var body: some View {
        Text("No timetable downloaded yet.")
        UpdateNowRow()
    }
}

/// `9 days saved offline (Sun Dec 6 – Mon Dec 14)`: the days that answer with
/// no connection, usually fewer than the timetable covers. Nothing with no day saved.
private struct DaysSavedRow: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if let saved { Text("\(saved.count) days saved offline (\(saved.first) – \(saved.last))") }
    }

    /// The store is files, which SwiftUI can't observe: `syncing` and `now` change with every refresh.
    private var saved: (count: Int, first: String, last: String)? {
        _ = (model.syncing, model.now)
        return model.store.state.cached?.saved(lang: model.lang)
    }
}

/// Asks for the timetable now, and says when it last came.
private struct UpdateNowRow: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        // The store is files, which SwiftUI can't observe: `syncing` and `now` change with every refresh.
        let status = model.store.syncStatus(syncing: model.syncing, now: model.now, style: model.settings.clockStyle, lang: model.lang)
        VStack(alignment: .leading, spacing: 4) {
            Button("Update now") { Task { await model.refresh() } }.disabled(model.syncing)
            if let status { words(status).font(.wbZone).foregroundStyle(WB.ink2) }
        }
    }

    private func words(_ status: SyncStatus) -> Text {
        switch status {
        case .updating: Text("Updating…")
        case .failed where model.store.manifest == nil:
            Text("Couldn't download the timetable. Check your connection — \(model.config.appName) works offline once it has one.")
        case .failed: Text("Couldn't update. The saved timetable still works.")
        case .updated(let day, let time): Text("Updated \(day ?? String(localized: "Today")), \(time)")
        }
    }
}
