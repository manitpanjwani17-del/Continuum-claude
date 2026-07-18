"""Continuum backend tests — iteration 4.
Covers the review request:
- LONG-VIDEO (no cap on narration length; every capture covered)
- demos_used timing (only after successful recap; cap enforcement)
- /api/recaps/{id}/download (auth required, correct headers, size)
- thumbnail_url on recaps and demo thumb endpoint
- session_started_at / session_ended_at / session_duration_sec
- canonical recap fields
"""
import base64
import os
import time
import uuid
from typing import Optional

import pytest
import requests

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

# 1x1 transparent PNG
PNG_B64 = base64.b64encode(
    bytes.fromhex(
        "89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C489"
        "0000000A49444154789C6300010000000500010D0A2DB40000000049454E44AE426082"
    )
).decode()


def _rand_email(prefix: str = "qa+longrecap") -> str:
    return f"{prefix}+{uuid.uuid4().hex[:8]}@ct.dev"


def _signup() -> dict:
    email = _rand_email()
    r = requests.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"}, timeout=30)
    assert r.status_code == 200, r.text
    d = r.json()
    return {"email": email, "token": d["token"], "id": d["user"]["id"], "headers": {"Authorization": f"Bearer {d['token']}", "Content-Type": "application/json"}}


def _post_captures(sid: str, headers: dict, n: int, subject: str = "React"):
    ids = []
    for i in range(n):
        kinds = ["manual", "dwell", "video_signal", "distraction_snapshot", "milestone"]
        kind = kinds[i % len(kinds)]
        payload = {
            "session_id": sid,
            "kind": kind,
            "subject": subject,
            "note": f"segment #{i+1} — {subject} step {i+1}",
            "image_b64": PNG_B64,
            "title": f"{subject} lesson {i+1}",
            "url": f"https://example.com/{subject.lower()}/{i+1}",
        }
        r = requests.post(f"{API}/captures", json=payload, headers=headers, timeout=30)
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
    return ids


def _run_full_recap(subject: str, n_captures: int) -> tuple[dict, dict]:
    """Signup fresh user, run a session with n captures, wait for recap ready. Return (user, recap)."""
    u = _signup()
    h = u["headers"]
    st = requests.post(f"{API}/sessions/start", json={"subject": subject}, headers=h, timeout=30)
    assert st.status_code == 200, st.text
    sid = st.json()["session_id"]
    _post_captures(sid, h, n_captures, subject)
    en = requests.post(f"{API}/sessions/{sid}/end", headers=h, timeout=30)
    assert en.status_code == 200
    # Poll for status=ready up to 150s (Claude + ElevenLabs + ffmpeg for many segments)
    recap: Optional[dict] = None
    deadline = time.time() + 180
    while time.time() < deadline:
        rl = requests.get(f"{API}/recaps", headers=h, timeout=30)
        assert rl.status_code == 200
        rs = rl.json().get("recaps", [])
        if rs and rs[0].get("status") == "ready":
            recap = rs[0]
            break
        time.sleep(5)
    assert recap is not None, f"recap not ready in 180s for {subject}"
    return u, recap


# ---------------------------- LONG-VIDEO / NO CAP ----------------------------
class TestLongRecapNoCap:
    """12 captures → narration must contain all 12 screenshot_ids."""

    def test_narration_covers_all_12(self):
        u, recap = _run_full_recap("LongVideo", 12)
        narration = recap.get("narration")
        assert isinstance(narration, list), f"narration not list: {type(narration)}"
        assert len(narration) == 12, f"expected 12 narration entries, got {len(narration)}: {[s.get('screenshot_id') for s in narration]}"
        for seg in narration:
            assert seg.get("screenshot_id")
            assert isinstance(seg.get("narration_text"), str) and len(seg["narration_text"]) > 0


# ---------------------------- DEMOS_USED TIMING ----------------------------
class TestDemosUsedTiming:
    def test_demos_used_only_after_successful_recap(self):
        u = _signup()
        h = u["headers"]
        # fresh user starts at 0
        me = requests.get(f"{API}/auth/me", headers=h).json()["user"]
        assert me["demos_used"] == 0

        # start + captures + end
        st = requests.post(f"{API}/sessions/start", json={"subject": "S"}, headers=h)
        assert st.status_code == 200
        sid = st.json()["session_id"]
        _post_captures(sid, h, 2)

        # BEFORE end -> still 0
        me = requests.get(f"{API}/auth/me", headers=h).json()["user"]
        assert me["demos_used"] == 0

        en = requests.post(f"{API}/sessions/{sid}/end", headers=h)
        assert en.status_code == 200

        # Immediately after end, before recap completes, demos_used should still be 0
        # (recap runs in background; we allow a tiny window)
        me_immediate = requests.get(f"{API}/auth/me", headers=h).json()["user"]
        # It's OK for it to still be 0. It should NOT be > 1 yet.
        assert me_immediate["demos_used"] <= 1

        # Poll for recap ready
        deadline = time.time() + 180
        recap = None
        while time.time() < deadline:
            rl = requests.get(f"{API}/recaps", headers=h).json()
            if rl["recaps"] and rl["recaps"][0]["status"] == "ready":
                recap = rl["recaps"][0]
                assert rl["demos_left"] == 1
                assert rl["demos_used"] == 1
                break
            time.sleep(5)
        assert recap is not None, "recap not ready"

        me_after = requests.get(f"{API}/auth/me", headers=h).json()["user"]
        assert me_after["demos_used"] == 1


