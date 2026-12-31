import AVFoundation
import Foundation

/// Plays the bundled horn when the rider taps "Preview boat horn"
/// (docs/surfaces.md "Notifications and reminders").
///
/// AVAudioSession calls can block while the audio server is busy, and Xcode
/// flags them as a hang risk on the main thread. Setting the category,
/// activating the session (which `AVAudioPlayer.play()` also does implicitly),
/// playing and deactivating all happen on one private serial queue
/// (`AppAudio`, shared with the track's splash). The main thread only enqueues
/// the request.
///
/// `.ambient` mixes with whatever else is playing and follows the Ring/Silent
/// switch. When the clip ends the session is deactivated with
/// `.notifyOthersOnDeactivation`, so other audio that paused resumes.
///
/// There's deliberately no `AVAudioPlayerDelegate`: the SDK isolates it to
/// the main actor, which would pull this class onto the main thread.
final class HornPreview: @unchecked Sendable {
    // @unchecked Sendable: `player` is only touched on `AppAudio.queue`.

    static let shared = HornPreview()

    private var player: AVAudioPlayer?

    func play() {
        guard let url = Bundle.main.url(forResource: "horn", withExtension: "caf") else { return }
        let audio = AppAudio.shared
        audio.queue.async { [self] in
            player?.stop()
            player = nil
            let mine = audio.begin()
            guard let next = try? AVAudioPlayer(contentsOf: url), next.play() else {
                audio.end(mine)
                return
            }
            player = next
            audio.hornPlaying(for: next.duration)
            audio.queue.asyncAfter(deadline: .now() + next.duration + 0.5) { [self] in
                guard audio.owns(mine) else { return }  // a newer clip owns the session
                player = nil
                audio.end(mine)
            }
        }
    }
}

/// The one holder of the app's foreground audio session: the horn preview and
/// the track's splash (`SplashPlayer`) share `AVAudioSession.sharedInstance()`,
/// so they share this serial queue and one generation count. Only the latest
/// clip may end the session, so one sound's delayed deactivation never lands
/// on the other while it is playing, and the splash stays out of the horn's way.
final class AppAudio: @unchecked Sendable {
    // @unchecked Sendable: `generation` and `hornUntil` are only touched on `queue`.

    static let shared = AppAudio()

    let queue = DispatchQueue(label: "com.whenboat.audio", qos: .userInitiated)
    /// Bumped by every clip so only the latest one ends the session.
    private var generation = 0
    private var hornUntil: DispatchTime?

    /// Activates the `.ambient` session for a new clip. Call on `queue` only.
    func begin() -> Int {
        generation &+= 1
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        // Changing the category of an active session is the slow path;
        // only set it when it differs.
        if session.category != .ambient { try? session.setCategory(.ambient) }
        try? session.setActive(true)
        #endif
        return generation
    }

    /// Whether `clip` is still the latest. Call on `queue` only.
    func owns(_ clip: Int) -> Bool { generation == clip }

    /// Ends the session, unless a newer clip owns it. Call on `queue` only.
    func end(_ clip: Int) {
        guard owns(clip) else { return }
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        #endif
    }

    /// A horn preview plays for the next `seconds`. Call on `queue` only.
    func hornPlaying(for seconds: TimeInterval) { hornUntil = .now() + seconds }

    /// True while a horn preview is sounding: no splash over it. Call on `queue` only.
    var isHornPlaying: Bool { hornUntil.map { DispatchTime.now() < $0 } ?? false }
}
