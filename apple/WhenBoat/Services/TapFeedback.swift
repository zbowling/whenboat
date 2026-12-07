import AVFoundation
import Foundation
import WhenBoatKit
import WhenBoatUI

#if os(iOS)
import UIKit
#endif

/// The app's answer to a tap on the track's boat or buoy (motion spec §17.1):
/// one light haptic where the device has one, and a quiet splash where
/// `SplashGate` allows it. Neither is motion, so both still play under Reduce
/// Motion; each follows its own system switch.
@MainActor
enum TapFeedback {
    private static var gate = SplashGate()

    /// `sound` is the rider's existing sound setting (Quiet: no splash);
    /// `popover` is the Mac's menu-bar popover, which is always silent.
    static func tapped(sound: ReminderSound, popover: Bool) {
        #if os(iOS)
        // iPhone only in effect: an iPad has no haptic engine and the call does nothing there.
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        #endif
        if gate.play(at: .now, sound: sound, surface: popover ? .menuBarPopover : .screen) { SplashPlayer.shared.play() }
    }

    /// A leave alert sounded while the app was in front: no splash for 3 s.
    static func alertSounded() { gate.alertSounded(at: .now) }
}

/// Plays the bundled splash at `TrackPlayful.splashGain` of its level.
///
/// As `HornPreview` does, every AVAudioSession and player call runs on one
/// private serial queue; the main thread only enqueues the request. The
/// `.ambient` session follows the Ring/Silent switch and mixes under the
/// rider's music without ducking it.
final class SplashPlayer: @unchecked Sendable {
    // @unchecked Sendable: `player` and `generation` are only touched on `queue`.

    static let shared = SplashPlayer()

    private let queue = DispatchQueue(label: "com.whenboat.splash", qos: .userInitiated)
    private var player: AVAudioPlayer?
    private var generation = 0

    func play() {
        guard let url = Bundle.main.url(forResource: "splash", withExtension: "caf") else { return }
        queue.async { [self] in
            generation &+= 1
            let mine = generation
            #if os(iOS)
            let session = AVAudioSession.sharedInstance()
            if session.category != .ambient { try? session.setCategory(.ambient) }
            try? session.setActive(true)
            #endif
            if player == nil {
                player = try? AVAudioPlayer(contentsOf: url)
                player?.volume = Float(TrackPlayful.splashGain)
            }
            guard let player else { return endSession() }
            player.currentTime = 0
            guard player.play() else { return endSession() }
            queue.asyncAfter(deadline: .now() + player.duration + 0.5) { [self] in
                guard generation == mine else { return }  // a newer splash owns the session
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
