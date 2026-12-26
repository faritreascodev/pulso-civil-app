"""Decodificador aislado. Lee una imagen por stdin y escribe un JPEG limpio por stdout.

Corre como proceso aparte, con límites de memoria y CPU, para que una imagen hostil no afecte
al servidor. No importa Django. Primera línea de salida: "ancho alto" o "error <código>".
"""

import io
import resource
import sys

MEMORY_BYTES = 768 * 1024 * 1024
CPU_SECONDS = 12
MAX_SIDE = 2560
SIGNATURES = {
    "JPEG": lambda b: b[:3] == b"\xff\xd8\xff",
    "PNG": lambda b: b[:8] == b"\x89PNG\r\n\x1a\n",
    "WEBP": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
}


def fail(code: str) -> None:
    sys.stdout.buffer.write(f"error {code}\n".encode())
    sys.exit(0)


def main(max_pixels: int) -> None:
    resource.setrlimit(resource.RLIMIT_AS, (MEMORY_BYTES, MEMORY_BYTES))
    resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS))
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
    from PIL import Image, ImageOps

    data = sys.stdin.buffer.read()
    declared = next((name for name, test in SIGNATURES.items() if test(data)), None)
    if declared is None:
        fail("type")
    Image.MAX_IMAGE_PIXELS = max_pixels
    try:
        image: Image.Image = Image.open(io.BytesIO(data), formats=[str(declared)])
        if image.width * image.height > max_pixels:
            fail("pixels")
        # Muchos teléfonos guardan JPEG con miniaturas extra (MPO): se usa solo la principal.
        if image.format != "MPO" and getattr(image, "n_frames", 1) > 1:
            fail("animated")
        image.load()
        image = ImageOps.exif_transpose(image)
        if image.mode in {"RGBA", "LA", "PA"} or "transparency" in image.info:
            rgba = image.convert("RGBA")
            image = Image.new("RGB", rgba.size, "white")
            image.paste(rgba, mask=rgba.getchannel("A"))
        else:
            image = image.convert("RGB")
        image.thumbnail((MAX_SIDE, MAX_SIDE))
        # Lienzo nuevo: garantiza que no se arrastra EXIF, GPS, comentarios ni perfiles.
        clean = Image.new("RGB", image.size)
        clean.paste(image)
        out = io.BytesIO()
        clean.save(out, "JPEG", quality=85, optimize=True)
    except Image.DecompressionBombError:
        fail("pixels")
    except Exception:  # Cualquier fallo de decodificación equivale a imagen inválida.
        fail("corrupt")
    sys.stdout.buffer.write(f"{clean.width} {clean.height}\n".encode())
    sys.stdout.buffer.write(out.getvalue())


if __name__ == "__main__":
    main(int(sys.argv[1]))
