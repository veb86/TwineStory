"""Generate two small looping environmental sounds for the first chapter."""
from math import cos, pi
from pathlib import Path
from random import Random
import wave

folder = Path(__file__).resolve().parents[1] / "worlds/lighthouse/chapter_01"
rng = Random(7)
for name, smoothing in [("wind", .94), ("surf", .7)]:
    with wave.open(str(folder / (name + ".wav")), "wb") as output:
        output.setparams((1, 1, 8000, 0, "NONE", ""))
        samples = bytearray()
        value = 0
        for i in range(32000):
            value = smoothing * value + rng.uniform(-1, 1)
            swell = (1 - cos(2 * pi * i / 32000)) / 2
            samples.append(round(128 + 15 * value * swell))
        output.writeframes(samples)
