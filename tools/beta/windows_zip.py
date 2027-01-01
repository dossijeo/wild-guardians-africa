"""Build a portable ZIP from a fresh wild-campaign-package staging directory."""
import argparse
import hashlib
import json
import shutil
import stat
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

APP = "wild-campaign-app.exe"
ARCHIVE = "Wild-Guardians-Africa-Windows-x64.zip"
# Allow only the runtime inventory. Never ship a profile, receipts or comparison tools.
FILES = {
    APP, "SDL3.dll", "wild-labs.wgl", "wild-menu.wgn", "wild-ui.wgu",
    "gameplay-music/a.wrs", "gameplay-music/b.wrs", "gameplay-music/index.json",
    "gameplay-music/cortes.json", "gameplay-music/audio/A.wrs", "gameplay-music/audio/B.wrs",
    "loading/maize-morph.wgm", "loading/mesa.rgba", "loading/soil.rgba",
    "media/timeline.wgm", "motion-packs/recovery.bin", "motion-packs/recovery.json",
    "opening/intro.mp4", "opening/intro.opus", "tutorial/gestures.json",
    "tutorial/guardian-tracks.json", "tutorial/index.json", "world/geometry/wild-labs.wvg",
    "world/environment-day.rgba", "world/environment-night.rgba", "world/sky-day.rgba",
    "world/sky-night.rgba", "world/water-slope.rgba",
    *(f"licenses/{name}.txt" for name in
      "banga bangaAuthors bcdec ga json-license meshoptimizer ogg opus opusfile".split()),
    *(f"{name}/audio.wrs" for name in ("ambient", "defense", "loading", "media", "tutorial")),
    *(f"media/act{i:02}.wrs" for i in range(1, 11)),
    *(f"world/biome{i}.wrs" for i in range(6)),
    *(f"world/village{i}.wrs" for i in range(5)),
    *(f"world/actors/{name}.wrs" for name in
      "buffalo guardian hyena lion olderFemale olderMale rhino warthog youngFemale youngMale".split()),
}


def digest(file):
    with file.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def inventory(stage):
    assets = {}
    seen = set()
    for file in stage.rglob("*"):
        rel = file.relative_to(stage).as_posix()
        if file.is_symlink() or file.is_junction():
            raise ValueError(f"Unexpected link {rel}")
        if file.is_dir():
            continue
        if not file.is_file() or file.stat().st_size == 0:
            raise ValueError(f"Missing file or empty input {rel}")
        seen.add(rel)
        if rel in FILES:
            assets[rel] = file
    difference = seen ^ (FILES | {"validation-stage.json"})
    if difference:
        raise ValueError(f"Unexpected or missing Windows files {sorted(difference)}")
    receipt = json.loads((stage / "validation-stage.json").read_text(encoding="utf-8"))
    if receipt["authority"] != "NativeSession" or receipt["exeSha256"] != digest(assets[APP]):
        raise ValueError("NativeSession receipt does not match executable")
    exe = assets[APP].read_bytes()
    if b"Wild Native\0" not in exe or b"Validation stage or private profile is invalid" in exe:
        raise ValueError("Expected a WILD_WINDOWS_BETA build with persistent SDL preferences")
    for name, file in assets.items():
        if name.endswith(".wrs"):
            with file.open("rb") as source:
                header = source.read(24)
            if header[:4] != b"WRS1" or int.from_bytes(header[16:24], "little") != file.stat().st_size:
                raise ValueError(f"Invalid WRS header {name}")
    return assets


def write_package(stage, license_file, dest):
    files = inventory(stage)
    if not license_file.is_file() or not license_file.stat().st_size:
        raise ValueError("Missing SDL license")
    files["licenses/SDL3.txt"] = license_file
    dest.mkdir(parents=True, exist_ok=False)
    filename = dest / ARCHIVE
    with ZipFile(filename, "x") as archive:
        for name, file in sorted(files.items()):
            # Explicit ZIP epoch, ordering and attributes, irrespective of Windows file times.
            info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | 0o644) << 16
            info.compress_type = ZIP_DEFLATED
            info.file_size = file.stat().st_size
            with file.open("rb") as source, archive.open(info, "w") as target:
                shutil.copyfileobj(source, target, 1024 * 1024)
    with ZipFile(filename) as archive:
        if archive.namelist() != sorted(files):
            raise ValueError("Windows ZIP inventory mismatch")
        for name, file in files.items():
            with archive.open(name) as member:
                if hashlib.file_digest(member, "sha256").hexdigest() != digest(file):
                    raise ValueError(f"ZIP roundtrip failed for {name}")
    sha = digest(filename)
    (dest / f"{ARCHIVE}.sha256").write_bytes(f"{sha}  {ARCHIVE}\n".encode("ascii"))
    print(f"{ARCHIVE} | {len(files)} files | {filename.stat().st_size} bytes | sha256 {sha}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", type=Path)
    parser.add_argument("sdl_license", type=Path)
    parser.add_argument("dest", type=Path)
    args = parser.parse_args()
    write_package(args.stage, args.sdl_license, args.dest)
