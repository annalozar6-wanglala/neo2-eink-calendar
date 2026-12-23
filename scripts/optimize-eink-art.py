#!/usr/bin/env python3
"""
Post-process AI-generated artwork for Neo 2 300 PPI E-Ink Gallery (11:9 / 990x810).
- Center-crops cleanly to exact 990x810 aspect ratio (matching Neo 2's 660x540 stage)
- Converts to silky 8-bit grayscale with gentle E-Ink bright-tone lift (ideal for oil paintings & ink art)
- Saves compact optimized grayscale JPEG (~75-120 KB, 4-5x faster over Neo 2 Wi-Fi than raw PNG)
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

        # Gentle tonal normalization + mild bright lift so oil brushstrokes stay luminous on reflective e-paper
        leveled = ImageOps.autocontrast(fitted, cutoff=1)
        lut = [min(255, int(round(((v / 255.0) ** (1.0 / 1.16)) * 255.0))) for v in range(256)]
        lifted = leveled.point(lut)

        if dst_path.lower().endswith(".png"):
            lifted.save(dst_path, format="PNG", optimize=True)
        else:
            lifted.save(dst_path, format="JPEG", quality=88, optimize=True)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: optimize-eink-art.py <input> <output.png>", file=sys.stderr)
        sys.exit(2)
    optimize_eink_art(sys.argv[1], sys.argv[2])
