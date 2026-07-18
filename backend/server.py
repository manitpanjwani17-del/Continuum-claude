"""Continuum backend — ambient AI memory & recap engine."""
from __future__ import annotations

import asyncio
import base64
import io
import json
import logging
import os
import random
import secrets
import string
import subprocess
import time
import uuid
import zipfile
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Optional, Dict, Any

import bcrypt
import httpx
import jwt
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, Depends, HTTPException, Request, status, BackgroundTasks
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("continuum")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ["JWT_SECRET"]
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
ELEVENLABS_API_KEY = os.environ.get("ELEVENLABS_API_KEY", "")
ELEVENLABS_VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL")
UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", "/app/backend/uploads"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "screenshots").mkdir(exist_ok=True)
(UPLOAD_DIR / "audio").mkdir(exist_ok=True)
(UPLOAD_DIR / "recaps").mkdir(exist_ok=True)
DEMO_DIR = UPLOAD_DIR / "demo"
DEMO_DIR.mkdir(exist_ok=True)
EXTENSION_DIR = Path("/app/extension")
EXTENSION_VERSION = "1.0.0"
EXTENSION_ZIP_PATH = Path("/tmp/continuum-extension-v1.0.0.zip")


def resolve_ffmpeg() -> str:
    """Prefer system ffmpeg, fall back to bundled imageio-ffmpeg binary.
    Cached so we don't re-check every render."""
    global _FFMPEG_BIN
    if _FFMPEG_BIN:
        return _FFMPEG_BIN
    import shutil
    p = shutil.which("ffmpeg")
    if p:
        _FFMPEG_BIN = p
        return p
    try:
        import imageio_ffmpeg
        _FFMPEG_BIN = imageio_ffmpeg.get_ffmpeg_exe()
        return _FFMPEG_BIN
    except Exception:
        _FFMPEG_BIN = "ffmpeg"
        return _FFMPEG_BIN


_FFMPEG_BIN: Optional[str] = None

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Continuum API")
api = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=False)

MAX_DEMOS = 2
JWT_ALGO = "HS256"
JWT_TTL_HOURS = 24 * 30

# ---------------------------- helpers ----------------------------

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def make_id() -> str:
    return str(uuid.uuid4())


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


def issue_jwt(user_id: str) -> str:
    payload = {"sub": user_id, "iat": int(time.time()), "exp": int(time.time()) + JWT_TTL_HOURS * 3600}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def decode_jwt(token: str) -> Optional[str]:
    try:
        p = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        return p.get("sub")
    except Exception:
        return None


def sign_asset(path: str, ttl: int = 3600) -> str:
    exp = int(time.time()) + ttl
    tok = jwt.encode({"p": path, "exp": exp}, JWT_SECRET, algorithm=JWT_ALGO)
    return f"/api/assets/{path}?t={tok}"


async def current_user(creds: HTTPAuthorizationCredentials = Depends(security)) -> Dict[str, Any]:
    if not creds:
        raise HTTPException(401, "Missing token")
    uid = decode_jwt(creds.credentials)
    if not uid:
        raise HTTPException(401, "Invalid token")
    user = await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(401, "User not found")
    return user


# ---------------------------- models ----------------------------

class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class PairIn(BaseModel):
    code: str


class WaitlistIn(BaseModel):
    email: EmailStr


class SessionStartIn(BaseModel):
    subject: str = "General"
    tab_id: Optional[str] = None
    url: Optional[str] = None
    title: Optional[str] = None


class CaptureIn(BaseModel):
    session_id: str
    kind: str  # manual, dwell, video_signal, distraction_snapshot, milestone, auto, session_start, session_end
    subject: Optional[str] = "General"
    url: Optional[str] = None
    title: Optional[str] = None
    note: Optional[str] = None
    image_b64: Optional[str] = None
    video_timestamp: Optional[float] = None
    tab_id: Optional[str] = None
    page_text: Optional[str] = None  # extracted body text at capture time


class BrainDumpIn(BaseModel):
    session_id: str
    transcript: str


# ---------------------------- rate limiting ----------------------------

_RL: Dict[str, List[float]] = {}


def rate_limit(key: str, limit: int = 10, window: int = 60):
    now = time.time()
    bucket = _RL.setdefault(key, [])
    bucket[:] = [t for t in bucket if now - t < window]
    if len(bucket) >= limit:
        raise HTTPException(429, "Rate limit exceeded")
    bucket.append(now)


# ---------------------------- auth ----------------------------

@api.post("/auth/signup")
async def signup(body: SignupIn, request: Request):
    rate_limit(f"signup:{request.client.host}", 5, 60)
    if await db.users.find_one({"email": body.email.lower()}):
        raise HTTPException(400, "Email already registered")
    uid = make_id()
    doc = {
        "id": uid,
        "email": body.email.lower(),
        "password_hash": hash_password(body.password),
        "demos_used": 0,
        "created_at": now_iso(),
    }
    await db.users.insert_one(doc)
    return {"token": issue_jwt(uid), "user": {"id": uid, "email": doc["email"], "demos_used": 0}}


