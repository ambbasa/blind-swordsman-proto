#!/usr/bin/env python3
"""Bump cache-busting version (?v=vXXX and siman-vXXX) across v2/ and run verification checks.

Usage:
    python3 scripts/bump_version.py v154
    python3 scripts/bump_version.py v154 --sync-stale
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
V2 = ROOT / "v2"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="Target version tag, e.g. v154")
    parser.add_argument("--sync-stale", action="store_true", help="Also update older pinned ?v=v0XX tags")
    parser.add_argument("--skip-tests", action="store_true", help="Skip node --check and unit tests")
    args = parser.parse_args()

    ver = args.version.strip()
    if not re.fullmatch(r"v\d+", ver):
        raise SystemExit(f"Invalid version format: {ver} (expected e.g. v154)")

    # Detect current main cache version from v2/sw.js
    sw_path = V2 / "sw.js"
    sw_txt = sw_path.read_text(encoding="utf-8")
    m = re.search(r"siman-(v\d+)", sw_txt)
    if not m:
        raise SystemExit("Could not find siman-vXXX in v2/sw.js")
    old_ver = m.group(1)

    targets = sorted(V2.glob("*.html")) + sorted((V2 / "css").rglob("*.css")) + [sw_path] + sorted((V2 / "js").rglob("*.js"))
    updated = []
    stale = []
    for path in targets:
        txt = path.read_text(encoding="utf-8")
        if args.sync_stale:
            new_txt = re.sub(r"\?v=v\d+", f"?v={ver}", txt)
            new_txt = re.sub(r"siman-v\d+", f"siman-{ver}", new_txt)
        else:
            new_txt = txt.replace(f"?v={old_ver}", f"?v={ver}").replace(f"siman-{old_ver}", f"siman-{ver}")
        if new_txt != txt:
            path.write_text(new_txt, encoding="utf-8")
            updated.append(str(path.relative_to(ROOT)))
        # Check remaining older ?v= tags
        rem = sorted(set(re.findall(r"\?v=v\d+", new_txt)) - {f"?v={ver}"})
        if rem:
            stale.append((str(path.relative_to(ROOT)), rem))

    print(f"[bump_version] {old_ver} -> {ver}: updated {len(updated)} files")
    if stale:
        print(f"[bump_version] Note: {len(stale)} files still have older pinned ?v= tags:")
        for fp, tags in stale:
            print(f"  - {fp}: {tags}")

    # Check runtime CJK (hanja) in v2/js/
    cjk_hits = []
    for path in sorted((V2 / "js").rglob("*.js")):
        raw = path.read_text(encoding="utf-8", errors="ignore")
        no_c = re.sub(r"/\*[\s\S]*?\*/|//.*", "", raw)
        found = re.findall(r"[\u4E00-\u9FFF]", no_c)
        if found:
            cjk_hits.append((str(path.relative_to(ROOT)), len(found)))
    if cjk_hits:
        print("[ERROR] CJK hanja detected in runtime JS:", cjk_hits)
        sys.exit(1)
    print("[bump_version] Runtime CJK check: 0 violations")

    if not args.skip_tests:
        js_files = sorted((V2 / "js").rglob("*.js"))
        for f in js_files:
            subprocess.run(["node", "--check", str(f)], cwd=ROOT, check=True)
        print(f"[bump_version] node --check PASSED ({len(js_files)} files)")
        res_glsl = subprocess.run(["node", "scripts/glsl_audit.mjs"], cwd=ROOT, check=True, text=True, capture_output=True)
        for line in res_glsl.stdout.strip().splitlines()[-3:]:
            print(" ", line)
        res_static = subprocess.run(["node", "scripts/js_static_audit.mjs"], cwd=ROOT, check=True, text=True, capture_output=True)
        for line in res_static.stdout.strip().splitlines()[-3:]:
            print(" ", line)
        res_unused = subprocess.run(["node", "scripts/unused_export_audit.mjs"], cwd=ROOT, check=True, text=True, capture_output=True)
        for line in res_unused.stdout.strip().splitlines()[-3:]:
            print(" ", line)
        res_uiux = subprocess.run(["node", "scripts/ui_ux_audit.mjs"], cwd=ROOT, check=True, text=True, capture_output=True)
        for line in res_uiux.stdout.strip().splitlines()[-3:]:
            print(" ", line)
        unit_tests = sorted((ROOT / "tests" / "unit").glob("*.test.mjs"))
        priority = ["modules.test.mjs", "runtime-smoke.test.mjs"]
        unit_tests.sort(key=lambda p: (priority.index(p.name) if p.name in priority else len(priority), p.name))
        for test_path in unit_tests:
            rel_test = str(test_path.relative_to(ROOT))
            res_t = subprocess.run(["node", rel_test], cwd=ROOT, check=True, text=True, capture_output=True)
            tail = 5 if test_path.name == "modules.test.mjs" else 2
            for line in res_t.stdout.strip().splitlines()[-tail:]:
                print(" ", line)
        print(f"[bump_version] auto-discovered unit tests PASSED ({len(unit_tests)} files)")
        res6 = subprocess.run(["node", "scripts/state_seam_verify.mjs"], cwd=ROOT, check=True, text=True, capture_output=True)
        for line in res6.stdout.strip().splitlines()[-3:]:
            print(" ", line)


if __name__ == "__main__":
    main()
