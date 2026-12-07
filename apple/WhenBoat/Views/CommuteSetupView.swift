import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// "Set up my commute": operator, boarding terminal, destination, days,
/// morning/evening windows, access per direction and a boarding margin.
/// This editor uses no location and no maps: minutes the rider confirms.
struct CommuteSetupView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    var editing: Commute?

    @State private var name = "My commute"
    @State private var home = "alameda-seaplane"
    @State private var work = "sf-ferry-building"
    @State private var days: Set<Int> = [1, 2, 3, 4, 5]
    @State private var morning = CommuteWindow(
        start: "06:30", end: "10:00", accessMinutes: 12, marginMinutes: 5, mode: .walk, placeLabel: "home")
    @State private var evening = CommuteWindow(
        start: "16:00", end: "19:30", accessMinutes: 18, marginMinutes: 5, mode: .walk, placeLabel: "work")
    @State private var makeDefault = true
    @State private var loaded = false

    private var terminals: [Terminal] { model.store.terminals?.terminals ?? [] }

    var body: some View {
        Form {
            Section {
                TerminalPicker(title: "Near home", selection: $home, terminals: TerminalChoice.byName(terminals))
                    .accessibilityIdentifier("commute-home")
                TerminalPicker(title: "Near work", selection: $work, terminals: TerminalChoice.destinations(from: home, in: terminals))
                    .accessibilityIdentifier("commute-work")
            } header: {
                Text("Terminals")
            } footer: {
                Text("A terminal is not a direction: Alameda Seaplane, Harbor Bay and Main Street Alameda are different terminals.").font(
                    .wbZone)
            }
            Section("Days") {
                HStack {
                    ForEach(1...7, id: \.self) { d in
                        let label = ["M", "T", "W", "T", "F", "S", "S"][d - 1]
                        Toggle(
                            label, isOn: Binding(get: { days.contains(d) }, set: { on in if on { days.insert(d) } else { days.remove(d) } })
                        )
                        .toggleStyle(.button)
                        .accessibilityLabel(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][d - 1])
                    }
                }
            }
            WindowEditor(title: "Morning (home → work)", window: $morning, direction: .morning, terminal: home)
            WindowEditor(title: "Evening (work → home)", window: $evening, direction: .evening, terminal: work)
            Section {
                TextField("Name", text: $name)
                Toggle("Make this my default", isOn: $makeDefault)
            }
            Section {
                Button(editing == nil ? "Save commute" : "Save changes", action: save).font(.wbButton)
                    .disabled(!problems.isEmpty || work.isEmpty)
            } footer: {
                // Saving is blocked until every problem is fixed (validateCommute, in order).
                if !problems.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(problems, id: \.self) { p in
                            Label(p, systemImage: "exclamationmark.triangle").foregroundStyle(WB.ink)
                        }
                    }
                    .font(.wbZone)
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .formStyle(.grouped)
        .font(.wbBody)
        .tint(WB.blue)
        .navigationTitle("Set up my commute")
        .onAppear(perform: load)
        // Another home terminal: work follows to somewhere it goes, or is left to choose.
        .onChange(of: home) { _, home in work = TerminalChoice.destination(work, from: home, in: terminals) }
    }

    private func load() {
        guard !loaded else { return }
        loaded = true
        if let c = editing {
            name = c.name; home = c.home; work = c.work; days = Set(c.days); morning = c.morning; evening = c.evening
            makeDefault = model.settings.defaultCommute?.id == c.id
        }
    }

    /// What blocks saving, from the engine (pinned by direction/cases.json).
    private var problems: [String] {
        DirectionChooser.validateCommute(days: days.sorted(), home: home, work: work, morning: morning, evening: evening)
    }

    private func save() {
        guard problems.isEmpty, !work.isEmpty else { return }
        let tz = model.store.manifest?.timeZone ?? "America/Los_Angeles"
        let c = Commute(
            id: editing?.id ?? UUID().uuidString, name: name, timeZone: tz, days: days.sorted(), home: home, work: work, morning: morning,
            evening: evening)
        var s = model.settings
        s.commutes.removeAll { $0.id == c.id }
        s.commutes.append(c)
        if makeDefault || s.commutes.count == 1 { s.defaultCommuteId = c.id }
        s.browsing = false
        s.directionOverride = nil
        model.settings = s
        dismiss()
    }
}

