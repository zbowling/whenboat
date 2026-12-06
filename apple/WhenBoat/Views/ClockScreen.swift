import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The compact screen (iPhone, Mac popover): Study A.
struct ClockScreen: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    #if os(macOS)
    @Environment(\.openSettings) private var openSettings
    #endif
    var inPopover = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Masthead {
                    Button {
                        #if os(macOS)
                        if inPopover {
                            openSettings()
                            NSApp.activate()
                            return
                        }
                        #endif
                        if let present { present(.settings) } else { model.presentedSheet = .settings }
                    } label: {
                        Image(systemName: "gearshape").font(.system(size: 18)).foregroundStyle(WB.ink2).frame(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Settings")
                }
                .padding(.top, 4)
                ClockBody(rowsLimit: 3)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 24)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(WB.paper)
        .refreshable { await model.refresh() }
    }
}

/// iPad and Mac window: the clock beside the full timetable.
struct WideClockScreen: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Masthead {
                        #if !os(macOS)
                        Button {
                            model.presentedSheet = .settings
                        } label: {
                            Image(systemName: "gearshape").font(.system(size: 18)).foregroundStyle(WB.ink2).frame(width: 44, height: 44)
                        }
                        .buttonStyle(.plain).accessibilityLabel("Settings")
                        .keyboardShortcut(",", modifiers: .command)
                        #endif
                    }
                    ClockBody(rowsLimit: nil, showsRows: false)
                }
                .padding(32)
                .frame(maxWidth: 520, alignment: .leading)
            }
            .frame(minWidth: 360, idealWidth: 460)
            Rectangle().fill(WB.rule).frame(width: 1).ignoresSafeArea()
            TimetableView(showsClose: false)
                .frame(minWidth: 320)
        }
        .background(WB.paper)
    }
}

/// Route block → answer → wake → upcoming rows → footnote. Shared by both layouts.
struct ClockBody: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    var rowsLimit: Int?
    var showsRows = true
    @Environment(\.dynamicTypeSize) private var typeSize

    /// Sheets go through the environment's action when there is one (the Mac popover).
    private func show(_ sheet: AppModel.Sheet) {
        if let present { present(sheet) } else { model.presentedSheet = sheet }
    }

    private func route(_ s: ClockState) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            RouteBlock(
                caption: s.caption, from: s.from.name, to: s.to.name,
                onFlip: { withAnimation { model.flipDirection() } },
                onChooseRoute: { show(.route) }
            )
            .dynamicTypeSize(...DynamicTypeSize.accessibility2)
            if model.isAwayFromCommute {
                Button("Back to my commute") { model.returnToCommute() }
                    .font(.wbFootnote.weight(.semibold)).foregroundStyle(WB.ink).underline()
            }
        }
    }

    var body: some View {
        if let s = model.state {
            VStack(alignment: .leading, spacing: 0) {
                if s.synthetic { DemoBadge().padding(.top, 8) }
                // At accessibility text sizes the answer leads; the route follows it.
                if typeSize.isAccessibilitySize {
                    AnswerView(answer: s.answer, style: s.style).padding(.top, 24)
                    route(s).padding(.top, 28)
                } else {
                    route(s).padding(.top, 20)
                    AnswerView(answer: s.answer, style: s.style).padding(.top, 40)
                }
                if let p = s.answer.primary, s.answer.state == .leave || s.answer.state == .leaveNow {
                    let armed = model.armedKeys.contains(key(s, p.sailing))
                    Button {
                        show(.reminder(sailingId: p.sailing.id))
                    } label: {
                        Label(
                            armed
                                ? (model.remindersDeliverable ? "Reminder set" : "Reminder set · notifications are off")
                                : "Remind me to leave",
                            systemImage: armed ? (model.remindersDeliverable ? "bell.fill" : "bell.slash") : "bell"
                        )
                        .font(.wbFootnote.weight(.semibold))
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(WB.ink)
                    .padding(.top, 14)
                }
                if let n = model.notice {
                    NoticeView(text: n) { model.notice = nil }.padding(.top, 16)
                }
                ForEach(model.reminderNotices) { n in
                    ReminderNoticeView(notice: n).padding(.top, 16)
                }
                if let toast = model.reminderToast {
                    NoticeView(text: toast, symbol: "bell.fill") { model.reminderToast = nil }.padding(.top, 16)
                }
                WakeLine().padding(.top, 28)
                if showsRows {
                    let rows = s.rows(limit: rowsLimit, armed: model.armedKeys, now: model.now)
                    VStack(spacing: 0) {
                        ForEach(rows) { r in
                            Button {
                                show(.reminder(sailingId: r.sailing.id))
                            } label: {
                                SailingRow(r.model)
                            }
                            .buttonStyle(.plain)
                            .accessibilityHint("Remind me to leave for this ferry")
                        }
                    }
                    .padding(.top, 18)
                    Button("Full timetable") { show(.timetable) }
                        .font(.system(.body, weight: .semibold)).underline().foregroundStyle(WB.ink)
                        .buttonStyle(.plain)
                        .padding(.top, 18)
                }
                Footnote(state: s, settings: model.settings).padding(.top, 22)
            }
        } else {
            EmptyClock()
        }
    }

    private func key(_ s: ClockState, _ sailing: Sailing) -> String {
        ReminderPlanner.key(region: s.board.region, serviceDate: sailing.serviceDate, tripId: sailing.tripId, originId: s.from.id)
    }
}

