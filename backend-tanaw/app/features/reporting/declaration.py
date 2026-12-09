"""The declaration of verification an establishment acknowledges when it sends a monthly report.

The desktop app shows the statement and sends only which version the person acknowledged; TANAW
stores its own copy of that version's wording, so the stored statement is always the one TANAW
asked for, never text taken from the upload.

The handwritten signature that goes with it is an acknowledgment of the declaration. It is not a
cryptographic digital signature: TANAW keeps a SHA-256 fingerprint of the signed record so a later
change to it can be detected, nothing more.
"""

import base64
import binascii
import hashlib
import json
import struct
import zlib
from collections.abc import Mapping, Sequence

REPORT_DECLARATION_VERSION = "2026-12"
REPORT_DECLARATIONS: Mapping[str, str] = {
    REPORT_DECLARATION_VERSION: (
        "I hereby certify that I am the person responsible for submitting this report on behalf "
        "of the enterprise. I confirm that I have thoroughly reviewed and verified the "
        "information contained in this report and that, to the best of my knowledge, the "
        "submitted information is accurate and complete."
    ),
}

# The drawing area the desktop records a signature in, in its own units: wide and short like the
# line on a paper form. The desktop scales what is drawn into this box.
SIGNATURE_MIN_WIDTH = 200
SIGNATURE_MAX_WIDTH = 2000
SIGNATURE_MIN_HEIGHT = 60
SIGNATURE_MAX_HEIGHT = 1000
SIGNATURE_MAX_STROKES = 80
SIGNATURE_MAX_POINTS = 6000
# A signature is more than a dot or a short tick: its strokes together run at least this share of
# the box's width.
SIGNATURE_MIN_INK_SHARE = 0.15

SignatureStrokes = Sequence[Sequence[Sequence[int]]]

# An uploaded signature image. The desktop app redraws whatever image the person chose (PNG, JPG
# or WebP) as a transparent PNG of the ink alone, trimmed and scaled to fit; TANAW accepts only
# that: one plain RGBA PNG with no text or other hidden chunks.
SIGNATURE_IMAGE_MEDIA_TYPE = "image/png"
SIGNATURE_IMAGE_MIN_WIDTH = 60
SIGNATURE_IMAGE_MAX_WIDTH = 1600
SIGNATURE_IMAGE_MIN_HEIGHT = 20
SIGNATURE_IMAGE_MAX_HEIGHT = 800
SIGNATURE_IMAGE_MAX_BYTES = 400 * 1024
SIGNATURE_IMAGE_MAX_BASE64 = (SIGNATURE_IMAGE_MAX_BYTES + 2) // 3 * 4
_PNG_MAGIC = bytes.fromhex("89504e470d0a1a0a")
# Chunks a browser's PNG encoder may write besides the image itself; anything else (text,
# metadata, unknown chunks) is refused rather than stored.
_PNG_ALLOWED_CHUNKS = {b"IHDR", b"IDAT", b"IEND", b"sRGB", b"gAMA", b"cHRM", b"pHYs", b"iCCP"}
# A colour profile is a few kilobytes at most (the full sRGB profile is about 3 KB); a larger one
# would be room to carry other data inside the image.
_PNG_MAX_PROFILE_BYTES = 8 * 1024
# An uploaded signature must show at least this many pixels that are not fully transparent, so a
# blank or nearly blank image cannot stand in for a signature.
SIGNATURE_IMAGE_MIN_INK_PIXELS = 50


