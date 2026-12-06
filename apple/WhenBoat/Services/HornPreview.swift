import AVFoundation
import Foundation

/// Plays the bundled horn when the rider taps "Preview boat horn".
///
/// AVAudioSession calls can block while the audio server is busy, and Xcode
/// flags them as a hang risk on the main thread. Setting the category,
/// activating the session (which `AVAudioPlayer.play()` also does implicitly),
/// playing and deactivating all happen on one private serial queue. The main
/// thread only enqueues the request.
///
/// `.ambient` mixes with whatever else is playing and follows the Ring/Silent
/// switch. When the clip ends the session is deactivated with
/// `.notifyOthersOnDeactivation`, so other audio that paused resumes.
///
/// There's deliberately no `AVAudioPlayerDelegate`: the SDK isolates it to
/// the main actor, which would pull this class onto the main thread.
final class HornPreview: @unchecked Sendable {
    // @unchecked Sendable: `player` and `generation` are only touched on `queue`.

    static let shared = HornPreview()

    private let queue = DispatchQueue(label: "com.whenboat.horn-preview", qos: .userInitiated)
    private var player: AVAudioPlayer?
    /// Bumped on every tap so only the latest clip ends the session.
    private var generation = 0

    func play() {
        guard let url = Bundle.main.url(forResource: "horn", withExtension: "caf") else { return }
        queue.async { [self] in
            generation &+= 1
            let mine = generation
            player?.stop()
            player = nil
            #if os(iOS)
            let session = AVAudioSession.sharedInstance()
            // Changing the category of an active session is the slow path;
            // only set it when it differs.
            if session.category != .ambient { try? session.setCategory(.ambient) }
            try? session.setActive(true)
            #endif
            guard let next = try? AVAudioPlayer(contentsOf: url), next.play() else {
                endSession()
                return
            }
            player = next
            queue.asyncAfter(deadline: .now() + next.duration + 0.5) { [self] in
                guard generation == mine else { return }  // a newer tap owns the session
                player = nil
                endSession()
            }
        }
    }

    /// Call on `queue` only.
    private func endSession() {
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        #endif
    }
}
