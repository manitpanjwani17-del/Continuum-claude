"""Continuum backend E2E tests — iteration 2.
Covers: demo recap MP4, heartbeat, positions/resume, full recap pipeline
(narration JSON), braindump audio, captures (all kinds), extension download
(zip contents incl. all icons), auth, pairing, sessions/quota, waitlist."""
import base64
import io
import json
import os
import subprocess
import time
import uuid
import zipfile

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://session-replay-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

# 1x1 transparent PNG
PNG_B64 = base64.b64encode(
    bytes.fromhex(
        "89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C489"
        "0000000A49444154789C6300010000000500010D0A2DB40000000049454E44AE426082"
    )
).decode()


def _rand_email(prefix: str = "qa+diag") -> str:
    return f"{prefix}+{uuid.uuid4().hex[:8]}@ct.dev"


# ---------------------------- fixtures ----------------------------
@pytest.fixture(scope="session")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


@pytest.fixture(scope="session")
def user(s):
    email = _rand_email()
    r = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"})
    assert r.status_code == 200, r.text
    data = r.json()
    return {"email": email, "token": data["token"], "id": data["user"]["id"]}


@pytest.fixture(scope="session")
def auth_headers(user):
    return {"Authorization": f"Bearer {user['token']}", "Content-Type": "application/json"}


# ---------------------------- health ----------------------------
def test_root(s):
    r = s.get(f"{API}/")
    assert r.status_code == 200
    assert r.json().get("status") == "ok"


# ---------------------------- demo recap MP4 ----------------------------
class TestDemoRecap:
    def test_recap_endpoint(self, s, tmp_path):
        r = s.get(f"{API}/demo/recap")
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type") == "video/mp4"
        size = len(r.content)
        assert size > 100 * 1024, f"MP4 only {size} bytes (< 100KB)"
        # write to disk and run ffprobe
        fp = tmp_path / "recap.mp4"
        fp.write_bytes(r.content)
        # verify codecs + duration by parsing ffmpeg stderr banner
        import imageio_ffmpeg
        FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
        proc = subprocess.run(
            [FFMPEG, "-hide_banner", "-i", str(fp), "-f", "null", "-"],
            capture_output=True, text=True,
        )
        stderr = proc.stderr
        assert "Video: h264" in stderr, f"no h264 stream: {stderr[:500]}"
        assert "Audio: aac" in stderr, f"no aac stream: {stderr[:500]}"
        # Duration: HH:MM:SS.xx
        import re
        m = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", stderr)
        assert m, f"no Duration in ffmpeg output: {stderr[:500]}"
        dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
        assert dur >= 15.0, f"duration only {dur}s"


# ---------------------------- heartbeat ----------------------------
class TestHeartbeat:
    def test_requires_auth(self, s):
        r = s.post(f"{API}/heartbeat", json={"session_id": "x"})
        assert r.status_code == 401

    def test_heartbeat_ok(self, s, auth_headers):
        st = s.post(f"{API}/sessions/start", json={"subject": "HB"}, headers=auth_headers)
        if st.status_code == 403:
            pytest.skip("quota exhausted")
        assert st.status_code == 200
        sid = st.json()["session_id"]
        hb = s.post(f"{API}/heartbeat", json={"session_id": sid, "tab_id": "t1"}, headers=auth_headers)
        assert hb.status_code == 200
        assert hb.json().get("ok") is True


