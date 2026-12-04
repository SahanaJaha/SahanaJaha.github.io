#!/usr/bin/env python3
"""Turn a "📖 Log a book" issue into an entry in data/books.json.

Reads the issue-form body from $ISSUE_BODY (sections like "### Title\n\nThe Bell Jar").
The same title + author logged again updates the existing entry (blank fields keep their
old values). Covers and page counts come from Open Library when they're missing.
Prints "summary=<one line>" for the workflow.
"""

import datetime
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

PATH = Path(__file__).resolve().parent.parent / "data" / "books.json"
STATUS = {"reading now": "reading", "finished it": "read", "want to read": "want", "remove from my library": "remove"}


def parse(body):
    fields, key = {}, None
    for line in body.replace("\r", "").split("\n"):
        m = re.match(r"^###\s+(.+?)\s*$", line)
        if m:
            key = re.sub(r"\s*\(.*?\)", "", m.group(1)).lower()
            key = {"favourite quote": "quote"}.get(key, key)
            fields[key] = []
        elif key:
            fields[key].append(line)
    out = {}
    for k, lines in fields.items():
        v = "\n".join(lines).strip()
        out[k] = "" if v in ("_No response_", "(no rating)", "None") else v
    return out


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def iso(s):
    s = s.strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d %b %Y", "%d %B %Y"):
        try:
            return datetime.datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            pass
    return s if re.fullmatch(r"\d{4}(-\d{2})?", s) else ""


def lookup(title, author):
    q = {"title": title, "limit": "1", "fields": "cover_i,number_of_pages_median,author_name"}
    if author:
        q["author"] = author
    url = "https://openlibrary.org/search.json?" + urllib.parse.urlencode(q)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "personal-library-site/1.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            docs = json.load(r).get("docs") or []
    except Exception as e:  # the lookup is a nicety; never fail the log over it
        print(f"open library lookup failed: {e}", file=sys.stderr)
        return {}
    if not docs:
        return {}
    d = docs[0]
    return {
        "cover": f"https://covers.openlibrary.org/b/id/{d['cover_i']}-L.jpg" if d.get("cover_i") else "",
        "pages": d.get("number_of_pages_median") or 0,
        "author": (d.get("author_name") or [""])[0],
    }


def main():
    f = parse(os.environ.get("ISSUE_BODY", ""))
    title = f.get("title", "").strip()
    if not title:
        sys.exit("no title in the issue")
    author = f.get("author", "").strip()
    status = STATUS.get(f.get("status", "").lower(), "")
    today = datetime.date.today().isoformat()

    data = json.loads(PATH.read_text()) if PATH.exists() else {"challenge": {}, "books": []}
    books = data.setdefault("books", [])
    match = next((b for b in books if norm(b["title"]) == norm(title) and (not author or norm(b.get("author", "")) == norm(author))), None)

    if status == "remove":
        if match:
            books.remove(match)
        summary = f"Removed “{title}”" if match else f"“{title}” wasn't in the library"
    else:
        b = match or {"title": title, "author": author}
        new = match is None
        if author:
            b["author"] = author
        if status:
            b["status"] = status
        stars = f.get("rating", "").count("★")
        if stars:
            b["rating"] = stars
        prog = re.search(r"\d+", f.get("progress", ""))
        if prog:
            b["progress"] = max(0, min(100, int(prog.group())))
        for k in ("started", "finished"):
            if f.get(k):
                d = iso(f[k])
                if d:
                    b[k] = d
        if b.get("status") == "reading":
            b.setdefault("started", today)
        if b.get("status") == "read":
            b.setdefault("finished", today)
            b.pop("progress", None)
        if f.get("tags"):
            b["tags"] = [t.strip().lower() for t in f["tags"].split(",") if t.strip()]
        if "favourite" in f:
            b["fav"] = "[x]" in f["favourite"].lower()
        if f.get("review"):
            b["review"] = f["review"]
        if f.get("quote"):
            b["quote"] = f["quote"]
        if not b.get("cover") or not b.get("pages") or not b.get("author"):
            info = lookup(b["title"], b.get("author", ""))
            for k in ("cover", "pages", "author"):
                if info.get(k) and not b.get(k):
                    b[k] = info[k]
        b.setdefault("status", "want")
        if new:
            books.append(b)
        verb = {"reading": "Now reading", "read": "Finished", "want": "Added to the wishlist:"}[b["status"]]
        summary = f"{verb} “{b['title']}”" + (f" by {b['author']}" if b.get("author") else "") + ("" if new else " (updated)")

    PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print("summary=" + summary.replace("\n", " "))


if __name__ == "__main__":
    main()
