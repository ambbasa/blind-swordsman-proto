#!/usr/bin/env python3
"""
scripts/split_mv_head_body.py (v2.3 — Charakuru 8면 정렬 + Tripo Web 무헤일로 매트 4면도)

공식 4면도(front/back/left/right.png)를 원본 화풍·색감·비율 100% 그대로 유지한 채
Charakuru 2분할 8장(head_mv/ + body_mv/)을 생성하고, `--tripo-matte` 지정 시
Tripo 무료 웹 Multi-View에 최적화된 무헤일로·균일 패딩 불투명 매트 PNG(`tripo_ready/`)도
함께 내보냅니다.

v2.3 업그레이드:
  - 기존 기본 출력(`head_mv/`, `body_mv/`, `split_meta.json`) 100% 하위 호환 유지
  - `--tripo-matte`: `tripo_ready/{head_4mv,body_4mv,full_4mv}/` 불투명 중성 매트(#ECEEF2) +
    `tripo_ready/transparent/{head_4mv,body_4mv,full_4mv}/` 정제 RGBA 동시 생성
  - 리사이즈 전 RGB 외곽 블리딩(`bleed_rgba_edges`) + 리사이즈 후 재디헤일로로 어두운 알파 테두리(halo) 완전 제거
  - 4면 공통 스케일 + 수직 중앙-기준선 정렬로 Tripo Multi-View 4슬롯 정합성 극대화
"""
import argparse
import json
import os
from collections import deque
import numpy as np
from PIL import Image


VIEWS = ('front', 'right', 'back', 'left')