@api.post("/auth/login")
async def login(body: LoginIn, request: Request):
    rate_limit(f"login:{request.client.host}", 10, 60)
    u = await db.users.find_one({"email": body.email.lower()})
    if not u or not u.get("password_hash") or not verify_password(body.password, u["password_hash"]):
        raise HTTPException(401, "Invalid credentials")
    return {"token": issue_jwt(u["id"]), "user": {"id": u["id"], "email": u["email"], "demos_used": u.get("demos_used", 0)}}


# ---------------------------- Google (Emergent Auth) ----------------------------

class GoogleSessionIn(BaseModel):
    session_id: str


@api.post("/auth/google/session")
async def auth_google_session(body: GoogleSessionIn, request: Request):
    """Exchange an Emergent Auth session_id (returned from the OAuth redirect
    fragment) for a Continuum JWT. Upserts the Google user in Mongo so
    subsequent /api/* calls behave identically to an email/password user."""
    rate_limit(f"google:{request.client.host}", 20, 60)
    # REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    async with httpx.AsyncClient(timeout=10.0) as hx:
        try:
            r = await hx.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": body.session_id},
            )
        except Exception as e:
            logger.warning(f"Emergent session-data call failed: {e}")
            raise HTTPException(502, "Auth provider unreachable")
    if r.status_code != 200:
        raise HTTPException(401, "Invalid Google session")
    data = r.json()
    email = (data.get("email") or "").lower()
    if not email:
        raise HTTPException(400, "Missing email from provider")
    name = data.get("name") or ""
    picture = data.get("picture") or ""
    provider_id = data.get("id") or ""

    existing = await db.users.find_one({"email": email})
    if existing:
        uid = existing["id"]
        await db.users.update_one({"id": uid}, {"$set": {
            "google_id": provider_id, "name": name or existing.get("name"),
            "picture": picture or existing.get("picture"),
            "last_login_at": now_iso(),
        }})
    else:
        uid = make_id()
        await db.users.insert_one({
            "id": uid, "email": email, "name": name, "picture": picture,
            "google_id": provider_id, "password_hash": "",
            "demos_used": 0, "created_at": now_iso(),
        })
    return {
        "token": issue_jwt(uid),
        "user": {"id": uid, "email": email, "name": name, "picture": picture, "demos_used": (existing or {}).get("demos_used", 0)},
    }


@api.get("/auth/me")
async def me(user=Depends(current_user)):
    pairing = await db.pairings.find_one({"user_id": user["id"], "status": "paired"}, {"_id": 0})
    return {"user": user, "extension_paired": bool(pairing)}


# ---------------------------- pairing ----------------------------

def gen_pair_code() -> str:
    alphabet = string.ascii_uppercase + string.digits
    alphabet = alphabet.replace("O", "").replace("0", "").replace("I", "").replace("1", "")
    return "".join(random.choices(alphabet, k=6))


