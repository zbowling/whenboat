# Boat horn: provenance

- **What:** the WhenBoat leave alert, a real boat horn edited into a short,
  friendly **"toot-toot"**: two quick blasts, about 1.08 s in total. The owner
  chose it on 2026-12-05 over a single long toot and a pitched-up "little tug".
  Earlier synthesized versions were rejected as sounding fake.
- **Source recording:** "boat horn", Pixabay sound effect ID **103003**,
  uploaded by the **freesound_community** account. The owner supplied the
  download (`freesound_community-boat-horn-103003.mp3`, 4.2 s, 24 kHz MP3).
- **License:** Pixabay Content License.
  - Allows free commercial and non-commercial use with no attribution
    required, including inside an app or product.
  - Prohibits selling or redistributing the sound unaltered as a standalone
    file.
  - **Owner to confirm** the license on the item's Pixabay page at release
    time, and keep a copy of the original download with the date for
    records. This repo does not include the original recording, only our
    edit.
- **Our edit:** `edit.py` (Python standard library only) takes the
  recording converted to 44.1 kHz mono WAV and produces the edit:
  - First blast: 0.42 s starting at the horn's onset (0.40 s into the
    source), with a 12 ms raised-cosine fade-in and a 120 ms smoothstep
    fade-out.
  - A 110 ms gap.
  - Second blast: 0.55 s from 1.30 s into the source, with a 20 ms fade-in
    and a 220 ms fade-out.
  - The whole edit is peak-normalized to −3 dBFS.
- **Files:**
  - `horn.wav`: the master, 44.1 kHz mono 16-bit PCM.
  - `horn.caf`: IMA4 in CAF. This is the Apple notification sound (iOS,
    iPadOS, macOS, and watchOS via the paired phone). Made with
    `afconvert -f caff -d ima4 horn.wav horn.caf`.
  - `horn.m4a`: AAC at 96 kbps, for the web board's foreground alert. Made
    with `afconvert -f m4af -d aac -b 96000 horn.wav horn.m4a`.
  - Android ships `horn.wav` as `res/raw/whenboat_horn.wav`, the sound of
    the leave-alert channel.
- **Regenerate:**
  1. `afconvert -f WAVE -d LEI16@44100 -c 1 <source.mp3> /tmp/src.wav`
  2. `python3 -I web/brand/horn/edit.py /tmp/src.wav /tmp/edits`
  3. Copy `2-toot-toot.wav` to `horn.wav` and run the two `afconvert`
     commands above.
  4. `cd web && node brand/sync-assets.mjs`.
- **Still to verify:** an audible check on a real iPhone and Android phone,
  locked, with the app in the background. Also on the watch, which plays its
  own system sound with a haptic. Tracked in `docs/testing.md`.