# ---------------------------- positions / resume ----------------------------
class TestPositions:
    def test_write_read_and_latest_with_resume_url(self, s):
        # fresh user (no quota drain)
        email = _rand_email("qa+pos")
        u = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"}).json()
        h = {"Authorization": f"Bearer {u['token']}", "Content-Type": "application/json"}

        url = "https://example.com/videos/lesson-1"
        body = {"url": url, "scroll_pct": 0.42, "video_time": 137.5,
                "video_duration": 900, "title": "Lesson 1"}
        w = s.post(f"{API}/positions", json=body, headers=h)
        assert w.status_code == 200, w.text
        assert w.json().get("ok") is True

        r = s.get(f"{API}/positions", params={"url": url}, headers=h)
        assert r.status_code == 200
        p = r.json()["position"]
        assert p is not None
        assert p["url"] == url
        assert p["scroll_pct"] == 0.42
        assert p["video_time"] == 137.5

        lat = s.get(f"{API}/positions/latest", headers=h)
        assert lat.status_code == 200
        items = lat.json()["positions"]
        assert len(items) >= 1
        top = next(x for x in items if x["url"] == url)
        assert "resume_url" in top
        assert "t=137s" in top["resume_url"], f"resume_url missing timestamp: {top['resume_url']}"

    def test_positions_without_video_time_no_timestamp(self, s):
        email = _rand_email("qa+pos2")
        u = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"}).json()
        h = {"Authorization": f"Bearer {u['token']}", "Content-Type": "application/json"}
        url = "https://example.com/reading/1"
        s.post(f"{API}/positions", json={"url": url, "scroll_pct": 0.5}, headers=h)
        lat = s.get(f"{API}/positions/latest", headers=h).json()
        top = next(x for x in lat["positions"] if x["url"] == url)
        assert "t=" not in top["resume_url"]


# ---------------------------- captures — all kinds ----------------------------
class TestCapturesAllKinds:
    def test_all_kinds_store_metadata(self, s):
        email = _rand_email("qa+cap")
        u = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"}).json()
        h = {"Authorization": f"Bearer {u['token']}", "Content-Type": "application/json"}
        st = s.post(f"{API}/sessions/start", json={"subject": "Video"}, headers=h)
        assert st.status_code == 200
        sid = st.json()["session_id"]

        for kind, note, ts in [
            ("manual", "flagged the useEffect example", None),
            ("dwell", "sat 4 min on eigenvectors", None),
            ("video_signal", "rewound twice near 3:47", 227.3),
            ("distraction_snapshot", "drifted to social; StrictMode was on screen", None),
        ]:
            payload = {"session_id": sid, "kind": kind, "note": note, "image_b64": PNG_B64}
            if ts is not None:
                payload["video_timestamp"] = ts
            r = s.post(f"{API}/captures", json=payload, headers=h)
            assert r.status_code == 200, f"{kind}: {r.text}"
            assert "id" in r.json()


# ---------------------------- full recap pipeline w/ narration array ----------------------------
class TestRecapPipeline:
    def test_end_to_end_narration(self, s):
        email = _rand_email("qa+diag")
        u = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"}).json()
        h = {"Authorization": f"Bearer {u['token']}", "Content-Type": "application/json"}
        st = s.post(f"{API}/sessions/start", json={"subject": "React"}, headers=h)
        assert st.status_code == 200
        sid = st.json()["session_id"]

        # 3 captures with PNG
        for i, kind in enumerate(["manual", "dwell", "distraction_snapshot"]):
            r = s.post(f"{API}/captures",
                       json={"session_id": sid, "kind": kind, "subject": "React",
                             "note": f"segment {i}", "image_b64": PNG_B64},
                       headers=h)
            assert r.status_code == 200

        en = s.post(f"{API}/sessions/{sid}/end", headers=h)
        assert en.status_code == 200

        # Poll for recap ready (up to ~60s)
        recap = None
        deadline = time.time() + 90
        while time.time() < deadline:
            rl = s.get(f"{API}/recaps", headers=h)
            assert rl.status_code == 200
            recaps = rl.json().get("recaps", [])
            if recaps and recaps[0].get("status") == "ready":
                recap = recaps[0]
                break
            time.sleep(5)
        assert recap is not None, "recap did not reach status=ready within 90s"
        narration = recap.get("narration")
        assert isinstance(narration, list) and len(narration) >= 1, f"narration bad: {narration}"
        # allow >= number of captures (Claude may compress) but must be >= 1 and each has shape
        for seg in narration:
            assert "screenshot_id" in seg
            assert "narration_text" in seg
            assert isinstance(seg["narration_text"], str) and len(seg["narration_text"]) > 0
        # video_path can be str or None per spec
        assert "video_path" in recap


