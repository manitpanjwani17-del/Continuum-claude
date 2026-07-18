"""Continuum iteration-5 E2E backend tests (per review request).

Coverage:
- Full recap pipeline: signup -> pair -> session -> captures (with page_text) -> end ->
  poll /api/recaps until ready -> /api/recaps/{rid}/download returns real MP4 (h264+aac, >5s duration)
- Narration array: non-empty, screenshot_id + narration_text per entry, and
  NO 'worked through general' / 'one screen at a time' bug strings
- Resume field on /api/recaps recaps[0].resume with url containing ?t=127s when video_time set
- Demo cap enforcement: after 2 successful recaps, POST /api/sessions/start -> 403
  with message including "used both of your previews"
- Demo cap does NOT increment on failure: zero-capture session should NOT bump demos_used
- Extension bundle: /api/extension/download is application/zip;
  manifest v1.0.0 + 4 icons; content.js has #ct-perm-banner AND #ct-mic-banner blocks;
  background.js has 'open-mic-settings' handler; content.js/background.js/popup.js all
  pass `node --check`.

Probes MP4 bytes with imageio_ffmpeg (system ffmpeg / ffprobe are NOT installed).
"""
from __future__ import annotations
import base64
import io
import os
import shutil
import subprocess
import tempfile
import time
import uuid
import zipfile
from typing import Optional, Tuple

import pytest
import requests

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

# 1x1 white PNG (valid, tiny, decodable by libpng/ffmpeg)
PNG_B64 = base64.b64encode(bytes.fromhex(
    "89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C489"
    "0000000D49444154789C63F8FFFF3F0300050001FFA5D5"  "9EF70000000049454E44AE426082"
)).decode()

BAD_STRINGS = ["worked through general", "one screen at a time"]

# ---------------- helpers ----------------

def _uniq_email(prefix: str = "qa+continuum") -> str:
    return f"{prefix}+{uuid.uuid4().hex[:10]}@ct.dev"


def _signup_with_retry() -> dict:
    """Signup helper that gracefully waits out /api/auth/signup's 5/60s rate limit."""
    last = None
    for attempt in range(6):
        email = _uniq_email()
        r = requests.post(f"{API}/auth/signup",
                          json={"email": email, "password": "Testing12345"}, timeout=30)
        if r.status_code == 200:
            d = r.json()
            return {"email": email, "token": d["token"], "id": d["user"]["id"],
                    "headers": {"Authorization": f"Bearer {d['token']}",
                                "Content-Type": "application/json"}}
        last = r
        if r.status_code == 429:
            time.sleep(12)
            continue
        break
    raise AssertionError(f"signup failed: {last.status_code if last else '?'} {last.text if last else ''}")


def _headers(u: dict) -> dict:
    return u["headers"]


def _post_captures(sid: str, headers: dict, n: int, subject: str = "React"):
    ids = []
    kinds = ["manual", "dwell", "video_signal", "distraction_snapshot"]
    page_texts = [
        "React useEffect cleanup pattern. The cleanup function runs before every re-run of the effect and on unmount. Return a function from useEffect to attach a cleanup.",
        "StrictMode double-render check verifies your components tolerate being invoked twice.",
        "Video timestamp: at 03:47 the instructor demonstrates the reducer pattern with a state machine.",
        "You drifted to another tab briefly, then returned to the React docs on the rules of hooks.",
        "Angular momentum conservation applied to a spinning skater pulling arms inward.",
        "Eigenvector decomposition of a symmetric matrix and orthogonality of eigenvectors.",
    ]
    for i in range(n):
        payload = {
            "session_id": sid,
            "kind": kinds[i % len(kinds)],
            "subject": subject,
            "note": f"segment #{i+1}",
            "image_b64": PNG_B64,
            "title": f"{subject} lesson {i+1}",
            "url": f"https://example.com/{subject.lower()}/{i+1}",
            "page_text": page_texts[i % len(page_texts)],
            "video_timestamp": 227.0 if kinds[i % len(kinds)] == "video_signal" else None,
        }
        r = requests.post(f"{API}/captures", json=payload, headers=headers, timeout=30)
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
    return ids


