// Loads the three data files and joins them into one model the page, the print
// set list and the CSV all read from.
export async function loadModel() {
  const stamp = Date.now(); // unique address per load, so no cache along the way can answer with an older copy
  const get = (p) => fetch(`${p}?t=${stamp}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [site, playlists, notes] = await Promise.all([
    get("data/site.json"),
    get("data/playlists.json"),
    get("data/notes.json"),
  ]);
  const pls = (playlists && playlists.playlists) || {};
  const extras = (notes && notes.tracks) || {};
  const previews = (playlists && playlists.previews) || {};
  const previewById = {};
  for (const p of Object.values(pls)) for (const t of p.tracks || []) if (t.preview) previewById[t.id] = t.preview;
  Object.assign(previewById, previews);

  const songId = (url) => {
    const m = /[?&]i=(\d+)|\/song\/[^/]+\/(\d+)/.exec(url || "");
    return m ? m[1] || m[2] : null;
  };

  const playlistTracks = (key) =>
    ((pls[key] && pls[key].tracks) || []).map((t, i) => ({
      ...t,
      pos: i + 1,
      from: (pls[key] && pls[key].from) || "mark", // who picked it; notes.json can override
      ...(extras[t.id] || {}),
    }));

  for (const s of site.sections) {
    if (s.playlist) {
      const p = pls[s.playlist] || {};
      s.playlistUrl = p.url || null;
      s.spotifyUrl = p.spotify || null; // ready for Mark's matching Spotify playlists
      s.soundcloudUrl = p.soundcloud || null; // ready for Robert's SoundCloud links
      s.playlistError = p.error || null;
      s.tracks = playlistTracks(s.playlist);
    }
    // Extra lists inside a section (e.g. Robert's Mandopop picks in the dinner reception).
    s.extras = (s.extraPlaylists || []).map((x) => {
      const p = pls[x.key] || {};
      return { ...x, from: p.from || "mark", playlistUrl: p.url || null, spotifyUrl: p.spotify || null, soundcloudUrl: p.soundcloud || null, playlistError: p.error || null, tracks: playlistTracks(x.key) };
    });
    if (s.ideasPlaylist) {
      s.ideasUrl = (pls[s.ideasPlaylist] || {}).url || null;
      s.ideasSpotify = (pls[s.ideasPlaylist] || {}).spotify || null;
    }
    for (const m of s.moments || []) {
      for (const t of m.tracks) {
        if (!t.apple && t.appleFromPlaylist) {
          // Resolve a fixed-moment track from Mark's playlist by exact title.
          const hit = playlistTracks(t.appleFromPlaylist.playlist).find(
            (x) => (x.title || "").toLowerCase() === t.appleFromPlaylist.title.toLowerCase()
          );
          if (hit && hit.url) {
            t.apple = hit.url;
            t.resolvedArtist = hit.artist;
          }
        }
        t.id = songId(t.apple);
        t.from = t.from || "mark";
        t.preview = t.preview || previewById[t.id] || null;
        Object.assign(t, extras[t.id] || {});
      }
    }
  }
  // Must-plays per board: from its own list and its extra lists. A track can be
  // moved to another board with notes.json "in" (e.g. Fairy Tale: in "up").
  const seen = new Set();
  const boards = site.sections.filter((s) => s.kind === "board");
  for (const s of boards) s.must = [];
  for (const s of boards)
    for (const t of [...(s.tracks || []), ...(s.extras || []).flatMap((x) => x.tracks)]) {
      if (!(t.stars >= 2) || seen.has(t.id)) continue;
      seen.add(t.id);
      (boards.find((b) => b.id === t.in) || s).must.push(t);
    }
  site.people = site.people || { mark: { name: "Mark", mark: "M" }, robert: { name: "Robert", mark: "R" } };
  return { site, syncedAt: playlists && playlists.syncedAt };
}

// Apple's official embed: same path on embed.music.apple.com.
export function embedUrl(url) {
  if (!url) return null;
  const sp = /^https:\/\/open\.spotify\.com\/track\/([A-Za-z0-9]+)/.exec(url);
  if (sp) return `https://open.spotify.com/embed/track/${sp[1]}?utm_source=generator&theme=0`;
  try {
    const u = new URL(url);
    if (u.hostname !== "music.apple.com") return null;
    u.hostname = "embed.music.apple.com";
    return u.toString();
  } catch {
    return null;
  }
}

export function mmss(ms) {
  if (!ms) return "";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function stars(n) {
  return n >= 2 ? "★★" : n === 1 ? "★" : "";
}

// The version or mix, only when the track title itself names one: "(Strings Alone Mix)".
export function versionOf(title) {
  const m = /[([]([^)\]]*\b(?:mix|remix|edit|version|dub|rework|instrumental|remaster(?:ed)?|live|acoustic|cover)\b[^)\]]*)[)\]]/i.exec(title || "");
  return m ? m[1].trim() : "";
}

// A crate-prep / shopping list. Artist and Title first so it sorts and searches
// cleanly in a spreadsheet or a store. BPM and Key stay blank unless verified
// (notes.json bpm/key); never guessed.
const who = (t) => (t.from === "robert" ? "Robert" : t.from === "mark" ? "Mark" : "");
const scOnly = (t) => (t.soundcloud && !t.apple && !t.url ? "" : "");

export function toCsv(model) {
  const rows = [["Artist", "Title", "Version / mix", "Album", "Length", "BPM", "Key", "Section", "When", "Role", "#", "Picked by", "Stars", "Cue", "Note", "Apple Music", "Spotify", "SoundCloud"]];
  const star = (n) => (n >= 2 ? "Must-play" : n === 1 ? "Favourite" : "");
  for (const s of model.site.sections) {
    for (const m of s.moments || []) {
      for (const t of m.tracks) {
        rows.push([t.artist, t.title, versionOf(t.title), t.album || "", "", t.bpm || "", t.key || "", `${s.no} ${s.en}`, s.when, `Fixed: ${m.no} ${m.en}`, t.tag, who(t), star(t.stars), t.cue || "", [t.status, t.note, scOnly(t)].filter(Boolean).join(" "), t.apple || "", t.spotify || "", t.soundcloud || ""]);
      }
    }
    for (const t of s.references || []) {
      rows.push([t.artist, t.title, "", "", "", "", "", `${s.no} ${s.en}`, s.when, "Reference set", "", who(t), "", t.cue || "", t.note || "", "", "", t.soundcloud || ""]);
    }
    for (const t of [...(s.tracks || []), ...(s.extras || []).flatMap((x) => x.tracks.map((t) => ({ ...t, list: x.en })))]) {
      rows.push([t.artist, t.title, versionOf(t.title), t.album || "", mmss(t.durationMs), t.bpm || "", t.key || "", `${s.no} ${s.en}`, s.when, t.list ? `Inspiration · ${t.list}` : s.csvRole ? s.csvRole : s.kind === "board" ? "Inspiration" : "Fixed list: DJ sequences, remix OK", "", who(t), star(t.stars), t.cue || "", [t.note, scOnly(t)].filter(Boolean).join(" "), t.url || "", t.spotify || "", t.soundcloud || ""]);
    }
  }
  const esc = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}