/// A terminal menu, in the order it is given. While nothing is chosen
/// (`selection` is empty, or isn't one of `terminals`) the row reads
/// `Choose a terminal`, and no terminal has the checkmark.
struct TerminalPicker: View {
    let title: String
    @Binding var selection: String
    let terminals: [Terminal]
    private var chosen: Bool { terminals.contains { $0.id == selection } }
    var body: some View {
        Picker(title, selection: $selection) {
            if !chosen { Text("Choose a terminal").tag(selection) }
            ForEach(terminals) { t in Text(t.name).tag(t.id) }
        }
    }
}

/// One direction: window, how you travel, minutes, boarding margin, helpers.
/// A drive's parking the rider adds is kept apart (`CommuteWindow.parkingMinutes`),
/// so the footnote names it and the estimate from location uses it.
struct WindowEditor: View {
    let title: String
    @Binding var window: CommuteWindow
    let direction: Direction
    /// The terminal this direction's boats leave from.
    let terminal: String
    @Environment(AppModel.self) private var model
    @State private var driveIncludesParking: Bool?
    /// The rider's own number once they step it; until then the terminal's usual one.
    @State private var steppedParking: Int?

    /// `Parking and walk` starts at the terminal's usual minutes where its
    /// driver defaults are approved (travel-time.md "Driver defaults"; 5
    /// everywhere else), and follows the terminal picked above until the rider
    /// changes it.
    private var parkingMinutes: Int {
        steppedParking ?? DriverDefaults.parkingStart(model.settings.driverDefaults, terminal: terminal)
    }

    /// The two calm lines under a drive's parking: the terminal's usual
    /// minutes while the rider's own are under them, and the boarding-line
    /// allowance on its busy boats. The words are `DriverDefaults.editorHelp`'s.
    private var driverHelp: (usual: String?, line: String?) {
        let name = model.store.terminals?.terminals.first { $0.id == terminal }?.shortName ?? ""
        let parking = window.driveParkingMinutes ?? (driveIncludesParking == false ? parkingMinutes : nil)
        return DriverDefaults.editorHelp(model.settings.driverDefaults, terminal: terminal, name: name, parking: parking)
    }

    var body: some View {
        Section(title) {
            // One row each: side by side, the first time's pill ran into "Until".
            TimeField(label: "From", value: $window.start)
            TimeField(label: "Until", value: $window.end)
            Picker("Getting there", selection: Binding(get: { window.mode }, set: { window = window.changingMode(to: $0) })) {
                Text("Walk").tag(AccessMode.walk)
                Text("Bike").tag(AccessMode.bike)
                Text("Drive").tag(AccessMode.drive)
                Text("Transit").tag(AccessMode.transit)
                Text("Other").tag(AccessMode.other)
            }
            // The travel alone: a drive's own parking is the row under it, and stays on top.
            Stepper("Travel time: \(window.travelMinutes) min", value: travel, in: 0...180)
            if window.mode == .drive {
                if let parking = window.driveParkingMinutes {
                    // Kept apart (`Add to travel time`, or saved that way): the rider can
                    // change it or take it out again (review 2026-12-06 b, finding 2).
                    Stepper(
                        "Parking and walk: \(parking) min",
                        value: Binding(get: { parking }, set: { window = window.settingParking($0) }), in: 0...60)
                    Button("Remove parking and walk") {
                        window = window.settingParking(nil)
                        driveIncludesParking = nil
                    }
                } else {
                    Picker("Does that include parking and walking to the gate?", selection: $driveIncludesParking) {
                        Text("Not answered").tag(Bool?.none)
                        Text("Yes").tag(Bool?.some(true))
                        Text("No").tag(Bool?.some(false))
                    }
                    if driveIncludesParking == false {
                        Stepper(
                            "Parking and walk: \(parkingMinutes) min",
                            value: Binding(get: { parkingMinutes }, set: { steppedParking = $0 }), in: 0...60)
                        Button("Add to travel time") {
                            // Kept apart, never folded in and forgotten (code review 2026-12-06 finding 2).
                            window = window.addingParking(parkingMinutes)
                        }
                    }
                }
                if let usual = driverHelp.usual { Text(usual).font(.wbZone).foregroundStyle(WB.ink2) }
                if let line = driverHelp.line { Text(line).font(.wbZone).foregroundStyle(WB.ink2) }
                Text("WhenBoat doesn't predict traffic.").font(.wbZone).foregroundStyle(WB.ink2)
            }
            Stepper("Boarding margin: \(window.marginMinutes) min", value: $window.marginMinutes, in: 0...60)
            NavigationLink("Time my walk") { StopwatchView(direction: direction, minutes: travel) }
            NavigationLink("Estimate from walking distance") { WalkEstimateView(minutes: travel) }
        }
    }