extension SailingRowData {
    var model: SailingRowModel {
        SailingRowModel(
            id: id, departure: departure, leaveBy: leaveBy, status: status, selected: selected, armed: armed,
            spokenDeparture: spokenDeparture, spokenLeaveBy: spokenLeaveBy, armedAt: armed ? spokenLeaveBy : nil)
    }
}

struct Footnote: View {
    let state: ClockState
    let settings: UserSettings

    var body: some View {
        let dir = state.direction.map { $0.direction == .morning ? "Morning" : "Evening" } ?? "Browsing"
        let mode = state.direction.flatMap { settings.defaultCommute?.window($0.direction).mode.rawValue } ?? "travel"
        let source = state.synthetic ? "synthetic demo data" : (state.board.schedule.source.name)
        let realtime: String =
            switch state.board.realtime.status {
            case .fresh: " · live estimates"
            case .stale: " · estimates delayed"
            default: " · timetable times"
            }
        Text("\(dir) · \(mode) \(state.plan.accessMinutes) min + \(state.plan.marginMinutes) min margin · \(source)\(realtime)")
            .font(.wbFootnote).foregroundStyle(WB.ink2)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// A reconcile notice: what changed, and the next sailings as one-tap reminders.
struct ReminderNoticeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    let notice: ReminderNotice

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: notice.action == .turnOnNotifications ? "bell.slash" : "info.circle")
                    .foregroundStyle(WB.accent).accessibilityHidden(true)
                Text(notice.message).font(.wbFootnote).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Button {
                    model.dismissNotice(notice)
                } label: {
                    Image(systemName: "xmark").font(.caption).foregroundStyle(WB.ink2)
                }
                .buttonStyle(.plain).accessibilityLabel("Dismiss")
            }
            ForEach(notice.alternatives, id: \.self) { alt in
                Button {
                    model.dismissNotice(notice)
                    if let from = notice.from, let to = notice.to { model.show(from: from, to: to) }
                    if let present {
                        present(.reminder(sailingId: alt.sailingId))
                    } else {
                        model.presentedSheet = .reminder(sailingId: alt.sailingId)
                    }
                } label: {
                    Label(alt.label, systemImage: "bell").font(.wbFootnote.weight(.semibold))
                }
                .buttonStyle(.plain).foregroundStyle(WB.ink)
                .padding(.leading, 28)
            }
            if notice.action == .turnOnNotifications {
                Button("Turn on notifications") { Task { await model.turnOnNotifications() } }
                    .font(.wbFootnote.weight(.semibold)).foregroundStyle(WB.ink).underline().buttonStyle(.plain)
                    .padding(.leading, 28)
            }
        }
        .padding(12)
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(WB.rule))
        .accessibilityElement(children: .contain)
    }
}

struct NoticeView: View {
    let text: String
    var symbol = "info.circle"
    let dismiss: () -> Void
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: symbol).foregroundStyle(WB.accent)
            Text(text).font(.wbFootnote).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            Button(action: dismiss) { Image(systemName: "xmark").font(.caption).foregroundStyle(WB.ink2) }
                .buttonStyle(.plain).accessibilityLabel("Dismiss")
        }
        .padding(12)
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(WB.rule))
        .accessibilityElement(children: .combine)
    }
}

/// First launch with nothing downloaded yet (or offline on first launch).
struct EmptyClock: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(model.syncing ? "Fetching the timetable…" : "No timetable on this device yet")
                .font(.wbHeadline(34)).foregroundStyle(WB.ink)
            Text("WhenBoat downloads the published timetable once, then works offline.")
                .font(.wbNext).foregroundStyle(WB.ink2)
            if let n = model.notice { Text(n).font(.wbFootnote).foregroundStyle(WB.ink) }
            Button("Try again") { Task { await model.refresh() } }
                .font(.system(.body, weight: .semibold)).underline().buttonStyle(.plain).foregroundStyle(WB.ink)
        }
        .padding(.top, 48)
    }
}
