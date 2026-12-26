"""Render a slider puzzle. Only the two images and the vertical position leave the server."""

import base64
import secrets
from io import BytesIO

from PIL import Image, ImageDraw, ImageFilter

from app.modules.auth.schemas import CaptchaData

WIDTH, HEIGHT, SIZE = 320, 160, 56
CAPTCHA_TTL = 120
TOLERANCE = 3


def _png(image: Image.Image) -> str:
    buffer = BytesIO()
    image.save(buffer, "PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def _background() -> Image.Image:
    # Per-challenge artwork avoids remote image dependencies and reusable source images.
    rng = secrets.SystemRandom()
    image = Image.new("RGB", (WIDTH, HEIGHT), rng.choice(("#195969", "#416780", "#856ba0")))
    draw = ImageDraw.Draw(image, "RGBA")
    for _ in range(140):
        x, y = rng.randrange(WIDTH), rng.randrange(HEIGHT)
        r = rng.randrange(4, 40)
        color = rng.choice(("#f6c98368", "#fff0ca60", "#55c6b985", "#eb817f8c", "#22375478"))
        draw.ellipse((x - r, y - r, x + r, y + r), fill=color, outline="#ffffff48", width=2)
    return image.filter(ImageFilter.GaussianBlur(0.7))


def make_puzzle() -> tuple[CaptchaData, int]:
    x = SIZE + secrets.randbelow(WIDTH - 2 * SIZE)
    y = secrets.randbelow(HEIGHT - SIZE)
    mask = Image.new("L", (SIZE, SIZE))
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((9, 9, 46, 46), radius=4, fill=255)
    for cx, cy in ((28, 9), (46, 28), (28, 46), (9, 28)):
        draw.ellipse((cx - 8, cy - 8, cx + 8, cy + 8), fill=255 * secrets.randbelow(2))
    background = _background()
    piece = background.crop((x, y, x + SIZE, y + SIZE))
    piece.putalpha(mask)
    background.paste(
        (240, 244, 240), (x, y, x + SIZE, y + SIZE), mask.filter(ImageFilter.MaxFilter(3))
    )
    background.paste((27, 43, 58), (x, y, x + SIZE, y + SIZE), mask)
    return CaptchaData(
        captcha_id=secrets.token_hex(16),
        background=_png(background),
        piece=_png(piece),
        width=WIDTH,
        height=HEIGHT,
        piece_size=SIZE,
        piece_y=y,
        expires_in=CAPTCHA_TTL,
    ), x