def png_has_visible_pixels(pixels: bytes, width: int, height: int, needed: int) -> bool:
    """Whether an 8-bit RGBA PNG's inflated rows show at least ``needed`` pixels that are not
    fully transparent. Only the alpha channel is unfiltered, and reading stops once enough ink is
    found; a filter type PNG does not define counts as no ink."""
    stride = 1 + width * 4
    above = bytearray(width)
    found = 0
    for y in range(height):
        start = y * stride
        method = pixels[start]
        alpha = bytearray(pixels[start + 4 : start + stride : 4])
        if method == 1:
            for x in range(1, width):
                alpha[x] = (alpha[x] + alpha[x - 1]) & 0xFF
        elif method == 2:
            alpha = bytearray((a + b) & 0xFF for a, b in zip(alpha, above, strict=True))
        elif method == 3:
            left = 0
            for x in range(width):
                left = alpha[x] = (alpha[x] + ((left + above[x]) >> 1)) & 0xFF
        elif method == 4:
            left = upper_left = 0
            for x in range(width):
                up = above[x]
                estimate = left + up - upper_left
                to_left, to_up = abs(estimate - left), abs(estimate - up)
                to_upper_left = abs(estimate - upper_left)
                if to_left <= to_up and to_left <= to_upper_left:
                    predictor = left
                elif to_up <= to_upper_left:
                    predictor = up
                else:
                    predictor = upper_left
                left = alpha[x] = (alpha[x] + predictor) & 0xFF
                upper_left = up
        elif method != 0:
            return False
        found += width - alpha.count(0)
        if found >= needed:
            return True
        above = alpha
    return False


def report_declaration_text(version: str) -> str:
    """The wording of a declaration version TANAW knows."""
    return REPORT_DECLARATIONS[version]


def signature_ink_length(strokes: SignatureStrokes) -> float:
    """How far the pen travelled across every stroke, in the signature box's units."""
    total = 0.0
    for stroke in strokes:
        for (x1, y1), (x2, y2) in zip(stroke, stroke[1:], strict=False):
            total += ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
    return total


def signature_problem(width: int, height: int, strokes: SignatureStrokes) -> str | None:
    """Why a drawn signature cannot be accepted, or None when it can."""
    if not strokes:
        return "Sign in the signature box before sending the report."
    if len(strokes) > SIGNATURE_MAX_STROKES:
        return f"A signature can have at most {SIGNATURE_MAX_STROKES} strokes."
    points = 0
    for stroke in strokes:
        if not stroke:
            return "A signature stroke cannot be empty."
        for point in stroke:
            if len(point) != 2:
                return "Each signature point needs an x and a y position."
            x, y = point
            if not (0 <= x <= width and 0 <= y <= height):
                return "The signature must stay inside its box."
        points += len(stroke)
    if points > SIGNATURE_MAX_POINTS:
        return f"A signature can have at most {SIGNATURE_MAX_POINTS} points."
    if signature_ink_length(strokes) < width * SIGNATURE_MIN_INK_SHARE:
        return "The signature is too short. Sign your name in the signature box."
    return None


def signature_image_bytes(data: str) -> bytes | None:
    """The PNG an uploaded signature carries, or None when it is not valid base64."""
    if len(data) > SIGNATURE_IMAGE_MAX_BASE64:
        return None
    try:
        return base64.b64decode(data, validate=True)
    except binascii.Error, ValueError:
        return None


