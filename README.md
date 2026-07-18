# Continuum

**Never lose your train of thought.**

Continuum is an ambient AI memory & recap engine for studying. A Chrome extension quietly records your study sessions; the backend turns them into cinematic, 2-minute narrated recap videos so you can pick up exactly where you left off.

**The loop: record → understand → replay.**

## How it works

1. **Record** — the Chrome extension tracks your session per tab: what you're reading, how long you dwell, distraction snapshots, and 10-second voice "brain dumps" you can drop at any moment.
2. **Understand** — the backend (FastAPI + MongoDB) processes captures with an LLM and transcribes audio with ElevenLabs.
3. **Replay** — you get a narrated recap video with synced visuals, streamed from your account's recap library.

## Repository layout

```
├── backend/          FastAPI server — auth, pairing, sessions, captures,
│                     brain dumps, recap generation, demo assets
├── frontend/         React app (CRA + craco + Tailwind) — landing page,
│                     auth, account/recap library, install guide, live recap
├── extension/        Chrome extension (Manifest V3) — hovering board orb,
│                     session tracking, brain dumps, pairing popup
├── tests/            Top-level test package
├── memory/PRD.md     Product requirements & implementation ledger
└── OWNERS_GUIDE.md   Operations guide: secrets, user lookup, pipeline
```

## Getting started

### Prerequisites

- Python 3.11+
- Node.js 18+ with `yarn`
- MongoDB running locally (or a connection string)
- An [ElevenLabs](https://elevenlabs.io) API key (for narration/transcription)

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then fill in your values
uvicorn server:app --reload --port 8001
```

### Frontend

```bash
cd frontend
yarn install
cp .env.example .env   # points at the backend
yarn start
```

### Chrome extension

1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select the `extension/` folder.
3. Click the Continuum icon, grab your pairing code, and enter it at `/connect` in the web app.

The extension's backend URL is baked in at `extension/background.js` (`API_BASE`, defaults to `http://localhost:8001/api`) and the pairing link in `extension/popup.js`. When deploying, sweep both to your production domain, bump `EXTENSION_VERSION` in `backend/server.py`, and redistribute the zip.

(Or, with the app running, use the in-app **Get Extension** button — the backend serves the extension as a zip at `GET /api/extension/download`.)

## Configuration

All secrets live in `backend/.env` — see [`backend/.env.example`](backend/.env.example) for the full list:

| Variable | Purpose |
|---|---|
| `MONGO_URL`, `DB_NAME` | MongoDB connection |
| `JWT_SECRET` | Signs auth tokens **and** signed asset URLs |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Recap narration & speech-to-text |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | Claude via OpenRouter for recap script generation (takes priority if set) |
| `ANTHROPIC_API_KEY` | Direct Anthropic API for recap generation (used when no OpenRouter key) |
| `UPLOAD_DIR` | Where screenshots/audio/videos are stored |
| `CORS_ORIGINS` | Comma-separated allowed origins |

The frontend needs only `REACT_APP_BACKEND_URL` (see [`frontend/.env.example`](frontend/.env.example)).

## Testing

```bash
cd backend && pytest
```

Historical test reports live in `test_reports/`.

## Security notes

- Passwords are bcrypt-hashed; auth uses JWTs.
- Screenshots and recap videos are served only via short-lived signed URLs (`/api/assets/{path}?t=<jwt>`).
- See [`OWNERS_GUIDE.md`](OWNERS_GUIDE.md) for rotation procedures and operational details.
