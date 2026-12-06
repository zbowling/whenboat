# Boat horn — provenance

- **What:** the WhenBoat leave-alert sound. It's one warm ferry-horn toot,
  about 1.15 s long, with a soft 90 ms attack and a 380 ms fade.
- **How it was made:** `synth.py` generates it with no samples and no
  third-party audio. The script uses only the Python standard library. Two
  voices a fourth apart (B♭3 + E♭4) play a harmonic stack with a slight pitch
  scoop, vibrato, a little filtered noise and a one-pole low-pass. The random
  seed is fixed, so the output is byte-for-byte reproducible.
- **Rights:** this is an original generated work owned by the project. No
  recording or sample library was used. No third-party license applies.
- **Masters and derivatives:**
  - `horn.wav`: master, 44.1 kHz mono 16-bit PCM, peak −3 dBFS.
  - `horn.caf`: IMA4 in CAF. Apple notification sound, bundled as
    `horn.caf` (iOS, watchOS via the paired phone, macOS).
    `afconvert -f caff -d ima4 horn.wav horn.caf`
  - `horn.m4a`: AAC 96 kbps for the web board's foreground alert.
    `afconvert -f m4af -d aac -b 96000 horn.wav horn.m4a`
  - Android ships `horn.wav` as `res/raw/whenboat_horn.wav`. The leave-alert
    channel uses it.
- **Regenerate:** `python3 -I web/brand/horn/synth.py web/brand/horn/horn.wav`,
  then run the two `afconvert` commands on macOS and `node
  web/brand/sync-assets.mjs` to copy the results into each platform.
- **Not yet verified:** an audible check on a real device, with the phone
  locked and the app in the background. It's tracked in
  [`docs/testing.md`](../../../docs/testing.md).
