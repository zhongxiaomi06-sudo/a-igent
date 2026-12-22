"""Use the existing synchronous Playwright page. Only export sanitized actions."""
from contextlib import contextmanager
from hashlib import sha256
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4


def replaying():
    return os.environ.get("AIGENT_PHASE") == "replay"


def _location(page):
    url = urlsplit(page.url)
    if (len(page.context.pages) != 1 or url.scheme not in ("http", "https")
            or url.hostname not in ("localhost", "127.0.0.1", "::1")
            or url.username is not None or url.password is not None):
        raise ValueError("a-igent requires one local page without credentials")
    return url.scheme, url.netloc, url.path


def _start_guide(page):
    launcher = page.locator('[data-aigent="guide"]')
    launcher.locator(".open").click(timeout=4500)
    origin = _location(page)[:2]
    for req in reversed(page.requests()):
        url = urlsplit(req.url)
        if (req.resource_type == "script" and (url.scheme, url.netloc) == origin
                and url.path.endswith("/a-igent.js")):
            response = req.response()
            if (response and response.ok
                    and sha256(response.body()).hexdigest() == os.environ["AIGENT_ASSET"]):
                break
            raise RuntimeError("a-igent script does not match this build")
    else:
        raise RuntimeError("a-igent script was not loaded")
    launcher.locator(".start").click(timeout=4500)
    page.locator('[data-aigent=""] .spot').wait_for(state="visible", timeout=4000)


@contextmanager
def guide(page, *, title, success):
    reports = os.environ.get("AIGENT_REPORTS")
    if not reports:
        yield
        return
    pending = Path(reports) / (uuid4().hex + ".pending")
    pending.touch(mode=0o600, exist_ok=False)
    start = _location(page)
    source = Path(__file__).resolve().parents[1] / "dist" / "observe.js"
    page.evaluate(source.read_text(encoding="utf-8"))
    observer = page.evaluate_handle(
        "args => window.__aigentObserve(...args)", [success, replaying(), title])
    if replaying():
        _start_guide(page)
    yield
    if _location(page) != start:
        raise RuntimeError("a-igent task left the original page")
    result = observer.evaluate("handle => handle.result()")
    if result["status"] != "passed":
        raise RuntimeError("a-igent guide check failed: " + result["status"])
    report = dict(title=title, width=page.viewport_size["width"], steps=result["steps"])
    with pending.with_suffix(".json").open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False)
    pending.unlink()
