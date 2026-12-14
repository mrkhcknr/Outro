# Outro
Listening guide and DJ brief for Mark &amp; Robert's wedding, Brickyard 33 Taipei, Jan 2 2027. Fixed moments, cue sheets and mood boards with Apple Music embeds.

## Live site
https://outro-tpe.netlify.app (Netlify serves the repo root; no build step).

## How it updates
- `.github/workflows/sync.yml` reads the six public Apple Music playlists every 6 hours (or on demand) into `data/playlists.json` and rebuilds `setlist.pdf` and `setlist.csv`.
- Edit `data/site.json` for sections, fixed moments and vibe briefs; `data/notes.json` for stars, cues and notes per Apple song id.
