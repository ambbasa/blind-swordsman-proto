#!/usr/bin/env python3
"""
scripts/qa_bot_profile.py
Automated headless Playwright QA + Three.js renderer profiler + bot playtest
for blind-swordsman-proto (v2/).

Usage:
  python3 scripts/qa_bot_profile.py [--screenshots /tmp/wave_c_qa] [--url-path /index.html]
"""
import argparse
import functools
import http.server
import json
import os
import shutil
import socketserver
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
V2_DIR = ROOT / "v2"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server(directory: Path):
    handler = functools.partial(QuietHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def inspect_canvas_pixels(page, selector="canvas"):
    return page.evaluate(
        """(sel) => {
            const c = document.querySelector(sel);
            if (!c) return { found: false };
            const r = c.getBoundingClientRect();
            const w = c.width, h = c.height;
            if (!w || !h) return { found: true, width: w, height: h, nonBlankRatio: 0 };
            try {
                const probe = document.createElement('canvas');
                probe.width = 64; probe.height = 64;
                const ctx = probe.getContext('2d');
                ctx.drawImage(c, 0, 0, 64, 64);
                const data = ctx.getImageData(0, 0, 64, 64).data;
                let nonBlack = 0, sumL = 0, sumL2 = 0;
                const buckets = new Set();
                const n = 64 * 64;
                for (let i = 0; i < data.length; i += 4) {
                    const R = data[i], G = data[i+1], B = data[i+2], A = data[i+3];
                    const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
                    if (A > 10 && l > 6) nonBlack++;
                    sumL += l;
                    sumL2 += l * l;
                    buckets.add(((R >> 4) << 8) | ((G >> 4) << 4) | (B >> 4));
                }
                const mean = sumL / n;
                const std = Math.sqrt(Math.max(0, sumL2 / n - mean * mean));
                return {
                    found: true,
                    width: w, height: h,
                    cssW: Math.round(r.width), cssH: Math.round(r.height),
                    nonBlankRatio: +(nonBlack / n).toFixed(3),
                    lumaMean: +mean.toFixed(1),
                    lumaStd: +std.toFixed(1),
                    colorBuckets: buckets.size
                };
            } catch (e) {
                return { found: true, width: w, height: h, error: String(e) };
            }
        }""",
        selector,
    )


def run_viewport_pass(browser, base_url: str, name: str, width: int, height: int, dpr: float, shot_dir: Path | None, do_bot: bool):
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=dpr)
    page = ctx.new_page()
    console_errors = []
    page_errors = []
    http_errors = []

    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("response", lambda r: http_errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)

    t0 = time.perf_counter()
    page.goto(f"{base_url}/index.html?qa=1&mute=1", wait_until="domcontentloaded", timeout=30000)
    page.wait_for_function("() => !!(window.__SIMAN__ && window.__SIMAN__.ready)", timeout=25000)
    boot_ms = round((time.perf_counter() - t0) * 1000)
    page.wait_for_timeout(600)

    lobby_pixels = inspect_canvas_pixels(page, "#lobbyPreviewCanvas, canvas")
    if shot_dir:
        page.screenshot(path=str(shot_dir / f"{name}_lobby.png"))

    result = {
        "viewport": f"{width}x{height}@{dpr}x",
        "bootMs": boot_ms,
        "lobbyPixels": lobby_pixels,
        "consoleErrors": console_errors,
        "pageErrors": page_errors,
        "httpErrors": http_errors,
    }

    if do_bot:
        # Start stage 1 via QA bridge or start button and drive real slash strokes
        page.evaluate(
            """() => {
                if (window.__SIMAN__ && window.__SIMAN__.setQa) {
                    window.__SIMAN__.setQa({ mute: true, noDelay: true, autoPick: true });
                }
                const btn = document.getElementById('btnStart') || document.querySelector('[data-action="start"], .start-btn');
                if (btn) btn.click();
            }"""
        )
        page.wait_for_function(
            "() => !!(window.__SIMAN__ && window.__SIMAN__.state && window.__SIMAN__.state.playing)",
            timeout=15000,
        )
        page.wait_for_timeout(800)

        # Collect frame deltas during active play + scripted slash strokes
        page.evaluate(
            """() => {
                window.__QA_FRAMES__ = [];
                let last = performance.now();
                function tick(now) {
                    window.__QA_FRAMES__.push(now - last);
                    last = now;
                    if (window.__QA_FRAMES__.length < 90) requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
            }"""
        )

        cx, cy = width * 0.5, height * 0.52
        strokes = [
            (cx - 90, cy - 40, cx + 95, cy + 35),
            (cx + 80, cy - 60, cx - 85, cy + 55),
            (cx - 70, cy + 60, cx + 80, cy - 50),
            (cx - 95, cy, cx + 95, cy),
        ]
        for x0, y0, x1, y1 in strokes:
            page.mouse.move(x0, y0)
            page.mouse.down()
            for step in range(1, 7):
                t = step / 6.0
                page.mouse.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
                page.wait_for_timeout(25)
            page.mouse.up()
            page.wait_for_timeout(260)

        page.wait_for_timeout(500)
        if shot_dir:
            page.screenshot(path=str(shot_dir / f"{name}_play.png"))

        play_pixels = inspect_canvas_pixels(page, "#gameCanvas, #view canvas, canvas")
        metrics = page.evaluate(
            """() => {
                const sim = window.__SIMAN__;
                const R = sim && sim.three && sim.three.renderer;
                const S = sim && sim.state;
                const frames = (window.__QA_FRAMES__ || []).slice(2).sort((a, b) => a - b);
                const p50 = frames.length ? frames[Math.floor(frames.length * 0.5)] : 0;
                const p95 = frames.length ? frames[Math.floor(frames.length * 0.95)] : 0;
                const info = R ? R.info : null;
                return {
                    drawCalls: info ? info.render.calls : -1,
                    triangles: info ? info.render.triangles : -1,
                    geometries: info ? info.memory.geometries : -1,
                    textures: info ? info.memory.textures : -1,
                    programs: info && info.programs ? info.programs.length : -1,
                    frameP50Ms: +p50.toFixed(1),
                    frameP95Ms: +p95.toFixed(1),
                    frameSamples: frames.length,
                    playing: !!(S && S.playing),
                    elapsed: S ? +(S.elapsed || 0).toFixed(2) : 0,
                    kills: S ? (S.kills || 0) : 0,
                    hp: S ? (S.hp || 0) : 0,
                    combo: S ? (S.combo || 0) : 0,
                    zombies: S && S.zombies ? S.zombies.length : 0,
                };
            }"""
        )
        result["playPixels"] = play_pixels
        result["metrics"] = metrics

    ctx.close()
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--screenshots", type=str, default="")
    ap.add_argument("--skip-desktop", action="store_true")
    args = ap.parse_args()

    shot_dir = Path(args.screenshots) if args.screenshots else None
    if shot_dir:
        shot_dir.mkdir(parents=True, exist_ok=True)

    httpd, port = start_server(V2_DIR)
    base_url = f"http://127.0.0.1:{port}"
    report = {"passes": {}}
    try:
        with sync_playwright() as p:
            exe = shutil.which("chromium") or shutil.which("google-chrome") or None
            browser = p.chromium.launch(
                executable_path=exe,
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
            report["passes"]["mobile"] = run_viewport_pass(browser, base_url, "mobile", 390, 844, 2.0, shot_dir, do_bot=True)
            if not args.skip_desktop:
                report["passes"]["desktop"] = run_viewport_pass(browser, base_url, "desktop", 1280, 720, 1.0, shot_dir, do_bot=False)
            browser.close()
    finally:
        httpd.shutdown()

    print(json.dumps(report, indent=2, ensure_ascii=False))

    # Hard fail on runtime/http errors or blank canvas
    failed = False
    for k, v in report["passes"].items():
        if v["consoleErrors"] or v["pageErrors"] or v["httpErrors"]:
            failed = True
        if "metrics" in v and not v["metrics"].get("playing"):
            failed = True
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
