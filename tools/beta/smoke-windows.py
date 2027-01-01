"""Exercise an extracted beta on a Windows machine with D3D12, never a user profile."""
import argparse
import os
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile

from windows_zip import APP, FILES, digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--sha256", help="Expected SHA-256, otherwise read <archive>.sha256")
    parser.add_argument("--native-build", type=Path,
                        help="Also test two harvest reloads using this version's wild-native-session-test.exe")
    args = parser.parse_args()
    expected = args.sha256 or Path(str(args.archive) + ".sha256").read_text(encoding="ascii").split()[0]
    if digest(args.archive) != expected.lower():
        raise ValueError("ZIP digest mismatch")
    with tempfile.TemporaryDirectory(prefix="wg-beta-") as directory:
        root = Path(directory)
        game = root / "game"
        profile = root / "profile"
        profile.mkdir()
        with ZipFile(args.archive) as archive:
            if sorted(archive.namelist()) != sorted(FILES | {"licenses/SDL3.txt"}):
                raise ValueError("Unexpected Windows ZIP inventory")
            archive.extractall(game)
        system = Path(os.environ["SystemRoot"])
        env = {k: v for k, v in os.environ.items() if not k.startswith(("WG_", "WILD_", "SDL_"))}
        env.update(WG_NATIVE_PROFILE=str(profile), SDL_AUDIO_DRIVER="dummy",
                   PATH=os.pathsep.join(map(str, (system / "System32", system))))
        def run(*command):
            print("Testing", command[1], flush=True)
            subprocess.run(command, cwd=game, check=True, timeout=210, env=env,
                           creationflags=subprocess.CREATE_NO_WINDOW)

        for flag in ("--smoke", "--smoke-input", "--smoke-garden", "--smoke-opening-skip"):
            run(game / APP, flag)
        if args.native_build:
            saves = root / "harvest"
            host = args.native_build.resolve() / "wild-native-session-test.exe"
            run(host, "--farm-saves", saves)
            for phase in ("before", "after"):
                run(game / APP, "--smoke-harvest-" + phase, saves / f"{phase}-pick.json")
        print("D3D12 checks passed", expected.lower())


if __name__ == "__main__":
    main()
