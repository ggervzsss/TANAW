"""The signature a report is sent with: drawn in the send dialog, or an uploaded image."""

import base64
import struct
import zlib
from typing import Any

import pytest
from pydantic import TypeAdapter, ValidationError

from app.config.report_config import ReportDrawnSignature, ReportImageSignature, ReportSignature

signature = TypeAdapter[ReportDrawnSignature | ReportImageSignature](ReportSignature)


def _chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def _png(width: int, height: int) -> str:
    rows = b"".join(b"\x00" + bytes(width * 4) for _ in range(height))
    data = (
        bytes.fromhex("89504e470d0a1a0a")
        + _chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + _chunk(b"IDAT", zlib.compress(rows))
        + _chunk(b"IEND", b"")
    )
    return base64.b64encode(data).decode("ascii")


def _image(**changes: Any) -> dict[str, Any]:
    return {
        "kind": "image",
        "width": 240,
        "height": 80,
        "mediaType": "image/png",
        "data": _png(240, 80),
        **changes,
    }


def test_an_uploaded_signature_is_kept_as_the_image() -> None:
    parsed = signature.validate_python(_image())
    assert isinstance(parsed, ReportImageSignature)
    assert parsed.model_dump(mode="json") == _image()


def test_a_signature_saved_before_uploads_existed_reads_as_drawn() -> None:
    parsed = signature.validate_python(
        {"width": 600, "height": 180, "strokes": [[[40, 120], [320, 140]]]}
    )
    assert isinstance(parsed, ReportDrawnSignature)
    assert parsed.kind == "drawn"


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"data": "%%%%%%%%%%%%"}, "could not be read"),
        ({"data": base64.b64encode(b"GIF89a" + bytes(40)).decode()}, "must be a PNG"),
        ({"width": 241}, "stated size"),
        ({"mediaType": "image/jpeg"}, "image/png"),
        ({"height": 10}, "greater than or equal to 20"),
    ],
)
def test_an_uploaded_signature_must_be_a_png_of_its_stated_size(
    changes: dict[str, Any], message: str
) -> None:
    with pytest.raises(ValidationError, match=message):
        signature.validate_python(_image(**changes))
