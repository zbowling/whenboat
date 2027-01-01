"""Checks row.py on made-up streets: fronts of known homes, seen with a camera whose place drifts. python3 test_row.py"""
import numpy as np
import row


def street(rng, homes, off, drift, blur=.5, alike=False):
    """A row of homes, and what was read of most of them: every place is off by a few metres that change slowly."""
    wide = np.full(homes, 8.) if alike else rng.uniform(6, 13, homes)
    gap = np.full(homes, 3.) if alike else rng.uniform(1.5, 6, homes)
    left = np.cumsum(wide + gap) - wide - gap
    walls = [(l + w / 2, w, alike or bool(rng.random() < .6)) for l, w in zip(left, wide)]
    shift, reads, true = off, [], []
    for j, (at, w, roof) in enumerate(walls):
        shift += rng.normal(0, drift)
        if rng.random() < .8:
            reads.append((at + shift + rng.normal(0, blur), w + rng.normal(0, blur), roof != bool(rng.random() < .1)))
            true.append(j)
    return reads, walls, true


def rate(**how):
    rng, right, wrong, every = np.random.default_rng(7), 0, 0, 0
    for _ in range(60):
        reads, walls, true = street(rng, 14, rng.uniform(-9, 9), **how)
        for j, k in zip(row.match(reads, walls), true):
            right, wrong, every = right + (j == k), wrong + (j is not None and j != k), every + 1
    return right / every, wrong / every


if __name__ == "__main__":
    right, wrong = rate(drift=.5)
    print(f"different homes: {right:.0%} right, {wrong:.1%} wrong, the rest left out")
    assert right > .9 and wrong < .02
    # Nothing tells these apart but the ends of the row, so most have to be left out.
    right, wrong = rate(drift=.5, alike=True)
    print(f"homes that are all alike: {right:.0%} right, {wrong:.1%} wrong, the rest left out")
    assert wrong < .05
    print("row: ok")
