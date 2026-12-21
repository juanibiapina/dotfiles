#!/usr/bin/env python3
"""Synthesizes Dictate's sounds as WAV files. Usage: sounds.py <output folder>"""
import math
import struct
import sys
import wave

RATE = 44100


def note(hz, seconds, decay):
    """A soft note that fades out. A larger decay fades faster."""
    samples = []
    for i in range(int(RATE * seconds)):
        t = i / RATE
        phase = 2 * math.pi * hz * t
        # A short fade at both ends, or the note starts and ends with a click.
        level = min(1.0, t / 0.004) * min(1.0, (seconds - t) / 0.01) * math.exp(-t * decay)
        samples.append(level * (math.sin(phase) + 0.25 * math.sin(2 * phase)))
    return samples


def silence(seconds):
    return [0.0] * int(RATE * seconds)


SOUNDS = {
    "start": note(659, 0.07, 18) + note(880, 0.13, 16),
    "stop": note(880, 0.07, 18) + note(659, 0.13, 16),
    "lock": note(988, 0.05, 30) + silence(0.03) + note(988, 0.08, 25),
}

for name, samples in SOUNDS.items():
    peak = max(abs(sample) for sample in samples)
    with wave.open(f"{sys.argv[1]}/{name}.wav", "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(b"".join(struct.pack("<h", int(sample / peak * 0.3 * 32767)) for sample in samples))
