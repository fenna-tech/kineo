"""Builds the Windows and Linux icons from src-tauri/icons/windows-icon.svg (a lightly
rounded tile, docs/brand.md) so they don't get the macOS icon's transparent margin and
shadow. Run from apps/desktop: python3 scripts/windows-icons.py. icon.icns is left alone."""

import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

ICONS = Path("src-tauri/icons")
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
# Linux (and the window icon on Windows) use these; name -> size.
PNGS = {"32x32.png": 32, "128x128.png": 128, "128x128@2x.png": 256, "icon.png": 512}


def pack_ico(images: list[tuple[int, bytes]]) -> bytes:
    """An .ico holding PNG images (Windows Vista and later read these)."""
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = len(header) + 16 * len(images)
    entries, data = b"", b""
    for size, png in images:
        dim = 0 if size >= 256 else size  # 0 means 256 in an .ico entry
        entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(png), offset + len(data))
        data += png
    return header + entries + data


def main() -> None:
    sizes = sorted(set(ICO_SIZES) | set(PNGS.values()))
    with tempfile.TemporaryDirectory() as out:
        subprocess.run(
            ["pnpm", "tauri", "icon", str(ICONS / "windows-icon.svg"), "-o", out,
             "-p", ",".join(map(str, sizes))],
            check=True,
        )
        made = {size: Path(out, f"{size}x{size}.png") for size in sizes}
        ico = pack_ico([(size, made[size].read_bytes()) for size in ICO_SIZES])
        assert ico[:4] == b"\0\0\1\0" and struct.unpack_from("<H", ico, 4)[0] == len(ICO_SIZES)
        (ICONS / "icon.ico").write_bytes(ico)
        for name, size in PNGS.items():
            shutil.copyfile(made[size], ICONS / name)


if __name__ == "__main__":
    main()
