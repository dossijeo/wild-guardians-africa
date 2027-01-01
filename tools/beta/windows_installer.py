"""Build the Windows x64 per-user setup using a pinned portable NSIS compiler."""
import argparse
import mmap
import os
import struct
import re
import stat
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile
from windows_zip import APP, FILES, digest

VERSION = "0.2.0"
SETUP = f"Wild-Guardians-Africa-{VERSION}-Windows-x64-Setup.exe"
INVENTORY = FILES | {"licenses/SDL3.txt"}
NSIS = "https://downloads.sourceforge.net/project/nsis/NSIS%203/3.13/nsis-3.13.zip"
NSIS_HASH = "ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8"
BASE = Path(__file__).resolve().parent
ICON = BASE.parents[1] / "native/wild-runtime/windows/guardians.ico"


def check_icon(executable, icon):
    data = icon.read_bytes()
    reserved, kind, count = struct.unpack_from("<HHH", data)
    if reserved or kind != 1 or not count:
        raise ValueError("Invalid game icon")
    with executable.open("rb") as file, mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as pe:
        for index in range(count):
            size, start = struct.unpack_from("<II", data, 14 + index * 16)
            if not size or start + size > len(data) or pe.find(data[start:start+size]) < 0:
                raise ValueError(f"{executable.name} missing game icon image {index}")


def compiler(work, archive):
    if archive is None:
        archive = work / "nsis-3.13.zip"
        subprocess.run(["curl.exe", "--fail", "--location", "--proto", "=https",
                        "--proto-redir", "=https", "--retry", "3", "--max-time", "180",
                        "--output", archive, NSIS], check=True)
    if digest(archive) != NSIS_HASH:
        raise ValueError("Unexpected NSIS 3.13 SHA-256")
    with ZipFile(archive) as z:
        z.extractall(work)
    return work / "nsis-3.13/makensis.exe"


def payload(source, work):
    if source.is_file():
        with ZipFile(source) as z:
            if sorted(z.namelist()) != sorted(INVENTORY):
                raise ValueError("Unexpected or duplicate ZIP entries")
            if sum(f.file_size for f in z.infolist()) > 1_800_000_000:
                raise ValueError("Package exceeds the NSIS payload budget")
            if any(stat.S_ISLNK(f.external_attr >> 16) for f in z.infolist()):
                raise ValueError("Links in ZIP")
            source = work / "payload"
            z.extractall(source)
    if not source.is_dir() or source.is_symlink() or source.is_junction():
        raise ValueError("Expected the Windows ZIP or its extracted directory")
    found = set()
    for file in source.rglob("*"):
        if file.is_symlink() or file.is_junction():
            raise ValueError("Links in payload")
        if file.is_dir():
            continue
        if not file.is_file() or file.stat().st_size == 0:
            raise ValueError("Empty payload entry")
        found.add(file.relative_to(source).as_posix())
    if found != INVENTORY:
        raise ValueError("Package is missing files or contains additional material")
    exe = (source / APP).read_bytes()
    pe = int.from_bytes(exe[60:64], "little")
    if (exe[:2] != b"MZ" or exe[pe:pe+6] != b"PE\0\0\x64\x86" or
            int.from_bytes(exe[pe+92:pe+94], "little") != 2 or
            b"Wild Native\0" not in exe or b"Validation stage or private profile is invalid" in exe):
        raise ValueError("Expected the persistent Windows x64 beta")
    return source


def inventory_script(folder, work):
    # Every installer and uninstaller path is fixed at build time.
    if not all(re.fullmatch(r"[a-zA-Z0-9._/-]+", n) and
               all(part not in ("", ".", "..") for part in n.split("/")) for n in INVENTORY):
        raise ValueError("Invalid installer paths")
    files = sorted(str(Path(n)) for n in INVENTORY)
    dirs = sorted({str(p) for f in files for p in Path(f).parents if str(p) != "."},
                  key=lambda p: (len(Path(p).parts), p))
    lines = ["!macro CheckFolders"]
    lines += [f'  !insertmacro RejectLink "$INSTDIR\\{d}"' for d in dirs]
    lines += ["!macroend", "!macro CheckFiles"]
    for f in files + ["Uninstall.exe"]:
        lines += [f'  !insertmacro RejectLink "$INSTDIR\\{f}"',
                  '  StrCmp $Registered 1 +3', f'  IfFileExists "$INSTDIR\\{f}" 0 +2', '  Goto collision']
    lines += ["!macroend", "!macro InstallFiles"]
    for f in files:
        dest = str(Path(f).parent)
        lines.append('  SetOutPath "$INSTDIR' + ('' if dest == '.' else '\\' + dest) + '"')
        lines.append('  File "${PAYLOAD}\\' + f + '"')
    lines += ["!macroend", "!macro RemoveFiles"]
    lines += [f'  Delete "$INSTDIR\\{f}"' for f in files]
    lines += [f'  RMDir "$INSTDIR\\{d}"' for d in reversed(dirs)]
    lines += ["!macroend"]
    (work / "inventory.nsh").write_text("\n".join(lines)+"\n", encoding="utf-8-sig")
    return (sum((folder / f).stat().st_size for f in files) + 1023) // 1024


def build(source, dest, icon=ICON, nsis_zip=None, *, test_dir=None, test_id=None):
    if os.name != "nt":
        raise RuntimeError("Run on Windows x64")
    dest = dest.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    target = dest / (SETUP if test_dir is None else "QA-only.exe")
    receipt = target.with_name(target.name + ".sha256")
    if target.exists() or receipt.exists():
        raise FileExistsError("Use an output directory without previous setup artifacts")
    with tempfile.TemporaryDirectory(prefix="wga-", dir=dest) as temp:
        work = Path(temp)
        tool = compiler(work, nsis_zip)
        game = payload(source.resolve(), work)
        check_icon(game / APP, icon)
        size = inventory_script(game, work)
        args = [tool, "/V2", "/WX", "/INPUTCHARSET", "UTF8", "/NOCD", f"/DPAYLOAD={game}",
                f"/DICON={icon.resolve(strict=True)}", f"/DDEST={target}", f"/DSIZE_KB={size}",
                f"/DVERSION={VERSION}", f"/DWORK={work}"]
        if test_dir is not None:
            if not re.fullmatch(r"[0-9a-f]{32}", test_id):
                raise ValueError("Invalid QA id")
            args += [f"/DQA_DIR={test_dir.resolve(strict=True)}", f"/DQA_ID={test_id}"]
        args.append(BASE / "windows-installer.nsi")
        subprocess.run(args, cwd=work, check=True)
    check_icon(target, icon)
    sha = digest(target)
    with receipt.open("x", encoding="ascii", newline="\n") as f:
        f.write(f"{sha}  {target.name}\n")
    print(f"{target.name} | {len(INVENTORY)} files | {target.stat().st_size} bytes | sha256 {sha}", flush=True)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("dest", type=Path)
    parser.add_argument("--icon", type=Path, default=ICON)
    parser.add_argument("--nsis-zip", type=Path)
    build(**vars(parser.parse_args()))
