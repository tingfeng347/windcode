"""Character renderer adapted from WindVim's lua/windvim/logo.lua."""

from functools import cache, lru_cache
from itertools import groupby, pairwise
from math import cos, floor, hypot, pi, sin, tau
from operator import itemgetter

from rich.text import Text

LOGO_WIDTH = 42
LOGO_HEIGHT = 10
LOGO_FRAME_COUNT = 48
LOGO_FRAME_INTERVAL = 0.12
WORDMARK = "W I N D C O D E"
WORDMARK_COLOR = "#dce4f5"

_CANVAS_HEIGHT = 13
_COLOR_BANDS = 12
_SHADES = "·░▒▓█"
_PALETTE = ((103, 232, 208), (116, 185, 245), (181, 156, 248), (241, 168, 216))
_BACKGROUND = (30, 30, 46)
_POINTS = ((-1.0, -0.62), (-0.5, 0.62), (0.0, -0.12), (0.5, 0.62), (1.0, -0.62))
_WIND = "#7099ce"
_ORBIT = "#a18bc7"
_SPARK = "#f4d58d"


@cache
def _material(band: int, shade: int) -> str:
    position = band / (_COLOR_BANDS - 1) * (len(_PALETTE) - 1)
    index = min(len(_PALETTE) - 2, floor(position))
    fraction = position - index
    channels: list[str] = []
    for first, second, background in zip(
        _PALETTE[index], _PALETTE[index + 1], _BACKGROUND, strict=True
    ):
        value = first * (1 - fraction) + second * fraction
        if shade < 3:
            value = background + (value - background) * (0.56 + (shade + 1) * 0.12)
        else:
            value += (255 - value) * (shade - 2) * 0.13
        channels.append(f"{floor(value + 0.5):02x}")
    return "#" + "".join(channels)


@lru_cache(maxsize=LOGO_FRAME_COUNT)
def logo_frame(frame: int) -> Text:
    """Draw one loop frame with the W in front of both moving wind trails."""
    phase = (frame % LOGO_FRAME_COUNT) * tau / LOGO_FRAME_COUNT
    yaw = sin(phase) * 0.28
    cy, sy = cos(yaw), sin(yaw)
    cells: dict[tuple[int, int], tuple[float, str, str, bool]] = {}

    def plot(x: float, y: float, z: float, char: str, color: str, *, body: bool = False) -> None:
        rx, rz = x * cy + z * sy, z * cy - x * sy
        col = floor(LOGO_WIDTH / 2 + rx * 13.5 + 0.5)
        row = floor(_CANVAS_HEIGHT / 2 + (y * 0.94 - rz * 0.34) * 5 + 0.5)
        if not (1 <= col <= LOGO_WIDTH and 1 <= row <= _CANVAS_HEIGHT):
            return
        previous = cells.get((row, col))
        if previous is None or (body and not previous[3]):
            cells[row, col] = (rz, char, color, body)
        elif (body or not previous[3]) and rz >= previous[0]:
            cells[row, col] = (rz, char, color, body)

    for direction, color in ((1, _WIND), (-1, _ORBIT)):
        for step in range(161):
            angle = step * pi / 80
            travel = (angle - phase * direction) % tau
            if travel < 4.8:
                plot(
                    1.4 * cos(angle),
                    sin(angle) * 0.38 - direction * 0.12,
                    sin(angle) * direction * 0.85,
                    "•" if travel < 0.22 else "·",
                    color,
                )

    for (ax, ay), (bx, by) in pairwise(_POINTS):
        dx, dy = bx - ax, by - ay
        length = hypot(dx, dy)
        for step in range(49):
            t = step / 48
            for side in range(16):
                angle = side * pi / 8
                nx, ny, nz = -dy / length * cos(angle), dx / length * cos(angle), sin(angle)
                light = max(0, min(1, (nz * 0.65 - ny * 0.45 - nx * 0.2 + 1) / 2))
                shade = min(4, floor(light * 4))
                x = ax + dx * t + nx * 0.13
                band = max(0, min(_COLOR_BANDS - 1, floor((x + 1) / 2 * _COLOR_BANDS)))
                plot(
                    x,
                    ay + dy * t + ny * 0.13,
                    nz * 0.13,
                    _SHADES[shade],
                    _material(band, shade),
                    body=True,
                )

    for point in range(4):
        angle = phase + point * pi / 2
        plot(cos(angle) * 1.45, sin(angle) * 0.75, sin(angle) * 0.4, "*", _SPARK)

    text = Text(justify="center", no_wrap=True)
    # Across the loop, only rows 3 through 10 of the source canvas contain visible cells.
    for row in range(3, 11):
        pixels = (
            cells.get((row, col), (0.0, " ", _WIND, False)) for col in range(1, LOGO_WIDTH + 1)
        )
        for color, group in groupby(pixels, key=itemgetter(2)):
            text.append("".join(pixel[1] for pixel in group), style=color)
        text.append("\n")
    text.append("\n")
    text.append(WORDMARK.center(LOGO_WIDTH), style=WORDMARK_COLOR)
    return text