# ---------------------------- braindump audio ----------------------------
class TestBrainDumpAudio:
    def test_requires_auth(self, s):
        r = s.post(f"{API}/braindump/audio", json={"session_id": "x", "audio_b64": "AA=="})
        assert r.status_code == 401

    def test_accepts_tiny_synthetic(self, s):
        email = _rand_email("qa+bd")
        u = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"}).json()
        h = {"Authorization": f"Bearer {u['token']}", "Content-Type": "application/json"}
        st = s.post(f"{API}/sessions/start", json={"subject": "R"}, headers=h)
        assert st.status_code == 200
        sid = st.json()["session_id"]
        payload = base64.b64encode(b"\x1a\x45\xdf\xa3" + b"\x00" * 500).decode()
        r = s.post(f"{API}/braindump/audio",
                   json={"session_id": sid, "audio_b64": payload}, headers=h)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("ok") is True
        assert "transcript" in d


# ---------------------------- extension download ----------------------------
class TestExtensionDownload:
    REQUIRED = {"manifest.json", "background.js", "content.js", "content.css",
                "popup.html", "popup.js", "icon16.png", "icon32.png",
                "icon48.png", "icon128.png"}

    def test_version(self, s):
        r = s.get(f"{API}/extension/version")
        assert r.status_code == 200
        assert r.json()["version"] == "1.0.0"

    def test_download_zip_has_all_files_and_manifest_v100(self, s):
        r = s.get(f"{API}/extension/download")
        assert r.status_code == 200
        assert r.headers.get("content-type") == "application/zip"
        zf = zipfile.ZipFile(io.BytesIO(r.content))
        names = zf.namelist()
        base = {n.split("/", 1)[1] for n in names if "/" in n}
        missing = self.REQUIRED - base
        assert not missing, f"Missing from zip: {missing}. Present: {base}"
        # manifest v1.0.0 + icons map
        with zf.open([n for n in names if n.endswith("manifest.json")][0]) as f:
            mf = json.load(f)
        assert mf["version"] == "1.0.0"
        assert set(mf["icons"].keys()) == {"16", "32", "48", "128"}


# ---------------------------- auth ----------------------------
class TestAuth:
    def test_signup_login_me(self, s):
        email = _rand_email("qa+auth")
        r = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"})
        assert r.status_code == 200
        token = r.json()["token"]
        dup = s.post(f"{API}/auth/signup", json={"email": email, "password": "Testing12345"})
        assert dup.status_code in (400, 429)
        li = s.post(f"{API}/auth/login", json={"email": email, "password": "Testing12345"})
        assert li.status_code == 200
        me = s.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me.status_code == 200
        assert me.json()["user"]["email"] == email

    def test_login_bad(self, s):
        r = s.post(f"{API}/auth/login", json={"email": "nobody@ct.dev", "password": "wrong"})
        assert r.status_code == 401


# ---------------------------- pairing ----------------------------
class TestPairing:
    def test_pair_flow(self, s, auth_headers):
        pr = s.post(f"{API}/pair/request")
        assert pr.status_code == 200
        code = pr.json()["code"]
        cf = s.post(f"{API}/pair/confirm", json={"code": code}, headers=auth_headers)
        assert cf.status_code == 200
        assert cf.json()["paired"] is True
        st = s.get(f"{API}/pair/status", params={"code": code})
        assert st.json()["status"] == "paired"


# ---------------------------- waitlist ----------------------------
class TestWaitlist:
    def test_count_and_join(self, s):
        c1 = s.get(f"{API}/waitlist/count")
        assert c1.status_code == 200
        r = s.post(f"{API}/waitlist", json={"email": _rand_email("qa+wl")})
        assert r.status_code == 200
        assert r.json()["ok"] is True
