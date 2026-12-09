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


def png_bytes(
    width: int = 240,
    height: int = 80,
    *,
    extra_chunks: tuple[tuple[bytes, bytes], ...] = (),
    color_type: int = 6,
) -> bytes:
    """A transparent RGBA PNG with a dark diagonal stroke, like the desktop app makes from an
    uploaded signature. ``extra_chunks`` go before the image data."""
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            ink = abs(x * height // width - y) <= 2
            rows += bytes((17, 24, 39, 255 if ink else 0))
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
