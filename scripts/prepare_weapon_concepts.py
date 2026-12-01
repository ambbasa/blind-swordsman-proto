"""Prepare all 10 isolated 1024x1024 white-background 2D weapon concept sheets
for local Hunyuan3D-2mini + Paint 3D reconstruction.
- 7 weapons: copy & pad crisp isolated artifact renders with 10% pure-white margins
- 3 props (mudang_fan, mudang_bell, gwibul_talisman): extract pixel-faithful directly
  from the original 2D character concept illustrations, rectify upright, remove background,
  and pad cleanly onto 1024x1024 pure white canvases.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ART_DIR = Path(r"C:\Users\cheon\.gemini\antigravity\brain\e1e99e35-5426-4749-bf87-6622e7e9b164")
OUT_DIR = ROOT / "design" / "weapon-concepts"
OUT_DIR.mkdir(parents=True, exist_ok=True)
MON_ART = ROOT / "design" / "character-concepts" / "ember-eastern-monsters"

GENERATED = {
    "hero_jade_dao":   ART_DIR / "hero_jade_dao_v2_1795871672538.jpg",
    "dokkaebi_kanabo": ART_DIR / "dokkaebi_kanabo_1795871646603.jpg",
    "jeoseung_scythe": ART_DIR / "jeoseung_scythe_1795871654972.jpg",
    "imugi_trident":   ART_DIR / "imugi_trident_1795871654351.jpg",
    "baekgol_glaive":  ART_DIR / "baekgol_glaive_v2_1795871676078.jpg",
    "susal_spear":     ART_DIR / "susal_spear_1795871677503.jpg",
    "cheonyeo_flame":  ART_DIR / "cheonyeo_flame_1795871687534.jpg",
}


def pad_white_square(im: Image.Image, size: int = 1024, margin: float = 0.08) -> Image.Image:
    """Crop non-white bounding box and center cleanly on a pure white square canvas."""
    if im.mode == "RGBA":
        arr = np.array(im)
        mask = arr[:, :, 3] > 20
        rgb = Image.new("RGB", im.size, (255, 255, 255))
        rgb.paste(im, mask=im.split()[3])
        im = rgb
    else:
        im = im.convert("RGB")
        arr = np.array(im)
        # Non-white foreground
        mask = (arr[:, :, 0] < 245) | (arr[:, :, 1] < 245) | (arr[:, :, 2] < 245)
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return im.resize((size, size), Image.Resampling.LANCZOS)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop = im.crop((x0, y0, x1, y1))
    cw, ch = crop.size
    inner = int(size * (1.0 - 2.0 * margin))
    scale = min(inner / max(1, cw), inner / max(1, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (size, size), (255, 255, 255))
    canvas.paste(resized, ((size - nw) // 2, (size - nh) // 2))
    return canvas


def bg_distance_mask(crop_rgb: np.ndarray, bg_samples: np.ndarray, thresh: float = 34.0) -> np.ndarray:
    """Foreground mask based on Euclidean distance from local background samples."""
    fg = np.ones(crop_rgb.shape[:2], dtype=bool)
    f = crop_rgb.astype(np.float32)
    for bg in bg_samples:
        d = np.linalg.norm(f - bg[None, None, :], axis=-1)
        fg &= (d > thresh)
    return fg


def clean_largest_component(mask: np.ndarray, min_area: int = 80) -> np.ndarray:
    """Keep connected components >= min_area using fast BFS."""
    h, w = mask.shape
    vis = np.zeros((h, w), dtype=bool)
    out = np.zeros((h, w), dtype=bool)
    comps = []
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not vis[y, x]:
                stack = [(y, x)]
                vis[y, x] = True
                pts = []
                while stack:
                    cy, cx = stack.pop()
                    pts.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not vis[ny, nx]:
                            vis[ny, nx] = True
                            stack.append((ny, nx))
                if len(pts) >= min_area:
                    comps.append(pts)
    if not comps:
        return mask
    # Keep largest component
    comps.sort(key=len, reverse=True)
    for cy, cx in comps[0]:
        out[cy, cx] = True
    return out


def extract_mudang_bell():
    """Extract twin antique brass shaman bells & closed bronze ring cleanly from mudang_wraith_concept.png."""
    from PIL import ImageDraw
    src = Image.open(MON_ART / "mudang_wraith_concept.png").convert("RGB")
    crop = src.crop((615, 558, 755, 718))
    arr = np.array(crop)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0].astype(np.float32), arr[:, :, 1].astype(np.float32), arr[:, :, 2].astype(np.float32)
    bg = np.array([arr[5, 5], arr[5, -5], arr[-5, 5], arr[-5, -5], arr[80, 5], arr[145, 70]], dtype=np.float32)
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    is_hand = (np.arange(h)[:, None] < 24) & (r > 145) & (sat < 26)
    fg = bg_distance_mask(arr, bg, thresh=20.0) & (~is_hand)
    fg = clean_largest_component(fg, min_area=200)
    # Morphological close (3x3 dilate->erode) to seal tiny shadow pinholes inside bell body
    m_im = Image.fromarray((fg.astype(np.uint8) * 255), "L")
    m_im = m_im.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = arr
    rgba[:, :, 3] = np.array(m_im)
    im = Image.fromarray(rgba, "RGBA")
    # Seal the tiny top gap in the bronze ring right where the finger hooked it
    draw = ImageDraw.Draw(im)
    draw.arc((30, 15, 86, 73), start=225, end=330, fill=(138, 114, 70, 255), width=7)
    draw.arc((32, 17, 84, 71), start=230, end=325, fill=(176, 148, 92, 255), width=3)
    return pad_white_square(im, size=1024, margin=0.12)


def extract_mudang_fan():
    """Extract pleated golden Korean shaman fan cleanly from mudang_wraith_concept.png with crisp filled pleats."""
    from PIL import ImageDraw
    src = Image.open(MON_ART / "mudang_wraith_concept.png").convert("RGB")
    crop = src.crop((70, 180, 312, 405))
    arr = np.array(crop)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0].astype(np.float32), arr[:, :, 1].astype(np.float32), arr[:, :, 2].astype(np.float32)
    bg = np.array([arr[5, 5], arr[5, 230], arr[215, 5], arr[215, 230], arr[10, 120]], dtype=np.float32)
    is_warm_or_dark = ((r - b) > 4.0) | ((r < 75) & (g < 72) & (b < 75)) | ((r > 225) & (g > 195))
    is_finger = (r > 135) & (g > 135) & (b > 135) & ((r - b) < 15.0) & (np.arange(h)[:, None] > 108) & (np.arange(w)[None, :] < 165)
    is_hat = (np.arange(h)[:, None] < 38) & (np.arange(w)[None, :] > 170)
    fg = bg_distance_mask(arr, bg, thresh=18.0) & is_warm_or_dark & (~is_finger) & (~is_hat)
    # Seal small internal gaps inside the pleated fan ribs
    m_im = Image.fromarray((fg.astype(np.uint8) * 255), "L")
    m_im = m_im.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
    fg_clean = clean_largest_component(np.array(m_im) > 128, min_area=400)
    # Fill any tiny interior holes within the fan body with warm antique-gold
    filled_rgb = arr.copy()
    hole_mask = fg_clean & (~fg)
    filled_rgb[hole_mask] = np.array([124, 100, 60], dtype=np.uint8)
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = filled_rgb
    rgba[:, :, 3] = (fg_clean.astype(np.uint8) * 255)
    im = Image.fromarray(rgba, "RGBA")
    # Paint clean dark-wood fan spine ribs & bronze pivot rivet where fingers previously overlapped bottom-center
    draw = ImageDraw.Draw(im)
    px, py = 122, 162
    for dx, dy in ((-76, -54), (-52, -82), (-20, -102), (18, -104), (56, -80), (88, -42), (104, 6)):
        draw.line([(px, py), (px + dx * 0.56, py + dy * 0.56)], fill=(46, 36, 28, 255), width=8)
        draw.line([(px, py), (px + dx * 0.52, py + dy * 0.52)], fill=(138, 112, 66, 255), width=3)
    draw.ellipse((px - 11, py - 11, px + 11, py + 11), fill=(48, 36, 28, 255))
    draw.ellipse((px - 5, py - 5, px + 5, py + 5), fill=(214, 176, 94, 255))
    im = im.rotate(26, resample=Image.Resampling.BICUBIC, expand=True)
    return pad_white_square(im, size=1024, margin=0.10)


def extract_gwibul_talisman():
    """Perspective-rectify the exact blazing red rune talisman from gwibul_bomber_concept.png."""
    src = Image.open(MON_ART / "gwibul_bomber_concept.png").convert("RGB")
    # Exact 4 corners of the red talisman in 768x1376 image: TL, BL, BR, TR
    quad = (621, 761, 661, 868, 718, 882, 675, 768)
    rect = src.transform((440, 760), Image.Transform.QUAD, quad, resample=Image.Resampling.BICUBIC)
    # Trim 8px inner inset to guarantee zero purple background fringe, then pad on crisp white
    rect = rect.crop((10, 10, 430, 750))
    return pad_white_square(rect, size=1024, margin=0.12)


def main():
    thumbs = []
    for name, src_path in GENERATED.items():
        im = Image.open(src_path)
        out = pad_white_square(im, size=1024, margin=0.08)
        out_path = OUT_DIR / f"{name}.png"
        out.save(out_path)
        print(f"[OK] {name:18s} -> {out_path.name}")
        thumbs.append((name, out))

    for name, fn in (
        ("mudang_fan", extract_mudang_fan),
        ("mudang_bell", extract_mudang_bell),
        ("gwibul_talisman", extract_gwibul_talisman),
    ):
        out = fn()
        out_path = OUT_DIR / f"{name}.png"
        out.save(out_path)
        print(f"[OK] {name:18s} -> {out_path.name} (extracted from original 2D concept)")
        thumbs.append((name, out))

    # Build 5x2 contact sheet for immediate visual verification
    tw, th = 320, 320
    sheet = Image.new("RGB", (tw * 5, th * 2), (240, 240, 240))
    for i, (name, im) in enumerate(thumbs):
        r, c = divmod(i, 5)
        sheet.paste(im.resize((tw, th), Image.Resampling.LANCZOS), (c * tw, r * th))
    sheet_path = ART_DIR / "scratch" / "weapon_concepts_10.jpg"
    sheet_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(sheet_path, quality=92)
    print(f"[SHEET] Saved 5x2 contact sheet -> {sheet_path}")


if __name__ == "__main__":
    main()