# ---------------------------- DEMO CAP ENFORCEMENT ----------------------------
class TestDemoCapEnforcement:
    def test_third_session_start_blocked(self):
        u = _signup()
        h = u["headers"]

        for demo_i in range(2):
            st = requests.post(f"{API}/sessions/start", json={"subject": f"Cap-{demo_i}"}, headers=h)
            assert st.status_code == 200, f"session {demo_i} start failed: {st.text}"
            sid = st.json()["session_id"]
            _post_captures(sid, h, 2)
            requests.post(f"{API}/sessions/{sid}/end", headers=h)
            # wait for recap ready so demos_used increments
            deadline = time.time() + 180
            ok = False
            while time.time() < deadline:
                rl = requests.get(f"{API}/recaps", headers=h).json()
                ready = [r for r in rl["recaps"] if r["status"] == "ready"]
                if len(ready) >= demo_i + 1:
                    ok = True
                    break
                time.sleep(5)
            assert ok, f"recap {demo_i} did not go ready"

        # third session/start should now 403
        st3 = requests.post(f"{API}/sessions/start", json={"subject": "Third"}, headers=h)
        assert st3.status_code == 403
        body = st3.text.lower() + " " + str(st3.json()).lower()
        assert "waitlist" in body, f"403 message missing waitlist reference: {st3.text}"

        rl = requests.get(f"{API}/recaps", headers=h).json()
        assert rl["demos_left"] == 0
        assert rl["demos_used"] == 2


# ---------------------------- DOWNLOAD ENDPOINT ----------------------------
class TestRecapDownload:
    def test_download_requires_bearer_and_returns_mp4(self):
        u, recap = _run_full_recap("DL", 3)
        h = u["headers"]
        rid = recap["id"]
        # Only proceed if video_path exists — otherwise download will 404 (server-side environment issue)
        # We assert download works when video_url present
        assert recap.get("video_url"), f"recap has no video_url (video_path missing on disk?): {recap}"

        # Without bearer -> 401
        r_noauth = requests.get(f"{API}/recaps/{rid}/download", timeout=30)
        assert r_noauth.status_code == 401, f"expected 401 without auth, got {r_noauth.status_code}"

        # With bearer -> 200 mp4
        r = requests.get(f"{API}/recaps/{rid}/download", headers={"Authorization": f"Bearer {u['token']}"}, timeout=60)
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith("video/mp4")
        cd = r.headers.get("content-disposition", "")
        assert "attachment" in cd.lower()
        assert "continuum-recap-" in cd and ".mp4" in cd
        assert len(r.content) > 20 * 1024, f"MP4 only {len(r.content)} bytes"


# ---------------------------- THUMBNAIL ----------------------------
class TestRecapThumbnail:
    def test_thumbnail_url_signed_and_png(self):
        u, recap = _run_full_recap("Thumb", 3)
        turl = recap.get("thumbnail_url")
        assert turl and turl.startswith("/api/assets/"), f"thumbnail_url bad: {turl}"
        full = f"{BASE_URL}{turl}"
        r = requests.get(full, timeout=30)
        assert r.status_code == 200
        ct = r.headers.get("content-type", "")
        assert ct.startswith("image/"), f"thumb not image: {ct}"
        # Content should be PNG magic since our captures were PNG b64
        assert r.content[:4] == b"\x89PNG"


# ---------------------------- SESSION DURATION FIELDS ----------------------------
class TestSessionDurationFields:
    def test_recap_has_started_ended_duration(self):
        u, recap = _run_full_recap("Dur", 3)
        assert recap.get("session_started_at"), "missing session_started_at"
        assert recap.get("session_ended_at"), "missing session_ended_at"
        assert "session_duration_sec" in recap
        assert isinstance(recap["session_duration_sec"], (int, float))
        assert recap["session_duration_sec"] >= 0


# ---------------------------- DEMO THUMB ENDPOINT ----------------------------
class TestDemoThumbEndpoint:
    def test_demo_thumb(self):
        r = requests.get(f"{API}/demo/thumb", timeout=30)
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith("image/jpeg")
        assert len(r.content) > 5 * 1024


# ---------------------------- CANONICAL RECAP FIELDS ----------------------------
class TestCanonicalRecapFields:
    EXPECTED = {
        "id", "status", "session_count", "capture_count", "session_duration_sec",
        "session_started_at", "session_ended_at", "thumbnail_url", "video_url",
        "download_url", "narration", "created_at", "completed_at",
    }

    def test_response_shape(self):
        u, recap = _run_full_recap("Canon", 2)
        h = u["headers"]
        rl = requests.get(f"{API}/recaps", headers=h).json()
        assert "recaps" in rl and "demos_left" in rl and "demos_used" in rl
        top = rl["recaps"][0]
        missing = self.EXPECTED - set(top.keys())
        assert not missing, f"Missing canonical fields: {missing}. Present: {sorted(top.keys())}"
