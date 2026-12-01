"""Small PNG pictures for request photos, drawn without image libraries.

An enterprise attaches phone pictures or screenshots to a request. The dataset draws two kinds,
deterministically from a seed: a camera view that lost its picture (a dark frame with a grey
"no signal" band) and a plain camera view (a sky, a wall and a floor with soft noise). They are
small and look like what a person would attach; they are not meant to be inspected closely.
"""

import base64
import struct
import zlib
from dataclasses import dataclass
from typing import Literal

from app.features.mock_data.seeds import seeded_random

PictureKind = Literal["no_signal", "camera_view"]
WIDTH = 320
HEIGHT = 180


@dataclass(frozen=True)
class Picture:
    file_name: str
    media_type: str
    data: bytes

    @property
    def data_url(self) -> str:
        return f"data:{self.media_type};base64,{base64.b64encode(self.data).decode('ascii')}"

    def attachment(self) -> dict[str, object]:
        """The stored attachment, as the request endpoint keeps it."""
        return {
            "dataUrl": self.data_url,
            "fileName": self.file_name,
            "mediaType": self.media_type,
            "sizeBytes": len(self.data),
        }


def picture(kind: PictureKind, seed: str, file_name: str) -> Picture:
    rng = seeded_random(seed, kind, "picture")
    rows: list[bytes] = []
    for y in range(HEIGHT):
        row = bytearray([0])  # PNG filter type: none
        for x in range(WIDTH):
            noise = rng.randint(-6, 6)
            if kind == "no_signal":
                band = HEIGHT * 0.42 <= y <= HEIGHT * 0.58 and WIDTH * 0.2 <= x <= WIDTH * 0.8
                base = (118, 122, 128) if band else (14, 16, 20)
            elif y < HEIGHT * 0.38:
                base = (168, 190, 214)  # sky through the gate
            elif y < HEIGHT * 0.7:
                base = (150, 132, 112)  # wall
            else:
                base = (96, 98, 102)  # floor
            row += bytes(max(0, min(255, channel + noise)) for channel in base)
        rows.append(bytes(row))
    return Picture(file_name=file_name, media_type="image/png", data=_png(b"".join(rows)))


def _png(raw: bytes) -> bytes:
    def chunk(kind: bytes, body: bytes) -> bytes:
        return (
            struct.pack(">I", len(body))
            + kind
            + body
            + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
