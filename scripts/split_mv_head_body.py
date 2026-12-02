#!/usr/bin/env python3
"""
scripts/split_mv_head_body.py (v2.2 — Charakuru 4면 수직·하단 기준선 100% 정렬 + 2px 디헤일로)

공식 4면도(front/back/left/right.png)를 원본 화풍·색감·비율 100% 그대로 유지한 채
Charakuru와 완전히 동일한 2덩이 8장(머리 4면 + 머리 없는 몸통 4면)으로 분할합니다.

v2.2 핵심 수정:
  - 4면(front/right/back/left) 모두 동일한 공통 수직 스케일(global scale)을 적용
  - 머리 4장은 목/옷깃 절단선(bottom)을 하단 기준선에 1px 오차 없이 일렬 정렬(Bottom-Align)
  - 몸통 4장은 발바닥(bottom)을 하단 기준선에 1px 오차 없이 일렬 정렬(Bottom-Align)
  - 2px 알파 외곽선 디헤일로(dehalo_rgba)로 머리/도포 테두리 회색 반투명 테(halo) 완전 제거
  - 뒷모습(back) 목 하단 어두운 옷깃 사각 블록을 원통형으로 자연스럽게 테이퍼링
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


def dehalo_rgba(rgba_arr, alpha_core=200, alpha_cut=32, passes=2):
    """Remove 1-2px light-grey anti-alias fringe along RGBA silhouette edges."""
    out = rgba_arr.copy()
    a = out[:, :, 3]
    out[a < alpha_cut, 3] = 0
    core = a >= alpha_core
    fringe = (a >= alpha_cut) & (~core)
    if not core.any() or not fringe.any():
        return out
    rgb = out[:, :, :3].astype(np.float32)
    valid = core.copy()
    for _ in range(passes):
        need = fringe & (~valid)
        if not need.any():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(valid.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            sv = np.roll(np.roll(valid, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            use = need & sv
            if use.any():
                acc[use] += sr[use]
                cnt[use] += 1.0
        fill = cnt > 0
        if not fill.any():
            break
        rgb[fill] = acc[fill] / cnt[fill, None]
        valid[fill] = True
    out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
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


def place_bottom_aligned(crop_im, scale, target_size=1024, bottom_margin=48):
    w, h = crop_im.size
    if w <= 0 or h <= 0:
        return Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    resized = crop_im.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    oy = max(0, target_size - bottom_margin - nh)
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def main():
    p = argparse.ArgumentParser(description='Split 4-view turnaround into bottom-aligned Charakuru 8-view')
    p.add_argument('--mv-dir', required=True, help='Input directory containing front/back/left/right.png (RGBA)')
    p.add_argument('--out-dir', required=True, help='Output base directory (creates head_mv/, body_mv/, split_meta.json)')
    p.add_argument('--head-frac', type=float, default=0.178, help='Neck seam fraction from top of character height (default: 0.195)')
    p.add_argument('--neck-overlap', type=float, default=0.012, help='Downward collar overlap for head_mv (default: 0.045)')
    p.add_argument('--body-top-overlap', type=float, default=0.008, help='Upward neck overlap kept on body_mv (default: 0.015)')
    p.add_argument('--size', type=int, default=1024, help='Output square image size (default: 1024)')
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
    view_boxes = {}

    for v in VIEWS:
        src_path = os.path.join(args.mv_dir, f'{v}.png')
        if not os.path.isfile(src_path):
            raise FileNotFoundError(f'Missing view image: {src_path}')
        im = Image.open(src_path).convert('RGBA')
        arr = dehalo_rgba(np.array(im))
        x0, y0, x1, y1 = get_alpha_bbox(arr)
        char_h = max(1, y1 - y0)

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

    meta = {
        'body_has_head': False,
        'head_frac': args.head_frac,
        'neck_overlap': args.neck_overlap,
        'body_top_overlap': args.body_top_overlap,
        'neck_z_ratio': neck_z_ratio,
        'body_top_ratio': body_top_ratio,
        'views': view_boxes,
    }
    meta_path = os.path.join(args.out_dir, 'split_meta.json')
    with open(meta_path, 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f'[SplitMV] Saved 8 bottom-aligned images + metadata -> {meta_path}')


if __name__ == '__main__':
    main()
