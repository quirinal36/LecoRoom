"""Joins photographs taken out of the east window into the one picture the tour shows outside it.

    pip install opencv-python-headless numpy pillow
    python scripts/street-photo.py room_imgs/20261217_151413.jpg room_imgs/20261217_151417.jpg

The photographs must be taken from one spot, each overlapping the first, and the first must look
across the road with the road running left to right: the road runs north to south in the plan, so
that photograph faces east. The picture is laid out by compass bearing and height above the horizon,
so the tour can ask what lies in any direction from that spot; where no photograph reaches, it is
clear. Writes src/tour/street-day.webp and what it spans beside it.
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

# Pixels to a degree of the finished picture, and how far it fades out at its edges, in degrees.
density = 24
fade = 2.5
# The second photograph has our own building's signboard down its right side: only the columns
# left of it are used.
trim = {1: 3690}
tour = Path(__file__).resolve().parent.parent / 'src' / 'tour'


def rays(points, focal, centre):
    v = np.column_stack([(points - centre) / focal, np.ones(len(points))])
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def turn(first, other):
    """How `other` is turned against `first`, and the focal length both were taken with."""
    sift = cv2.SIFT_create(12000)
    found = [sift.detectAndCompute(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), None) for im in (first, other)]
    (ka, da), (kb, db) = found
    pairs = [m for m, n in cv2.BFMatcher().knnMatch(db, da, k=2) if m.distance < 0.72 * n.distance]
    pb = np.float64([kb[m.queryIdx].pt for m in pairs])
    pa = np.float64([ka[m.trainIdx].pt for m in pairs])
    _, kept = cv2.findHomography(pb, pa, cv2.RANSAC, 3.0)
    pa, pb = pa[kept.ravel() > 0], pb[kept.ravel() > 0]
    h, w = first.shape[:2]
    centre = np.array([w / 2, h / 2])

    def fit(focal):
        ra, rb = rays(pa, focal, centre), rays(pb, focal, centre)
        u, _, vt = np.linalg.svd(ra.T @ rb)
        rotation = u @ np.diag([1, 1, np.sign(np.linalg.det(u @ vt))]) @ vt
        q = rb @ rotation.T
        miss = np.linalg.norm(q[:, :2] / q[:, 2:] * focal + centre - pa, axis=1)
        return rotation, np.sqrt((miss**2).mean())

    # A camera that only turns shows the same picture again, shifted as its focal length dictates.
    focal = min(np.arange(w * 0.25, w * 0.6, 2.0), key=lambda f: fit(f)[1])
    rotation, miss = fit(focal)
    print(f'  {len(pa)} matches, focal length {focal:.0f} px, off by {miss:.1f} px')
    return rotation, focal


def upright(photos, turns, focal):
    """The first camera's place in the street: which way is up, and which way the road runs."""
    h, w = photos[0].shape[:2]
    centre = np.array([w / 2, h / 2])
    finder = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
    normals, lengths, slopes = [], [], []
    for im, rotation in zip(photos, turns):
        small = cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (w // 2, h // 2), interpolation=cv2.INTER_AREA)
        lines = finder.detect(small)[0].reshape(-1, 4) * 2
        p, q = lines[:, :2], lines[:, 2:]
        long = np.linalg.norm(q - p, axis=1) > 70
        p, q = p[long], q[long]
        # Every straight edge lies in a plane through the camera; what it is parallel to lies in it too.
        n = np.cross(rays(p, focal, centre) @ rotation.T, rays(q, focal, centre) @ rotation.T)
        normals.append(n / np.linalg.norm(n, axis=1, keepdims=True))
        lengths.append(np.linalg.norm(q - p, axis=1))
        slopes.append(np.degrees(np.arctan2(np.abs(q[:, 1] - p[:, 1]), np.abs(q[:, 0] - p[:, 0]))))
    normals, lengths, slopes = np.vstack(normals), np.concatenate(lengths), np.concatenate(slopes)

    def agreed(n, weight, rounds):
        dice = np.random.default_rng(1)
        best, most = None, 0
        for _ in range(rounds):
            i, j = dice.choice(len(n), 2, replace=False)
            v = np.cross(n[i], n[j])
            if np.linalg.norm(v) < 1e-3:
                continue
            v /= np.linalg.norm(v)
            score = weight[np.abs(n @ v) < 0.004].sum()
            if score > most:
                best, most = v, score
        for _ in range(5):
            near = np.abs(n @ best) < 0.004
            v = np.linalg.svd(n[near] * weight[near][:, None])[2][-1]
            best = v if v @ best > 0 else -v
        return best

    steep = slopes > 70
    up = agreed(normals[steep], lengths[steep], 4000)
    up = -up if up[1] > 0 else up
    # Of the level edges, most are kerbs, lane lines and the cornices of the arcade: the road's direction.
    level = np.cross(up, normals[~steep])
    level /= np.linalg.norm(level, axis=1, keepdims=True)
    right = np.cross(up, [0, 0, 1.0])
    right = (-right if right[0] < 0 else right) / np.linalg.norm(right)
    ahead = np.cross(right, up)
    ahead = -ahead if ahead[2] < 0 else ahead
    bearing = np.degrees(np.arctan2(level @ right, level @ ahead)) % 180
    counts, edges = np.histogram(bearing, bins=360, range=(0, 180), weights=lengths[~steep])
    near = np.abs(bearing - edges[np.argmax(counts)]) < 2.5
    road = agreed(normals[~steep][near], lengths[~steep][near], 2000)
    road -= up * (road @ up)
    road /= np.linalg.norm(road)
    road = -road if road @ right < 0 else road
    # Rows: east, up and south as the first camera sees them.
    return np.vstack([np.cross(up, road), up, road])


def main(paths):
    photos = [cv2.imread(p) for p in paths]
    h, w = photos[0].shape[:2]
    centre = np.array([w / 2, h / 2])
    turns, focal = [np.eye(3)], None
    for other in photos[1:]:
        rotation, f = turn(photos[0], other)
        turns.append(rotation)
        focal = focal or f
    street = upright(photos, turns, focal)
    # From the street to each camera.
    views = [(street @ rotation).T for rotation in turns]
    for path, view in zip(paths, views):
        x, y, z = view[2]
        print(f'  {Path(path).name} looks {np.degrees(np.arctan2(x, -z)):.1f} from north, {np.degrees(np.arcsin(y)):+.1f} up')

    # What each photograph reaches, to size the picture.
    reach = []
    for i, view in enumerate(views):
        side = np.linspace(0, 1, 200)
        last = trim.get(i, w)
        rim = np.concatenate(
            [np.column_stack([side * last, side * 0]), np.column_stack([side * last, side * 0 + h])]
            + [np.column_stack([side * 0 + x, side * h]) for x in (0, last)]
        )
        d = rays(rim, focal, centre) @ view
        reach.append(np.column_stack([np.degrees(np.arctan2(d[:, 0], -d[:, 2])) % 360, np.degrees(np.arcsin(d[:, 1]))]))
    reach = np.vstack(reach)
    west, east = np.floor(reach[:, 0].min()), np.ceil(reach[:, 0].max())
    low, high = np.floor(reach[:, 1].min()), np.ceil(reach[:, 1].max())
    width, tall = int((east - west) * density), int((high - low) * density)
    print(f'  bearings {west:.0f} to {east:.0f}, {low:.0f} to {high:.0f} above the horizon: {width} x {tall}')

    # Drawn at twice the size and halved, so that no detail of the photographs is skipped.
    fine = 2
    b = np.radians(west + (np.arange(width * fine) + 0.5) / (density * fine))
    e = np.radians(high - (np.arange(tall * fine) + 0.5) / (density * fine))
    b, e = np.meshgrid(b, e)
    look = np.stack([np.sin(b) * np.cos(e), np.sin(e), -np.cos(b) * np.cos(e)], -1).astype(np.float32)
    drawn, weights, angles = [], [], []
    for i, (im, view) in enumerate(zip(photos, views)):
        d = look @ view.T.astype(np.float32)
        ahead = d[..., 2] > 0.05
        u = np.where(ahead, d[..., 0] / np.maximum(d[..., 2], 0.05) * focal + centre[0], -9).astype(np.float32)
        v = np.where(ahead, d[..., 1] / np.maximum(d[..., 2], 0.05) * focal + centre[1], -9).astype(np.float32)
        part = cv2.remap(im, u, v, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        inside = (np.minimum(np.minimum(u, trim.get(i, w) - 1 - u), np.minimum(v, h - 1 - v)) > 6).astype(np.float32)
        size = (width, tall)
        drawn.append((cv2.resize(part, size, interpolation=cv2.INTER_AREA).astype(np.float32) / 255) ** 2.2)
        weights.append(cv2.resize(inside, size, interpolation=cv2.INTER_AREA) > 0.999)
        angles.append(cv2.resize(np.degrees(np.arccos(np.clip(d[..., 2], -1, 1))), size, interpolation=cv2.INTER_AREA))

    # Each direction is taken from the photograph that looks most squarely at it. Where two meet they
    # are matched in brightness and colour, and cross over within a few degrees.
    picture = drawn[0].copy()
    cover = weights[0].copy()
    off = angles[0].copy()
    for part, has, angle in zip(drawn[1:], weights[1:], angles[1:]):
        lead = angle - off
        both = cover & has & (np.abs(lead) < 10)
        gain = picture[both].mean(0) / part[both].mean(0)
        print('  matched by', np.round(gain, 3))
        part = part * gain ** (1 - np.clip(-lead / 45, 0, 1))[..., None]
        share = np.clip(0.5 - lead / 4, 0, 1)
        share = np.where(has, np.where(cover, share * share * (3 - 2 * share), 1), 0)
        picture = picture * (1 - share[..., None]) + part * share[..., None]
        off = np.where(share > 0.5, angle, off)
        cover |= has

    # Clear outside what was photographed, fading in over the last few degrees.
    edge = np.pad(cover, 1)
    inner = cv2.distanceTransform(edge.astype(np.uint8), cv2.DIST_L2, 5)[1:-1, 1:-1]
    t = np.clip(inner / (fade * density), 0, 1)
    alpha = t * t * (3 - 2 * t)
    # Where nothing was photographed the colours beside it are carried on, so that no dark fringe
    # shows when the picture is seen small.
    levels = [(picture * cover[..., None], cover.astype(np.float32))]
    while min(levels[-1][1].shape) > 2:
        colour, mask = levels[-1]
        half = (max(1, mask.shape[1] // 2), max(1, mask.shape[0] // 2))
        levels.append((cv2.resize(colour, half, interpolation=cv2.INTER_AREA), cv2.resize(mask, half, interpolation=cv2.INTER_AREA)))
    colour, mask = levels[-1]
    filled = colour / np.maximum(mask, 1e-6)[..., None]
    for colour, mask in reversed(levels[:-1]):
        grown = cv2.resize(filled, (mask.shape[1], mask.shape[0]), interpolation=cv2.INTER_LINEAR)
        filled = colour + grown * (1 - mask[..., None])
    rgb = np.clip(filled, 0, 1) ** (1 / 2.2)
    rgba = np.dstack([rgb[..., ::-1], alpha])
    out = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA')
    out.save(tour / 'street-day.webp', quality=86, method=6, exact=True)
    (tour / 'street-day.json').write_text(json.dumps({'bearing': [west, east], 'rise': [low, high]}) + '\n')
    print(f'  wrote street-day.webp, {(tour / "street-day.webp").stat().st_size // 1024} KB')


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1:])
