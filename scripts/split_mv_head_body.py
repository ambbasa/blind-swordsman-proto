#!/usr/bin/env python3
"""
scripts/split_mv_head_body.py

Charakuru 방식(머리 4면 + 몸통 4면 = 총 8장)을 100% 무료로 재현하기 위한
2D 4면도 자동 분할 전처리 스크립트.

기능:
  1. 입력 4면도(front/back/left/right.png)의 알파 채널로 캐릭터 실제 바운딩박스 추출
  2. 머리(정수리 ~ 흰 옷깃/목선 아래)를 고해상도 1024x1024 정사각 RGBA로 크롭 (head_mv/)
  3. 몸통 전신(또는 목선~발바닥)을 1024x1024 정사각 RGBA로 정리 (body_mv/)
  4. Blender 목 접합기(convert_charakuru_hero.py --head-input --body-input)가
     원본 4면도 비율 그대로 머리를 스냅할 수 있도록 split_meta.json 저장

사용 예시:
  python3 scripts/split_mv_head_body.py \
    --mv-dir /content/work/views \
    --out-dir /content/work/split \
    --head-frac 0.225 \
    --neck-overlap 0.035 \
    --size 1024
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


def pad_to_square_rgba(crop_im, target_size=1024, margin_ratio=0.12):
    w, h = crop_im.size
    if w <= 0 or h <= 0:
        return Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    usable = int(round(target_size * (1.0 - 2.0 * margin_ratio)))
    scale = min(usable / float(w), usable / float(h))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    resized = crop_im.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new('RGBA', (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    oy = (target_size - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def main():
    p = argparse.ArgumentParser(description='Split 4-view turnaround into Charakuru-style head 4-view + body 4-view')
    p.add_argument('--mv-dir', required=True, help='Input directory containing front/back/left/right.png (RGBA)')
    p.add_argument('--out-dir', required=True, help='Output base directory (creates head_mv/, body_mv/, split_meta.json)')
    p.add_argument('--head-frac', type=float, default=0.215, help='Head+neck fraction from top of character height (default: 0.215)')
    p.add_argument('--neck-overlap', type=float, default=0.035, help='Extra downward overlap into collar for clean Boolean stitching (default: 0.035)')
    p.add_argument('--size', type=int, default=1024, help='Output square image size (default: 1024)')
    args = p.parse_args()

    head_dir = os.path.join(args.out_dir, 'head_mv')
    body_dir = os.path.join(args.out_dir, 'body_mv')
    os.makedirs(head_dir, exist_ok=True)
    os.makedirs(body_dir, exist_ok=True)

    meta = {
        'head_frac': args.head_frac,
        'neck_overlap': args.neck_overlap,
        'neck_z_ratio': round(1.0 - args.head_frac, 4),
        'views': {},
    }

    for v in VIEWS:
        src_path = os.path.join(args.mv_dir, f'{v}.png')
        if not os.path.isfile(src_path):
            raise FileNotFoundError(f'Missing view image: {src_path}')

        im = Image.open(src_path).convert('RGBA')
        arr = np.array(im)
        x0, y0, x1, y1 = get_alpha_bbox(arr)
        char_h = max(1, y1 - y0)
        char_w = max(1, x1 - x0)

        # 1) Head 4-view crop: top of hair down to neck base + collar overlap
        head_y1 = min(im.height, int(round(y0 + char_h * (args.head_frac + args.neck_overlap))))
        head_slice = arr[y0:head_y1, x0:x1]
        hx0, hy0, hx1, hy1 = get_alpha_bbox(head_slice)
        # Tight horizontal crop around head + small side padding
        pad_x = max(8, int(round((hx1 - hx0) * 0.08)))
        crop_hx0 = max(0, x0 + hx0 - pad_x)
        crop_hx1 = min(im.width, x0 + hx1 + pad_x)
        head_crop = im.crop((crop_hx0, y0, crop_hx1, head_y1))
        # Soft fade only on the bottom 6px so 3D generator closes neck cleanly
        head_out = pad_to_square_rgba(head_crop, target_size=args.size, margin_ratio=0.14)
        head_out.save(os.path.join(head_dir, f'{v}.png'))

        # 2) Body 4-view crop: keep full character silhouette (with neck anchor intact)
        #    so body 3D preserves exact shoulder/neck posture and proportions;
        #    Blender stitcher replaces head above neck_z_ratio with high-detail head mesh.
        body_crop = im.crop((x0, y0, x1, y1))
        body_out = pad_to_square_rgba(body_crop, target_size=args.size, margin_ratio=0.06)
        body_out.save(os.path.join(body_dir, f'{v}.png'))

        meta['views'][v] = {
            'char_bbox': [x0, y0, x1, y1],
            'char_size': [char_w, char_h],
            'head_crop_bbox': [crop_hx0, y0, crop_hx1, head_y1],
            'head_width_ratio': round((crop_hx1 - crop_hx0) / float(char_h), 4),
        }
        print(f'[SplitMV] {v:5s}: char={char_w}x{char_h} -> head={head_crop.size[0]}x{head_crop.size[1]} (1024px), body=1024px')

    meta_path = os.path.join(args.out_dir, 'split_meta.json')
    with open(meta_path, 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f'[SplitMV] Saved metadata -> {meta_path} (neck_z_ratio={meta["neck_z_ratio"]})')


if __name__ == '__main__':
    main()
