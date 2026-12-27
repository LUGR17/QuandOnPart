#!/usr/bin/env python3
"""Génère l'icône et les écrans de démarrage provisoires de QuandOnPart."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "android" / "app" / "src" / "main" / "res"
PUBLIC_ICONS = ROOT / "public" / "icons"
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in FONT_CANDIDATES:
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def draw_calendar(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], line: int) -> None:
    x0, y0, x1, y1 = box
    width = x1 - x0
    height = y1 - y0
    radius = max(8, width // 10)
    draw.rounded_rectangle(box, radius=radius, fill="white", outline="#111111", width=line)
    header_h = int(height * 0.24)
    draw.rounded_rectangle(
        (x0, y0, x1, y0 + header_h),
        radius=radius,
        fill="#111111",
        outline="#111111",
        width=line,
    )
    draw.rectangle((x0, y0 + header_h - radius, x1, y0 + header_h), fill="#111111")

    colors = ["#15803d", "#65a30d", "#b45309", "#b91c1c"]
    cols = 4
    rows = 3
    margin_x = int(width * 0.14)
    margin_y = int(height * 0.10)
    cell_w = (width - 2 * margin_x) / cols
    cell_h = (height - header_h - 2 * margin_y) / rows
    dot_r = max(3, int(min(cell_w, cell_h) * 0.24))
    for row in range(rows):
        for col in range(cols):
            cx = x0 + margin_x + cell_w * (col + 0.5)
            cy = y0 + header_h + margin_y + cell_h * (row + 0.5)
            color = colors[(row * cols + col) % len(colors)]
            draw.ellipse(
                (cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r),
                fill=color,
                outline="#111111",
                width=max(1, line // 2),
            )


def regular_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]:
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def make_og_image() -> Image.Image:
    """Image de partage Open Graph / Twitter, 1200x630."""
    image = Image.new("RGB", (1200, 630), "white")
    draw = ImageDraw.Draw(image)
    # Cadre noir épais, dans l'identité blanc/contours foncés de l'app.
    draw.rounded_rectangle((24, 24, 1176, 606), radius=36, outline="#111111", width=10)
    draw_calendar(draw, (90, 135, 450, 495), 14)

    x = 525
    draw.text((x, 120), "QuandOnPart", fill="#111111", font=font(82))
    draw.text((x, 235), "Trouvez une date qui", fill="#111111", font=font(46))
    draw.text((x, 295), "convient au groupe", fill="#111111", font=font(46))
    draw.text(
        (x, 390),
        "Vacances, week-ends et sorties",
        fill="#4b5563",
        font=regular_font(32),
    )
    draw.text(
        (x, 435),
        "Sans compte, juste un prénom.",
        fill="#4b5563",
        font=regular_font(32),
    )
    return image


def make_icon(size: int, round_icon: bool = False) -> Image.Image:
    image = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    draw = ImageDraw.Draw(image)
    margin = int(size * 0.13)
    draw_calendar(draw, (margin, margin, size - margin, size - margin), max(2, size // 28))
    if round_icon:
        mask = Image.new("L", (size, size), 0)
        mask_draw = ImageDraw.Draw(mask)
        mask_draw.ellipse((0, 0, size, size), fill=255)
        image.putalpha(mask)
    return image


def make_foreground(size: int) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    margin = int(size * 0.22)
    draw_calendar(draw, (margin, margin, size - margin, size - margin), max(2, size // 36))
    return image


def make_splash(width: int, height: int) -> Image.Image:
    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)
    icon_size = int(min(width, height) * 0.42)
    x0 = (width - icon_size) // 2
    y0 = int(height * 0.30)
    draw_calendar(draw, (x0, y0, x0 + icon_size, y0 + icon_size), max(3, icon_size // 28))

    title = "QuandOnPart"
    title_font = font(max(24, int(min(width, height) * 0.075)))
    bbox = draw.textbbox((0, 0), title, font=title_font)
    text_w = bbox[2] - bbox[0]
    draw.text(((width - text_w) / 2, y0 + icon_size + int(height * 0.045)), title, fill="#111111", font=title_font)
    return image


def main() -> None:
    densities = {
        "mdpi": 48,
        "hdpi": 72,
        "xhdpi": 96,
        "xxhdpi": 144,
        "xxxhdpi": 192,
    }
    for density, size in densities.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        make_icon(size).save(folder / "ic_launcher.png")
        make_icon(size, round_icon=True).save(folder / "ic_launcher_round.png")
        # Les foregrounds adaptatifs sont plus grands que l'icône legacy.
        make_foreground(int(size * 2.25)).save(folder / "ic_launcher_foreground.png")

    splash_files = list(RES.glob("drawable*/splash.png"))
    for splash in splash_files:
        with Image.open(splash) as existing:
            width, height = existing.size
        make_splash(width, height).save(splash)

    # Icônes PWA / iPhone, générées depuis le même dessin calendrier.
    PUBLIC_ICONS.mkdir(parents=True, exist_ok=True)
    make_icon(192).save(PUBLIC_ICONS / "icon-192.png")
    make_icon(512).save(PUBLIC_ICONS / "icon-512.png")
    make_icon(180).save(PUBLIC_ICONS / "apple-touch-icon.png")
    # Maskable : fond blanc plein et calendrier dans la zone sûre centrale.
    maskable = Image.new("RGBA", (512, 512), (255, 255, 255, 255))
    maskable_draw = ImageDraw.Draw(maskable)
    margin = int(512 * 0.22)
    draw_calendar(
        maskable_draw,
        (margin, margin, 512 - margin, 512 - margin),
        max(2, 512 // 36),
    )
    maskable.save(PUBLIC_ICONS / "icon-maskable-512.png")
    # Image de partage Open Graph / Twitter (1200x630).
    make_og_image().save(ROOT / "public" / "og-image.png", optimize=True)

    print(f"Icônes générées pour {len(densities)} densités, {len(splash_files)} splash screens mis à jour, icônes PWA régénérées.")


if __name__ == "__main__":
    main()
