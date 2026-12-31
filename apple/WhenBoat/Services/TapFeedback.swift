// The haptic and the quiet splash of a tap on the track's boat or buoy
// (docs/design/motion-accessibility.md "Motion").

import AVFoundation
import Foundation
import WhenBoatKit
import WhenBoatUI

#if os(iOS)
import UIKit
#endif

/// The app's answer to a tap on the track's boat or buoy (motion spec §17.1,
/// kept by the track continuum, docs/design/track-continuum.md §4; the
/// caption it shows is the foot's): one light haptic where the device has
/// one, and a quiet splash where `SplashGate` allows it. Neither is motion, so
/// both still play under Reduce Motion; each follows its own system switch.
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
/// Every AVAudioSession and player call runs on `AppAudio`'s serial queue,
/// the one the horn preview uses, so the two never fight over the session;
/// the main thread only enqueues the request. While a horn preview is
/// sounding there is no splash. The `.ambient` session follows the
/// Ring/Silent switch and mixes under the rider's music without ducking it.
final class SplashPlayer: @unchecked Sendable {
    // @unchecked Sendable: `player` is only touched on `AppAudio.queue`.

    static let shared = SplashPlayer()

    private var player: AVAudioPlayer?

    func play() {
        guard let url = Bundle.main.url(forResource: "splash", withExtension: "caf") else { return }
        let audio = AppAudio.shared
        audio.queue.async { [self] in
            guard !audio.isHornPlaying else { return }
            let mine = audio.begin()
            if player == nil {
                player = try? AVAudioPlayer(contentsOf: url)
                player?.volume = Float(TrackPlayful.splashGain)
            }
            guard let player else { return audio.end(mine) }
            player.currentTime = 0
            guard player.play() else { return audio.end(mine) }
            audio.queue.asyncAfter(deadline: .now() + player.duration + 0.5) {
                audio.end(mine)  // unless a newer clip owns the session
            }
        }
    }
}
