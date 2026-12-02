# Demo video pipeline (v2)

Every frame is built from real screenshots of the live app, so every number in the video is a number the app showed.

1. `capture.cjs` (Playwright + system Chrome): opens https://vnd-wallet-lens.surge.sh at 1280×720 with
   `deviceScaleFactor: 3`, runs the real checks, and saves full-page 3× PNGs to `cap/` plus `cap/meta.json`
   with the page-coordinate box of every element the video points at (`boxes`), and `oy` for clipped shots.
   `LOCAL=1` serves `../../web` in place of the live site (same origin, so the API proxy still answers).
2. `vo.json` → `tts2.py`: edge-tts voice-over (en-US-AndrewNeural, +7%), one mp3 + sentence timings per scene
   (`tmp/vo_timed.json`). Scene length = lead + voice + pad.
3. `render.py`: Python/PIL compositor, 1920×1080 @ 30 fps.
   - Stage: gradient background + browser window (title bar, URL pill); the page image is placed inside.
   - Camera: per-scene keyframes `(time, page, box, zoom)`; scroll, pan and zoom are eased between them.
     Crops come straight from the 3× source with `Image.resize(box=...)`, so zoomed text stays sharp.
   - `lights`: spotlight (dim everything else + green outline) on named boxes for a time range.
   - `swaps`: switch page mid-scene (typing frames, language toggle, navigation) with a short blend.
   - Captions from the TTS timings (max ~64 chars per line), numbered feature chip top-left,
     designed title/outro cards, 0.35 s crossfades between scenes.
   - `python3 render.py info` (timeline), `still <t> ...` (preview frames to `tmp/`),
     `chunk i n` (render part i of n to a near-lossless mkv). `render_all.sh` runs 6 chunks in parallel.
4. `final.sh`: concat chunks, mux the voice-over, x264 high profile, yuv420p, AAC 160k, `+faststart`,
   bitrate capped so the file stays under 15 MB for X; then a contact sheet.

Reuse for another app: change `capture.cjs` (URLs, selectors to box), `vo.json`, and the `scenes` list in `render.py`.
