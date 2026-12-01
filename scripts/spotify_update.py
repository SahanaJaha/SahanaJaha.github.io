#!/usr/bin/env python3
"""Hourly Spotify sync for "Now Spinning" (home) and the Listening Room page.

Run by .github/workflows/spotify.yml. Reads three secrets from the environment:
  SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN
Optional: SPOTIFY_TZ (default Asia/Kolkata) decides what "today" means.

Spotify only returns the last 50 plays, so each run merges them into
data/spotify-history.json (track id + timestamp, last 30 days) and writes the
public summary the site reads to data/spotify.json. Standard library only.
"""

import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
HIST = ROOT / "data" / "spotify-history.json"
OUT = ROOT / "data" / "spotify.json"
TZ_NAME = os.environ.get("SPOTIFY_TZ", "Asia/Kolkata")
TZ = ZoneInfo(TZ_NAME)
KEEP_DAYS = 30


def access_token():
    cid = os.environ["SPOTIFY_CLIENT_ID"]
    secret = os.environ["SPOTIFY_CLIENT_SECRET"]
    refresh = os.environ["SPOTIFY_REFRESH_TOKEN"]
    body = urllib.parse.urlencode({"grant_type": "refresh_token", "refresh_token": refresh}).encode()
    auth = base64.b64encode(f"{cid}:{secret}".encode()).decode()
    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token",
        data=body,
        headers={"Authorization": f"Basic {auth}", "Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)["access_token"]


def api(path, token):
    req = urllib.request.Request("https://api.spotify.com/v1" + path, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def pick_image(imgs):
    imgs = imgs or []
    return (imgs[1] if len(imgs) > 1 else imgs[0])["url"] if imgs else None  # ≈300px


def slim(t):
    album = t.get("album", {})
    year = (album.get("release_date") or "")[:4]
    return {
        "id": t["id"],
        "name": t["name"],
        "artists": ", ".join(a["name"] for a in t.get("artists", [])),
        "album": album.get("name", ""),
        "image": pick_image(album.get("images")),
        "url": t.get("external_urls", {}).get("spotify"),
        "ms": t.get("duration_ms", 0),
        "year": int(year) if year.isdigit() else None,
    }


def artist(a):
    return {"name": a["name"], "image": pick_image(a.get("images")), "url": a.get("external_urls", {}).get("spotify")}


def tiny(t):  # for the spin-the-wheel list
    return {"id": t["id"], "name": t["name"], "artists": t["artists"]}


def load(path, default):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def parse(ts):
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def main():
    token = access_token()

    # 1. merge the latest 50 plays into the rolling 30-day history
    hist = load(HIST, {"plays": [], "tracks": {}})
    seen = {p["at"] for p in hist["plays"]}
    for item in api("/me/player/recently-played?limit=50", token).get("items", []):
        t = item.get("track") or {}
        if not t.get("id"):
            continue  # local files have no id
        hist["tracks"][t["id"]] = slim(t)
        if item["played_at"] not in seen:
            hist["plays"].append({"at": item["played_at"], "id": t["id"]})
            seen.add(item["played_at"])

    cutoff = datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)
    hist["plays"] = sorted((p for p in hist["plays"] if parse(p["at"]) >= cutoff), key=lambda p: p["at"])
    used = {p["id"] for p in hist["plays"]}
    hist["tracks"] = {k: v for k, v in hist["tracks"].items() if k in used}
    tracks = hist["tracks"]

    plays = [(parse(p["at"]).astimezone(TZ), p["id"]) for p in hist["plays"]]
    today = datetime.now(TZ).date()

    # 2. song of the day: most plays today; ties go to the latest play.
    #    If nothing has played yet today, use the most recent day with plays.
    day = today if any(d.date() == today for d, _ in plays) else (max(d for d, _ in plays).date() if plays else None)
    song, plays_that_day = None, 0
    if day:
        todays = [(d, i) for d, i in plays if d.date() == day]
        counts = Counter(i for _, i in todays)
        last = {i: d for d, i in todays}
        best = max(counts, key=lambda i: (counts[i], last[i]))
        song = {**tracks[best], "plays": counts[best], "day": day.isoformat(), "isToday": day == today}
        plays_that_day = len(todays)

    last_played = None
    if plays:
        d, i = plays[-1]
        last_played = {**tracks[i], "at": d.astimezone(timezone.utc).isoformat(timespec="seconds")}

    # repeat offender: most plays in the whole 30-day history
    repeat = None
    if plays:
        c = Counter(i for _, i in plays)
        rid, n = c.most_common(1)[0]
        repeat = {**tracks[rid], "plays": n}

    hours = [0] * 24
    for d, _ in plays:
        hours[d.hour] += 1
    minutes = round(sum(tracks[i].get("ms", 0) for _, i in plays) / 60000)
    listening_days = len({d.date() for d, _ in plays})

    # 3. top lists
    month50 = [slim(t) for t in api("/me/top/tracks?time_range=short_term&limit=50", token).get("items", []) if t.get("id")]
    ever50 = [slim(t) for t in api("/me/top/tracks?time_range=long_term&limit=50", token).get("items", []) if t.get("id")]
    artists = [artist(a) for a in api("/me/top/artists?time_range=short_term&limit=5", token).get("items", [])]

    years = [t["year"] for t in month50 if t.get("year")]
    decades = Counter(f"{y // 10 * 10}s" for y in years)

    summary = {
        "configured": True,
        "timezone": TZ_NAME,
        "songOfTheDay": song,
        "playsThatDay": plays_that_day,
        "lastPlayed": last_played,
        "topMonth": month50[:10],
        "topAllTime": ever50[:10],
        "topArtists": artists,
        "wheel": [tiny(t) for t in ever50],
        "repeat": repeat,
        "hours": hours,
        "minutes": minutes,
        "listeningDays": listening_days,
        "historyDays": KEEP_DAYS,
        "historySince": plays[0][0].date().isoformat() if plays else None,
        "avgYear": round(sum(years) / len(years)) if years else None,
        "decades": dict(sorted(decades.items())),
    }

    # 4. write files; only bump "updated" when something actually changed (fewer commits)
    HIST.parent.mkdir(exist_ok=True)
    HIST.write_text(json.dumps(hist, separators=(",", ":")) + "\n")
    old = load(OUT, {})
    old.pop("updated", None)
    if old != summary:
        summary["updated"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        OUT.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
        print("spotify.json updated:", song["name"] if song else "no plays yet")
    else:
        print("no change")


if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as e:
        print(f"Spotify API error {e.code}: {e.read().decode(errors='replace')[:300]}", file=sys.stderr)
        sys.exit(1)
