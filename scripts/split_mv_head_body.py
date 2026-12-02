#!/usr/bin/env python3
"""
scripts/split_mv_head_body.py (v2.1 — Charakuru 4면 수직·하단 기준선 100% 정렬 규격)

공식 4면도(front/back/left/right.png)를 원본 화풍·색감·비율 100% 그대로 유지한 채
Charakuru와 완전히 동일한 2덩이 8장(머리 4면 + 머리 없는 몸통 4면)으로 분할합니다.

v2.1 핵심 수정:
  - 4면(front/right/back/left) 모두 동일한 공통 수직 스케일(global scale)을 적용
  - 머리 4장은 목/옷깃 절단선(bottom)을 하단 기준선에 1px 오차 없이 일렬 정렬(Bottom-Align)
  - 몸통 4장은 발바닥(bottom)을 하단 기준선에 1px 오차 없이 일렬 정렬(Bottom-Align)
"""
import argparse
import json
import os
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
    p.add_argument('--head-frac', type=float, default=0.195, help='Neck seam fraction from top of character height (default: 0.195)')
    p.add_argument('--neck-overlap', type=float, default=0.045, help='Downward collar overlap for head_mv (default: 0.045)')
    p.add_argument('--body-top-overlap', type=float, default=0.015, help='Upward neck overlap kept on body_mv (default: 0.015)')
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
        arr = np.array(im)
        x0, y0, x1, y1 = get_alpha_bbox(arr)
        char_h = max(1, y1 - y0)

        head_y1 = min(im.height, int(round(y0 + char_h * (args.head_frac + args.neck_overlap))))
        head_slice = arr[y0:head_y1, x0:x1]
        hx0, _, hx1, _ = get_alpha_bbox(head_slice)
        pad_x = max(8, int(round((hx1 - hx0) * 0.10)))
        crop_hx0 = max(0, x0 + hx0 - pad_x)
        crop_hx1 = min(im.width, x0 + hx1 + pad_x)
        head_crops[v] = im.crop((crop_hx0, y0, crop_hx1, head_y1))

        body_y0 = max(y0, int(round(y0 + char_h * max(0.05, args.head_frac - args.body_top_overlap))))
        body_crops[v] = im.crop((x0, body_y0, x1, y1))

        view_boxes[v] = {
            'char_bbox': [x0, y0, x1, y1],
            'char_size': [x1 - x0, char_h],
            'head_crop_bbox': [crop_hx0, y0, crop_hx1, head_y1],
            'body_crop_bbox': [x0, body_y0, x1, y1],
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
