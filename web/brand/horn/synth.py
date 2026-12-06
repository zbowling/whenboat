#!/usr/bin/env python3
"""Synthesizes the WhenBoat boat horn: ONE steady, warm ferry-horn toot.

A real ferry horn is a single pitch with a rich brassy spectrum. Version 1 of
this script used two voices a fourth apart plus a pitch scoop, which listeners
heard as several notes. This version locks the pitch: one fundamental, a
harmonic series shaped by fixed "bell" resonances, brightness that swells in
on the attack (brass-like), a steady sustain and a soft fade. No chord, no
pitch bend, no vibrato.

Deterministic and dependency-free (Python stdlib only); see PROVENANCE.md.

    python3 -I web/brand/horn/synth.py out.wav [--pitch 165] [--seconds 1.15]
"""
import argparse
import math
import random
import struct
import wave

RATE = 44100


def spectral_weight(freq: float) -> float:
    """Brass-like envelope: gentle tilt plus two fixed resonances (≈550 Hz, ≈1.8 kHz)."""
    tilt = (freq / 100.0) ** -0.35
    f1 = 1.0 / (1.0 + ((freq - 550.0) / 260.0) ** 2)
    f2 = 0.55 / (1.0 + ((freq - 1800.0) / 500.0) ** 2)
    rolloff = 1.0 / (1.0 + (freq / 3200.0) ** 6)
    return tilt * (0.25 + f1 + f2) * rolloff


def render(pitch: float, seconds: float, attack: float, release: float, seed: int) -> list[float]:
    rng = random.Random(seed)
    n = int(RATE * seconds)
    harmonics = [h for h in range(1, 40) if pitch * h < 6000]
    weights = [spectral_weight(pitch * h) for h in harmonics]
    # Fixed random phases make the waveform less "buzzy" without changing pitch.
    phases = [rng.uniform(0, 2 * math.pi) for _ in harmonics]
    out = []
    air = 0.0
    for i in range(n):
        t = i / RATE
        # Amplitude: soft raised-cosine attack, steady body, exponential-ish fade.
        if t < attack:
            amp = 0.5 - 0.5 * math.cos(math.pi * t / attack)
        elif t > seconds - release:
            x = max(0.0, (seconds - t) / release)
            amp = x * x
        else:
            amp = 1.0 - 0.06 * (t - attack) / max(1e-6, seconds - attack - release)  # tiny natural sag
        # Brightness: upper harmonics bloom over the first ~120 ms, as with brass.
        bloom = min(1.0, t / 0.12)
        s = 0.0
        for k, h in enumerate(harmonics):
            hb = 1.0 if h <= 3 else (0.35 + 0.65 * bloom)
            s += weights[k] * hb * math.sin(2 * math.pi * pitch * h * t + phases[k])
        air += 0.05 * (rng.uniform(-1, 1) - air)  # a whisper of breath
        out.append((s + 0.02 * air * bloom) * amp)
    return out


def write(path: str, samples: list[float], peak_dbfs: float = -3.0) -> None:
    peak = max(abs(x) for x in samples) or 1.0
    gain = (10 ** (peak_dbfs / 20)) / peak
    frames = b"".join(struct.pack("<h", int(max(-1.0, min(1.0, x * gain)) * 32767)) for x in samples)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(frames)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--pitch", type=float, default=165.0, help="fundamental in Hz (one note)")
    p.add_argument("--seconds", type=float, default=1.15)
    p.add_argument("--attack", type=float, default=0.08)
    p.add_argument("--release", type=float, default=0.35)
    p.add_argument("--seed", type=int, default=20261207)
    a = p.parse_args()
    write(a.out, render(a.pitch, a.seconds, a.attack, a.release, a.seed))
    print(f"wrote {a.out}: one note at {a.pitch:.1f} Hz, {a.seconds:.2f} s")


if __name__ == "__main__":
    main()
