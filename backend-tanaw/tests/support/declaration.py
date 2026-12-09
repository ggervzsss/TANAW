"""A declaration and signature a desktop report carries, for tests that send reports."""

import base64
import struct
import zlib
from typing import Any

from app.features.reporting.declaration import REPORT_DECLARATION_VERSION
from app.features.reporting.schemas import ReportDeclarationIngest, ReportDrawnSignatureIngest

DECLARATION: dict[str, Any] = {"version": REPORT_DECLARATION_VERSION, "accepted": True}

# A short two-stroke scrawl and an underline in a 600 x 180 box.
SIGNATURE: dict[str, Any] = {
    "width": 600,
    "height": 180,
    "strokes": [
        [[40, 120], [60, 70], [80, 120], [100, 70], [120, 120], [140, 80]],
        [[180, 110], [200, 60], [230, 115], [260, 75], [290, 112]],
        [[40, 150], [320, 140]],
    ],
}


def _chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def _filtered(line: bytes, above: bytes, method: int) -> bytes:
    """One RGBA row written with PNG filter ``method`` (0 none, 1 sub, 2 up, 3 average, 4 Paeth)."""
    out = bytearray()
    for index, value in enumerate(line):
        left = line[index - 4] if index >= 4 else 0
        up = above[index]
        upper_left = above[index - 4] if index >= 4 else 0
        if method == 1:
            predictor = left
        elif method == 2:
            predictor = up
        elif method == 3:
            predictor = (left + up) >> 1
        elif method == 4:
            estimate = left + up - upper_left
            distances = (abs(estimate - left), abs(estimate - up), abs(estimate - upper_left))
            predictor = (left, up, upper_left)[distances.index(min(distances))]
        else:
            predictor = 0
        out.append((value - predictor) & 0xFF)
    return bytes(out)


def png_bytes(
    width: int = 240,
    height: int = 80,
    *,
    extra_chunks: tuple[tuple[bytes, bytes], ...] = (),
    color_type: int = 6,
    blank: bool = False,
    row_filter: int = 0,
) -> bytes:
    """A transparent RGBA PNG with a dark diagonal stroke, like the desktop app makes from an
    uploaded signature. ``extra_chunks`` go before the image data; ``blank`` leaves out the
    stroke; ``row_filter`` is the PNG filter type every row is written with."""
    raw = [
        b"".join(
            bytes((17, 24, 39, 255 if not blank and abs(x * height // width - y) <= 2 else 0))
            for x in range(width)
        )
        for y in range(height)
    ]
    rows = bytearray()
    above = bytes(width * 4)
    for line in raw:
        rows.append(row_filter)
        rows += _filtered(line, above, row_filter)
        above = line
    header = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    body = b"".join(_chunk(kind, data) for kind, data in extra_chunks)
    return (
        bytes.fromhex("89504e470d0a1a0a")
        + _chunk(b"IHDR", header)
        + body
        + _chunk(b"IDAT", zlib.compress(bytes(rows)))
        + _chunk(b"IEND", b"")
    )


def image_signature(width: int = 240, height: int = 80, **options: Any) -> dict[str, Any]:
    """An uploaded signature as the desktop app sends it."""
    return {
        "kind": "image",
        "width": width,
        "height": height,
        "mediaType": "image/png",
        "data": base64.b64encode(png_bytes(width, height, **options)).decode("ascii"),
    }


def signed(**body: Any) -> dict[str, Any]:
    """``body`` with the declaration and signature added."""
    return {"declaration": dict(DECLARATION), "signature": dict(SIGNATURE), **body}


def declaration_ingest() -> ReportDeclarationIngest:
    return ReportDeclarationIngest.model_validate(DECLARATION)


def signature_ingest() -> ReportDrawnSignatureIngest:
    return ReportDrawnSignatureIngest.model_validate(SIGNATURE)
