# Continuum — Owner's Operations Guide

This is your plain-language field manual. Keep it. It answers "where is X, and where do I look if something breaks."

---

## 1. Credentials & Secrets

All API keys and secrets live in **one file**:

```
/app/backend/.env
```

| Key                      | What it is                                          | Where it's used                                     | How to rotate                                                                 |
| ------------------------ | --------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------- |
| `ELEVENLABS_API_KEY`     | Voices the recap narration.                         | `_generate_tts()` in `server.py`.                   | Log in at https://elevenlabs.io/app/settings/api-keys → generate new key → paste in `.env` → `sudo supervisorctl restart backend`. |
| `EMERGENT_LLM_KEY`       | Universal LLM key. Powers Claude Sonnet 4.6 narration. | `_generate_narration()` in `server.py`.          | Emergent dashboard → Profile → Universal Key → Add Balance / Regenerate.       |
| `JWT_SECRET`             | Signs auth tokens **and** signed asset URLs.        | Everywhere in `server.py`.                          | Change the value in `.env`, restart backend. **Note:** rotating logs everyone out (all existing tokens become invalid). |
| `ELEVENLABS_VOICE_ID`    | The voice used for narration (defaults to `EXAVITQu4vr4xnSDxMaL` — Sarah). | `_generate_tts()`.                                  | Pick another voice from your ElevenLabs library → paste its ID.               |
| `MONGO_URL` / `DB_NAME`  | Database connection.                                | All DB queries.                                     | Preconfigured for the pod. Change only if you migrate DBs.                    |
| `CORS_ORIGINS`           | Comma-separated list of allowed origins.            | CORS middleware in `server.py`.                     | Add prod domain + extension origin. Currently `*` for dev — tighten before launch. |

**After editing `.env`, always run:**
```bash
sudo supervisorctl restart backend
```

---

## 2. User Accounts — where they live, how to look one up

All user data lives in **MongoDB**, database `continuum_db`.

**Collections:**
- `users` — `{ id, email, password_hash, demos_used, created_at }`. Passwords are **bcrypt-hashed**, never plaintext.
- `pairings` — extension pairing codes and issued tokens (`{ code, user_id, extension_token, status }`).
- `sessions` — one row per study session per tab.
- `captures` — every screenshot event (manual, dwell, video_signal, distraction_snapshot, milestone).
- `recaps` — generated recap videos (status: `generating` | `ready`).
- `waitlist` — email captures from `/waitlist`.
- `braindumps` — end-of-session voice-prompt transcripts.

**Manually look up a user:**
```bash
mongosh mongodb://localhost:27017/continuum_db
> db.users.findOne({ email: "them@example.com" })
> db.users.updateOne({ email: "them@example.com" }, { $set: { demos_used: 0 } })   # reset their previews
```

**Manually reset a user's password** (if they can't self-serve):
```bash
python3 -c "import bcrypt; print(bcrypt.hashpw(b'new_password_here', bcrypt.gensalt()).decode())"
# copy the hash, then:
> db.users.updateOne({ email: "them@example.com" }, { $set: { password_hash: "<paste hash>" } })
```

---

## 3. Security controls — where to tighten

Everything security-related is in **`/app/backend/server.py`**:

- **CORS** — `app.add_middleware(CORSMiddleware, ...)` at the bottom of the file. To tighten, set `CORS_ORIGINS` in `.env` to a comma-separated list: `https://continuum.app,chrome-extension://YOUR_EXT_ID`.
- **Rate limiting** — the `rate_limit()` helper. Called at the top of `/auth/signup`, `/auth/login`, `/waitlist`, `/pair/request`, `/pair/confirm`. Change `limit` and `window` args to tune.
- **Signed asset URLs** — every screenshot and recap `.mp4` is served via `GET /api/assets/{path}?t=<jwt>` from the `get_asset()` handler. Tokens are signed with `JWT_SECRET` and expire (default 1h for screenshots, 2h for videos). Change TTL via the `ttl` argument to `sign_asset()`.
- **File uploads** — `/api/captures` validates screenshot size (5MB max). Extend by editing the check in `capture_create()`.
- **HTTPS** — enforced by the ingress. Never disable.
- **Password hashing** — bcrypt only (`bcrypt.hashpw` / `bcrypt.checkpw`). Never store plaintext, never log.

---

## 4. End-to-end pipeline — what happens, in order

**Moment 1 — user clicks the timer button** (Hovering Board bottom-right of any Chrome tab).

1. Content script (`/app/extension/content.js`) sends `{type:"start-session"}` message.
2. Background service worker (`/app/extension/background.js`) calls `POST /api/sessions/start` with the user's paired JWT.
3. Backend (`server.py`) checks `demos_used < 2`. If not, returns `403` — user sees "You've used both previews."
4. Session row inserted into MongoDB `sessions`. Session ID returned to extension.
5. The orb turns violet ("recording" state).

