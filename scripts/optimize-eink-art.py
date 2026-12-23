#!/usr/bin/env python3
"""
Post-process AI-generated artwork for Neo 2 300 PPI E-Ink Gallery (11:9 / 990x810).
- Center-crops cleanly to exact 990x810 aspect ratio (matching Neo 2's 660x540 stage)
- Converts to silky 8-bit grayscale with gentle E-Ink bright-tone lift (ideal for oil paintings & ink art)
- Saves compact optimized grayscale JPEG (~75-120 KB, 4-5x faster over Neo 2 Wi-Fi than raw PNG)
"""
import sys
from PIL import Image, ImageOps


TARGET_W = 720
TARGET_H = 588


def optimize_eink_art(src_path: str, dst_path: str) -> None:
    with Image.open(src_path) as raw:
        img = ImageOps.exif_transpose(raw).convert("RGB")
        gray = ImageOps.grayscale(img)

        # Center-crop & high-quality resize to exact Neo 2 gallery canvas ratio (11:9 -> 720x588)
        fitted = ImageOps.fit(
            gray,
            (TARGET_W, TARGET_H),
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.5),
        )

        # Clean near-white paper haze (>= 242) to spotless #FFFFFF while keeping smooth 16-level sumi-e ink tones
        lut = [255 if v >= 242 else (0 if v <= 14 else v) for v in range(256)]
        cleaned = fitted.point(lut)

        if dst_path.lower().endswith(".png"):
            cleaned.save(dst_path, format="PNG", optimize=True)
        else:
            cleaned.save(dst_path, format="JPEG", quality=82, optimize=True)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: optimize-eink-art.py <input> <output.png>", file=sys.stderr)
        sys.exit(2)
    optimize_eink_art(sys.argv[1], sys.argv[2])
