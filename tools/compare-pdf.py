#!/usr/bin/env python3
"""Compares two PDFs pixel by pixel.

  npm run compare -- before.pdf after.pdf
  npm run compare -- before.pdf after.pdf --dpi 200 --out /tmp/fw-diff

before is the reference, such as Figma's own export, and after is the result to check.

For each page it reports the share of different pixels, whether the page has moved, and a
diff image: red is only in the reference, blue only in the result. The share alone does not
say much, because drawing the same letters in another way changes their edges.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops

TOLERANCE = 40


def render(pdf: Path, out_dir: Path, dpi: int, prefix: str) -> list[Path]:
    subprocess.run(
        ["pdftoppm", "-png", "-r", str(dpi), str(pdf), str(out_dir / prefix)],
        check=True,
        capture_output=True,
    )
    return sorted(out_dir.glob(f"{prefix}-*.png"))


def compare_page(before: Path, after: Path, diff_path: Path) -> dict[str, object]:
    a = Image.open(before).convert("L")
    b = Image.open(after).convert("L")

    if a.size != b.size:
        return {"error": f"different page sizes: {a.size} vs {b.size}"}

    diff = ImageChops.difference(a, b)
    mask = diff.point(lambda value: 255 if value > TOLERANCE else 0)
    changed = sum(mask.point(lambda v: 1 if v else 0).getdata())
    total = a.size[0] * a.size[1]

    only_before = ImageChops.subtract(a, b).point(lambda v: 255 if v > TOLERANCE else 0)
    only_after = ImageChops.subtract(b, a).point(lambda v: 255 if v > TOLERANCE else 0)
    Image.merge(
        "RGB",
        (
            ImageChops.invert(only_after),
            ImageChops.invert(ImageChops.lighter(only_before, only_after)),
            ImageChops.invert(only_before),
        ),
    ).save(diff_path)

    best = (changed, 0, 0)
    for dx in range(-3, 4):
        for dy in range(-3, 4):
            if dx == 0 and dy == 0:
                continue
            moved = ImageChops.difference(a, ImageChops.offset(b, dx, dy))
            score = sum(moved.point(lambda value: 1 if value > TOLERANCE else 0).getdata())
            if score < best[0]:
                best = (score, dx, dy)

    return {
        "changed": changed,
        "ratio": changed / total,
        "bbox": mask.getbbox(),
        "size": a.size,
        "diff": diff_path,
        "shift": (best[1], best[2]),
        "shifted": best[0],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--dpi", type=int, default=150)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()

    for pdf in (args.before, args.after):
        if not pdf.exists():
            raise SystemExit(f"file not found: {pdf}")

    if shutil.which("pdftoppm") is None:
        raise SystemExit("pdftoppm is missing: `brew install poppler`")

    out_dir = args.out if args.out is not None else Path(tempfile.mkdtemp(prefix="fw-diff-"))
    out_dir.mkdir(parents=True, exist_ok=True)

    before_pages = render(args.before, out_dir, args.dpi, "before")
    after_pages = render(args.after, out_dir, args.dpi, "after")

    print(f"before  {args.before}  {args.before.stat().st_size:,} bytes · {len(before_pages)} pages")
    print(f"after   {args.after}  {args.after.stat().st_size:,} bytes · {len(after_pages)} pages")
    print(f"{args.dpi}dpi · tolerance {TOLERANCE}/255\n")

    if len(before_pages) != len(after_pages):
        print(f"⚠ different page counts: {len(before_pages)} vs {len(after_pages)}")

    worst = 0.0
    for index, (before, after) in enumerate(zip(before_pages, after_pages), start=1):
        result = compare_page(before, after, out_dir / f"diff-{index}.png")
        if "error" in result:
            print(f"page {index}  {result['error']}")
            continue

        ratio = float(result["ratio"])
        worst = max(worst, ratio)
        shift = result["shift"]
        gain = 1 - (int(result["shifted"]) / max(1, int(result["changed"])))

        misaligned = shift != (0, 0) and gain > 0.3
        mark = "moved" if misaligned else ("OK " if ratio < 0.02 else "edges")

        print(f"page {index}  {mark}  different pixels {ratio:6.3%}  ({result['changed']:,})")
        if misaligned:
            print(f"       {shift[0]:+d},{shift[1]:+d} px shift removes {gain:.0%} of the difference, so check the position")

    print(f"\nlargest difference {worst:.3%}")
    print(f"diff images: {out_dir}/diff-*.png  (red = before only, blue = after only)")
    print("\nWithout 'moved', the text is in place and what remains is how the edges are drawn.")
    print("Pages full of small text differ more. Enlarge the diff images to be sure.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
