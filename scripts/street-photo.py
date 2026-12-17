"""Joins photographs taken out of the east window into the one picture the tour shows outside it.

    pip install opencv-python-headless numpy pillow
    python scripts/street-photo.py room_imgs/20261217_151413.jpg room_imgs/20261217_151417.jpg

The photographs must be taken from one spot, each overlapping the first, and the first must look
across the road with the road running left to right: the road runs north to south in the plan, so
that photograph faces east. The picture is laid out by compass bearing and height above the horizon,
so the tour can ask what lies in any direction from that spot; where no photograph reaches, it is
clear. Writes src/tour/street-day.webp and, beside it, what it spans and the colour of its sky,
and street-post.webp, the lamp post in front of it on its own.
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

# Pixels to a degree of the finished picture, and how far it fades out at its edges, in degrees.
density = 24
fade = 4
# The tour lights the street as brightly as its sky (`look.sky` in src/mapper/daylight.ts), and the
# photographs are graded here to sit in that light: a phone lifts the shadows of what it
# photographs and leaves a cloudy day a little cold and grey.
grade = {'contrast': 1.12, 'saturation': 1.1, 'tint': (1.02, 1.0, 0.97), 'level': 0.92}
# The second photograph has our own building's signboard down its right side: only the columns
# left of it are used.
trim = {1: 3690}
# The lamp post on the kerb below the window stands too near to lie on the street with the rest:
# seen from anywhere but where it was photographed it would sprawl across the road. It is cut out
# to stand upright in the tour on its own, and what it hid is filled from either side. Its outline,
# as bearings and degrees above the horizon: the pole's two sides and its flat top, the arm from
# the lamp to the pole and how thick it is, the lamp, and the banner bracket low down.
post = {
    'pole': [99.19, 100.15, -2.96],
    'arm': [[97.46, -3.25], [99.13, -4.95], 0.64],
    'lamp': [[96.04, -3.33], [96.48, -2.6], [97.0, -2.5], [97.63, -2.54], [97.94, -2.81], [98.04, -3.17],
             [97.31, -3.33], [96.69, -3.49], [96.06, -3.44]],
    'bracket': [[98.9, -29.83], [100.29, -30.88]],
    'stick': [[99.25, -30.25], [99.71, -31.45]],
    # Where the photographs stop beneath it.
    'foot': -31.45,
}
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


def stand(rgb, west, high):
    """Takes the lamp post out of the picture: the picture without it, the post on its own with its
    outline in its alpha, and what that spans."""
    tall, width = rgb.shape[:2]
    fine = 4
    at = lambda b, r: ((b - west) * density * fine, (high - r) * density * fine)
    outline = np.zeros((tall * fine, width * fine), np.uint8)
    box = lambda a, b: [a, (b[0], a[1]), b, (a[0], b[1])]
    left, right, top = post['pole']
    (arm, pole, thick), foot = post['arm'], post['foot']
    for shape in [box((left, top), (right, foot)), post['lamp'], box(*post['bracket']), box(*post['stick'])]:
        cv2.fillPoly(outline, [np.round([at(*p) for p in shape]).astype(np.int32)], 255)
    ends = [tuple(np.round(at(*p)).astype(int)) for p in (arm, pole)]
    cv2.line(outline, *ends, 255, int(thick * density * fine))
    alpha = cv2.resize(outline, (width, tall), interpolation=cv2.INTER_AREA).astype(np.float32) / 255

    # Row by row, each gap is filled with what lies to its left and to its right, mirrored across
    # its edges and crossing over from one to the other: the kerbs, rails and cornices the post
    # stood in front of run on across it. A mirror that would reach into the next gap reaches past
    # it, and a little more than the outline goes, for the soft edge the camera gave it.
    hole = cv2.dilate((alpha > 0).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    clean = rgb.copy()
    for y in np.nonzero(hole.any(1))[0]:
        xs = np.nonzero(hole[y])[0]
        free = np.nonzero(~hole[y])[0]
        for run in np.split(xs, np.nonzero(np.diff(xs) > 1)[0] + 1):
            a, b, n = run[0], run[-1], len(run)
            before, after = free[free < a][::-1][:n], free[free > b][:n]
            before, after = [np.pad(s, (0, n - len(s)), mode='edge') for s in (before, after)]
            share = ((np.arange(n) + 0.5) / n)[:, None]
            clean[y, a : b + 1] = rgb[y, before] * (1 - share) + rgb[y, after[::-1]] * share

    ys, xs = np.nonzero(alpha > 0)
    x0, x1, y0, y1 = xs.min() - 2, xs.max() + 3, ys.min() - 2, ys.max() + 3
    cutout = np.dstack([rgb[y0:y1, x0:x1, ::-1], alpha[y0:y1, x0:x1]])
    span = {
        'bearing': [round(west + x0 / density, 3), round(west + x1 / density, 3)],
        'rise': [round(high - y1 / density, 3), round(high - y0 / density, 3)],
        # The pole's middle, which it stands on.
        'axis': round((left + right) / 2, 3),
    }
    return clean, cutout, span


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
    filled = np.clip(filled, 0, 1) ** grade['contrast']
    grey = (filled * [0.0722, 0.7152, 0.2126]).sum(-1, keepdims=True)
    filled = (grey + (filled - grey) * grade['saturation']) * grade['tint'][::-1] * grade['level']
    rgb = np.clip(filled, 0, 1) ** (1 / 2.2)
    rgb, cutout, standing = stand(rgb, west, high)
    rgba = np.dstack([rgb[..., ::-1], alpha])
    out = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA')
    out.save(tour / 'street-day.webp', quality=86, method=6, exact=True)
    Image.fromarray((cutout * 255 + 0.5).astype(np.uint8), 'RGBA').save(tour / 'street-post.webp', lossless=True)
    # The sky the tour paints where no photograph reaches takes its colours from the photographed
    # one: low over the roofs and high up. Of what was photographed there, the brighter half is sky.
    rise = high - (np.arange(tall) + 0.5) / density
    def sky(lowest, highest):
        band = filled[(rise >= lowest) & (rise <= highest)][alpha[(rise >= lowest) & (rise <= highest)] > 0.99]
        light = band.sum(-1)
        return [round(float(v), 3) for v in (band[light >= np.median(light)].mean(0)[::-1] ** (1 / 2.2))]
    span = {
        'bearing': [west, east],
        'rise': [low, high],
        'sky': [sky(10, 22), sky(high - 12, high - 2)],
        'post': standing,
    }
    (tour / 'street-day.json').write_text(json.dumps(span) + '\n')
    print(f'  wrote street-day.webp, {(tour / "street-day.webp").stat().st_size // 1024} KB')


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1:])
