#!/usr/bin/env python3
"""Build a complete Foundry module (not a patch); do not read worlds or local secrets."""
import argparse
import hashlib
import json
import os
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED_ASSETS = ["arena.webp", "boss.webp", "zombie.webp", "warning.webp", "rubble.webp",
                   *[f"chain-{i}.webp" for i in range(4)], "panel.css", "undead/vow-attack.webp", "undead/vow-attack-holy.webp", "undead/vow-guard.webp", "undead/pyrophobia.webp"]

def required_audio_files():
    """Verify every published audio track against the approved catalog."""
    catalog_path = ROOT / "audio/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    categories = {entry["id"] for entry in catalog["categories"]}
    if catalog["schemaVersion"] != 1 or len(categories) != len(catalog["categories"]):
        raise ValueError("Invalid music catalog")
    required = ["audio/catalog.json"]
    ids = set()
    for track in catalog["tracks"]:
        path = track["path"]
        if (track["id"] in ids or track["category"] not in categories
                or not re.fullmatch(r"audio/[a-z0-9-]+/[a-z0-9-]+\.mp3", path)
                or not path.startswith(f"audio/{track['category']}/") or path in required):
            raise ValueError(f"Invalid track entry: {track['id']}")
        ids.add(track["id"])
        file = ROOT / path
        if not file.is_file() or file.is_symlink():
            raise FileNotFoundError(f"Missing audio track: {path}")
        if hashlib.sha256(file.read_bytes()).hexdigest() != track["sha256"]:
            raise ValueError(f"Audio checksum mismatch: {path}")
        required.append(path)
    # Reject uncatalogued audio; draft and source recordings stay private.
    audio_paths = {p.relative_to(ROOT).as_posix() for p in (ROOT / "audio").rglob("*")
                   if p.is_file() and p.suffix.lower() not in {".json", ".md"}}
    if audio_paths != set(required[1:]):
        raise ValueError("Unregistered files in audio library: " + str(sorted(audio_paths - set(required[1:]))))
    return required


def build(out: Path, repo: str, tag: str | None = None):
    if not re.fullmatch(r"[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+", repo):
        raise ValueError("Invalid GitHub repository: " + repo)
    manifest = json.loads((ROOT / "module.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    if not isinstance(version, str) or not re.fullmatch(r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)", version):
        raise ValueError("Release version must be X.Y.Z")
    expected = "v" + version
    if tag is not None and tag != expected:
        raise ValueError(f"Git tag {tag} differs from module.json ({expected})")
    if manifest["id"] != "flesh-massacre":
        raise ValueError("Changing the module ID would break existing worlds.")
    base = f"https://github.com/{repo}"
    manifest.update(url=base, manifest=f"{base}/releases/latest/download/module.json",
                    download=f"{base}/releases/download/{expected}/flesh-massacre.zip")
    required = [*manifest["esmodules"], *manifest["styles"], *[f"assets/{x}" for x in REQUIRED_ASSETS], *required_audio_files()]
    for path in required:
        if not (ROOT / path).is_file():
            raise FileNotFoundError(f"Missing runtime asset: {path}")
    out.mkdir(parents=True, exist_ok=True)
    data = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    (out / "module.json").write_bytes(data)
    paths = []
    # Explicit allowlist. No source control metadata, local configs, credentials, or world DB.
    for directory in ("assets", "scripts", "bosses", "tests", "audio"):
        for p in (ROOT / directory).rglob("*"):
            if p.is_symlink():
                raise ValueError(f"Symlink not permitted: {p}")
            if p.is_file() and not any(part.startswith(".") or part == "__pycache__" for part in p.relative_to(ROOT).parts) and p.suffix != ".pyc" and p.name != "Thumbs.db":
                paths.append(p)
    for name in ("README.md", "README_RU.md", "CHAT_PRIVACY_RU.md"):
        paths.append(ROOT / name)
    archive_path = out / "flesh-massacre.zip"
    with zipfile.ZipFile(archive_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("module.json", data)
        for p in sorted(paths):
            z.write(p, p.relative_to(ROOT).as_posix())
    with zipfile.ZipFile(archive_path) as z:
        if z.testzip() is not None or z.read("module.json") != data:
            raise RuntimeError("Archive verification failed.")
        for path in required:
            if path not in z.namelist():
                raise RuntimeError(f"Missing runtime file inside ZIP: {path}")
            if path.startswith("audio/") and z.read(path) != (ROOT / path).read_bytes():
                raise RuntimeError(f"Audio file verification failed inside ZIP: {path}")
    print(f"Built {expected}: {archive_path} ({archive_path.stat().st_size} bytes)")
    return version

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", "JackRayder/roguelike-campaign"))
    parser.add_argument("--tag", default=None, help="Require version to match the given Git tag")
    args = parser.parse_args()
    build(args.out, args.repo, args.tag)