def _wait_recap_ready(headers: dict, timeout: int = 180) -> Optional[dict]:
    deadline = time.time() + timeout
    while time.time() < deadline:
        r = requests.get(f"{API}/recaps", headers=headers, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        recaps = data.get("recaps", [])
        if recaps and recaps[0].get("status") == "ready":
            return data
        time.sleep(5)
    return None


def _run_full_recap(subject: str = "React", n: int = 3) -> Tuple[dict, dict, dict]:
    u = _signup_with_retry()
    h = _headers(u)
    st = requests.post(f"{API}/sessions/start", json={"subject": subject}, headers=h, timeout=30)
    assert st.status_code == 200, st.text
    sid = st.json()["session_id"]
    _post_captures(sid, h, n, subject)
    en = requests.post(f"{API}/sessions/{sid}/end", headers=h, timeout=30)
    assert en.status_code == 200
    data = _wait_recap_ready(h, 180)
    assert data is not None, "recap did not reach ready in 180s"
    return u, data, data["recaps"][0]


def _probe_mp4(bytes_body: bytes) -> dict:
    """Use imageio_ffmpeg's bundled ffmpeg to probe stream info from raw mp4 bytes."""
    import imageio_ffmpeg
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as f:
        f.write(bytes_body)
        path = f.name
    try:
        # ffmpeg -i on a file prints stream info to stderr, returncode==1 by design
        proc = subprocess.run([ffmpeg, "-hide_banner", "-i", path],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
        info = proc.stderr.decode(errors="ignore")
        return {"info": info, "size": os.path.getsize(path)}
    finally:
        try: os.unlink(path)
        except Exception: pass


# ---------------- Tests ----------------

class TestRecapE2E:
    """Real Claude -> ElevenLabs -> ffmpeg pipeline; MP4 must be playable."""

    def test_full_pipeline_produces_mp4(self):
        u, data, recap = _run_full_recap("React", 3)
        assert recap["status"] == "ready"
        # Video URL and download URL should be present (video actually rendered)
        assert recap.get("video_url"), (
            f"video_url missing on ready recap. This means _render_video returned None. "
            f"Recap payload: {recap}"
        )
        assert recap.get("download_url"), f"download_url missing: {recap}"

        # narration checks
        narration = recap.get("narration")
        assert isinstance(narration, list) and len(narration) > 0, f"empty narration: {narration}"
        for seg in narration:
            assert seg.get("screenshot_id"), f"segment missing screenshot_id: {seg}"
            assert isinstance(seg.get("narration_text"), str) and seg["narration_text"], seg
            low = seg["narration_text"].lower()
            for bad in BAD_STRINGS:
                assert bad not in low, f"bug string '{bad}' found in narration: {seg['narration_text']}"

        # Download endpoint (auth)
        rid = recap["id"]
        no_auth = requests.get(f"{API}/recaps/{rid}/download", timeout=30)
        assert no_auth.status_code == 401, f"expected 401, got {no_auth.status_code}"

        r = requests.get(f"{API}/recaps/{rid}/download",
                         headers={"Authorization": f"Bearer {u['token']}"}, timeout=90)
        assert r.status_code == 200, r.text
        ct = r.headers.get("content-type", "")
        assert ct.startswith("video/mp4"), f"content-type: {ct}"
        assert len(r.content) > 20 * 1024, f"MP4 only {len(r.content)} bytes"

        # Probe with imageio_ffmpeg
        probe = _probe_mp4(r.content)
        info = probe["info"]
        assert "h264" in info.lower() or "avc1" in info.lower(), f"no h264 stream: {info[:500]}"
        assert "aac" in info.lower(), f"no aac stream: {info[:500]}"
        # Duration parse
        import re
        m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", info)
        assert m, f"could not parse duration: {info[:500]}"
        dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
        assert dur > 5.0, f"duration {dur}s <= 5s"


class TestResumeField:
    """resume field is built from /api/positions row."""

    def test_resume_url_appends_video_timestamp(self):
        u, data, recap = _run_full_recap("Physics", 2)
        h = _headers(u)
        url1 = "https://youtube.com/watch?v=abc123"
        r1 = requests.post(f"{API}/positions",
                           json={"url": url1, "video_time": 127.5, "title": "Angular Momentum",
                                 "scroll_pct": 0.42},
                           headers=h, timeout=30)
        assert r1.status_code == 200, r1.text
        # A second position with no video_time
        r2 = requests.post(f"{API}/positions",
                           json={"url": "https://example.com/notes", "title": "Notes"},
                           headers=h, timeout=30)
        assert r2.status_code == 200
        # Now /api/recaps recaps[0].resume should reflect the latest position (r2 wins by updated_at desc);
        # but the review request states url with ?t=127s appended when video_time is set.
        # Verify: post r1 last so it's most recent.
        r1b = requests.post(f"{API}/positions",
                            json={"url": url1, "video_time": 127.5, "title": "Angular Momentum",
                                  "scroll_pct": 0.42},
                            headers=h, timeout=30)
        assert r1b.status_code == 200
        time.sleep(0.5)

        rl = requests.get(f"{API}/recaps", headers=h, timeout=30)
        assert rl.status_code == 200
        top = rl.json()["recaps"][0]
        resume = top.get("resume")
        assert resume is not None, f"resume missing: {top}"
        assert "url" in resume and "video_time" in resume and "scroll_pct" in resume, resume
        assert resume["video_time"] == 127.5
        assert resume["url"].endswith("t=127s"), f"expected ?t=127s appended, got {resume['url']}"


class TestDemoCapEnforcement:
    """After 2 successful recaps, sessions/start -> 403 with specific message."""

    def test_third_session_start_blocked(self):
        u = _signup_with_retry()
        h = _headers(u)
        for demo_i in range(2):
            st = requests.post(f"{API}/sessions/start", json={"subject": f"cap-{demo_i}"},
                               headers=h, timeout=30)
            assert st.status_code == 200, st.text
            sid = st.json()["session_id"]
            _post_captures(sid, h, 2)
            en = requests.post(f"{API}/sessions/{sid}/end", headers=h, timeout=30)
            assert en.status_code == 200
            deadline = time.time() + 180
            ready_count = 0
            while time.time() < deadline:
                rl = requests.get(f"{API}/recaps", headers=h, timeout=30).json()
                ready_count = sum(1 for r in rl.get("recaps", []) if r.get("status") == "ready")
                if ready_count >= demo_i + 1:
                    break
                time.sleep(5)
            assert ready_count >= demo_i + 1, f"recap #{demo_i} did not ready"

        me = requests.get(f"{API}/auth/me", headers=h, timeout=30).json()["user"]
        assert me["demos_used"] == 2, f"expected demos_used==2, got {me}"

        st3 = requests.post(f"{API}/sessions/start", json={"subject": "Third"},
                            headers=h, timeout=30)
        assert st3.status_code == 403, f"expected 403, got {st3.status_code}: {st3.text}"
        assert "used both of your previews" in st3.text.lower(), \
            f"403 message missing 'used both of your previews': {st3.text}"


class TestDemosDoNotIncrementOnFailure:
    """Zero-capture session -> generate_recap_for_user returns early -> demos_used unchanged."""

    def test_zero_captures_does_not_bump_counter(self):
        u = _signup_with_retry()
        h = _headers(u)
        me_before = requests.get(f"{API}/auth/me", headers=h).json()["user"]
        assert me_before["demos_used"] == 0

        st = requests.post(f"{API}/sessions/start", json={"subject": "Empty"},
                           headers=h, timeout=30)
        assert st.status_code == 200
        sid = st.json()["session_id"]
        # No captures posted
        en = requests.post(f"{API}/sessions/{sid}/end", headers=h, timeout=30)
        assert en.status_code == 200

        # Wait enough for the background task to run
        time.sleep(10)
        me_after = requests.get(f"{API}/auth/me", headers=h).json()["user"]
        assert me_after["demos_used"] == 0, \
            f"demos_used incremented on empty session: {me_after}"

        # /api/recaps should show no ready recap yet (list may be empty; no draft persisted either)
        rl = requests.get(f"{API}/recaps", headers=h).json()
        assert rl["demos_used"] == 0
        assert rl["demos_left"] == 2


class TestExtensionBundle:
    """Extension zip must be application/zip, manifest v1.0.0, 4 icons,
    content.js has both banners, background.js has 'open-mic-settings' handler,
    and all three JS files pass `node --check`."""

    def test_extension_bundle(self):
        r = requests.get(f"{API}/extension/download", timeout=60)
        assert r.status_code == 200, r.text
        ct = r.headers.get("content-type", "")
        assert "zip" in ct.lower(), f"content-type: {ct}"
        assert len(r.content) > 5 * 1024

        tmp = tempfile.mkdtemp(prefix="ct-ext-")
        try:
            z = zipfile.ZipFile(io.BytesIO(r.content))
            z.extractall(tmp)
            # Find the root (there's typically a single dir named continuum-extension)
            entries = os.listdir(tmp)
            root = os.path.join(tmp, entries[0]) if len(entries) == 1 and os.path.isdir(os.path.join(tmp, entries[0])) else tmp

            manifest_p = os.path.join(root, "manifest.json")
            assert os.path.exists(manifest_p), f"manifest.json missing at {manifest_p}"
            import json as _json
            manifest = _json.loads(open(manifest_p).read())
            assert manifest.get("version") == "1.0.0", f"manifest.version = {manifest.get('version')}"
            icons = manifest.get("icons") or {}
            assert len(icons) >= 4, f"expected >=4 icon sizes in manifest, got {icons}"
            for sz, rel in icons.items():
                icon_path = os.path.join(root, rel)
                assert os.path.exists(icon_path), f"icon missing: {rel} (size {sz})"

            content_js = open(os.path.join(root, "content.js")).read()
            assert "#ct-perm-banner" in content_js, "content.js missing #ct-perm-banner"
            assert "#ct-mic-banner" in content_js, "content.js missing #ct-mic-banner"
            assert "#ct-mic-open" in content_js
            assert "#ct-mic-close" in content_js

            bg_js = open(os.path.join(root, "background.js")).read()
            assert "open-mic-settings" in bg_js, "background.js missing 'open-mic-settings' handler"

            # node --check on the 3 JS files
            node_bin = shutil.which("node")
            if node_bin:
                for fname in ("content.js", "background.js", "popup.js"):
                    p = os.path.join(root, fname)
                    assert os.path.exists(p), f"{fname} missing"
                    proc = subprocess.run([node_bin, "--check", p],
                                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=15)
                    assert proc.returncode == 0, f"node --check {fname} failed: {proc.stderr.decode()[:400]}"
            else:
                pytest.skip("node not installed; skipping --check")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