    /// `Travel time` (and the stopwatch and walking estimate that fill it
    /// in): the minutes without a drive's own parking.
    private var travel: Binding<Int> {
        Binding(get: { window.travelMinutes }, set: { window = window.settingTravelMinutes($0) })
    }
}

struct TimeField: View {
    let label: String
    @Binding var value: String
    var body: some View {
        let date = Binding<Date>(
            get: {
                var c = DateComponents(); c.hour = Int(value.prefix(2)); c.minute = Int(value.suffix(2))
                return Calendar.current.date(from: c) ?? Date(timeIntervalSinceReferenceDate: 0)
            },
            set: { d in
                let c = Calendar.current.dateComponents([.hour, .minute], from: d)
                value = String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
            })
        DatePicker(label, selection: date, displayedComponents: .hourAndMinute)
    }
}

/// Optional walking estimate from a PATH distance the rider enters. Shows the
/// assumptions, rounds up, and only applies a number the rider picks.
struct WalkEstimateView: View {
    @Binding var minutes: Int
    @Environment(\.dismiss) private var dismiss
    @State private var meters = ""
    @State private var pace: Int?

    var body: some View {
        let estimate = AccessEstimator.walk(pathMeters: Int(meters), paceKmh: pace)
        Form {
            Section {
                TextField("Walking path distance in meters", text: $meters)
                    #if os(iOS)
                .keyboardType(.numberPad)
                    #endif
                Picker("Pace", selection: $pace) {
                    Text("Not sure (4–5 km/h)").tag(Int?.none)
                    Text("Comfortable, 4 km/h").tag(Int?.some(AccessEstimator.comfortableKmh))
                    Text("Brisk, 5 km/h").tag(Int?.some(AccessEstimator.briskKmh))
                }
            } footer: {
                Text(
                    "Use the distance along the path you actually walk — not a straight line. Across the Estuary, a locked gate or a freeway, a straight line means nothing."
                ).font(.wbZone)
            }
            Section {
                Text(estimate.text).font(.wbButton)
                switch estimate.kind {
                case .single:
                    Button("Use \(estimate.minMinutes!) min") {
                        minutes = estimate.minMinutes!; dismiss()
                    }
                case .range:
                    Button("Use \(estimate.minMinutes!) min (brisk)") {
                        minutes = estimate.minMinutes!; dismiss()
                    }
                    Button("Use \(estimate.maxMinutes!) min (comfortable)") {
                        minutes = estimate.maxMinutes!; dismiss()
                    }
                case .askMinutes:
                    EmptyView()
                }
            }
        }
        .formStyle(.grouped)
        .font(.wbBody)
        .tint(WB.blue)
        .navigationTitle("Walking estimate")
    }
}

