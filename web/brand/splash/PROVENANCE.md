# Tap splash: provenance

- **What:** the small splash a rider hears when they tap the boat or the buoy
  on the answer panel's track (motion spec §17.1,
  [docs/design/studies/motion/spec-draft.md](../../../docs/design/studies/motion/spec-draft.md)).
  An easter egg: 0.22 s, played at 0.3 of this file's level, at most once a
  second, and never when the rider's sound setting is Quiet.
- **Source:** **original and synthesized.** Nothing is sampled, recorded or
  downloaded, so there is no third-party license. `synth.py` (Python standard
  library only, a fixed seed) writes it: white noise, high-passed at 400 Hz,
  under a two-pole low-pass that falls from 6 kHz to 1.5 kHz, with a 4 ms
  attack, an exponential decay (τ 50 ms), a 10 ms release to zero, and the
  peak at −12 dBFS.
- **Not yet approved by ear, and heard by nobody** (the builders and
  reviewers had no speaker: simulator and headless emulator). The owner
  rejected synthesized horns as fake (2026-12-05,
  [../horn/PROVENANCE.md](../horn/PROVENANCE.md)). **It must not ship until
  the owner has listened** on a real iPhone and Android phone. By the
  numbers it is very quiet (peak −12 dBFS, then 0.3 gain: roughly 24 dB
  under the horn) and it is filtered noise, which can read as a hiss rather
  than water. If it is inaudible, raise `SPLASH_GAIN` in
  `service/fixtures/build.mjs`; if it sounds fake, the fallback is a licensed
  recording, edited by a script here and recorded in this file the way the
  horn is, or the tap with its haptic only.
- **Files:**
  - `splash.wav`: the master, 44.1 kHz mono 16-bit PCM
    (SHA-1 `d996da1a4439765468b4f0dbcffb7d177e05b0fe`).
  - `splash.caf`: the same samples in CAF, for the Apple apps
    (`apple/WhenBoat/Resources/splash.caf`, copied by `make assets`). Made
    with `afconvert -f caff -d LEI16 splash.wav splash.caf`.
  - Android ships `splash.wav` as `res/raw/whenboat_splash.wav` (copied by
    `make assets`), played through a SoundPool at 0.3.
- **Regenerate:**
  1. `python3 -I web/brand/splash/synth.py web/brand/splash/splash.wav`
  2. `afconvert -f caff -d LEI16 web/brand/splash/splash.wav web/brand/splash/splash.caf`
  3. `make assets`
