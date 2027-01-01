"""Checks row.py on made-up streets: fronts of known homes, seen with a camera whose place drifts. python3 test_row.py"""
import numpy as np
import row


def street(rng, homes, off, drift, blur=.5, alike=False, hidden=0):
    """A row of homes, and what was read of most of them: every place is off by a few metres that change slowly. `hidden` is the share of homes with up to a third behind a tree."""
    wide = np.full(homes, 8.) if alike else rng.uniform(6, 13, homes)
    gap = np.full(homes, 3.) if alike else rng.uniform(1.5, 6, homes)
    left = np.cumsum(wide + gap) - wide - gap
    walls = [(l + w / 2, w, alike or bool(rng.random() < .6)) for l, w in zip(left, wide)]
    shift, reads, true = off, [], []
    for j, (at, w, roof) in enumerate(walls):
        shift += rng.normal(0, drift)
        if rng.random() < .8:
            less = w * rng.uniform(.1, .33) if hidden and rng.random() < hidden else 0
            reads.append((at + shift + rng.choice((-1, 1)) * less / 2 + rng.normal(0, blur), w - less + rng.normal(0, blur), roof != bool(rng.random() < .1)))
            true.append(j)
    return reads, walls, true


def rate(**how):
    rng, right, wrong, every, kinds = np.random.default_rng(7), 0, 0, 0, {}
    for _ in range(60):
        reads, walls, true = street(rng, 14, rng.uniform(-9, 9), **how)
        judged = row.judge(reads, walls)
        for (j, why, _), k in zip(judged, true):
            kinds.setdefault(why, [0, 0])[j == k] += 1
        for j, k in zip(row.match(reads, walls), true):
            right, wrong, every = right + (j == k), wrong + (j is not None and j != k), every + 1
    return right / every, wrong / every, kinds


if __name__ == "__main__":
    right, wrong, kinds = rate(drift=.5)
    print(f"different homes: {right:.0%} right, {wrong:.1%} wrong, the rest left out")
    assert right > .9 and wrong < .02
    # Nothing tells these apart but the ends of the row, so most have to be left out.
    right, wrong, kinds = rate(drift=.5, alike=True)
    print(f"homes that are all alike: {right:.0%} right, {wrong:.1%} wrong, the rest left out")
    assert wrong < .05
    for share in (.3, .6):
        right, wrong, kinds = rate(drift=.5, hidden=share)
        print(f"{share:.0%} partly behind trees: {right:.0%} right, {wrong:.1%} wrong; [wrong, right] by reason: {kinds}")
        assert wrong < .02
    right, wrong, kinds = rate(drift=1.2, hidden=.5)
    print(f"trees and a camera that drifts more: {right:.0%} right, {wrong:.1%} wrong; {kinds}")
    stands = lambda tall, top, *gables: row.stands(dict(foot=.5, top=top + .5, gables=[[0, 8, z + .5] for z in gables]), tall)
    assert stands(6, 5.5) and not stands(2.5, 4.4) and not stands(6.3, 2.8) and stands(6.3, 3.2, 5.5), "a story more or less is another house"
    print("row: ok")