/// "Time my walk": a door-to-terminal stopwatch. No GPS. Each run is kept or
/// discarded by the rider; a suggestion is offered, never applied silently.
/// Elapsed time comes from a monotonic clock (not wall time, which can jump);
/// the saved run is dated with the app's injected clock.
struct StopwatchView: View {
    @Environment(AppModel.self) private var model
    let direction: Direction
    @Binding var minutes: Int
    @State private var startedAt: ContinuousClock.Instant?
    @State private var lastRun: Int?

    var body: some View {
        let samples = model.settings.walkSamples.filter { $0.direction == direction }
        Form {
            Section {
                if let startedAt {
                    TimelineView(.animation(minimumInterval: 1)) { _ in
                        Text(format(Self.seconds(since: startedAt))).font(.wbHeadline(48))
                    }
                    Button("Stop at the terminal") {
                        lastRun = Self.seconds(since: startedAt); self.startedAt = nil
                    }.font(.wbButton)
                } else {
                    Button("Start when you leave the door") {
                        startedAt = ContinuousClock.now; lastRun = nil
                    }.font(.wbButton)
                }
            } footer: {
                Text("Keep this screen open while you walk. The stopwatch doesn't use your location.").font(.wbZone)
            }
            if let lastRun {
                Section("This run: \(format(lastRun))") {
                    Button("Save this run") {
                        model.settings.walkSamples.append(
                            .init(direction: direction, seconds: lastRun, recordedAt: model.config.clock.now()))
                        self.lastRun = nil
                    }
                    Button("Discard", role: .destructive) { self.lastRun = nil }
                }
            }
            if !samples.isEmpty {
                Section("Saved runs") {
                    ForEach(samples) { s in Text(format(s.seconds)).monospacedDigit() }
                        .onDelete { idx in
                            let ids = idx.map { samples[$0].id }
                            model.settings.walkSamples.removeAll { ids.contains($0.id) }
                        }
                    if let suggestion = AccessEstimator.suggestion(fromSamples: samples.map(\.seconds)) {
                        Button("Use \(suggestion) min (median, rounded up)") { minutes = suggestion }
                    }
                }
            }
        }
        .formStyle(.grouped)
        .font(.wbBody)
        .tint(WB.blue)
        .navigationTitle("Time my walk")
    }

    private func format(_ s: Int) -> String { String(format: "%d:%02d", s / 60, s % 60) }

    private static func seconds(since start: ContinuousClock.Instant) -> Int {
        Int((ContinuousClock.now - start).components.seconds)
    }
}

/// Pick any public terminal pair to browse.
struct RoutePickerView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var from = ""
    @State private var to = ""

    var body: some View {
        let terminals = model.store.terminals?.terminals ?? []
        NavigationStack {
            Form {
                // Only terminals a boat leaves from, as on Android and the web board.
                TerminalPicker(
                    title: "From", selection: $from, terminals: TerminalChoice.byName(terminals.filter { !$0.destinations.isEmpty })
                )
                .accessibilityIdentifier("route-from")
                TerminalPicker(title: "To", selection: $to, terminals: TerminalChoice.destinations(from: from, in: terminals))
                    .accessibilityIdentifier("route-to")
                Button("Show departures") {
                    model.browse(from: from, to: to); dismiss()
                }
                .disabled(from.isEmpty || to.isEmpty || from == to)
                .accessibilityIdentifier("route-show")
                if model.settings.defaultCommute != nil {
                    Button("Back to my commute") {
                        model.returnToCommute(); dismiss()
                    }
                }
            }
            .formStyle(.grouped)
            .font(.wbBody)
            .tint(WB.blue)
            .navigationTitle("Choose terminals")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
            .onAppear {
                from = model.state?.from.id ?? terminals.first?.id ?? ""
                to = TerminalChoice.destination(model.state?.to.id ?? "", from: from, in: terminals)
            }
            // Another From: To stays only while From goes there. With one destination it is chosen;
            // with several the row asks, and Show departures waits.
            .onChange(of: from) { _, from in to = TerminalChoice.destination(to, from: from, in: terminals) }
        }
    }
}
