"""Synthesizes the WhenBoat splash, the tiny sound a tapped boat or buoy makes
(motion spec section 17.1). Standard library only, a fixed seed: the same
bytes every run.

    python3 -I web/brand/splash/synth.py web/brand/splash/splash.wav

A 0.22 s burst of white noise, high-passed at 400 Hz, low-passed with a
cutoff that falls from 6 kHz to 1.5 kHz, with a 4 ms attack and an
exponential decay (tau 50 ms), peak-normalized to -12 dBFS. 44.1 kHz mono
16-bit PCM. Nothing is downloaded or sampled: see PROVENANCE.md."""
import math, random, struct, sys, wave

RATE = 44100
SECONDS = 0.22
SEED = 20261206
HIGH_PASS_HZ = 400.0
LOW_PASS_FROM_HZ = 6000.0
LOW_PASS_TO_HZ = 1500.0
ATTACK_S = 0.004
DECAY_TAU_S = 0.050
TAIL_S = 0.010  # the last 10 ms fade to exactly zero, so the end never clicks
PEAK_DBFS = -12.0

def alpha(hz):
    """A one-pole filter's coefficient for a cutoff."""
    return 1 - math.exp(-2 * math.pi * hz / RATE)

def synth():
    rng = random.Random(SEED)
    n = int(SECONDS * RATE)
    hp = alpha(HIGH_PASS_HZ)
    low = [0.0, 0.0]   # the high-pass is the input minus two cascaded low-passes at 400 Hz
    lp = [0.0, 0.0]    # two cascaded low-passes with the falling cutoff
    out = []
    for i in range(n):
        t = i / RATE
        x = rng.uniform(-1, 1)
        for k in range(2):
            low[k] += hp * (x - low[k])
            x -= low[k]
        # The cutoff falls exponentially from 6 kHz to 1.5 kHz across the burst.
        a = alpha(LOW_PASS_FROM_HZ * (LOW_PASS_TO_HZ / LOW_PASS_FROM_HZ) ** (i / (n - 1)))
        for k in range(2):
            lp[k] += a * (x - lp[k])
            x = lp[k]
        env = min(1.0, t / ATTACK_S) * math.exp(-max(0.0, t - ATTACK_S) / DECAY_TAU_S)
        env *= min(1.0, (SECONDS - t) / TAIL_S)
        out.append(x * env)
    return out

def write(path, x):
    gain = 10 ** (PEAK_DBFS / 20) / max(abs(v) for v in x)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', round(v * gain * 32767)) for v in x))

if __name__ == '__main__':
    write(sys.argv[1], synth())
