# Boat horn — provenance

- **What:** the WhenBoat leave-alert sound. It's one steady, warm ferry-horn
  toot at a single pitch (164.8 Hz), about 1.15 s long, with a soft 80 ms
  attack, a brass-like brightness bloom and a 350 ms fade. The owner chose it
  from four single-note candidates ("A: Ferry"). The first version used two
  voices a fourth apart plus a pitch scoop, and sounded like several notes.
- **How it was made:** `synth.py` generates it with no samples and no
  third-party audio, using only the Python standard library. One fundamental
  feeds a harmonic series shaped by a fixed brass-like spectral envelope
  (resonances near 550 Hz and 1.8 kHz, so it carries on phone speakers). The
  pitch never moves: there's no chord, no bend and no vibrato. Fixed random
  phases, a whisper of breath noise and a raised-cosine attack finish it.
  The random seed is fixed, so the output is byte-for-byte reproducible.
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
- **Regenerate:** `python3 -I web/brand/horn/synth.py web/brand/horn/horn.wav --pitch 164.8`,
  then run the two `afconvert` commands on macOS and `node
  web/brand/sync-assets.mjs` to copy the results into each platform.
- **Not yet verified:** an audible check on a real device, with the phone
  locked and the app in the background. It's tracked in
  [`docs/testing.md`](../../../docs/testing.md).