def signature_image_problem(data: str, width: int, height: int) -> str | None:
    """Why an uploaded signature image cannot be accepted, or None when it can.

    The image must be one 8-bit RGBA PNG of the stated size: every chunk whole with a matching
    checksum, only the chunks a browser writes, image data that inflates to exactly the size the
    header promises (which also bounds how much memory reading it can take), and some visible ink.
    """
    raw = signature_image_bytes(data)
    if raw is None:
        return "The signature image could not be read. Choose the image again."
    if len(raw) > SIGNATURE_IMAGE_MAX_BYTES:
        return "The signature image is too large."
    if not raw.startswith(_PNG_MAGIC):
        return "The signature image must be a PNG."
    offset = len(_PNG_MAGIC)
    header: tuple[int, int, int, int, int, int, int] | None = None
    idat = bytearray()
    ended = False
    while offset < len(raw):
        if offset + 12 > len(raw):
            return "The signature image is damaged."
        (length,) = struct.unpack(">I", raw[offset : offset + 4])
        kind = raw[offset + 4 : offset + 8]
        body = raw[offset + 8 : offset + 8 + length]
        crc_at = offset + 8 + length
        if crc_at + 4 > len(raw) or len(body) != length:
            return "The signature image is damaged."
        (crc,) = struct.unpack(">I", raw[crc_at : crc_at + 4])
        if zlib.crc32(kind + body) & 0xFFFFFFFF != crc:
            return "The signature image is damaged."
        if kind not in _PNG_ALLOWED_CHUNKS or (kind == b"iCCP" and length > _PNG_MAX_PROFILE_BYTES):
            return "The signature image carries data TANAW does not accept."
        if header is None and kind != b"IHDR":
            return "The signature image is damaged."
        if kind == b"IHDR":
            if header is not None or length != 13:
                return "The signature image is damaged."
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat += body
        elif kind == b"IEND":
            ended = crc_at + 4 == len(raw)
            break
        offset = crc_at + 4
    if header is None or not ended:
        return "The signature image is damaged."
    image_width, image_height, bit_depth, color_type, _, _, interlace = header
    if (image_width, image_height) != (width, height):
        return "The signature image does not match its stated size."
    if bit_depth != 8 or color_type != 6 or interlace != 0:
        return "The signature image must be a transparent PNG."
    expected = image_height * (1 + image_width * 4)
    inflater = zlib.decompressobj()
    try:
        pixels = inflater.decompress(bytes(idat), expected + 1)
    except zlib.error:
        return "The signature image is damaged."
    if len(pixels) != expected or inflater.unconsumed_tail:
        return "The signature image is damaged."
    if not png_has_visible_pixels(
        pixels, image_width, image_height, SIGNATURE_IMAGE_MIN_INK_PIXELS
    ):
        return "The signature image is blank. Upload a photo or scan of your signature."
    return None


def canonical_json(value: object) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def signature_fingerprint(signature: Mapping[str, object]) -> str:
    """The SHA-256 of a signature exactly as stored."""
    return hashlib.sha256(canonical_json(signature).encode("utf-8")).hexdigest()


def submission_fingerprint(
    *,
    report_id: str,
    period: str,
    payload_json: str,
    submitted_by_name: str | None,
    submitted_by_first_name: str | None,
    submitted_by_last_name: str | None,
    submitted_by_position: str | None,
    submitted_by_account_id: str | None,
    submitted_by_account_email: str | None,
    submitted_at: str,
    entries: int | None,
    exits: int | None,
    peak_occupancy: int | None,
    unique_count: int,
    notes: str | None,
    declaration_version: str,
    declaration_text: str,
    declaration_acknowledged_at: str,
    signature_sha256: str,
    received_at: str,
) -> str:
    """The SHA-256 that ties a declaration and signature to the exact report they were sent with:
    its figures and payload, who it names, the account that sent it and when TANAW received it.
    The figures are the stored columns, not only the payload, because consolidation reads them."""
    record = {
        "reportId": report_id,
        "period": period,
        "payloadSha256": hashlib.sha256(payload_json.encode("utf-8")).hexdigest(),
        "submittedAt": submitted_at,
        "figures": {
            "entries": entries,
            "exits": exits,
            "peakOccupancy": peak_occupancy,
            "uniqueCount": unique_count,
        },
        "notes": notes,
        "submittedBy": {
            "name": submitted_by_name,
            "firstName": submitted_by_first_name,
            "lastName": submitted_by_last_name,
            "position": submitted_by_position,
        },
        "submittedByAccountId": submitted_by_account_id,
        "submittedByAccountEmail": submitted_by_account_email,
        "declaration": {
            "version": declaration_version,
            "text": declaration_text,
            "acknowledgedAt": declaration_acknowledged_at,
        },
        "signatureSha256": signature_sha256,
        "receivedAt": received_at,
    }
    return hashlib.sha256(canonical_json(record).encode("utf-8")).hexdigest()
