"""Genera los iconos PNG de la PWA. Ejecutar solo al cambiar la marca."""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "pulso/web/static/icons"
PAPER, INK, PETROL = "#FAF8F2", "#112D35", "#005B56"


def icon(size: int, inset: float) -> Image.Image:
    big = size * 4
    image = Image.new("RGB", (big, big), PAPER)
    draw = ImageDraw.Draw(image)
    unit = big * (1 - 2 * inset) / 64
    offset = big * inset

    def at(value: float) -> float:
        return offset + value * unit

    stroke = round(3.2 * unit)
    draw.line([(at(32), at(12)), (at(32), at(52))], fill=INK, width=stroke)
    for y in (12, 31):
        box = [at(32 - 7), at(y - 7), at(32 + 7), at(y + 7)]
        draw.ellipse(box, fill=PAPER, outline=INK, width=stroke)
    draw.ellipse([at(32 - 9), at(51 - 9), at(32 + 9), at(51 + 9)], fill=PETROL)
    return image.resize((size, size), Image.Resampling.LANCZOS)


icon(192, 0.06).save(OUT / "icon-192.png")
icon(512, 0.06).save(OUT / "icon-512.png")
icon(512, 0.2).save(OUT / "icon-maskable-512.png")
