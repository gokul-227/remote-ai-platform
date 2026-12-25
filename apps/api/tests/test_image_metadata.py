"""Uploaded images lose EXIF/GPS, XMP and text metadata; pixels and orientation stay."""

import struct
import zlib

from app.domains.files.image_meta import _exif_orientation, strip_metadata

SECRET = b"GPS 51.5007N 0.1246W"


def _exif(orientation: int) -> bytes:
    # IFD0: Orientation + a fake ASCII tag carrying the "location".
    entries = struct.pack("<HHIHH", 0x0112, 3, 1, orientation, 0)
    entries += struct.pack("<HHII", 0x010E, 2, len(SECRET), 8 + 2 + 24 + 4)
    tiff = b"II*\x00" + struct.pack("<I", 8) + struct.pack("<H", 2) + entries + struct.pack("<I", 0) + SECRET
    payload = b"Exif\x00\x00" + tiff
    return b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload


def _jpeg(orientation: int = 6) -> bytes:
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    xmp = b"http://ns.adobe.com/xap/1.0/\x00<x:xmpmeta>" + SECRET + b"</x:xmpmeta>"
    app1_xmp = b"\xff\xe1" + struct.pack(">H", len(xmp) + 2) + xmp
    com = b"\xff\xfe" + struct.pack(">H", len(SECRET) + 2) + SECRET
    dqt = b"\xff\xdb" + struct.pack(">H", 4) + b"\x00\x01"
    scan = b"\xff\xda" + struct.pack(">H", 4) + b"\x00\x00" + b"\x12\x34pixels\xff\x00" + b"\xff\xd9"
    return b"\xff\xd8" + app0 + _exif(orientation) + app1_xmp + com + dqt + scan


def _png_chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def test_jpeg_metadata_removed_orientation_kept():
    original = _jpeg(orientation=6)
    clean = strip_metadata(original, "image/jpeg")
    assert SECRET not in clean
    assert b"pixels" in clean
    assert clean.endswith(b"\xff\xd9")
    assert clean.startswith(b"\xff\xd8\xff\xe0")  # JFIF stays first
    app1 = clean.index(b"\xff\xe1")
    (length,) = struct.unpack(">H", clean[app1 + 2 : app1 + 4])
    assert _exif_orientation(clean[app1 + 4 : app1 + 2 + length]) == 6


def test_upright_jpeg_keeps_no_exif_at_all():
    clean = strip_metadata(_jpeg(orientation=1), "image/jpeg")
    assert b"Exif" not in clean
    assert SECRET not in clean


def test_png_text_and_exif_chunks_removed():
    ihdr = _png_chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    idat = _png_chunk(b"IDAT", zlib.compress(b"\x00\xff\x00\x00"))
    png = (
        b"\x89PNG\r\n\x1a\n" + ihdr + _png_chunk(b"tEXt", b"Location\x00" + SECRET)
        + _png_chunk(b"eXIf", SECRET) + idat + _png_chunk(b"IEND", b"")
    )
    clean = strip_metadata(png, "image/png")
    assert SECRET not in clean
    assert clean == b"\x89PNG\r\n\x1a\n" + ihdr + idat + _png_chunk(b"IEND", b"")


def test_webp_exif_and_xmp_removed():
    def chunk(kind: bytes, body: bytes) -> bytes:
        return kind + struct.pack("<I", len(body)) + body + (b"\x00" if len(body) & 1 else b"")

    vp8x = chunk(b"VP8X", bytes([0x0C, 0, 0, 0]) + b"\x00\x00\x00\x00\x00\x00")
    body = b"WEBP" + vp8x + chunk(b"VP8L", b"\x2f\x00\x00\x00\x00") + chunk(b"EXIF", SECRET) + chunk(b"XMP ", SECRET)
    webp = b"RIFF" + struct.pack("<I", len(body)) + body
    clean = strip_metadata(webp, "image/webp")
    assert SECRET not in clean
    assert struct.unpack("<I", clean[4:8])[0] == len(clean) - 8
    assert clean[20] & 0x0C == 0


def test_unparseable_or_other_types_are_unchanged():
    assert strip_metadata(b"\xff\xd8garbage", "image/jpeg") == b"\xff\xd8garbage"
    assert strip_metadata(b"GIF89a" + SECRET, "image/gif") == b"GIF89a" + SECRET
    assert strip_metadata(b"%PDF" + SECRET, "application/pdf") == b"%PDF" + SECRET


async def test_upload_stores_the_stripped_image(client, auth_headers, monkeypatch):
    stored: dict[str, bytes] = {}

    class FakeStorage:
        async def upload_file(self, bucket, key, data, content_type=None):
            stored[key] = data
            return key

    monkeypatch.setattr("app.domains.files.router.get_storage", lambda: FakeStorage())
    res = await client.post(
        "/api/v1/files/upload",
        files={"file": ("me.jpg", _jpeg(), "image/jpeg")},
        headers=auth_headers,
    )
    assert res.status_code == 201, res.text
    (data,) = stored.values()
    assert SECRET not in data
    assert b"pixels" in data