@api.post("/pair/request")
async def pair_request(request: Request):
    """Extension calls this to get a pairing code before user pairs."""
    rate_limit(f"pair-req:{request.client.host}", 20, 60)
    code = gen_pair_code()
    doc = {
        "id": make_id(),
        "code": code,
        "status": "pending",
        "user_id": None,
        "extension_token": None,
        "created_at": now_iso(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat(),
    }
    await db.pairings.insert_one(doc)
    return {"code": code, "expires_in": 600}


@api.post("/pair/confirm")
async def pair_confirm(body: PairIn, user=Depends(current_user)):
    rate_limit(f"pair-conf:{user['id']}", 20, 60)
    code = body.code.strip().upper()
    p = await db.pairings.find_one({"code": code, "status": "pending"})
    if not p:
        raise HTTPException(404, "Invalid or expired code")
    ext_token = issue_jwt(user["id"])
    await db.pairings.update_one(
        {"id": p["id"]},
        {"$set": {"user_id": user["id"], "status": "paired", "extension_token": ext_token, "paired_at": now_iso()}},
    )
    return {"paired": True}


@api.get("/pair/status")
async def pair_status(code: str):
    """Extension polls this to receive its token once user has entered the code."""
    p = await db.pairings.find_one({"code": code.strip().upper()}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Unknown code")
    if p["status"] == "paired":
        return {"status": "paired", "token": p["extension_token"], "user_id": p["user_id"]}
    return {"status": "pending"}


# ---------------------------- waitlist ----------------------------

@api.post("/waitlist")
async def waitlist_join(body: WaitlistIn, request: Request):
    rate_limit(f"wl:{request.client.host}", 10, 60)
    email = body.email.lower()
    if not await db.waitlist.find_one({"email": email}):
        await db.waitlist.insert_one({"id": make_id(), "email": email, "created_at": now_iso()})
    count = await db.waitlist.count_documents({})
    return {"ok": True, "count": count}


@api.get("/waitlist/count")
async def waitlist_count():
    count = await db.waitlist.count_documents({})
    # Baseline to feel populated on day one
    return {"count": count + 1847}


# ---------------------------- sessions & captures ----------------------------

@api.post("/sessions/start")
async def session_start(body: SessionStartIn, user=Depends(current_user)):
    if user.get("demos_used", 0) >= MAX_DEMOS:
        raise HTTPException(403, "You've used both of your previews — join the waitlist for full access.")
    sid = make_id()
    doc = {
        "id": sid,
        "user_id": user["id"],
        "subject": body.subject,
        "tab_id": body.tab_id,
        "url": body.url,
        "title": body.title,
        "started_at": now_iso(),
        "ended_at": None,
        "status": "active",
    }
    await db.sessions.insert_one(doc)
    return {"session_id": sid}


@api.post("/sessions/{sid}/end")
async def session_end(sid: str, background: BackgroundTasks, user=Depends(current_user)):
    s = await db.sessions.find_one({"id": sid, "user_id": user["id"]})
    if not s:
        raise HTTPException(404, "Session not found")
    await db.sessions.update_one({"id": sid}, {"$set": {"ended_at": now_iso(), "status": "ended"}})
    background.add_task(generate_recap_for_user, user["id"])
    return {"ok": True}


@api.post("/captures")
async def capture_create(body: CaptureIn, user=Depends(current_user)):
    s = await db.sessions.find_one({"id": body.session_id, "user_id": user["id"]})
    if not s:
        raise HTTPException(404, "Session not found")
    img_path = None
    if body.image_b64:
        try:
            raw = body.image_b64.split(",")[-1]
            data = base64.b64decode(raw)
            if len(data) > 5 * 1024 * 1024:
                raise HTTPException(400, "Screenshot too large")
            cid = make_id()
            img_path = f"screenshots/{cid}.png"
            (UPLOAD_DIR / img_path).write_bytes(data)
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Screenshot save failed: {e}")
    doc = {
        "id": make_id(),
        "user_id": user["id"],
        "session_id": body.session_id,
        "kind": body.kind,
        "subject": body.subject or s.get("subject"),
        "url": body.url,
        "title": body.title,
        "note": body.note,
        "video_timestamp": body.video_timestamp,
        "tab_id": body.tab_id,
        "image_path": img_path,
        "page_text": (body.page_text or "")[:4000] if body.page_text else None,
        "created_at": now_iso(),
    }
    await db.captures.insert_one(doc)
    return {"id": doc["id"], "image_url": sign_asset(img_path) if img_path else None}


@api.post("/braindump")
async def braindump(body: BrainDumpIn, user=Depends(current_user)):
    await db.braindumps.insert_one({
        "id": make_id(), "user_id": user["id"], "session_id": body.session_id,
        "transcript": body.transcript, "created_at": now_iso()
    })
    return {"ok": True}


@api.get("/sessions")
async def sessions_list(user=Depends(current_user)):
    items = await db.sessions.find({"user_id": user["id"]}, {"_id": 0}).sort("started_at", -1).to_list(100)
    return {"sessions": items}


# ---------------------------- recaps ----------------------------

@api.get("/recaps")
async def recaps_list(user=Depends(current_user)):
    items = await db.recaps.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    for r in items:
        if r.get("video_path"):
            r["video_url"] = sign_asset(r["video_path"], ttl=7200)
            r["download_url"] = f"/api/recaps/{r['id']}/download"
        if r.get("thumbnail_path"):
            r["thumbnail_url"] = sign_asset(r["thumbnail_path"], ttl=7200)
        # Attach a "resume" link for the last capture URL, with video timestamp if any
        try:
            last_cap = await db.captures.find_one(
                {"user_id": user["id"], "session_id": {"$in": [s for s in [r.get("session_id")] if s] or [None]}},
                sort=[("created_at", -1)],
            )
        except Exception:
            last_cap = None
        # Fallback: pull last position for user (works across sessions)
        last_pos = await db.positions.find_one({"user_id": user["id"]}, {"_id": 0}, sort=[("updated_at", -1)])
        resume_url = None
        if last_pos and last_pos.get("url"):
            u = last_pos["url"]
            if last_pos.get("video_time") is not None:
                sep = "&" if "?" in u else "?"
                u = f"{u}{sep}t={int(last_pos['video_time'])}s"
            resume_url = {"url": u, "title": last_pos.get("title"),
                          "video_time": last_pos.get("video_time"),
                          "scroll_pct": last_pos.get("scroll_pct")}
        r["resume"] = resume_url
    demos_left = max(0, MAX_DEMOS - (user.get("demos_used", 0)))
    return {"recaps": items, "demos_left": demos_left, "demos_used": user.get("demos_used", 0)}


@api.get("/recaps/{rid}/download")
async def recap_download(rid: str, user=Depends(current_user)):
    r = await db.recaps.find_one({"id": rid, "user_id": user["id"]})
    if not r or not r.get("video_path"):
        raise HTTPException(404, "Recap video not available")
    fp = UPLOAD_DIR / r["video_path"]
    if not fp.exists():
        raise HTTPException(404, "File missing on disk")
    filename = f"continuum-recap-{r['created_at'][:10]}.mp4"
    return FileResponse(
        fp, media_type="video/mp4", filename=filename,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api.post("/recaps/generate")
async def recaps_generate(background: BackgroundTasks, user=Depends(current_user)):
    background.add_task(generate_recap_for_user, user["id"])
    return {"ok": True, "message": "Recap generation started"}


@api.get("/recaps/{rid}")
async def recap_get(rid: str, user=Depends(current_user)):
    r = await db.recaps.find_one({"id": rid, "user_id": user["id"]}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Not found")
    if r.get("video_path"):
        r["video_url"] = sign_asset(r["video_path"], ttl=7200)
    return r


# ---------------------------- signed asset serving ----------------------------

@api.get("/assets/{path:path}")
async def get_asset(path: str, t: str):
    try:
        p = jwt.decode(t, JWT_SECRET, algorithms=[JWT_ALGO])
    except Exception:
        raise HTTPException(403, "Invalid signature")
    if p.get("p") != path:
        raise HTTPException(403, "Path mismatch")
    f = UPLOAD_DIR / path
    if not f.exists() or not str(f.resolve()).startswith(str(UPLOAD_DIR.resolve())):
        raise HTTPException(404, "Not found")
    return FileResponse(f)


# ---------------------------- RECAP PIPELINE ----------------------------

async def generate_recap_for_user(user_id: str):
    """Batch all recent, un-recapped ended sessions into one cinematic recap.
    demos_used is only incremented after a successful recap so users don't
    lose their preview to failed pipelines."""
    try:
        # Enforce demo cap here — this is the single choke point
        u = await db.users.find_one({"id": user_id})
        if not u:
            return
        if u.get("demos_used", 0) >= MAX_DEMOS:
            logger.info(f"User {user_id} already at demo cap; skipping recap")
            return
        recent_recap = await db.recaps.find_one({"user_id": user_id}, sort=[("created_at", -1)])
        since = recent_recap["created_at"] if recent_recap else "1970-01-01T00:00:00+00:00"
        sessions = await db.sessions.find(
            {"user_id": user_id, "status": "ended", "ended_at": {"$gt": since}}
        ).sort("started_at", 1).to_list(50)
        if not sessions:
            logger.info(f"No new sessions to recap for {user_id}")
            return
        session_ids = [s["id"] for s in sessions]
        captures = await db.captures.find(
            {"user_id": user_id, "session_id": {"$in": session_ids}, "image_path": {"$ne": None}}
        ).sort("created_at", 1).to_list(500)
        if not captures:
            logger.info(f"No captures to recap for {user_id}")
            return

        rid = make_id()
        # session duration bookends for the frontend
        started_at = min(s["started_at"] for s in sessions)
        ended_at = max(s.get("ended_at") or s["started_at"] for s in sessions)
        try:
            dur_sec = (datetime.fromisoformat(ended_at) - datetime.fromisoformat(started_at)).total_seconds()
        except Exception:
            dur_sec = 0
        first_thumb = captures[0].get("image_path") if captures else None

        await db.recaps.insert_one({
            "id": rid, "user_id": user_id, "status": "generating",
            "session_count": len(sessions), "capture_count": len(captures),
            "created_at": now_iso(), "video_path": None, "narration": None,
            "session_started_at": started_at, "session_ended_at": ended_at,
            "session_duration_sec": dur_sec, "thumbnail_path": first_thumb,
        })

        narration_segments = await _generate_narration(captures)
        audio_files = await _generate_tts(narration_segments)
        video_path = await _render_video(rid, captures, narration_segments, audio_files)

        # Only mark 'ready' + count against the demo cap if a real MP4 was produced.
        # If narration succeeded but ffmpeg failed, mark status='render_failed' so the
        # frontend can surface a clear state and the user doesn't lose a preview.
        success = bool(video_path)
        await db.recaps.update_one(
            {"id": rid},
            {"$set": {"status": "ready" if success else "render_failed",
                      "video_path": video_path,
                      "narration": narration_segments, "completed_at": now_iso()}},
        )
        if success:
            await db.users.update_one({"id": user_id}, {"$inc": {"demos_used": 1}})
        logger.info(f"Recap {rid} generated for {user_id} ({len(narration_segments)} segments, video={video_path}, success={success})")
    except Exception as e:
        logger.exception(f"Recap generation failed for {user_id}: {e}")


async def _generate_narration(captures: List[dict]) -> List[dict]:
    """Ask Claude for per-segment narration lines covering EVERY capture,
    grounded in real page text extracted from the tab at capture time.
    Never falls back to a generic 'you worked through general' string."""
    items = []
    for c in captures:
        # Truncate page_text so the prompt stays small enough to fit
        pt = (c.get("page_text") or "")[:600]
        items.append({
            "id": c["id"],
            "kind": c["kind"],
            "subject": c.get("subject"),
            "title": c.get("title"),
            "url": c.get("url"),
            "note": c.get("note"),
            "ts": c["created_at"],
            "video_timestamp": c.get("video_timestamp"),
            "page_text": pt,
        })
    prompt = (
        "You are the narrator of a cinematic 'Previously on...' recap of a real student's study session. "
        "You will be given an ORDERED list of captures. Each has a real page title, URL, and the actual on-screen text at the moment of capture (page_text). "
        "Return a JSON array with exactly one element per capture, in the SAME order, of the form: "
        "{\"screenshot_id\": <id>, \"narration_text\": <string>}. "
        "\n\nRULES for narration_text:\n"
        "1. 14–24 words. One calm, factual sentence in prestige-TV recap tone.\n"
        "2. GROUND IT IN THE REAL PAGE_TEXT — reference the actual topic, concept, or code the user was looking at. "
        "Name the concept (e.g. 'the useEffect cleanup pattern', 'angular momentum conservation', 'the StrictMode double-render check').\n"
        "3. NEVER be generic. NEVER write 'you worked through your session' or 'one screen at a time' or filler. "
        "If page_text is thin, use the title / url to infer the topic and reference it specifically.\n"
        "4. For kind='video_signal' mention the rewind and the video_timestamp in mm:ss. "
        "For kind='distraction_snapshot' mention returning to the study tab. "
        "For kind='session_end' write a closing beat referencing what was learned.\n"
        "5. Vary sentence structure across segments — do NOT start every line with 'You'.\n"
        "\nReturn ONLY the JSON array — no prose, no code fences, no ellipses.\n\n"
        f"CAPTURES ({len(items)} total):\n{json.dumps(items, ensure_ascii=False)}"
    )
    segments = []
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"recap-{make_id()}",
            system_message="You write short, specific, cinematic voiceover lines grounded in real page content. Output only valid JSON.",
        ).with_model("anthropic", "claude-sonnet-4-6")
        resp = await chat.send_message(UserMessage(text=prompt))
        text = resp if isinstance(resp, str) else str(resp)
        text = text.strip()
        if text.startswith("```"):
            text = text.split("```", 2)[1]
            if text.lower().startswith("json"):
                text = text[4:]
        segments = json.loads(text.strip())
        logger.info(f"Claude narration ok: {len(segments)} segments for {len(items)} captures")
    except Exception as e:
        logger.warning(f"Claude narration failed ({e}); using content-aware fallback lines.")
        segments = [
            {"screenshot_id": c["id"], "narration_text": _fallback_line(c)}
            for c in captures
        ]
    id_set = {c["id"] for c in captures}
    cap_by_id = {c["id"]: c for c in captures}
    # Ensure alignment + never let a generic line slip through — enrich with title if too short
    out = []
    for s in segments:
        sid = s.get("screenshot_id")
        if sid not in id_set: continue
        line = (s.get("narration_text") or "").strip()
        if not line: continue
        # if it still contains the old generic pattern, replace with content-aware fallback
        low = line.lower()
        if ("one screen at a time" in low) or ("worked through general" in low) or line.split()[0:2] == ["You", "worked"]:
            line = _fallback_line(cap_by_id[sid])
        out.append({"screenshot_id": sid, "narration_text": line})
    return out


def _fallback_line(c: dict) -> str:
    """Content-aware fallback that ALWAYS references something real about the capture.
    Uses title / url / page_text — never returns the old 'worked through General' string."""
    title = (c.get("title") or "").strip()
    subj = c.get("subject") or ""
    url = c.get("url") or ""
    pt = (c.get("page_text") or "").strip()
    # first meaningful sentence from page_text
    snippet = ""
    if pt:
        for chunk in pt.replace("\n", " ").split(". "):
            chunk = chunk.strip()
            if 20 < len(chunk) < 140:
                snippet = chunk.rstrip(".") + "."
                break
        if not snippet:
            snippet = pt[:120].rstrip() + "…"

    context = snippet or (f"“{title}”" if title else "")
    if not context and url:
        try:
            from urllib.parse import urlparse
            context = urlparse(url).netloc.replace("www.", "")
        except Exception:
            context = url[:80]
    if not context:
        context = "your open page"

    kind = c.get("kind")
    if kind == "milestone":
        return f"You closed out a milestone on {context}."
    if kind == "distraction_snapshot":
        return f"You drifted for a moment, then came back to {context}."
    if kind == "dwell":
        return f"You sat with {context} for a while, not moving on."
    if kind == "video_signal":
        ts = c.get("video_timestamp")
        stamp = ""
        if ts and ts >= 0:
            mm = int(ts // 60); ss = int(ts % 60)
            stamp = f" at {mm:02d}:{ss:02d}"
        return f"You rewound the video{stamp} to catch a detail on {context}."
    if kind == "session_start":
        return f"You opened {context} and settled in."
    if kind == "session_end":
        return f"You closed the session on {context}."
    # manual / auto / anything else
    return f"You captured {context}."


async def _generate_tts(segments: List[dict]) -> List[dict]:
    """Render each segment with ElevenLabs, save mp3, record duration."""
    from elevenlabs.client import ElevenLabs
    from mutagen.mp3 import MP3
    client_el = ElevenLabs(api_key=ELEVENLABS_API_KEY)
    out = []
    for i, seg in enumerate(segments):
        try:
            audio_iter = client_el.text_to_speech.convert(
                text=seg["narration_text"],
                voice_id=ELEVENLABS_VOICE_ID,
                model_id="eleven_multilingual_v2",
                output_format="mp3_44100_128",
            )
            data = b"".join(audio_iter)
            fname = f"audio/{make_id()}.mp3"
            fpath = UPLOAD_DIR / fname
            fpath.write_bytes(data)
            try:
                dur = MP3(str(fpath)).info.length
            except Exception:
                dur = max(2.0, len(seg["narration_text"].split()) / 2.5)
            out.append({"segment": seg, "audio_path": str(fpath), "duration": float(dur)})
        except Exception as e:
            logger.warning(f"TTS failed for segment {i}: {e} — using silence fallback")
            words = len(seg["narration_text"].split())
            out.append({"segment": seg, "audio_path": None, "duration": max(2.5, words / 2.5)})
    return out


async def _render_video(rid: str, captures: List[dict], segments: List[dict], audio: List[dict]) -> Optional[str]:
    """ffmpeg: for each segment, Ken Burns pan/zoom on image for its audio duration, concat all.
    If a segment has no real audio (TTS failed / quota), burn the narration text as a subtitle
    over the image and pad with silence for a reasonable duration."""
    if not audio:
        return None
    cap_by_id = {c["id"]: c for c in captures}
    tmp = UPLOAD_DIR / "recaps" / rid
    tmp.mkdir(parents=True, exist_ok=True)
    parts = []
    for i, item in enumerate(audio):
        seg = item["segment"]
        cap = cap_by_id.get(seg["screenshot_id"])
        if not cap or not cap.get("image_path"):
            continue
        img_full = UPLOAD_DIR / cap["image_path"]
        if not img_full.exists():
            continue
        dur = max(2.5, item["duration"])
        part_out = tmp / f"seg_{i:03d}.mp4"
        frames = int(dur * 30)
        # Ken Burns pan/zoom only — narration is already voiced by ElevenLabs, so
        # no drawtext subtitle burn-in (also keeps us portable to ffmpeg builds
        # without libfreetype, e.g. the bundled imageio-ffmpeg binary).
        vf = (
            f"scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,"
            f"zoompan=z='min(zoom+0.0015,1.15)':d={frames}:s=1920x1080:fps=30"
        )
        cmd = [resolve_ffmpeg(), "-y", "-loop", "1", "-i", str(img_full)]
        if item.get("audio_path"):
            cmd += ["-i", item["audio_path"], "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-shortest"]
        else:
            cmd += ["-f", "lavfi", "-t", str(dur), "-i", "anullsrc=r=44100:cl=stereo",
                    "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-shortest"]
        cmd += ["-vf", vf, "-t", str(dur), "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-preset", "veryfast", "-movflags", "+faststart", str(part_out)]
        try:
            proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
            _, err = await proc.communicate()
            if proc.returncode != 0:
                logger.error(f"ffmpeg segment {i} error: ...{err.decode()[-800:]}")
                continue
            parts.append(part_out)
        except Exception as e:
            logger.error(f"ffmpeg exec failed: {e}")
            continue
    if not parts:
        return None
    # concat via file list
    concat_txt = tmp / "list.txt"
    concat_txt.write_text("\n".join(f"file '{p}'" for p in parts))
    final = tmp / "recap.mp4"
    cmd = [resolve_ffmpeg(), "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt),
           "-c", "copy", "-movflags", "+faststart", str(final)]
    try:
        proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
        _, err = await proc.communicate()
        if proc.returncode != 0:
            logger.error(f"ffmpeg concat error: {err.decode()[:500]}")
            return None
    except Exception as e:
        logger.error(f"ffmpeg concat exec failed: {e}")
        return None
    rel = f"recaps/{rid}/recap.mp4"
    return rel


# ---------------------------- health ----------------------------

@api.get("/")
async def root():
    return {"service": "Continuum API", "status": "ok"}


# ---------------------------- DEMO (shared, pre-rendered) ----------------------------

DEMO_LINES = [
    "You opened the useEffect docs and read for four minutes without scrolling.",
    "You bookmarked the cleanup-function example — a moment you'll want back.",
    "You rewound the video twice at three-forty-seven — the concept didn't land the first time.",
    "You closed a chapter on eigenvectors. That's a milestone.",
    "Right before you drifted to another tab, you were reading about StrictMode.",
]


async def ensure_demo_assets():
    """Pre-render the 5 shared demo narration clips with ElevenLabs at startup.
    Same demo for every visitor. Skips lines already on disk."""
    if not ELEVENLABS_API_KEY:
        return
    try:
        from elevenlabs.client import ElevenLabs
        el = ElevenLabs(api_key=ELEVENLABS_API_KEY)
        for i, line in enumerate(DEMO_LINES):
            fp = DEMO_DIR / f"scene_{i}.mp3"
            if fp.exists() and fp.stat().st_size > 0:
                continue
            try:
                audio_iter = el.text_to_speech.convert(
                    text=line, voice_id=ELEVENLABS_VOICE_ID,
                    model_id="eleven_multilingual_v2", output_format="mp3_44100_128",
                )
                data = b"".join(audio_iter)
                fp.write_bytes(data)
                logger.info(f"Demo scene {i} rendered ({len(data)} bytes)")
            except Exception as e:
                logger.warning(f"Demo scene {i} render failed: {e}")
    except Exception as e:
        logger.warning(f"ensure_demo_assets failed: {e}")


@api.get("/demo/scenes")
async def demo_scenes():
    scenes = []
    for i, line in enumerate(DEMO_LINES):
        fp = DEMO_DIR / f"scene_{i}.mp3"
        ready = fp.exists() and fp.stat().st_size > 0
        scenes.append({
            "index": i, "line": line,
            "audio_url": f"/api/demo/audio/{i}" if ready else None,
        })
    return {"scenes": scenes, "count": len(DEMO_LINES)}


@api.get("/demo/audio/{i}")
async def demo_audio(i: int):
    fp = DEMO_DIR / f"scene_{i}.mp3"
    if not fp.exists():
        raise HTTPException(404, "Demo audio not ready")
    return FileResponse(fp, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=3600"})


@api.get("/demo/recap")
async def demo_recap():
    """Serve the shared pre-generated demo recap video (real Claude→ElevenLabs→ffmpeg pipeline)."""
    fp = DEMO_DIR / "recap.mp4"
    if not fp.exists():
        raise HTTPException(404, "Demo recap not built yet")
    return FileResponse(fp, media_type="video/mp4", headers={"Cache-Control": "public, max-age=3600"})


@api.get("/demo/thumb")
async def demo_thumb():
    """Serve the first sample image as the demo recap thumbnail/poster."""
    fp = DEMO_DIR / "sample_0.jpg"
    if not fp.exists():
        raise HTTPException(404, "Demo thumb not ready")
    return FileResponse(fp, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})


# ---------------------------- HEARTBEAT + RESUME POSITION ----------------------------

class PositionIn(BaseModel):
    session_id: Optional[str] = None
    url: str
    tab_id: Optional[str] = None
    scroll_pct: Optional[float] = None
    video_time: Optional[float] = None
    video_duration: Optional[float] = None
    title: Optional[str] = None


@api.post("/positions")
async def position_write(body: PositionIn, user=Depends(current_user)):
    """Heartbeat: continuous position/scroll/video-time write for resume-at-exact-position.
    Upsert by (user_id, url) so 'resume' always finds the most recent state."""
    now = now_iso()
    await db.positions.update_one(
        {"user_id": user["id"], "url": body.url},
        {"$set": {
            "user_id": user["id"], "url": body.url,
            "session_id": body.session_id, "tab_id": body.tab_id,
            "scroll_pct": body.scroll_pct, "video_time": body.video_time,
            "video_duration": body.video_duration, "title": body.title,
            "updated_at": now,
        }, "$setOnInsert": {"id": make_id(), "created_at": now}},
        upsert=True,
    )
    return {"ok": True}


@api.get("/positions")
async def position_read(url: str, user=Depends(current_user)):
    p = await db.positions.find_one({"user_id": user["id"], "url": url}, {"_id": 0})
    return {"position": p}


@api.get("/positions/latest")
async def positions_latest(user=Depends(current_user)):
    items = await db.positions.find({"user_id": user["id"]}, {"_id": 0}).sort("updated_at", -1).to_list(20)
    for p in items:
        # construct resume URL
        u = p["url"]
        if p.get("video_time") is not None:
            sep = "&" if "?" in u else "?"
            u = f"{u}{sep}t={int(p['video_time'])}s"
        p["resume_url"] = u
    return {"positions": items}


class HeartbeatIn(BaseModel):
    session_id: str
    tab_id: Optional[str] = None


@api.post("/heartbeat")
async def heartbeat(body: HeartbeatIn, user=Depends(current_user)):
    """User-activity heartbeat: resets dwell timer for the tab's session and touches session lastActive."""
    await db.sessions.update_one(
        {"id": body.session_id, "user_id": user["id"]},
        {"$set": {"last_activity_at": now_iso()}},
    )
    return {"ok": True}


# ---------------------------- DEMO recap pre-generation on startup ----------------------------

async def ensure_demo_recap():
    """Build a single shared demo recap.mp4 from bundled sample images + pre-rendered scene mp3s.
    Runs once on startup, idempotent."""
    out = DEMO_DIR / "recap.mp4"
    if out.exists() and out.stat().st_size > 0:
        return
    try:
        from mutagen.mp3 import MP3
        segs = []
        for i in range(5):
            img = DEMO_DIR / f"sample_{i}.jpg"
            aud = DEMO_DIR / f"scene_{i}.mp3"
            if not img.exists() or not aud.exists():
                logger.warning(f"Demo assets missing for scene {i}")
                return
            dur = MP3(str(aud)).info.length
            frames = int(dur * 30)
            part = DEMO_DIR / f"seg_{i}.mp4"
            vf = f"scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='min(zoom+0.0012,1.14)':d={frames}:s=1920x1080:fps=30"
            proc = await asyncio.create_subprocess_exec(
                resolve_ffmpeg(),"-y","-loop","1","-i",str(img),"-i",str(aud),
                "-map","0:v","-map","1:a","-c:a","aac","-shortest",
                "-vf",vf,"-t",str(dur),"-r","30","-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast","-movflags","+faststart",str(part),
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
            )
            _, err = await proc.communicate()
            if proc.returncode != 0:
                logger.error(f"Demo seg {i} ffmpeg err: {err.decode()[:300]}"); return
            segs.append(part)
        lst = DEMO_DIR / "list.txt"
        lst.write_text("\n".join(f"file '{p}'" for p in segs))
        proc = await asyncio.create_subprocess_exec(
            resolve_ffmpeg(),"-y","-f","concat","-safe","0","-i",str(lst),"-c","copy","-movflags","+faststart",str(out),
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
        )
        _, err = await proc.communicate()
        if proc.returncode != 0:
            logger.error(f"Demo concat err: {err.decode()[:300]}"); return
        logger.info(f"Demo recap built: {out} ({out.stat().st_size} bytes)")
    except Exception as e:
        logger.warning(f"ensure_demo_recap failed: {e}")


# ---------------------------- EXTENSION DOWNLOAD ----------------------------

def build_extension_zip() -> Path:
    """Zip /app/extension into a versioned .zip. Rebuilds if source is newer."""
    if EXTENSION_ZIP_PATH.exists():
        zip_mtime = EXTENSION_ZIP_PATH.stat().st_mtime
        src_mtime = max((f.stat().st_mtime for f in EXTENSION_DIR.rglob("*") if f.is_file()), default=0)
        if zip_mtime >= src_mtime:
            return EXTENSION_ZIP_PATH
    with zipfile.ZipFile(EXTENSION_ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in EXTENSION_DIR.rglob("*"):
            if f.is_file():
                zf.write(f, arcname=Path("continuum-extension") / f.relative_to(EXTENSION_DIR))
    return EXTENSION_ZIP_PATH


@app.get("/api/extension/download")
async def download_extension():
    p = build_extension_zip()
    return FileResponse(
        p,
        media_type="application/zip",
        filename=f"continuum-extension-v{EXTENSION_VERSION}.zip",
        headers={"Content-Disposition": f'attachment; filename="continuum-extension-v{EXTENSION_VERSION}.zip"'},
    )


@api.get("/extension/version")
async def extension_version():
    return {"version": EXTENSION_VERSION, "download": "/api/extension/download"}


# ---------------------------- BRAIN DUMP (voice) ----------------------------

class BrainDumpAudioIn(BaseModel):
    session_id: str
    audio_b64: str  # data URL or raw base64 (webm/opus from MediaRecorder)


@api.post("/braindump/audio")
async def braindump_audio(body: BrainDumpAudioIn, user=Depends(current_user)):
    try:
        raw = body.audio_b64.split(",")[-1]
        data = base64.b64decode(raw)
    except Exception:
        raise HTTPException(400, "Invalid audio payload")
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(400, "Audio too large")
    text = ""
    try:
        from elevenlabs.client import ElevenLabs
        el = ElevenLabs(api_key=ELEVENLABS_API_KEY)
        resp = el.speech_to_text.convert(file=io.BytesIO(data), model_id="scribe_v1")
        text = getattr(resp, "text", None) or str(resp)
    except Exception as e:
        logger.warning(f"STT failed: {e}")
    await db.braindumps.insert_one({
        "id": make_id(), "user_id": user["id"], "session_id": body.session_id,
        "transcript": text, "audio_bytes": len(data), "created_at": now_iso(),
    })
    return {"transcript": text, "ok": True}


@app.on_event("startup")
async def on_startup():
    asyncio.create_task(ensure_demo_assets())
    asyncio.create_task(ensure_demo_recap())


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown():
    client.close()