**Moment 2 — user studies.**

- Every 60 seconds an alarm in the background service worker checks all active per-tab sessions. Any tab with >= 4 min since last capture fires `POST /api/captures` with `kind: "dwell"` and a `captureVisibleTab` PNG.
- Video rewinds/slowdowns detected by content-script listeners on `<video>` fire `POST /api/captures` with `kind: "video_signal"` and the video timestamp.
- Manual bookmark clicks fire `POST /api/captures` with `kind: "manual"`.
- Tab switches to a domain in the hardcoded `BLOCKLIST` in `background.js` → **Emergency Snapshot** of the previous study tab (`kind: "distraction_snapshot"`). When the user returns, a 5-second micro-recap card appears in the content script.
- Each screenshot's PNG bytes are saved to `/app/backend/uploads/screenshots/<uuid>.png`. Only the relative path is stored in Mongo.

**Moment 3 — user clicks End Session (or closes the tab).**

1. `POST /api/sessions/{id}/end` marks the session ended, increments `demos_used`.
2. A background task `generate_recap_for_user()` kicks off.

**Moment 4 — recap generation (backend only, ~30-90 seconds).**

1. **Gather** — all ended sessions since the user's last recap; all screenshot captures for them, ordered chronologically across tabs.
2. **Narrate** — one Claude Sonnet 4.6 call via the Emergent LLM Key. Prompt instructs it to return a JSON array of `{screenshot_id, narration_text}` objects, prioritizing milestones, distraction recoveries, and dwell/struggle points. Total content compressed to fit under 2 min.
3. **Voice** — for each narration segment, a separate ElevenLabs `text_to_speech.convert()` call. Each MP3 saved to `/app/backend/uploads/audio/<uuid>.mp3`. Exact duration read via `mutagen`.
4. **Render** — for each segment, ffmpeg runs a `zoompan` (Ken Burns) pan/zoom on the segment's PNG held for exactly the audio duration, with the audio track. Then all segments are concatenated via ffmpeg's demuxer into `/app/backend/uploads/recaps/<recap_id>/recap.mp4`.
5. **Publish** — the recap's Mongo row is set to `status: "ready"`, with the video path attached. The `/account` page (which polls every 8s) picks it up and renders the cinematic recap player with a signed, expiring `?t=<jwt>` URL.

**Moment 5 — user opens `/account`.**

- Recap library on the right, cinematic player on the left. Clicking play streams the `.mp4` from `/api/assets/recaps/<id>/recap.mp4?t=<signed-token>`.

---

## 5. Where the code lives

```
/app/
├── backend/
│   ├── server.py                         # all endpoints + the recap pipeline
│   ├── .env                              # ALL secrets
│   └── uploads/
│       ├── screenshots/*.png             # raw captures
│       ├── audio/*.mp3                   # per-segment narration
│       └── recaps/<recap_id>/recap.mp4   # final video
├── frontend/
│   └── src/
│       ├── pages/                        # Home, Auth, Connect, Waitlist, Account, HowItWorks
│       ├── components/continuum/         # Logo, Nav, RecapPlayer, NotchedBar
│       ├── lib/api.js  lib/auth.jsx      # axios client + auth context
│       └── App.js  index.css             # routing + brand CSS variables
├── extension/                            # Chrome MV3 — load via chrome://extensions "Load unpacked"
│   ├── manifest.json  background.js  content.js  content.css
│   └── popup.html  popup.js
└── OWNERS_GUIDE.md                       # this file
```

---

## 6. Loading the Chrome extension (for you or a tester)

1. Open Chrome → `chrome://extensions`.
2. Toggle **Developer mode** on (top-right).
3. Click **Load unpacked** → point at `/app/extension`.
4. Pin "Continuum" from the extensions menu.
5. Click the icon → a 6-character code appears.
6. On the site (signed in), go to `/connect`, enter the code. Done.

From then on, every tab shows the Hovering Board orb bottom-right.

---

## 7. Common ops

- **User complains about running out of previews** — reset `demos_used` to 0 in MongoDB.
- **User can't pair the extension** — check `db.pairings.findOne({ code })`. The code expires after 10 minutes; they just need a fresh one from the extension popup.
- **Recap didn't generate** — check `sudo tail -f /var/log/supervisor/backend.*.log`. Common causes: ffmpeg segment failure (bad screenshot), ElevenLabs rate limit, Claude timeout. The pipeline logs each step with the `continuum` logger prefix.
- **Rotate all secrets after a leak** — new `JWT_SECRET`, new ElevenLabs key, new EMERGENT_LLM_KEY (via Emergent dashboard). Restart backend. All users will need to sign in again; all extensions will need to re-pair.

Ownership is now yours. — Continuum
