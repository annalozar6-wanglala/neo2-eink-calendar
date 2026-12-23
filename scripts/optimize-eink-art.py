#!/usr/bin/env python3
"""
Post-process AI-generated artwork for Neo 2 300 PPI E-Ink Gallery (11:9 / 990x810).
- Center-crops cleanly to exact 990x810 aspect ratio (matching Neo 2's 660x540 stage)
- Converts to crisp 8-bit grayscale
- Gently cleans near-white background haze (>= 240) to pure #FFFFFF paper white
- Saves optimized compact PNG (~100-250 KB) for fast loading over Neo 2 Wi-Fi
"""
import sys
from PIL import Image, ImageOps


TARGET_W = 990
TARGET_H = 810


def optimize_eink_art(src_path: str, dst_path: str) -> None:
    with Image.open(src_path) as raw:
        img = ImageOps.exif_transpose(raw).convert("RGB")
        gray = ImageOps.grayscale(img)

        # Center-crop & high-quality resize to exact Neo 2 gallery canvas ratio (11:9)
        fitted = ImageOps.fit(
            gray,
            (TARGET_W, TARGET_H),
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.5),
        )

        # Subtle highlight clean-up: snap faint paper gray (>= 242) to spotless #FFFFFF
        lut = [255 if v >= 242 else (0 if v <= 14 else v) for v in range(256)]
        cleaned = fitted.point(lut)
        cleaned.save(dst_path, format="PNG", optimize=True)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: optimize-eink-art.py <input> <output.png>", file=sys.stderr)
        sys.exit(2)
    optimize_eink_art(sys.argv[1], sys.argv[2])
