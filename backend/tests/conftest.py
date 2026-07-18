"""Load frontend/.env so REACT_APP_BACKEND_URL is available in tests."""
import os
from pathlib import Path

def _load():
    fe = Path("/app/frontend/.env")
    if not fe.exists():
        return
    for line in fe.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.strip().strip('"').strip("'")
        os.environ.setdefault(k.strip(), v)

_load()
