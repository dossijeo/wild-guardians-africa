"""Build a flat-root itch.io zip and check the archive actually written."""
import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile


def require(value, message):
    if not value:
        raise ValueError(message)


def verify(sizes):
    require(len(sizes) <= 1000, "Too many files for itch.io")
    require(sum(sizes.values()) < 500_000_000, "itch.io extracted limit exceeded")
    require(len({name.casefold() for name in sizes}) == len(sizes), "Case collision")
    for name, size in sizes.items():
        require(len(name) <= 240 and re.fullmatch(r"[a-zA-Z0-9._/-]+", name)
                and not {"", ".", ".."}.intersection(name.split("/")), "Bad path: " + name)
        require(0 < size < 200_000_000, "Bad size: " + name)
    for name in ("index.html", "play.js", "wild-webgpu.js", "wild-webgpu.wasm",
                 "engine/campaign-worker.js", "engine/wild-native-worker.js",
                 "engine/wild-native-worker.wasm", "web-assets.js", "intro.mp4",
                 "media/timeline.wgm", "actors/guardian.wgf.bin", "tutorial/index.json"):
        require(name in sizes, "Missing " + name)
    require(sum(name.endswith(".wga.bin") for name in sizes) == 10, "Missing actors")
    require(sum(name.startswith("media/guides/") for name in sizes) == 50, "Missing chapters")
    for village in range(2):
        for biome in range(6):
            for culture in range(5):
                name = f"site-{village}-{biome}-{culture}.json"
                require(name in sizes, "Missing " + name)


def package(out):
    site = out / "work" / "site"
    target = out / "Wild-Guardians-Africa-WebGPU.zip"
    files = {}
    for entry in site.rglob("*"):
        require(not entry.is_symlink(), "Symlink in web package")
        if entry.is_file():
            files[entry.relative_to(site).as_posix()] = entry.stat().st_size
    verify(files)
    # Store pre-compressed binaries as-is. Fixed timestamps and ordering give a
    # stable archive for identical input bytes, independent of NTFS timestamps.
    with zipfile.ZipFile(target, "x", allowZip64=False) as archive:
        for name in sorted(files):
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            if name.endswith((".js", ".html", ".json", ".txt", ".wasm", ".wgm")):
                entry.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(entry, (site / name).read_bytes())
    with zipfile.ZipFile(target) as archive:
        require(archive.namelist() == sorted(files), "Unexpected ZIP entries")
        require({i.filename: i.file_size for i in archive.infolist()} == files, "ZIP size mismatch")
        require(archive.testzip() is None, "ZIP CRC mismatch")
    with target.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    report = {"file": target.name, "sha256": digest, "files": len(files),
              "bytes": target.stat().st_size, "extractedBytes": sum(files.values()),
              "largestFileBytes": max(files.values()), "longestPath": max(map(len, files))}
    (out / (target.name + ".sha256")).write_text(f"{digest}  {target.name}\n", encoding="ascii")
    (out / "web.json").write_text(json.dumps(report, indent=2) + "\n", encoding="ascii")
    print(json.dumps(report))


if __name__ == "__main__":
    package(Path(sys.argv[1]))
