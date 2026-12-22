import { loadModel, embedUrl, mmss, stars } from "./data.js";

const h = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// SoundCloud's official widget. Free uploads play in full; SoundCloud Go+ catalogue
// tracks play a 30-second preview only. No start-time URL parameter exists, so a
// start point (startMs) is applied with the Widget API's seekTo on first play.
function scEmbed(url, color) {
  if (!url || !/^https:\/\/(www\.|m\.)?soundcloud\.com\//.test(url)) return null;
  const c = encodeURIComponent(color || "#ff5500");
  return `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&color=${c}&auto_play=false&hide_related=true&show_comments=false&show_reposts=false&visual=false`;
}

let scApi;
function seekOnFirstPlay(iframe, ms) {
  scApi ||= new Promise((res, rej) => {
    const js = document.createElement("script");
    js.src = "https://w.soundcloud.com/player/api.js";
    js.onload = () => res(window.SC);
    js.onerror = rej;
    document.head.appendChild(js);
  });
  scApi.then((SC) => {
    const w = SC.Widget(iframe);
    const go = () => { w.seekTo(Number(ms)); w.unbind(SC.Widget.Events.PLAY); };
    w.bind(SC.Widget.Events.READY, () => w.bind(SC.Widget.Events.PLAY, go));
  }).catch(() => {});
}

// SoundCloud sets open in SoundCloud itself, at Robert's start point, after a confirm.
const SC_LOGO = `<svg viewBox="0 0 32 16" width="26" height="13" aria-hidden="true"><g fill="currentColor"><rect x="0" y="9" width="1.6" height="6" rx=".8"/><rect x="3" y="7" width="1.6" height="8" rx=".8"/><rect x="6" y="5" width="1.6" height="10" rx=".8"/><rect x="9" y="4" width="1.6" height="11" rx=".8"/><rect x="12" y="2.5" width="1.6" height="12.5" rx=".8"/><path d="M15 2.2A7 7 0 0 1 25.6 7.1 4 4 0 1 1 27.9 15H15z"/></g></svg>`;
const scAt = (url, ms) => {
  const s = Math.floor(Number(ms || 0) / 1000);
  return s ? `${url}#t=${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m${s % 60}s` : url;
};

function trackRow(t, { tag, len, color }) {
  const spOnly = !t.apple && !t.url && t.spotify;
  const embed = embedUrl(t.apple || t.url) || (spOnly ? embedUrl(t.spotify) : null) || scEmbed(t.soundcloud, color);
  const chips = [
    t.cue ? `<span class="cue">LISTEN FOR · ${h(t.cue)}</span>` : "",
    t.status ? `<span class="status">${h(t.status)}</span>` : "",
  ].join("");
  const star = stars(t.stars);
  return `
  <li class="track${t.stars >= 2 ? " must" : ""}">
    ${!t.preview && t.ref && t.soundcloud ? `<a class="play sc" href="${h(scAt(t.soundcloud, t.startMs))}" target="_blank" rel="noopener" data-title="${h(t.title)}" data-cue="${h(t.cue || "")}" aria-label="Open ${h(t.title)} on SoundCloud">${SC_LOGO}</a>` : t.preview ? `<button class="play" data-src="${h(t.preview)}" aria-label="Play 30-second preview of ${h(t.title)}"><span class="ico"></span><span class="bar"></span></button>` : `<span class="play none" aria-hidden="true"></span>`}
    <button class="row${tag ? "" : " notag"}" aria-expanded="false" ${embed ? `data-embed="${h(embed)}"` : ""} ${!t.apple && !t.url && t.soundcloud && t.startMs ? `data-start="${t.startMs}"` : ""}>
      ${tag ? `<span class="tag">${h(tag)}</span>` : ""}
      <span class="ttl"><b>${h(t.title)}</b><small>${who(t)}${h(t.artist || t.resolvedArtist || "")}</small></span>
      ${star ? `<span class="star" title="${t.stars >= 2 ? "Must-play" : "Favourite"}">${star}</span>` : ""}
      <span class="len">${h(len || "")}</span>
      <span class="chev" aria-hidden="true"></span>
    </button>
    <div class="detail" hidden>
      ${chips ? `<div class="chipline">${chips}</div>` : ""}
      ${t.album ? `<p class="album">${h(t.album)}</p>` : ""}
      ${t.note ? `<p class="note">${h(t.note)}</p>` : ""}
      <p class="fullhint">${t.apple || t.url ? "Full track (Apple Music, signed-in listeners hear it all):" : spOnly ? "Full track (Spotify, signed-in listeners hear it all):" : ""}</p>
      <div class="player"></div>
      <p class="links">
        ${t.apple || t.url ? `<a href="${h(t.apple || t.url)}" target="_blank" rel="noopener">Open in Apple Music ↗</a>` : t.soundcloud || t.spotify ? "" : `<span class="warn">No streaming link yet</span>`}
        ${t.spotify ? `${t.apple || t.url ? " · " : ""}<a href="${h(t.spotify)}" target="_blank" rel="noopener">${spOnly ? "Open in Spotify" : "Spotify"} ↗</a>` : ""}
        ${t.soundcloud ? `${t.apple || t.url ? " · " : ""}<a href="${h(t.soundcloud)}" target="_blank" rel="noopener">SoundCloud ↗</a>` : ""}
      </p>
    </div>
  </li>`;
}

// Each section opens with its own poster: one colour field, one motif, condensed
// signage title, small serif corner text, a vertical bilingual sign.
// Who picked it: a small letter badge, M or R, readable without colour.
const who = (t) =>
  t.from === "robert" ? `<i class="who r" title="Robert's pick">R</i>` : t.from === "mark" ? `<i class="who m" title="Mark's pick">M</i>` : "";

function sectionHead(s) {
  return `
  <header class="poster p-${h(s.id)}">
    <div class="motif" aria-hidden="true">${motif(s)}</div>
    <div class="corner tl">${h(s.no)} · ${h(s.zh)}<br>${h(s.en)}</div>
    <div class="corner tr">${h(s.when)}</div>
    <span class="vsign" aria-hidden="true">${h(s.zh)}</span>
    <h2><span class="pno">${h(s.no)}</span>${h(s.nav || s.en)}</h2>
    <div class="corner bl">${h(s.where)}</div>
    <div class="corner br">${s.kind === "board" ? "Inspiration only" : s.kind === "playlist" ? "Fixed songs · your sequence" : "Fixed · exact cues"}</div>
  </header>`;
}

function motif(s) {
  const word = h((s.nav || s.en).toUpperCase());
  switch (s.id) {
    case "ceremony": return `<span class="sun"></span><span class="water"></span>`;
    case "entrance": return `<span class="diag">${(word + " 進場 ").repeat(6)}</span>`;
    case "up": return `<span class="lasers"></span>`;
    // Japanese-era Taiwanese brick factory (like the venue itself): red-brick facade,
    // tall arched windows glowing at dinner time, a curved Asian tile roof, a kiln chimney.
    case "dinner": return `<svg class="bricks" viewBox="0 0 240 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="rb" width="24" height="10" patternUnits="userSpaceOnUse">
          <rect width="24" height="10" fill="#9e2a1c"/>
          <path d="M0 0.5 H24 M0 5.5 H24 M0.5 0 V5 M12.5 5 V10" stroke="#5a140c" stroke-width="1" opacity=".55"/>
        </pattern>
        <pattern id="tile" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#3b3442"/><path d="M4 0 V8" stroke="#1e1a22" stroke-width="2.4"/><path d="M0 7.5 Q2 5.5 4 7.5 Q6 5.5 8 7.5" stroke="#5c5266" stroke-width="1" fill="none"/>
        </pattern>
        <linearGradient id="glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe7a3"/><stop offset="1" stop-color="#ffb347"/></linearGradient>
      </defs>
      <rect x="30" y="44" width="15" height="50" fill="url(#rb)"/><rect x="27" y="40" width="21" height="6" fill="#5a140c"/>
      <rect x="0" y="100" width="240" height="100" fill="url(#rb)"/>
      <path d="M62 50 H178 Q196 84 252 94 L248 106 Q196 104 120 104 Q44 104 -8 106 L-12 94 Q44 84 62 50 Z" fill="url(#tile)"/>
      <path d="M62 50 H178 Q196 84 252 94 L248 106 Q196 104 120 104 Q44 104 -8 106 L-12 94 Q44 84 62 50 Z" fill="none" stroke="#1e1a22" stroke-width="2"/>
      <path d="M56 50 H184" stroke="#1e1a22" stroke-width="5" stroke-linecap="round"/>
      <path d="M-12 94 Q-16 86 -10 82 M252 94 Q256 86 250 82" stroke="#1e1a22" stroke-width="3" fill="none" stroke-linecap="round"/>
      <rect x="0" y="194" width="240" height="6" fill="#5a140c"/>
      <g fill="url(#glow)">
        <path d="M34 186 V136 A14 14 0 0 1 62 136 V186 Z" opacity=".55"/>
        <path d="M78 186 V126 A14 14 0 0 1 106 126 V186 Z"/>
        <path d="M134 186 V126 A14 14 0 0 1 162 126 V186 Z" opacity=".55"/>
        <path d="M178 186 V136 A14 14 0 0 1 206 136 V186 Z" opacity=".55"/>
      </g>
      <g stroke="#5a140c" stroke-width="2"><path d="M92 112 V186 M78 150 H106"/><path d="M148 112 V186 M134 150 H162"/><path d="M48 122 V186 M34 160 H62"/><path d="M192 122 V186 M178 160 H206"/></g>
    </svg>`;
    // Taiwan's old iron window grilles (鐵窗花): a quiet line lattice with a few lit cells.
    case "cocktails": return `<svg class="grille" viewBox="0 0 240 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse">
        <rect width="40" height="40" fill="none" stroke="#0b0b0c" stroke-width="1.6"/>
        <circle cx="20" cy="20" r="12" fill="none" stroke="#0b0b0c" stroke-width="1.6"/>
        <path d="M20 0 V8 M20 32 V40 M0 20 H8 M32 20 H40" stroke="#0b0b0c" stroke-width="1.6"/>
        <path d="M20 12 L28 20 L20 28 L12 20 Z" fill="none" stroke="#0b0b0c" stroke-width="1.2"/>
      </pattern></defs>
      <g transform="translate(0,44)">
        <rect x="0" y="0" width="240" height="160" fill="url(#g)" opacity=".55"/>
        <circle cx="60" cy="60" r="12" fill="#ffd23c"/><circle cx="180" cy="100" r="12" fill="#2fd4c4"/><circle cx="100" cy="140" r="12" fill="#0b0b0c"/><circle cx="140" cy="20" r="12" fill="#fff4ea"/>
      </g>
    </svg>`;
    case "down": return `<span class="moon"></span>`;
    default: return "";
  }
}

function renderMoments(s) {
  const vibes = s.vibe ? vibeBlock(s.vibe) : "";
  const moments = s.moments
    .map(
      (m) => `
    <article class="moment">
      <h3><span class="mno">${h(m.no)}</span> ${h(m.en)} <span class="zh-inline">${h(m.zh)}</span></h3>
      <ol class="tracks">${m.tracks.map((t) => trackRow(t, { tag: t.tag, color: s.color })).join("")}</ol>
    </article>`
    )
    .join("");
  const ideas = s.ideasUrl
    ? `<p class="aside">Still choosing? <a href="${h(s.ideasUrl)}" target="_blank" rel="noopener">Mark's ceremony ideas playlist: Apple Music ↗</a>${s.ideasSpotify ? ` · <a href="${h(s.ideasSpotify)}" target="_blank" rel="noopener">Spotify ↗</a>` : ""}</p>`
    : "";
  const rule = s.rule ? `<p class="xnote">${h(s.rule)}</p>` : "";
  return vibes + rule + moments + ideas;
}

function playlistBlock(s, label, note) {
  const list = s.tracks.length
    ? `<ol class="tracks">${s.tracks.map((t) => trackRow(t, { tag: "", len: mmss(t.durationMs), color: s.color })).join("")}</ol>`
    : `<p class="empty">Track list not synced yet. <a href="${h(s.playlistUrl || s.spotifyUrl)}" target="_blank" rel="noopener">Open the playlist ↗</a></p>`;
  const err = s.playlistError && s.tracks.length ? `<p class="warn">Last sync couldn't read this playlist; showing the previous copy.</p>` : "";
  return `
    <div class="plhead">
      <p class="label">${label}${h(` · ${s.tracks.length || "?"} tracks`)}</p>
      <span class="pls">${s.playlistUrl ? `<a class="pl" href="${h(s.playlistUrl)}" target="_blank" rel="noopener">Apple Music ↗</a>` : ""}${s.spotifyUrl ? ` <a class="pl" href="${h(s.spotifyUrl)}" target="_blank" rel="noopener">Spotify ↗</a>` : ""}${s.soundcloudUrl ? ` <a class="pl" href="${h(s.soundcloudUrl)}" target="_blank" rel="noopener">SoundCloud ↗</a>` : ""}</span>
    </div>
    ${note ? `<p class="xnote">${h(note)}</p>` : ""}${err}${list}`;
}

function renderPlaylist(s) {
  return `${s.vibe ? vibeBlock(s.vibe) : ""}<p class="brief">${h(s.brief)}</p>${playlistBlock(s, h("The songs · your sequence, remix freely"))}`;
}

// Vibes: tags + one line up front, the fuller brief behind "+".
function vibeBlock(v) {
  return `<div class="vibe">
        <p class="label">Vibes</p>
        ${v.tags ? `<p class="tags">${v.tags.map((x) => `<span>${h(x)}</span>`).join("")}</p>` : ""}
        ${v.line ? `<p class="vline">${h(v.line)}</p>` : ""}
        <details class="more"><summary>More · energy, timing, flow</summary>
          <dl>
            ${v.energy ? `<dt>Energy</dt><dd>${h(v.energy)}</dd>` : ""}
            ${v.when ? `<dt>When</dt><dd>${h(v.when)}</dd>` : ""}
            ${v.texture ? `<dt>Sound</dt><dd>${h(v.texture)}</dd>` : ""}
            ${v.bpm ? `<dt>BPM</dt><dd>${h(v.bpm)}</dd>` : ""}
          </dl>
          ${v.arc ? `<p class="sublabel">Flow</p><ol class="arc">${v.arc.map(([t, x]) => `<li><b>${h(t)}</b><span>${h(x)}</span></li>`).join("")}</ol>` : ""}
          ${v.notes ? `<p class="sublabel">Notes</p><ul class="vnotes">${v.notes.map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : ""}
        </details>
      </div>`;
}

function renderBoard(s) {
  const refs = s.references || [];
  const artistsOf = (p) => [...new Set([...refs, ...s.tracks, ...(s.extras || []).flatMap((x) => x.tracks)].filter((t) => t.from === p).map((t) => t.artist).filter(Boolean))];
  const markArtists = artistsOf("mark"), robertArtists = artistsOf("robert");
  const must = s.must || s.tracks.filter((t) => t.stars >= 2);
  // After party leads with Robert's artists; other boards lead with Mark's.
  const MARK = `<div><p class="label"><i class="who m">M</i> Artists Mark loves</p><p class="artists">${markArtists.length ? markArtists.map(h).join(" · ") : `<span class="soon">Coming soon.</span>`}</p></div>`;
  const ROBERT = `<div><p class="label"><i class="who r">R</i> Artists Robert loves</p><p class="artists">${robertArtists.length ? robertArtists.map(h).join(" · ") : `<span class="soon">Robert's picks coming soon.</span>`}</p></div>`;
  const v = s.vibe;
  const vibe = v
    ? vibeBlock(v)
    : `<div class="vibe pending"><p class="label">Vibes</p><p>${h(s.direction || "Vibe brief coming once the tracks are in.")}</p></div>`;
  return `
    ${vibe}
    ${(s.moments || []).map((m) => `
    <article class="moment fixed-in-board">
      <h3><span class="mno">${h(m.no)}</span> ${h(m.en)} <span class="zh-inline">${h(m.zh)}</span></h3>
      ${m.note ? `<p class="mnote">${h(m.note)}</p>` : ""}
      <ol class="tracks">${m.tracks.map((t) => trackRow(t, { tag: t.tag, color: s.color })).join("")}</ol>
    </article>`).join("")}
    ${must.length ? `<p class="label">Must-play ★★</p><p class="mustlist">${must.map((t) => `${h(t.title)} <small>${h(t.artist)}</small>`).join(" · ")}</p>` : ""}
    ${(s.seeAlso || []).map((x) => `<div class="seealso"><p class="label">${x.from === "robert" ? `<i class="who r">R</i> ` : ""}${h(x.title)}</p><p>${h(x.text)}</p><a class="go" href="${h(x.href)}">${h(x.cta || "Go to the list")} ↑</a></div>`).join("")}
    <details class="more"><summary>Artists we love</summary>
    <div class="loves">
      ${(s.id === "up" ? [ROBERT, MARK] : [MARK, ROBERT]).join("")}
    </div></details>
    ${refs.length ? `<p class="label"><i class="who r">R</i> Robert's reference sets</p><ol class="tracks refs">${refs.map((t, i) => trackRow(t, { tag: "", len: t.cue, color: s.color })).join("")}</ol>` : ""}
    ${playlistBlock(s, h(s.listLabel || "Tracks we love"), s.listNote)}
    ${(s.extras || []).map((x) => `<div class="extra" id="x-${h(x.key)}">${playlistBlock(x, `${x.from === "robert" ? `<i class="who r">R</i>` : `<i class="who m">M</i>`} ${h(x.label || x.en)}`, x.note)}</div>`).join("")}`;
}

// Top-level brief for the DJ (and the planner): how to read the site, what's
// fixed vs open, what we ask, and the questions to talk through together.
function renderBriefing(b) {
  if (!b) return "";
  const s = { id: "brief", no: "★", zh: b.zh, en: b.en, nav: "Brief", when: "Start here", where: "For the DJ and the planner", kind: "brief" };
  return `<section id="brief" class="sec brief" style="--c:${b.color}">
    <header class="poster p-brief">
      <div class="corner tl">★ · ${h(b.zh)}<br>${h(b.en)}</div>
      <div class="corner tr">Start here</div>
      <div class="motif" aria-hidden="true"><span class="band">${"簡報 READ ME FIRST ".repeat(6)}</span></div>
      <span class="vsign" aria-hidden="true">${h(b.zh)}</span>
      <h2><span class="pno">For the DJ</span>Read me first</h2>
      <div class="corner bl">For the DJ and the planner</div>
      <div class="corner br">2 minute read</div>
    </header>
    <div class="sbody">
      <p class="brief lead">${h(b.intro)}</p>
      ${b.theme ? `<p class="brief room"><b>The thread:</b> ${h(b.theme)}</p>` : ""}
      <p class="brief room"><b>The room:</b> ${h(b.crowd)}</p>
      ${b.balance ? `<p class="brief room"><b>The balance:</b> ${h(b.balance)}</p>` : ""}
      <p class="label">How to read this site</p>
      <dl class="howto">${b.howto.map(([k, v]) => `<dt>${h(k)}</dt><dd>${h(v)}</dd>`).join("")}</dl>
      <p class="label">What we'd love from you</p>
      <ol class="asks">${b.asks.map((a) => `<li>${h(a)}</li>`).join("")}</ol>
    </div>
  </section>`;
}

function render(model) {
  const { site } = model;
  document.getElementById("couple").textContent = site.event.couple;
  document.getElementById("h-date").innerHTML = h(site.event.date).replace(" ", "<br>");
  document.getElementById("h-venue").textContent = site.event.venue;
  document.getElementById("lineup").innerHTML = (site.briefing ? `<a href="#brief" class="lu-brief"><small>Start here</small>Read me first</a>` : "") + site.sections
    .map((s) => `<a href="#${s.id}" style="--c:${s.color}"><small>${h(s.when)}</small>${h(s.en)}</a>`)
    .join("");

  document.getElementById("nav").innerHTML = (site.briefing ? `<a href="#brief" style="--c:#f1efe8"><span>★</span> Brief</a>` : "") + site.sections
    .map((s) => `<a href="#${s.id}" style="--c:${s.color}"><span>${h(s.no)}</span> ${h(s.nav || s.en)}</a>`)
    .join("");

  document.getElementById("main").innerHTML = renderBriefing(site.briefing) + site.sections
    .map((s) => {
      const body = s.kind === "moments" ? renderMoments(s) : s.kind === "board" ? renderBoard(s) : renderPlaylist(s);
      return `<section id="${s.id}" class="sec ${s.kind}" style="--c:${s.color}">${sectionHead(s)}<div class="sbody">${body}</div></section>`;
    })
    .join("");

  if (model.syncedAt) {
    const d = new Date(model.syncedAt);
    document.getElementById("synced").textContent = `Playlists synced ${d.toLocaleString("en-US", { timeZone: "Asia/Taipei", dateStyle: "medium", timeStyle: "short" })} Taipei time.`;
  }


  // One-tap previews: a single shared <audio>, so only one clip plays at a time.
  // Speed-ups: the connection to Apple's preview server is opened up front
  // (preconnect in index.html), the clip starts loading on touch-down rather
  // than on release, and the button shows a loading pulse until sound starts.
  const audio = new Audio();
  audio.preload = "auto";
  let current = null;
  const stopUI = () => { if (current) { current.classList.remove("on", "loading"); current.style.setProperty("--p", 0); } };
  // Pinned "now playing" bar: stays on screen while a preview plays or a full
  // player is open, so playback can be stopped from anywhere on the page.
  // (The Apple/SoundCloud players are cross-origin, so the page can't tell
  // whether they're playing; the bar shows while one is open, and Stop removes it.)
  const np = document.createElement("div");
  np.id = "np"; np.hidden = true;
  np.innerHTML = `<button class="np-go" aria-label="Go to track"><small></small><b></b></button><button class="np-stop" aria-label="Stop">■ Stop</button>`;
  document.body.appendChild(np);
  let npTarget = null;
  const showNP = (kind, li) => {
    npTarget = li;
    np.querySelector("small").textContent = kind;
    np.querySelector("b").textContent = li?.querySelector(".ttl b")?.textContent || "";
    np.hidden = false;
    document.body.classList.add("np-on");
  };
  const hideNP = () => { np.hidden = true; npTarget = null; document.body.classList.remove("np-on"); };
  const stopAll = () => {
    if (!audio.paused) audio.pause();
    stopUI(); current = null;
    document.querySelectorAll(".player iframe").forEach((f) => f.remove());
    hideNP();
  };
  np.querySelector(".np-stop").addEventListener("click", stopAll);
  np.querySelector(".np-go").addEventListener("click", () => {
    if (!npTarget) return;
    const top = npTarget.getBoundingClientRect().top + window.scrollY - (document.getElementById("nav").offsetHeight + 12);
    window.scrollTo({ top, behavior: "smooth" });
  });

  document.getElementById("main").addEventListener("click", (e) => {
    const a = e.target.closest("a.play.sc");
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    const at = a.dataset.cue ? ` (${a.dataset.cue})` : "";
    if (window.confirm(`Open "${a.dataset.title}" on SoundCloud${at}?`)) window.open(a.href, "_blank", "noopener");
  });

  // Tap a track: open its detail and load the player only then (no autoplay, no 50 iframes).
  document.getElementById("main").addEventListener("click", (e) => {
    const row = e.target.closest("button.row");
    if (!row) return;
    const detail = row.nextElementSibling;
    const open = row.getAttribute("aria-expanded") === "true";
    row.setAttribute("aria-expanded", String(!open));
    detail.hidden = open;
    const slot = detail.querySelector(".player");
    if (!open && row.dataset.embed && !slot.firstChild) {
      document.querySelectorAll("button.play.on").forEach((b) => b.click());
      const f = document.createElement("iframe");
      f.src = row.dataset.embed;
      f.allow = "autoplay *; encrypted-media *; clipboard-write";
      f.sandbox = "allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation";
      f.loading = "lazy";
      const sc = row.dataset.embed.startsWith("https://w.soundcloud.com/");
      f.height = sc ? 166 : 175;
      f.title = sc ? "SoundCloud player" : "Apple Music player";
      slot.appendChild(f);
      if (sc && row.dataset.start) seekOnFirstPlay(f, row.dataset.start);
      showNP(sc ? "SoundCloud player open" : "Full track player open", row.closest("li"));
    }
  });

  document.getElementById("main").addEventListener("pointerdown", (e) => {
    const btn = e.target.closest("button.play");
    if (!btn || (current === btn && !audio.paused) || audio.src === btn.dataset.src) return;
    if (audio.paused) { audio.src = btn.dataset.src; audio.load(); }
  }, { passive: true });
  document.getElementById("main").addEventListener("click", (e) => {
    const btn = e.target.closest("button.play");
    if (!btn) return;
    e.stopPropagation();
    if (current === btn && !audio.paused) { audio.pause(); stopUI(); current = null; hideNP(); return; }
    stopUI();
    // Stop any open Apple player so two things never play at once.
    document.querySelectorAll(".player iframe").forEach((f) => f.remove());
    current = btn;
    btn.classList.add("on", "loading");
    showNP("Preview playing", btn.closest("li"));
    if (audio.src !== btn.dataset.src) audio.src = btn.dataset.src;
    audio.play().catch(() => { stopUI(); current = null; hideNP(); });
  }, true);
  audio.addEventListener("timeupdate", () => { if (current && audio.duration) current.style.setProperty("--p", audio.currentTime / audio.duration); });
  audio.addEventListener("playing", () => current?.classList.remove("loading"));
  audio.addEventListener("ended", () => { stopUI(); current = null; hideNP(); });

  // Navigation. One smooth page scroll per tap, offset under the sticky bar.
  // (scrollIntoView on the chips also scrolled the page on iOS and fought the
  // page's own scroll, which made section jumps stutter.)
  const nav = document.getElementById("nav");
  const chips = [...nav.querySelectorAll("a")];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let jumping = false, jumpTimer;

  const centreChip = (chip) => {
    const left = chip.offsetLeft - (nav.clientWidth - chip.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, left), behavior: reduce ? "auto" : "smooth" }); // horizontal only
  };
  const setOn = (id) => {
    let on;
    chips.forEach((c) => { const hit = c.getAttribute("href") === `#${id}`; c.classList.toggle("on", hit); if (hit) on = c; });
    on && centreChip(on);
  };
  const goTo = (id, smooth = true) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - nav.offsetHeight + 1;
    jumping = true;
    clearTimeout(jumpTimer);
    setOn(id);
    window.scrollTo({ top, behavior: smooth && !reduce ? "smooth" : "instant" });
    jumpTimer = setTimeout(() => (jumping = false), 900); // let the scroll finish before the observer takes over
  };

  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    e.preventDefault();
    goTo(decodeURIComponent(a.getAttribute("href").slice(1)));
  });

  // Highlight the section in view while the reader scrolls by hand.
  const io = new IntersectionObserver(
    (es) => es.forEach((en) => { if (en.isIntersecting && !jumping) setOn(en.target.id); }),
    { rootMargin: "-45% 0px -50% 0px" }
  );
  document.querySelectorAll("section.sec").forEach((s) => io.observe(s));

  // Always open at the top. Chip taps no longer write #section into the URL
  // (that made a reopened or shared link land on the brief), and the browser
  // is told not to restore an old scroll position. A hand-made #section link
  // (#dinner etc.) still opens at that section.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  if (location.hash) {
    // Jump now, then again once fonts and images have settled: on phones the
    // page above the target can grow after the first jump and push it under the nav.
    const id = decodeURIComponent(location.hash.slice(1));
    goTo(id, false);
    let moved = false;
    addEventListener("scroll", () => { if (!jumping) moved = true; }, { passive: true, once: false });
    const again = () => { if (!moved) goTo(id, false); };
    document.fonts && document.fonts.ready.then(again);
    addEventListener("load", again, { once: true });
  }
  else window.scrollTo(0, 0);
}

loadModel()
  .then(render)
  .catch((err) => {
    document.getElementById("main").innerHTML = `<p class="loading">Couldn't load the set list. Refresh to try again.</p>`;
    console.error(err);
  });
