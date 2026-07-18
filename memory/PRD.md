# Continuum — PRD & Implementation Ledger

## Original problem statement
Continuum: ambient AI memory & recap engine. Chrome extension records study sessions; backend generates cinematic 2-minute narrated recap videos. Tagline: "Never lose your train of thought." Loop: record → understand → replay.

## Design system (Netflix-red iteration, Feb 2026)
- Background `#0A0A0A`, accent `#E50914`, body `#9CA3AF`, border `#2A2A2A`
- Wordmark: Bricolage Grotesque 700
- Headlines: Manrope 800 upright + italic-800 emphasis
- Eyebrow: Anton condensed uppercase
- Body: Manrope 400 with white-bold emphasis phrases

## Implemented
### Backend (`/app/backend/server.py`)
- Auth (bcrypt, JWT), pairing (request/confirm/status), sessions, captures, braindump text + audio (ElevenLabs STT), recaps list/get/generate, waitlist, signed assets, rate limiting
- **Extension download** (`GET /api/extension/download`) — zips `/app/extension` on demand, returns as `continuum-extension-v1.0.0.zip`
- **Demo assets** (`GET /api/demo/scenes`, `GET /api/demo/audio/{i}`) — 5 ElevenLabs-narrated clips pre-rendered at startup, publicly served, cached
- **Startup task** — `ensure_demo_assets()` renders missing demo mp3s idempotently

### Frontend
- Home (cinematic hero with **real voice+visual demo tile**), Login/Signup, Connect, Waitlist (live count), Account (recap library, demos remaining, ext status), How-It-Works, Features, LiveRecap, **Install (5-step guide, auto-downloads on mount)**
- `GetExtensionButton` — triggers real zip download + navigates to `/install`
- `DemoRecap` — fetches shared demo scenes, plays synced ElevenLabs audio when user hits play, visuals cycle in sync with audio duration
- New logo: modern 3D red "C" gradient mark + Bricolage Grotesque "Continuum" wordmark

### Chrome extension (`/app/extension`)
- MV3 manifest, background service worker (per-tab session state, dwell alarm, blocklist distraction snapshot with return micro-recap, pairing polling, video signal, brain-dump forwarding)
- Content script Hovering Board: draggable orb, timer, red bookmark button with flash, subject dropdown, color states (idle/recording/distraction/milestone), MediaRecorder-based 10-second brain dump with countdown overlay
- Popup with pairing code + link to `/connect`
- Real 16/48/128 PNG icons generated with PIL

### Owner's guide (`/app/OWNERS_GUIDE.md`)
- Credentials, user lookup, security controls, full pipeline walkthrough, extension load steps, common ops

## Verified (testing agent iteration_1, Feb 2026)
- Backend 14/14 tests pass
- Frontend 100% on scoped checklist including download-fires-real-download-event, /install page, demo audio playback, signup→pair flow

## Next Action Items
- Split `server.py` into per-domain routers (auth/pair/sessions/recaps/extension/demo/braindump)
- Move `/api/extension/download` onto the api router for consistency
- Optional: Chrome Web Store packaging + signed extension key

## Potential Product Enhancements
- Public `/share/:recap_id` page with OG image thumbnail — every share becomes a landing page
- Chapter-marker parsing for YouTube/video timestamps to enrich video_signal captures
