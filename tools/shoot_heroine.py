# -*- coding: utf-8 -*-
"""
Screenshot + acceptance tool for the heroine's 3D-campus movement rework.

Captures, from file:// (no server):
 1. Tour frames: seekAutoplay at ~12 progress values over 0..1 (full 1280x800 frames).
 2. Close-ups of the heroine from 3 angles (front, 45 deg side, high oblique) at every
    tour stop AND at mid-route hot spots (archway opening, steps to sakura, dormitory
    passage / 108 steps, library terrace, descent to the pier, pier).
 3. One night-mood close-up.
 4. A contact sheet index.png tiling every shot with captions.

It also prints a JSON summary per shot (name, heroine world position, current animation).

Usage:
  python tools/shoot_heroine.py --out <dir>
"""

import argparse
import json
import math
import os
import sys
import time
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
URL = "file:///" + REPO.replace("\\", "/") + "/index.html"

# Hot spots (x, z) along the baked route, with a camera yaw (rad) pointing at open space.
HOTSPOTS = [
    ("archway_opening", 0.5, 15.5, 0.0),
    ("steps_to_sakura", 0.0, 6.5, 0.0),
    ("takeoff_before_dormitory", 1.6, 2.9, 0.0),
    ("flight_over_dormitory", 2.0, -1.2, 0.0),
    ("glide_into_courtyard", 4.3, -4.15, 0.0),
    ("courtyard", 6.5, -3.3, 0.0),
    ("glide_to_pier", 8.8, -5.45, math.pi / 2),
    ("pier_landing", 10.1, -7.9, math.pi / 2),
    ("pier", 13.0, -8.1, math.pi / 2),
]

STOP_IDS = ["archway", "sakura", "library", "lingbo"]

# 12 evenly spread frames plus extra frames around the two flights
TOUR_PROGRESS = sorted(set([round(i / 11.0, 4) for i in range(12)] + [0.24, 0.27, 0.30, 0.33, 0.36, 0.62, 0.66, 0.70]))


def rot(offset, yaw):
    dx, dy, dz = offset
    c, s = math.cos(yaw), math.sin(yaw)
    return [dx * c + dz * s, dy, -dx * s + dz * c]


def cam_for(hx, hy, hz, angle, yaw):
    # angle: 'front' | 'side45' | 'high'; pulled back far enough to frame her whole body (feet included)
    if angle == "front":
        off = rot([0.0, 1.25, 3.7], yaw)
        aim_y = 0.66
    elif angle == "side45":
        off = rot([2.6, 1.35, 2.6], yaw)
        aim_y = 0.66
    else:  # high oblique
        off = rot([1.5, 4.2, 3.0], yaw)
        aim_y = 0.5
    pos = [hx + off[0], hy + off[1], hz + off[2]]
    tgt = [hx, hy + aim_y, hz]
    return pos, tgt


def clear_cam(page, hx, hy, hz, angle, yaw, log):
    """Rotate around her (45 deg steps) until the camera has a clear line of sight to her chest."""
    chest = [hx, hy + 0.75, hz]
    for k in range(8):
        y2 = yaw + k * math.pi / 4
        pos, tgt = cam_for(hx, hy, hz, angle, y2)
        hit = page.evaluate(f"() => window.__WHU_COMPONENTS__.protagonist.lineOfSight({chest}, {pos})")
        if hit is None:
            if k:
                log.append(f"{angle}: rotated {k * 45} deg for a clear view")
            return pos, tgt
    log.append(f"{angle}: no clear angle found, using default")
    return cam_for(hx, hy, hz, angle, yaw)


def nearest_route_frac(route, x, z):
    if not route:
        return 0.0
    cum = [0.0] * len(route)
    total = 0.0
    for i in range(1, len(route)):
        dx = route[i][0] - route[i - 1][0]
        dz = route[i][2] - route[i - 1][2]
        total += math.hypot(dx, dz)
        cum[i] = total
    bi, bd = 0, 1e18
    for i, pt in enumerate(route):
        d = math.hypot(pt[0] - x, pt[2] - z)
        if d < bd:
            bd, bi = d, i
    return cum[bi] / total if total else 0.0


