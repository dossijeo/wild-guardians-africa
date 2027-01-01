"""Exercise a QA-only build in a temporary directory and a random HKCU key."""
import argparse
import os
import time
import subprocess
import tempfile
import uuid
import winreg
from pathlib import Path
from windows_installer import APP, ICON, INVENTORY, VERSION, build, check_icon, digest


def check(value, error):
    if not value:
        raise AssertionError(error)


def run(file):
    return subprocess.run([file, "/S"], creationflags=subprocess.CREATE_NO_WINDOW,
                          timeout=200, check=True)


def test(source=None, icon=ICON, nsis_zip=None, exe=None):
    token = uuid.uuid4().hex
    reg = "Software\\WGA-QA-" + token
    flags = winreg.KEY_READ | winreg.KEY_WOW64_64KEY

    def registry():
        try:
            return winreg.OpenKey(winreg.HKEY_CURRENT_USER, reg, 0, flags)
        except FileNotFoundError:
            return None

    with tempfile.TemporaryDirectory(prefix="wga-qa-", dir=source.resolve().parent if source else None) as home:
        # The Windows runner may give us the 8.3 spelling of TEMP.
        # Compare with the same canonical directory passed to makensis.
        qa = Path(home).resolve(strict=True)
        if source is None and exe is None:
            raise ValueError("Provide --source or --exe")
        if source is None:
            source = qa / "input"
            for name in INVENTORY:
                file = source / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(name.encode())
            (source / APP).write_bytes(exe.read_bytes())
        check(registry() is None, "test registration exists")
        try:
            app = qa / "Game"
            menu, desk = [qa / d / "Wild Guardians Africa.lnk" for d in ("StartMenu", "Desktop")]
            menu.parent.mkdir()
            desk.parent.mkdir()
            setup = build(source, qa, icon, nsis_zip, test_dir=qa, test_id=token)
            run(setup)
            check_icon(app / "Uninstall.exe", icon)
            check(menu.is_file() and not desk.exists(), "shortcut defaults")
            check((app / "Start.bin").read_bytes() == menu.read_bytes(), "ownership marker")
            with registry() as key:
                for name, value in {"DisplayName":"Wild Guardians Africa", "DisplayVersion":VERSION,
                                    "InstallLocation":str(app), "UninstallString":f'"{app / "Uninstall.exe"}"'}.items():
                    check(winreg.QueryValueEx(key, name)[0] == value, name)
            extra = app / "world/other.keep"
            save = app / "saves" / "cancelled-raid.json"
            save.parent.mkdir()
            for f in (save, extra):
                f.write_text("untouched", encoding="ascii")
            (qa / "desktop.flag").touch()
            (app / "licenses/SDL3.txt").write_text("repair me", encoding="ascii")
            run(setup)
            check(desk.is_file(), "missing optional desktop link")
            check((app / "licenses/SDL3.txt").read_text(encoding="utf-8") != "repair me", "repair failed")
            check(save.exists() and extra.exists(), "lost files on upgrade")
            (qa / "desktop.flag").unlink()
            run(setup)
            check(desk.exists() and menu.exists(), "shortcut preference lost")
            if source.is_file():
                from zipfile import ZipFile
                import hashlib
                with ZipFile(source) as z:
                    for name in sorted(INVENTORY):
                        with z.open(name) as stream:
                            check(hashlib.file_digest(stream, "sha256").hexdigest() == digest(app / name), name)
            else:
                for name in sorted(INVENTORY):
                    check(digest(source / name) == digest(app / name), name)
            # Verify ShellLink metadata using the same API as Windows Explorer.
            command = """
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
foreach ($file in @($env:WGA_QA_START, $env:WGA_QA_DESK)) {
    $link = $shell.CreateShortcut($file)
    if ($link.TargetPath -ne $env:WGA_QA_APP -or $link.WorkingDirectory -ne (Split-Path $env:WGA_QA_APP) -or
        $link.IconLocation.Replace(', ', ',') -ne ($env:WGA_QA_APP + ',0')) { throw 'Incorrect shortcut metadata' }
}
"""
            subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command],
                           check=True, timeout=60, env={**os.environ, "WGA_QA_APP": str(app / APP),
                           "WGA_QA_START": str(menu), "WGA_QA_DESK": str(desk)})
            print("Verified installed payload, registration and both shortcuts")

            # The standard NSIS uninstaller relaunches from a temporary copy.
            run(app / "Uninstall.exe")
            for _ in range(600):
                if not (app / "Uninstall.exe").exists() and registry() is None:
                    break
                time.sleep(0.1)
            check(not (app / "Uninstall.exe").exists(), "uninstaller retained")
            check(registry() is None and not menu.exists() and not desk.exists(), "residual registration")
            for name in INVENTORY:
                check(not (app / name).exists(), "left installed file " + name)
            for f in (save, extra):
                check(f.read_text(encoding="ascii") == "untouched", "lost unrelated file")
            print("PASS install, reinstall, repair, uninstall, save preservation and random key cleanup")
        finally:
            key = registry()
            if key is not None:
                key.Close()
                winreg.DeleteKeyEx(winreg.HKEY_CURRENT_USER, reg, winreg.KEY_WOW64_64KEY)
            check(registry() is None, "QA cleanup failed")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--exe", type=Path)
    p.add_argument("--source", type=Path)
    p.add_argument("--icon", type=Path, default=ICON)
    p.add_argument("--nsis-zip", type=Path)
    test(**vars(p.parse_args()))
