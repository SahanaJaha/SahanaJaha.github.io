#!/usr/bin/env python3
"""Index course resources for the Courses page.

Drop files into  resources/<FOLDER>/  where FOLDER is the course code without spaces
(e.g. resources/MA503/, resources/IE708/, resources/TA-CS105/). This script lists every
file into data/resources.json, which the Courses page reads. It runs automatically on
GitHub whenever something under resources/ changes (.github/workflows/resources.yml),
and you can also run it yourself:  python3 scripts/build_resources.py

Naming files:
  - The title comes from the filename: "Functional_Analysis-study guide.pdf" -> "Functional Analysis study guide".
  - Prefix with a number to control order: "01 Notes.pdf", "02 Problem set.pdf" (the number is hidden).
  - Put "[type]" in the name to label it, e.g. "Week 3 [assignment].pdf". Otherwise the
    type is guessed: study guide / notes / assignment / slides / solutions / exam, else by extension.
Links instead of files: add a links.txt in the folder, one per line:   Title | https://...
"""

import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "resources"
OUT = ROOT / "data" / "resources.json"
SKIP = {"README.md", "links.txt", ".DS_Store", ".gitkeep"}

KINDS = [  # (label, words that suggest it)
    ("solutions", ["solution", "answers"]),
    ("workbook", ["workbook", "practice booklet", "question pages"]),
    ("study guide", ["study guide", "study_guide", "revision", "guide"]),
    ("notes", ["notes", "lecture", "summary"]),
    ("assignment", ["assignment", "homework", "hw", "problem set", "pset", "worksheet", "tutorial", "sheet"]),
    ("slides", ["slides", "presentation", "deck"]),
    ("exam", ["exam", "midsem", "endsem", "quiz", "paper"]),
    ("report", ["report", "project"]),
]
EXT = {".pdf": "pdf", ".tex": "tex", ".ipynb": "notebook", ".py": "code", ".zip": "zip", ".md": "text", ".txt": "text",
       ".png": "image", ".jpg": "image", ".jpeg": "image", ".pptx": "slides", ".docx": "doc", ".xlsx": "sheet", ".csv": "sheet"}


def added_date(path):
    """Date the file was first committed (falls back to its modification time)."""
    try:
        out = subprocess.run(["git", "log", "--diff-filter=A", "--follow", "--format=%cs", "--", str(path)],
                             cwd=ROOT, capture_output=True, text=True, timeout=20).stdout.split()
        if out:
            return out[-1]
    except Exception:
        pass
    from datetime import date
    return date.fromtimestamp(path.stat().st_mtime).isoformat()


def describe(name):
    stem, ext = os.path.splitext(name)
    order = 999
    m = re.match(r"^(\d+)[\s._-]+(.*)$", stem)
    if m:
        order, stem = int(m.group(1)), m.group(2)
    tag = None
    m = re.search(r"\[([^\]]+)\]", stem)
    if m:
        tag, stem = m.group(1).strip().lower(), (stem[:m.start()] + stem[m.end():])
    title = re.sub(r"[_\-]+", " ", stem)
    title = re.sub(r"\s+", " ", title).strip() or name
    low = title.lower()
    if not tag:
        tag = next((k for k, words in KINDS if any(re.search(r"\b" + re.escape(w) + r"s?\b", low) for w in words)), None)
    return title, tag, EXT.get(ext.lower(), "file"), order


def main():
    index = {}
    if RES.exists():
        for folder in sorted(p for p in RES.iterdir() if p.is_dir()):
            items = []
            for f in sorted(folder.rglob("*")):
                if not f.is_file() or f.name in SKIP or f.name.startswith("."):
                    continue
                title, tag, kind, order = describe(f.name)
                items.append({"title": title, "tag": tag, "kind": kind, "order": order,
                              "file": f.relative_to(ROOT).as_posix(), "size": f.stat().st_size, "added": added_date(f)})
            links = folder / "links.txt"
            if links.exists():
                for i, line in enumerate(links.read_text().splitlines()):
                    if "|" in line and not line.strip().startswith("#"):
                        title, url = (s.strip() for s in line.split("|", 1))
                        items.append({"title": title, "tag": describe(title)[1], "kind": "link", "order": 500 + i, "url": url})
            items.sort(key=lambda x: (x["order"], x["title"].lower()))
            for x in items:
                x.pop("order")
            if items:
                index[folder.name.upper()] = items
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n")
    print(f"indexed {sum(len(v) for v in index.values())} resources in {len(index)} courses")


if __name__ == "__main__":
    main()