def make_contact_sheet(shots, out_dir):
    thumb = 400
    pad = 8
    label_h = 18
    cols = 6
    rows = math.ceil(len(shots) / cols)
    sheet = Image.new("RGB", (cols * (thumb + pad) + pad, rows * (thumb + pad + label_h) + pad), (24, 28, 40))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("arial.ttf", 13)
    except Exception:
        font = ImageFont.load_default()
    for i, (name, path) in enumerate(shots):
        r, c = divmod(i, cols)
        x = pad + c * (thumb + pad)
        y = pad + r * (thumb + pad + label_h)
        try:
            im = Image.open(path).convert("RGB")
            im.thumbnail((thumb, thumb))
            sheet.paste(im, (x, y))
        except Exception:
            draw.rectangle([x, y, x + thumb, y + thumb], fill=(60, 60, 70))
        draw.text((x, y + thumb + 2), name, fill=(235, 235, 245), font=font)
    sheet.save(os.path.join(out_dir, "index.png"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    out_dir = args.out
    os.makedirs(out_dir, exist_ok=True)

    shots = []          # (name, path) for the contact sheet
    summary = []        # per-shot JSON records

    with sync_playwright() as p:
        browser = p.chromium.launch(
            args=[
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--ignore-gpu-blocklist",
                "--use-gl=angle",
            ]
        )
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        page.set_default_timeout(180000)
        page_errors = []
        console_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

        page.goto(URL)
        page.wait_for_function(
            "window.__WHU_READY__ === true && !!window.__WHU_DEBUG__", timeout=90000
        )
        time.sleep(0.8)
        page.evaluate("() => { document.body.dataset.hideUi = 'true'; }")

        stops = page.evaluate("() => window.__WHU_DEBUG__.getAutoplayStops()")
        stop_t = {s["id"]: s["tStart"] for s in stops}
        route = page.evaluate("() => window.__WHU_COMPONENTS__.protagonist.getRoute()")
        stop_frac = page.evaluate("() => window.__WHU_COMPONENTS__.protagonist.getStopFracs()")

        def heroine_state():
            return page.evaluate(
                "() => {"
                "const g = window.__WHU_COMPONENTS__.protagonist;"
                "return { pos: g.group.position.toArray().map(n => +n.toFixed(3)),"
                " anim: g.getAnimState() };"
                "}"
            )

        # 1. Tour frames
        for idx, t in enumerate(TOUR_PROGRESS):
            page.evaluate(f"() => window.__WHU_DEBUG__.seekAutoplay({t})")
            page.evaluate("() => { document.body.dataset.hideUi = 'true'; }")
            time.sleep(0.25)
            name = f"tour_{idx:02d}_p{int(round(t * 100)):03d}"
            path = os.path.join(out_dir, name + ".png")
            page.screenshot(path=path)
            shots.append((name, path))
            summary.append({"name": name, "kind": "tour", "progress": round(t, 4), **heroine_state()})

        # 2. Close-ups at stops + hot spots
        locations = []
        for sid in STOP_IDS:
            fr = stop_frac.get(sid, 0.0)
            locations.append((sid, fr, 0.0))
        for name, hx, hz, yaw in HOTSPOTS:
            fr = page.evaluate(f"() => window.__WHU_COMPONENTS__.protagonist.routeFracNear({hx}, {hz})")
            locations.append((name, fr, yaw))

        for name, fr, yaw in locations:
            page.evaluate(
                f"() => window.__WHU_COMPONENTS__.protagonist.placeAtRouteFraction({fr})"
            )
            hx, hy, hz = page.evaluate(
                "() => window.__WHU_COMPONENTS__.protagonist.group.position.toArray()"
            )
            for angle in ["front", "side45", "high"]:
                fallback = []
                pos, tgt = clear_cam(page, hx, hy, hz, angle, yaw, fallback)
                if fallback:
                    print(f"[camera] {name}: {fallback[0]}")
                page.evaluate(
                    f"() => window.__WHU_DEBUG__.setCamera({pos}, {tgt}, {{ stage: 'explore', hideUi: true, fov: 30 }})"
                )
                time.sleep(0.2)
                shot_name = f"closeup_{name}_{angle}"
                path = os.path.join(out_dir, shot_name + ".png")
                page.screenshot(path=path)
                shots.append((shot_name, path))
                summary.append({"name": shot_name, "kind": "closeup", **heroine_state()})

        # 3. Night close-up (library stop)
        page.evaluate("() => window.__WHU_DEBUG__.setMood('night')")
        page.evaluate(
            f"() => window.__WHU_COMPONENTS__.protagonist.placeAtRouteFraction({stop_frac.get('library', 0.62)})"
        )
        hx, hy, hz = page.evaluate(
            "() => window.__WHU_COMPONENTS__.protagonist.group.position.toArray()"
        )
        pos, tgt = clear_cam(page, hx, hy, hz, "front", 0.0, [])
        page.evaluate(
            f"() => window.__WHU_DEBUG__.setCamera({pos}, {tgt}, {{ stage: 'explore', hideUi: true, fov: 30 }})"
        )
        time.sleep(0.2)
        night_name = "closeup_night_library"
        night_path = os.path.join(out_dir, night_name + ".png")
        page.screenshot(path=night_path)
        shots.append((night_name, night_path))
        summary.append({"name": night_name, "kind": "night", **heroine_state()})
        page.evaluate("() => window.__WHU_DEBUG__.setMood('amber')")

        # 4. New actions: each pose rendered in the scene (forced), then real-time free-mode behaviour
        def shoot_at(place_js, name, angle="front", yaw=0.0, kind="action"):
            page.evaluate(place_js)
            hx, hy, hz = page.evaluate("() => window.__WHU_COMPONENTS__.protagonist.group.position.toArray()")
            pos, tgt = clear_cam(page, hx, hy, hz, angle, yaw, [])
            page.evaluate(f"() => window.__WHU_DEBUG__.setCamera({pos}, {tgt}, {{ stage: 'explore', hideUi: true, fov: 30 }})")
            time.sleep(0.35)
            path = os.path.join(out_dir, name + ".png")
            page.screenshot(path=path)
            shots.append((name, path))
            summary.append({"name": name, "kind": kind, **heroine_state()})

        P = "window.__WHU_COMPONENTS__.protagonist"
        for act in ["walk", "wave", "look", "stretch", "sit", "read", "fly"]:
            shoot_at(f"() => {{ {P}.setAnchor('archway', true); {P}.setPoseOverride({{ anim: '{act}' }}); }}", f"action_{act}")
        page.evaluate(f"() => {P}.setPoseOverride(null)")

        # real time: reading at the library a few seconds after arriving
        page.evaluate(f"() => {P}.setAnchor('library', true)")
        time.sleep(3.5)
        shoot_at("() => 0", "live_library_reading", kind="live")
        # real time: sits down after standing still ~30 s at the archway
        page.evaluate(f"() => {P}.setAnchor('archway', true)")
        time.sleep(33)
        shoot_at("() => 0", "live_archway_sitting", kind="live")
        # real time: a trip archway -> sakura, ending in a calm walk (fixed overview-ish camera)
        page.evaluate(f"() => {P}.setAnchor('archway', true)")
        time.sleep(0.5)
        page.evaluate(f"() => {P}.setAnchor('sakura')")
        # high oblique from the south-east, clear of the archway's pillars and lintel
        page.evaluate("() => window.__WHU_DEBUG__.setCamera([11.0, 16.0, 17.0], [0.5, 0.8, 10.5], { stage: 'explore', hideUi: true, fov: 46 })")
        for k in range(8):
            time.sleep(1.4)
            name = f"live_trip_{k:02d}"
            path = os.path.join(out_dir, name + ".png")
            page.screenshot(path=path)
            shots.append((name, path))
            summary.append({"name": name, "kind": "live", **heroine_state()})

        browser.close()

    make_contact_sheet(shots, out_dir)

    report = {
        "url": URL,
        "pageErrors": page_errors,
        "consoleErrors": console_errors,
        "stops": stops,
        "stopFractions": stop_frac,
        "shotCount": len(shots),
        "shots": summary,
    }
    with open(os.path.join(out_dir, "shots.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print(json.dumps({
        "pageErrors": page_errors,
        "consoleErrors": console_errors,
        "shotCount": len(shots),
        "stopFractions": stop_frac,
    }, indent=2, ensure_ascii=False))
    print(f"Saved {len(shots)} shots + index.png + shots.json to {out_dir}")


if __name__ == "__main__":
    main()
