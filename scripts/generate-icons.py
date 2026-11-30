"""Regenerate the header marks, favicons and install icons. Requires Pillow."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "src/assets"
ICONS = ROOT / "public/icons"


def trim_mark(half):
    # The original has stray pixels at under 3% opacity beyond the hexagon.
    alpha = half.getchannel("A").point(lambda value: value if value >= 8 else 0)
    bounds = alpha.getbbox()
    if bounds is None:
        raise ValueError("The logo half is empty")
    half.putalpha(alpha)
    return half.crop(bounds)


def square_icon(mark, size, inset=1, background=(0, 0, 0, 0)):
    fitted = mark.copy()
    fitted.thumbnail((size - 2 * inset, size - 2 * inset), Image.Resampling.LANCZOS)
    icon = Image.new("RGBA", (size, size), background)
    icon.alpha_composite(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2))
    return icon


def main():
    with Image.open(ASSETS / "Twin Hexagon Bee Tree Logos-1.png") as source:
        sheet = source.convert("RGBA")
    half = sheet.width // 2
    ICONS.mkdir(exist_ok=True)
    for theme, left, right in (("light", 0, half), ("dark", half, sheet.width)):
        mark = trim_mark(sheet.crop((left, 0, right, sheet.height)))
        square_icon(mark, 256).save(ASSETS / f"brand-{theme}.png", optimize=True)
        square_icon(mark, 48).save(ICONS / f"favicon-{theme}.png", optimize=True)
        if theme == "light":
            for size in (192, 512):
                # Installed apps may apply a circular or rounded-square mask.
                icon = square_icon(mark, size, inset=round(size * 0.11), background="#F7F3EA")
                icon.save(ICONS / f"icon-{size}.png", optimize=True)


if __name__ == "__main__":
    main()
