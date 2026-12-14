#!/usr/bin/env python3
"""Pull the track lists of the public Apple Music (and Spotify-only) playlists into data/playlists.json.

No API keys: it reads the public playlist page (the same HTML a browser gets) and
pulls the track data Apple embeds in it. Run by .github/workflows/sync.yml.

Only facts found on the page are written. If a playlist can't be read, its previous
tracks are kept and the error is recorded, so the site never goes blank.
"""
import html
import json
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "data" / "playlists.sources.json"
OUT = ROOT / "data" / "playlists.json"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

SONG_ID_RE = re.compile(r"(?:[?&]i=(\d+))|(?:/song/[^/]+/(\d+))")


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def json_scripts(page):
    """Yield every JSON blob in <script> tags (serialized server data and JSON-LD)."""
    for m in re.finditer(r"<script[^>]*>(.*?)</script>", page, re.S):
        body = m.group(1).strip()
        if not body or body[0] not in "[{":
            continue
        try:
            yield json.loads(html.unescape(body) if body.startswith("{&") else body)
        except ValueError:
            continue


def walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk(v)


PREVIEW_RE = re.compile(r"^https://audio-ssl\.itunes\.apple\.com/\S+\.m4a$")


def find_preview(node):
    """Apple's public 30-second preview clip, if the page includes one for this track."""
    for d in walk(node):
        for v in d.values():
            if isinstance(v, str) and PREVIEW_RE.match(v):
                return v
    return None


def song_id(url):
    m = SONG_ID_RE.search(url or "")
    return (m.group(1) or m.group(2)) if m else None


def iso_to_ms(s):
    m = re.fullmatch(r"P(?:T)?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", s or "")
    if not m:
        return None
    h, mi, se = (int(x or 0) for x in m.groups())
    return ((h * 60 + mi) * 60 + se) * 1000


def from_server_data(blobs):
    """Apple's serialized-server-data: track lockups with title, artistName, duration, contentDescriptor."""
    tracks, seen = [], set()
    for blob in blobs:
        for d in walk(blob):
            cd = d.get("contentDescriptor")
            if not isinstance(cd, dict) or "title" not in d:
                continue
            url = cd.get("url") or ""
            sid = song_id(url) or (cd.get("identifiers") or {}).get("storeAdamID")
            if cd.get("kind") not in (None, "song") or not sid or sid in seen:
                continue
            if "/song/" not in url and "?i=" not in url and cd.get("kind") != "song":
                continue
            seen.add(sid)
            album = None
            for link in d.get("tertiaryLinks") or []:
                if isinstance(link, dict) and link.get("title"):
                    album = link["title"]
                    break
            tracks.append({
                "id": str(sid),
                "title": d.get("title"),
                "artist": d.get("artistName") or d.get("subtitle"),
                "album": album,
                "durationMs": d.get("duration"),
                "url": url or None,
                "preview": find_preview(d),
            })
    return tracks


def from_json_ld(blobs):
    """schema.org MusicPlaylist fallback."""
    tracks = []
    for blob in blobs:
        for d in walk(blob):
            if d.get("@type") != "MusicPlaylist":
                continue
            for t in d.get("track") or []:
                if not isinstance(t, dict):
                    continue
                sid = song_id(t.get("url"))
                if not sid:
                    continue
                by = t.get("byArtist")
                if isinstance(by, list):
                    by = ", ".join(a.get("name", "") for a in by if isinstance(a, dict))
                elif isinstance(by, dict):
                    by = by.get("name")
                album = t.get("inAlbum")
                tracks.append({
                    "id": sid,
                    "title": t.get("name"),
                    "artist": by,
                    "album": album.get("name") if isinstance(album, dict) else None,
                    "durationMs": iso_to_ms(t.get("duration")),
                    "url": t.get("url"),
                    "preview": find_preview(t),
                })
    return tracks


def read_playlist(url):
    page = fetch(url)
    blobs = list(json_scripts(page))
    a, b = from_server_data(blobs), from_json_ld(blobs)
    tracks = a if len(a) >= len(b) else b
    # Fill gaps in the richer list from the other one, by song id.
    other = {t["id"]: t for t in (b if tracks is a else a)}
    for t in tracks:
        o = other.get(t["id"], {})
        for k, v in o.items():
            if t.get(k) in (None, "") and v:
                t[k] = v
    m = re.search(r'<meta[^>]+property="og:title"[^>]+content="([^"]*)"', page)
    return (html.unescape(m.group(1)) if m else None), tracks


SPOTIFY_PL_RE = re.compile(r"open\.spotify\.com/(?:[a-z-]+/)?playlist/([A-Za-z0-9]+)")


