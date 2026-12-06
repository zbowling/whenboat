"""Cuts the WhenBoat leave-alert horn from a real boat-horn recording (stdlib only).

    python3 -I web/brand/horn/edit.py <source.wav> <out-dir>

The source recording is NOT committed (see PROVENANCE.md); convert the
owner-supplied MP3 to 44.1 kHz mono WAV first with afconvert."""
import math, struct, sys, wave

def read(path):
    w = wave.open(path); r = w.getframerate(); n = w.getnframes()
    return r, [v / 32768 for v in struct.unpack('<%dh' % n, w.readframes(n))]

def write(path, r, x, peak_dbfs=-3.0):
    p = max(abs(v) for v in x) or 1; g = 10 ** (peak_dbfs / 20) / p
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(r)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, v * g)) * 32767)) for v in x))

def cut(r, x, start, dur, fade_in=0.012, fade_out=0.3):
    seg = x[int(start * r):int((start + dur) * r)]
    n = len(seg); fi = int(fade_in * r); fo = int(fade_out * r)
    out = []
    for i, v in enumerate(seg):
        a = 1.0
        if i < fi: a = 0.5 - 0.5 * math.cos(math.pi * i / fi)
        if i > n - fo: t = (n - i) / fo; a *= t * t * (3 - 2 * t)  # smoothstep fade
        out.append(v * a)
    return out

def resample(x, factor):
    """Speed up by `factor` (pitch up). Linear interpolation is fine for a horn."""
    out = []; pos = 0.0
    while pos < len(x) - 1:
        i = int(pos); f = pos - i
        out.append(x[i] * (1 - f) + x[i + 1] * f); pos += factor
    return out

r, x = read(sys.argv[1]); out = sys.argv[2]
onset = 0.40
toot = cut(r, x, onset, 1.25, fade_out=0.32)
write(f'{out}/1-real-toot.wav', r, toot)
short = cut(r, x, onset, 0.42, fade_out=0.12)
gap = [0.0] * int(0.11 * r)
tt = short + gap + cut(r, x, onset + 0.9, 0.55, fade_in=0.02, fade_out=0.22)
write(f'{out}/2-toot-toot.wav', r, tt)
write(f'{out}/3-little-tug.wav', r, resample(tt, 2 ** (4 / 12)))  # +4 semitones
print('wrote 3 edits')
