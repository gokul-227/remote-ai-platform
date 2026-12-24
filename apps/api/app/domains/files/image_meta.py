"""Remove embedded metadata (EXIF, GPS, XMP, IPTC, text chunks) from uploaded images.

Phone photos carry the camera, the time and often the GPS position where they
were taken. Uploaded images can become public (profile photo, cover, post
images), so metadata is dropped when a JPEG, PNG or WebP is stored. Only the
container is rewritten: pixels are never decoded, so this adds no decoder attack
surface and costs one pass over the bytes. A JPEG keeps its orientation (as a
minimal EXIF block) so photos still display upright.

Anything that does not parse cleanly is returned unchanged.
"""

import struct

JPEG_MIMES = {"image/jpeg", "image/jpg", "image/pjpeg"}
PNG_MIMES = {"image/png", "image/apng"}
WEBP_MIMES = {"image/webp"}
STRIPPABLE_MIMES = JPEG_MIMES | PNG_MIMES | WEBP_MIMES

# PNG ancillary chunks that hold metadata (text, EXIF, timestamps).
_PNG_DROP = {b"eXIf", b"tEXt", b"iTXt", b"zTXt", b"tIME"}


def strip_metadata(data: bytes, mime: str) -> bytes:
    try:
        if mime in JPEG_MIMES and data[:2] == b"\xff\xd8":
            return _jpeg(data)
        if mime in PNG_MIMES and data[:8] == b"\x89PNG\r\n\x1a\n":
            return _png(data)
        if mime in WEBP_MIMES and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            return _webp(data)
    except (IndexError, struct.error, ValueError):
        return data
    return data


def _exif_orientation(payload: bytes) -> int | None:
    """Orientation (tag 0x0112) from an APP1 'Exif\\0\\0' payload's IFD0."""
    if not payload.startswith(b"Exif\x00\x00"):
        return None
    tiff = payload[6:]
    order = {b"II": "<", b"MM": ">"}.get(tiff[:2])
    if order is None:
        return None
    (offset,) = struct.unpack(order + "I", tiff[4:8])
    (count,) = struct.unpack(order + "H", tiff[offset : offset + 2])
    for i in range(min(count, 512)):
        entry = tiff[offset + 2 + 12 * i : offset + 14 + 12 * i]
        tag, kind, _n = struct.unpack(order + "HHI", entry[:8])
        if tag == 0x0112 and kind == 3:
            (value,) = struct.unpack(order + "H", entry[8:10])
            return value if 1 <= value <= 8 else None
    return None


def _orientation_segment(value: int) -> bytes:
    """APP1 with a little-endian TIFF holding only IFD0 Orientation."""
    tiff = b"II*\x00" + struct.pack("<I", 8) + struct.pack("<H", 1)
    tiff += struct.pack("<HHIHH", 0x0112, 3, 1, value, 0) + struct.pack("<I", 0)
    payload = b"Exif\x00\x00" + tiff
    return b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload


def _jpeg(data: bytes) -> bytes:
    out = [b"\xff\xd8"]
    pos = 2
    orientation: int | None = None
    while pos < len(data):
        if data[pos] != 0xFF:
            raise ValueError("not a marker")
        marker = data[pos + 1]
        if marker == 0xFF:  # fill byte
            pos += 1
            continue
        if marker == 0xDA or marker == 0xD9:  # start of scan / end: copy the rest verbatim
            if orientation and orientation != 1:
                # After a JFIF APP0 when there is one, which decoders expect first.
                at = 2 if len(out) > 1 and out[1][:2] == b"\xff\xe0" else 1
                out.insert(at, _orientation_segment(orientation))
            out.append(data[pos:])
            return b"".join(out)
        if 0xD0 <= marker <= 0xD7 or marker == 0x01:  # markers without a length
            out.append(data[pos : pos + 2])
            pos += 2
            continue
        (length,) = struct.unpack(">H", data[pos + 2 : pos + 4])
        if length < 2 or pos + 2 + length > len(data):
            raise ValueError("bad segment length")
        segment = data[pos : pos + 2 + length]
        payload = segment[4:]
        if marker == 0xE1:  # EXIF or XMP
            orientation = orientation or _exif_orientation(payload)
        elif marker in (0xED, 0xFE):  # IPTC (Photoshop), comment
            pass
        else:
            out.append(segment)
        pos += 2 + length
    raise ValueError("no image data")


def _png(data: bytes) -> bytes:
    out = [data[:8]]
    pos = 8
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        kind = data[pos + 4 : pos + 8]
        end = pos + 12 + length
        if end > len(data):
            raise ValueError("truncated chunk")
        if kind not in _PNG_DROP:
            out.append(data[pos:end])
        pos = end
        if kind == b"IEND":
            break
    return b"".join(out)


def _webp(data: bytes) -> bytes:
    chunks = []
    pos = 12
    while pos + 8 <= len(data):
        kind = data[pos : pos + 4]
        (size,) = struct.unpack("<I", data[pos + 4 : pos + 8])
        end = pos + 8 + size + (size & 1)
        if pos + 8 + size > len(data):
            raise ValueError("truncated chunk")
        chunks.append((kind, data[pos:end]))
        pos = end
    kept = []
    for kind, chunk in chunks:
        if kind in (b"EXIF", b"XMP "):
            continue
        if kind == b"VP8X":
            flags = chunk[8] & ~0x0C  # clear the EXIF (0x08) and XMP (0x04) bits
            chunk = chunk[:8] + bytes([flags]) + chunk[9:]
        kept.append(chunk)
    body = b"WEBP" + b"".join(kept)
    return b"RIFF" + struct.pack("<I", len(body)) + body