def read_spotify_playlist(url):
    """Spotify's public embed page (no API key) carries the playlist's track list
    in its __NEXT_DATA__ JSON: title, artists, duration and a 30-second preview."""
    m = SPOTIFY_PL_RE.search(url or "")
    if not m:
        raise ValueError("not a Spotify playlist link")
    page = fetch(f"https://open.spotify.com/embed/playlist/{m.group(1)}")
    nd = re.search(r'<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
    if not nd:
        raise ValueError("Spotify embed page had no track data")
    data = json.loads(nd.group(1))
    name, tracks, seen = None, [], set()
    for d in walk(data):
        if name is None and d.get("type") == "playlist" and isinstance(d.get("name") or d.get("title"), str):
            name = d.get("name") or d.get("title")
        uri = d.get("uri")
        if not (isinstance(uri, str) and uri.startswith("spotify:track:") and d.get("title")):
            continue
        tid = uri.rsplit(":", 1)[1]
        if tid in seen:
            continue
        seen.add(tid)
        artist = d.get("subtitle")
        if not artist and isinstance(d.get("artists"), list):
            artist = ", ".join(a.get("name", "") for a in d["artists"] if isinstance(a, dict))
        if isinstance(artist, str):
            artist = re.sub(r"\s*,\s*", ", ", artist.replace("\xa0", " ")).strip()
        prev = d.get("audioPreview") or {}
        tracks.append({
            "id": "sp:" + tid,
            "title": d.get("title"),
            "artist": artist,
            "album": None,
            "durationMs": d.get("duration"),
            "url": None,
            "spotify": f"https://open.spotify.com/track/{tid}",
            "preview": prev.get("url") if isinstance(prev, dict) else None,
        })
    return name, tracks


def fixed_moment_ids():
    """Song ids of the fixed-moment tracks in data/site.json (not all are on a playlist)."""
    site = json.loads((ROOT / "data" / "site.json").read_text())
    ids = set()
    for s in site.get("sections", []):
        for m in s.get("moments", []):
            for t in m.get("tracks", []):
                sid = song_id(t.get("apple"))
                if sid:
                    ids.add(sid)
    return ids


def add_previews(playlists, extra_ids=()):
    """Fill missing preview clips from Apple's public iTunes Lookup API (no key).
    Returns previews for extra_ids (fixed moments) as {id: url}."""
    ids = sorted({t["id"] for p in playlists.values() for t in p["tracks"] if not t.get("preview") and t["id"].isdigit()} | set(extra_ids))
    found = {}
    for i in range(0, len(ids), 150):
        url = "https://itunes.apple.com/lookup?country=us&entity=song&id=" + ",".join(ids[i:i + 150])
        try:
            data = json.loads(fetch(url))
        except Exception as e:
            print("preview lookup failed:", e)
            continue
        for r in data.get("results", []):
            if r.get("previewUrl") and r.get("trackId"):
                found[str(r["trackId"])] = r["previewUrl"]
    for p in playlists.values():
        for t in p["tracks"]:
            if not t.get("preview") and t["id"] in found:
                t["preview"] = found[t["id"]]
    print(f"previews: {len(found)} of {len(ids)} looked up")
    return {i: found[i] for i in extra_ids if i in found}


def main():
    sources = json.loads(SOURCES.read_text())
    previous = json.loads(OUT.read_text()) if OUT.exists() else {"playlists": {}}
    out = {"syncedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "playlists": {}}
    failures = 0
    for key, src in sources.items():
        prev = previous.get("playlists", {}).get(key, {})
        entry = {"url": src.get("url"), "spotify": src.get("spotify"), "soundcloud": src.get("soundcloud"), "from": src.get("from"), "name": prev.get("name"), "tracks": prev.get("tracks", []), "error": None}
        try:
            # Apple Music playlists by default; a source with only a Spotify link is read from Spotify.
            name, tracks = read_playlist(src["url"]) if src.get("url") else read_spotify_playlist(src["spotify"])
            if not tracks:
                raise ValueError("no tracks found on the public page (is the playlist still public?)")
            entry.update(name=name, tracks=tracks, readAt=out["syncedAt"])
        except Exception as e:  # keep the last good copy
            failures += 1
            entry["error"] = str(e)[:300]
            entry["readAt"] = prev.get("readAt")
        out["playlists"][key] = entry
        print(f"{key}: {len(entry['tracks'])} tracks" + (f"  ERROR {entry['error']}" if entry["error"] else ""))
    out["previews"] = add_previews(out["playlists"], fixed_moment_ids())
    # Only bump the file when the track data changed, so the schedule doesn't spam commits.
    strip = lambda d: ({k: {kk: vv for kk, vv in v.items() if kk != "readAt"} for k, v in d.get("playlists", {}).items()}, d.get("previews"))
    if strip(out) != strip(previous):
        OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
        print("playlists.json updated")
    else:
        print("no changes")
    return 1 if failures == len(sources) else 0


if __name__ == "__main__":
    sys.exit(main())