def get_alpha_bbox(rgba_arr, alpha_thresh=16):
    mask = rgba_arr[:, :, 3] > alpha_thresh
    ys, xs = np.where(mask)
    if len(ys) == 0:
        h, w = rgba_arr.shape[:2]
        return 0, 0, w, h
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def _dilate_rgb_from_mask(rgb, valid, target, passes):
    """Propagate RGB colors from valid core pixels into target pixels across 8-neighborhood."""
    out_rgb = rgb.astype(np.float32, copy=True)
    known = valid.copy()
    for _ in range(passes):
        need = target & (~known)
        if not need.any():
            break
        acc = np.zeros_like(out_rgb)
        cnt = np.zeros(known.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            sv = np.roll(np.roll(known, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(out_rgb, dy, axis=0), dx, axis=1)
            use = need & sv
            if use.any():
                acc[use] += sr[use]
                cnt[use] += 1.0
        fill = cnt > 0
        if not fill.any():
            break
        out_rgb[fill] = acc[fill] / cnt[fill, None]
        known[fill] = True
    return np.clip(out_rgb, 0, 255).astype(np.uint8)


def dehalo_rgba(rgba_arr, alpha_core=200, alpha_cut=32, passes=2):
    """Remove 1-2px light-grey anti-alias fringe along RGBA silhouette edges."""
    out = rgba_arr.copy()
    a = out[:, :, 3]
    out[a < alpha_cut, 3] = 0
    core = a >= alpha_core
    fringe = (a >= alpha_cut) & (~core)
    if not core.any() or not fringe.any():
        return out
    out[:, :, :3] = _dilate_rgb_from_mask(out[:, :, :3], core, fringe, passes)
    return out


def keep_largest_component(rgba_arr, alpha_thresh=16):
    """Remove stray disconnected alpha islands (e.g. dangling blindfold tips or shoulder fragments)."""
    mask = rgba_arr[:, :, 3] > alpha_thresh
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=bool)
    best_pixels = []
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not visited[y, x]:
                comp = []
                q = deque([(y, x)])
                visited[y, x] = True
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                if len(comp) > len(best_pixels):
                    best_pixels = comp
    out = rgba_arr.copy()
    if best_pixels:
        keep = np.zeros((h, w), dtype=bool)
        ys_k, xs_k = zip(*best_pixels)
        keep[ys_k, xs_k] = True
        out[~keep, 3] = 0
    return out


def trim_head_shoulder_slabs(head_arr, char_h, view_name):
    """
    Remove chopped dark-garment shoulder triangles below the collar line so head_mv
    contains ONLY the clean head + cylindrical neck (and blindfold tails), preventing
    floating shoulder slabs during Charakuru 3D head generation.
    """
    out = head_arr.copy()
    hh, hw, _ = out.shape
    alpha = out[:, :, 3] > 16
    if not alpha.any():
        return out

    # Measure head center & width in the upper face/blindfold band (35%..72% of head crop)
    band_y0 = int(round(char_h * 0.045))
    band_y1 = min(hh, int(round(char_h * 0.130)))
    band_ys, band_xs = np.where(alpha[band_y0:band_y1, :])
    if len(band_xs) == 0:
        return keep_largest_component(out)

    cx = 0.5 * (band_xs.min() + band_xs.max())
    face_w = max(16.0, float(band_xs.max() - band_xs.min()))

    rgb = out[:, :, :3].astype(np.float32)
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # Below the jaw/ear-base line, dark charcoal robe pixels (luma < 92) are shoulders/chest,
    # while warm skin / cream collar / cream blindfold tails have luma >= 95.
    shoulder_start_y = int(round(char_h * (0.145 if view_name in ('front', 'back') else 0.148)))
    for y in range(max(0, shoulder_start_y), hh):
        frac = (y - shoulder_start_y) / max(1.0, float(hh - shoulder_start_y))
        row_a = alpha[y]
        if not row_a.any():
            continue
        is_dark_garment = row_a & (luma[y] < 96.0)
        xs = np.arange(hw)
        if view_name == 'front':
            # Front: strip ALL dark charcoal shoulders & any wide outer collar flare outside neck cylinder
            max_neck_half = face_w * (0.44 - 0.04 * frac)
            outside_neck = np.abs(xs - cx) > max_neck_half
            strip = is_dark_garment | (row_a & outside_neck)
            out[y, strip, 3] = 0
        elif view_name == 'back':
            # Back: taper the lower back-collar block smoothly into a neck cylinder so 3D head gen
            # does not produce a wide square shelf under the rear neck!
            max_neck_half = face_w * (0.38 - 0.12 * frac)
            outside_neck = np.abs(xs - cx) > max_neck_half
            out[y, row_a & outside_neck, 3] = 0
        else:
            # Side profiles: strip dark charcoal chest/upper-back robe below neck base,
            # keeping the bright skin neck and pale cream blindfold tails intact.
            out[y, is_dark_garment, 3] = 0

    return keep_largest_component(out)


def bleed_rgba_edges(rgba_arr, alpha_core=200, passes=6):
    """Dilate solid foreground RGB into transparent/fringe pixels before resizing to prevent black-bg bleed."""
    out = rgba_arr.copy()
    valid = out[:, :, 3] >= alpha_core
    if not valid.any():
        return out
    out[:, :, :3] = _dilate_rgb_from_mask(out[:, :, :3], valid, ~valid, passes)
    return out


def resize_rgba_clean(crop_im, nw, nh):
    """Resize RGBA without dark-alpha halo by bleeding RGB first and re-dehaloing after LANCZOS."""
    bled = Image.fromarray(bleed_rgba_edges(np.array(crop_im), alpha_core=200, passes=6))
    resized = bled.resize((nw, nh), Image.LANCZOS)
    cleaned = dehalo_rgba(np.array(resized), alpha_core=215, alpha_cut=36, passes=2)
    return Image.fromarray(cleaned)


def place_bottom_aligned(crop_im, scale, target_size=1024, bottom_margin=48):
    w, h = crop_im.size
    if w <= 0 or h <= 0:
        return Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    resized = resize_rgba_clean(crop_im, nw, nh)
    canvas = Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    oy = max(0, target_size - bottom_margin - nh)
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def place_centered_baseline(crop_im, scale, max_nh, target_size=1024):
    """Center horizontally and vertically align to a shared 4-view centered baseline for Tripo Multi-View."""
    w, h = crop_im.size
    if w <= 0 or h <= 0:
        return Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    resized = resize_rgba_clean(crop_im, nw, nh)
    canvas = Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    baseline_y = (target_size + max_nh) // 2
    oy = max(0, min(target_size - nh, baseline_y - nh))
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def composite_on_matte(rgba_im, bg_rgb=(236, 238, 242)):
    """Composite RGBA onto an opaque light-neutral studio matte with zero dark-alpha edge fringe."""
    arr = bleed_rgba_edges(np.array(rgba_im.convert('RGBA')), alpha_core=215, passes=4)
    alpha = arr[:, :, 3:4].astype(np.float32) / 255.0
    fg = arr[:, :, :3].astype(np.float32)
    bg = np.array(bg_rgb, dtype=np.float32).reshape(1, 1, 3)
    comp = fg * alpha + bg * (1.0 - alpha)
    return Image.fromarray(np.clip(np.round(comp), 0, 255).astype(np.uint8), mode='RGB')


def parse_rgb_triplet(raw):
    parts = [int(x.strip()) for x in raw.split(',')]
    if len(parts) != 3 or any(c < 0 or c > 255 for c in parts):
        raise ValueError(f'Expected R,G,B in 0..255, got: {raw}')
    return tuple(parts)


def main():
    p = argparse.ArgumentParser(description='Split 4-view turnaround into bottom-aligned Charakuru 8-view')
    p.add_argument('--mv-dir', required=True, help='Input directory containing front/back/left/right.png (RGBA)')
    p.add_argument('--out-dir', required=True, help='Output base directory (creates head_mv/, body_mv/, split_meta.json)')
    p.add_argument('--head-frac', type=float, default=0.178, help='Neck seam fraction from top of character height (default: 0.178)')
    p.add_argument('--neck-overlap', type=float, default=0.012, help='Downward collar overlap for head_mv (default: 0.012)')
    p.add_argument('--body-top-overlap', type=float, default=0.008, help='Upward neck overlap kept on body_mv (default: 0.008)')
    p.add_argument('--size', type=int, default=1024, help='Output square image size (default: 1024)')
    p.add_argument('--tripo-matte', action='store_true', help='Also export Tripo-Web-optimized light-neutral matte + centered transparent PNGs under tripo_ready/')
    p.add_argument('--tripo-dir', default='', help='Optional override directory for --tripo-matte outputs (default: <out-dir>/tripo_ready)')
    p.add_argument('--tripo-bg', default='236,238,242', help='Light-neutral matte RGB for --tripo-matte (default: 236,238,242)')
    p.add_argument('--tripo-pad', type=float, default=0.10, help='Uniform 1:1 margin fraction for --tripo-matte (default: 0.10)')
    args = p.parse_args()

    head_dir = os.path.join(args.out_dir, 'head_mv')
    body_dir = os.path.join(args.out_dir, 'body_mv')
    os.makedirs(head_dir, exist_ok=True)
    os.makedirs(body_dir, exist_ok=True)

    neck_z_ratio = round(1.0 - args.head_frac, 4)
    body_top_ratio = round(1.0 - max(0.05, args.head_frac - args.body_top_overlap), 4)

    # Pass 1: Collect raw crops across all 4 views to compute a shared global scale
    head_crops = {}
    body_crops = {}
    full_crops = {}
    view_boxes = {}

    for v in VIEWS:
        src_path = os.path.join(args.mv_dir, f'{v}.png')
        if not os.path.isfile(src_path):
            raise FileNotFoundError(f'Missing view image: {src_path}')
        im = Image.open(src_path).convert('RGBA')
        arr = dehalo_rgba(np.array(im))
        x0, y0, x1, y1 = get_alpha_bbox(arr)
        char_h = max(1, y1 - y0)

        full_clean = keep_largest_component(arr[y0:y1, x0:x1])
        fx0, fy0, fx1, fy1 = get_alpha_bbox(full_clean)
        full_crops[v] = Image.fromarray(full_clean[fy0:fy1, fx0:fx1])

        head_y1 = min(im.height, int(round(y0 + char_h * (args.head_frac + args.neck_overlap))))
        head_raw = arr[y0:head_y1, x0:x1]
        head_clean = trim_head_shoulder_slabs(head_raw, char_h, v)
        hx0, _, hx1, _ = get_alpha_bbox(head_clean)
        pad_x = max(8, int(round((hx1 - hx0) * 0.08)))
        crop_hx0 = max(0, hx0 - pad_x)
        crop_hx1 = min(head_clean.shape[1], hx1 + pad_x)
        # Preserve exact full [0 : head_y1-y0] vertical span so all 4 head views align 1:1 on eyes/blindfold/neck!
        head_crops[v] = Image.fromarray(head_clean[:, crop_hx0:crop_hx1])

        body_y0 = max(y0, int(round(y0 + char_h * max(0.05, args.head_frac - args.body_top_overlap))))
        body_raw = arr[body_y0:y1, x0:x1]
        body_clean = keep_largest_component(body_raw)
        bx0, _, bx1, _ = get_alpha_bbox(body_clean)
        body_crops[v] = Image.fromarray(body_clean[:, bx0:bx1])

        view_boxes[v] = {
            'char_bbox': [x0, y0, x1, y1],
            'char_size': [x1 - x0, char_h],
            'head_crop_bbox': [x0 + crop_hx0, y0, x0 + crop_hx1, head_y1],
            'body_crop_bbox': [x0 + bx0, body_y0, x0 + bx1, y1],
        }

    # Global uniform scale per part so front/right/back/left share exact pixel height & baseline!
    head_margin = int(round(args.size * 0.06))
    body_margin = int(round(args.size * 0.05))
    max_head_dim = max(max(c.size[0], c.size[1]) for c in head_crops.values())
    max_body_dim = max(max(c.size[0], c.size[1]) for c in body_crops.values())
    head_scale = (args.size - 2 * head_margin) / float(max(1, max_head_dim))
    body_scale = (args.size - 2 * body_margin) / float(max(1, max_body_dim))

    for v in VIEWS:
        head_out = place_bottom_aligned(head_crops[v], head_scale, target_size=args.size, bottom_margin=head_margin)
        body_out = place_bottom_aligned(body_crops[v], body_scale, target_size=args.size, bottom_margin=body_margin)
        head_out.save(os.path.join(head_dir, f'{v}.png'))
        body_out.save(os.path.join(body_dir, f'{v}.png'))
        print(
            f'[SplitMV] {v:5s}: head={head_crops[v].size} (scale={head_scale:.2f}, bottom-aligned) | '
            f'body={body_crops[v].size} (scale={body_scale:.2f}, bottom-aligned)'
        )

    tripo_meta = None
    if args.tripo_matte:
        bg_rgb = parse_rgb_triplet(args.tripo_bg)
        pad = max(0.02, min(0.35, float(args.tripo_pad)))
        tripo_root = args.tripo_dir.strip() or os.path.join(args.out_dir, 'tripo_ready')
        tripo_parts = {
            'head_4mv': head_crops,
            'body_4mv': body_crops,
            'full_4mv': full_crops,
        }
        tripo_scales = {}
        for part_name, crops in tripo_parts.items():
            matte_dir = os.path.join(tripo_root, part_name)
            trans_dir = os.path.join(tripo_root, 'transparent', part_name)
            os.makedirs(matte_dir, exist_ok=True)
            os.makedirs(trans_dir, exist_ok=True)

            max_dim = max(max(c.size[0], c.size[1]) for c in crops.values())
            t_scale = (args.size * (1.0 - 2.0 * pad)) / float(max(1, max_dim))
            max_nh = max(1, int(round(max(c.size[1] for c in crops.values()) * t_scale)))
            tripo_scales[part_name] = round(t_scale, 4)

            for v in VIEWS:
                centered_rgba = place_centered_baseline(crops[v], t_scale, max_nh, target_size=args.size)
                centered_rgba.save(os.path.join(trans_dir, f'{v}.png'))
                matte_rgb = composite_on_matte(centered_rgba, bg_rgb=bg_rgb)
                matte_rgb.save(os.path.join(matte_dir, f'{v}.png'))

        tripo_meta = {
            'root': tripo_root,
            'bg_rgb': list(bg_rgb),
            'pad': pad,
            'slot_order': ['front', 'left', 'back', 'right'],
            'scales': tripo_scales,
        }
        print(f'[SplitMV] Exported Tripo-Web matte + transparent kits -> {tripo_root} (bg={bg_rgb}, pad={pad:.2f})')

    meta = {
        'body_has_head': False,
        'head_frac': args.head_frac,
        'neck_overlap': args.neck_overlap,
        'body_top_overlap': args.body_top_overlap,
        'neck_z_ratio': neck_z_ratio,
        'body_top_ratio': body_top_ratio,
        'views': view_boxes,
    }
    if tripo_meta is not None:
        meta['tripo_ready'] = tripo_meta
    meta_path = os.path.join(args.out_dir, 'split_meta.json')
    with open(meta_path, 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f'[SplitMV] Saved 8 bottom-aligned images + metadata -> {meta_path}')


if __name__ == '__main__':
    main()
