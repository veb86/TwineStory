"""Build one self-contained SugarCube game from a chapter and the shared engine."""
import base64
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from uuid import UUID

ROOT = Path(__file__).resolve().parent
WORLDS = ROOT / "worlds"
TWEEGO = os.environ.get("TWEEGO", "tweego")
MEDIA = {
    ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".webp": "image/webp", ".png": "image/png", ".mp3": "audio/mpeg",
    ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4",
}


def discover():
    chapters = {}
    ids = {}
    for config in sorted(WORLDS.glob("*/*/chapter_config.twee")):
        folder = config.parent
        world = folder.parent.name
        if world.startswith("_"):
            continue
        match = re.fullmatch(r"chapter_(\d+)", folder.name)
        if not match:
            continue
        data = config.read_text(encoding="utf-8-sig")
        raw = re.search(r'"ifid"\s*:\s*"([^"]+)"', data)
        if not raw:
            raise ValueError(f"{config}: нужен IFID")
        uid = str(UUID(raw[1])).upper()
        if uid in ids:
            raise ValueError(f"Повтор IFID: {config}, {ids[uid]}")
        ids[uid] = config
        name = f"{world}_ch{int(match[1])}"
        if name in chapters:
            raise ValueError(f"Повтор имени: {name}")
        chapters[name] = (folder, uid)
    return chapters


def game_sources(folder, assets, stage):
    config = folder / "games.json"
    if not config.exists():
        return []
    data = json.loads(config.read_text(encoding="utf-8-sig"))
    names = data.get("games") if isinstance(data, dict) else None
    if not isinstance(names, list) or not all(
        isinstance(name, str) and re.fullmatch(r"[a-z0-9_-]+", name) for name in names
    ):
        raise ValueError(f"{config}: нужен список games с именами игр")
    root = ROOT / "engine" / "games"
    sources = [root / "launch.js"] if names else []
    for name in dict.fromkeys(names):
        module = root / name
        for required in ("game.js", "style.css"):
            if not (module / required).is_file():
                raise ValueError(f"{config}: нет файла {module / required}")
        for index, path in enumerate(sorted(module.rglob("*"))):
            if not path.is_file():
                continue
            if path.suffix.lower() in MEDIA:
                add_asset(assets, path, f"{name}/{path.stem}")
            elif path.suffix.lower() in (".js", ".css", ".twee"):
                # Tweego uses the basename as the passage name, even across directories.
                target = stage / f"game-{name}-{index}{path.suffix}"
                target.write_bytes(path.read_bytes())
    return sources


def add_asset(assets, path, key):
    if key in assets:
        raise ValueError(f"Повтор имени ресурса: {path}")
    encoded = base64.b64encode(path.read_bytes()).decode()
    assets[key] = f"data:{MEDIA[path.suffix.lower()]};base64,{encoded}"


def compile_chapter(name, folder, uid):
    assets = {}
    scenes = {}
    title = None
    with TemporaryDirectory() as tmp:
        stage = Path(tmp)
        for path in sorted(folder.rglob("*")):
            ext = path.suffix.lower()
            if not path.is_file():
                continue
            if ext in MEDIA:
                add_asset(assets, path, path.stem)
            elif ext in (".twee", ".css", ".js"):
                source = path.read_text(encoding="utf-8-sig")
                if path.name == "chapter_config.twee":
                    # SugarCube creates its storage namespace from StoryTitle before JS runs.
                    header = re.search(r"(?m)^:: StoryTitle[ \t]*\n([^\n]+)", source)
                    if not header or not header[1].strip():
                        raise ValueError(f"{path}: нужен StoryTitle")
                    title = header[1].strip()
                    source = source[:header.start(1)] + uid + source[header.end(1):]
                if path.stem.startswith("loc_"):
                    passage = "Loc_" + path.stem[4:]
                    header, _, body = source.partition("\n")
                    match = re.fullmatch(r":: (Loc_\d+)\s*(\{.*\})?", header)
                    if not match or match[1] != passage or passage in scenes:
                        raise ValueError(f"Проверьте заголовок: {path}")
                    # Twee only preserves standard passage metadata in the HTML.
                    scenes[passage] = json.loads(match[2] or "{}")
                    source = f":: {passage}\n{body}"
                target = stage / path.relative_to(folder)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(source, encoding="utf-8")
        if "map" not in assets or not scenes:
            raise ValueError(f"{folder}: нужны карта и локации")
        for scene, meta in scenes.items():
            for key in ("audio_bgm", "audio_voice", "image"):
                if key in meta and meta[key] not in assets:
                    raise ValueError(f"{scene}: нет ресурса {meta[key]}")
        sources = [p for p in sorted((ROOT / "engine").iterdir()) if p.name != "games"]
        sources.extend(game_sources(folder, assets, stage))
        payload = json.dumps(dict(assets=assets, scenes=scenes, chapterTitle=title)).replace("<", r"\u003c")
        (stage / "resources.js").write_text(f"Object.assign(setup, {payload});\n", encoding="utf-8")
        out = ROOT / "dist" / (name + ".html")
        out.parent.mkdir(exist_ok=True)
        subprocess.run([TWEEGO, "-f", "sugarcube-2", "-o", str(out),
                        *map(str, sources), str(stage)], check=True)
        print(out)


def main():
    # Tweego 2.1.1 exits with code 1 even after listing formats successfully.
    formats = subprocess.run([TWEEGO, "--list-formats"], text=True,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT).stdout
    version = re.search(r"sugarcube-2\s+SugarCube \(2\.(\d+)", formats)
    if not version or int(version[1]) < 37:
        raise ValueError("Установите SugarCube 2.37+ в storyformats/sugarcube-2")
    chapters = discover()
    if not chapters:
        raise ValueError("Нет глав в worlds/")
    for index, name in enumerate(chapters, 1):
        print(index, name)
    while True:
        choice = sys.argv[1] if len(sys.argv) > 1 else input("Номер сборки: ").strip()
        if choice.isdecimal() and 1 <= int(choice) <= len(chapters):
            name = list(chapters)[int(choice) - 1]
            compile_chapter(name, *chapters[name])
            return
        if len(sys.argv) > 1:
            raise ValueError("Неверный номер сборки")
        print("Выберите номер из списка")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, EOFError) as error:
        sys.exit(str(error))
