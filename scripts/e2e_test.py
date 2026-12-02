#!/usr/bin/env python3
"""End-to-end HTTP test for the Quartet AI app (dev server on :3000).

Covers: page load, skills registry, validation, render, export (4 formats),
import round-trips, document persistence CRUD, LLM outline + document
generation and AI contextual editing.
"""

import json
import os
import sys
import time
import urllib.request
import urllib.error

BASE = "http://localhost:3000"
OUT = "/tmp/e2e-out"
os.makedirs(OUT, exist_ok=True)

PASS, FAIL = [], []


def check(name, cond, detail=""):
    if cond:
        PASS.append(name)
        print(f"  ok  {name}")
    else:
        FAIL.append(f"{name}: {detail}")
        print(f" FAIL {name}  {detail}")


def req(method, path, body=None, files=None, timeout=300):
    """Send request, return (status, headers, raw_bytes_or_json)."""
    url = BASE + path
    if files:
        fname, fdata = files
        boundary = "----e2eBoundary7MA4YWxk"
        head = (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
            f'filename="{fname}"\r\nContent-Type: application/octet-stream\r\n\r\n'
        ).encode()
        b = head + fdata + f"\r\n--{boundary}--\r\n".encode()
        r = urllib.request.Request(url, data=b, method=method)
        r.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
    else:
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            r = urllib.request.Request(url, data=data, method=method)
            r.add_header("Content-Type", "application/json")
        else:
            r = urllib.request.Request(url, method=method)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read()
            ctype = resp.headers.get("Content-Type", "")
            if "json" in ctype:
                try:
                    return resp.status, dict(resp.headers), json.loads(raw)
                except Exception:
                    return resp.status, dict(resp.headers), raw
            return resp.status, dict(resp.headers), raw
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, dict(e.headers), json.loads(raw)
        except Exception:
            return e.code, dict(e.headers), raw


# ---------------------------------------------------------------- samples
SLIDES = {
    "theme": "carbon",
    "slides": [
        {"layout": "title", "title": "E2E Deck", "subtitle": "integration test"},
        {"layout": "bullets", "title": "Points", "bullets": ["Alpha", "Beta"], "notes": "note"},
        {"layout": "closing", "title": "Thanks"},
    ],
}
DOC = {
    "title": "E2E Doc",
    "blocks": [
        {"id": "1", "kind": "heading1", "text": "Intro"},
        {"id": "2", "kind": "paragraph", "text": "Hello world paragraph."},
        {"id": "3", "kind": "bullets", "text": "", "items": ["one", "two"]},
        {"id": "4", "kind": "table", "text": "", "rows": [["H1", "H2"], ["a", "b"]]},
    ],
    "settings": {"showPageNumbers": True},
}
SHEET = {
    "sheets": [
        {
            "name": "Data",
            "headers": ["Item", "Amount"],
            "rows": [["Rent", 1200], ["Food", 400], ["Total", "=SUM(B2:B3)"]],
        }
    ]
}
PDFDOC = {
    "title": "E2E Report",
    "subtitle": "integration test",
    "blocks": [
        {"id": "1", "kind": "heading1", "text": "Findings"},
        {"id": "2", "kind": "paragraph", "text": "The quick brown fox jumps."},
    ],
    "annotations": [],
    "settings": {"pageSize": "A4"},
}


def section(title):
    print(f"\n== {title} ==")


# 1. page load ------------------------------------------------------------
section("page load")
st, _, raw = req("GET", "/")
html = raw.decode("utf-8", "replace") if isinstance(raw, bytes) else str(raw)
check("GET / -> 200", st == 200, st)
check("page renders app shell", "Quartet" in html or "__next" in html, "no app markers")

# 2. skills ---------------------------------------------------------------
section("skills registry")
st, _, j = req("GET", "/api/skills")
skills = j.get("skills", j) if isinstance(j, dict) else j
if isinstance(skills, list):
    names = sorted(s.get("docType", s.get("type", "")) for s in skills)
    check("4 skills registered", len(skills) == 4, names)
else:
    check("skills payload shape", False, type(j))

# 3. validate ------------------------------------------------------------
section("validation")
for t, c in (("slides", SLIDES), ("doc", DOC), ("sheet", SHEET), ("pdf", PDFDOC)):
    st, _, j = req("POST", "/api/validate", {"type": t, "content": c})
    ok = isinstance(j, dict) and j.get("ok") is True
    check(f"validate {t} ok", st == 200 and ok, f"{st} {j}")
st, _, j = req("POST", "/api/validate", {"type": "slides", "content": {"slides": []}})
check("validate bad slides fails cleanly", st in (200, 422) and isinstance(j, dict), f"{st}")

# 4. render ---------------------------------------------------------------
section("render (server-side file bytes)")
for t, c in (("slides", SLIDES), ("doc", DOC), ("sheet", SHEET), ("pdf", PDFDOC)):
    st, _, raw = req("POST", "/api/render", {"type": t, "title": "E2E", "content": c})
    magic = b"PK" if t != "pdf" else b"%PDF-"
    is_bytes = isinstance(raw, (bytes, bytearray)) and bytes(raw[:4]).startswith(magic[:2])
    check(f"render {t} -> real bytes", st == 200 and is_bytes and len(raw) > 1500, f"{st} len={len(raw) if isinstance(raw,(bytes,bytearray)) else 'json'}")

# 5. export ---------------------------------------------------------------
section("export (download 4 formats)")
EXPORTS = [("pptx", "slides", SLIDES), ("docx", "doc", DOC), ("xlsx", "sheet", SHEET), ("pdf", "pdf", PDFDOC)]
paths = {}
for fmt, t, c in EXPORTS:
    st, h, raw = req("POST", "/api/export", {"format": fmt, "title": f"E2E {fmt}", "docType": t, "content": c})
    magic = b"PK" if fmt != "pdf" else b"%PDF-"
    good = st == 200 and isinstance(raw, (bytes, bytearray)) and bytes(raw[:4]).startswith(magic[:2]) and len(raw) > 1500
    cd = h.get("Content-Disposition", h.get("content-disposition", ""))
    check(f"export {fmt} bytes+headers", good and "attachment" in cd, f"{st} cd={cd!r} len={len(raw) if isinstance(raw,(bytes,bytearray)) else 'json'}")
    if good:
        p = os.path.join(OUT, f"e2e.{fmt}")
        with open(p, "wb") as f:
            f.write(raw)
        paths[fmt] = p

# 5b. deck -> themed 16:9 PDF ---------------------------------------------
section("deck to PDF export (slides-pdf)")
st, h, raw = req("POST", "/api/export", {"format": "pdf", "title": "E2E Deck", "docType": "slides", "content": SLIDES})
good = st == 200 and isinstance(raw, (bytes, bytearray)) and bytes(raw[:5]) == b"%PDF-" and len(raw) > 1500
pages = raw.count(b"/Page") - raw.count(b"/Pages") if good else 0  # /Type /Page minus the /Pages tree node
check("export slides->pdf themed deck", good and pages == 3, f"{st} pages={pages} len={len(raw) if good else 'json'}")
if good:
    with open(os.path.join(OUT, "e2e-deck.pdf"), "wb") as f:
        f.write(raw)

# 5c. credits ledger -------------------------------------------------------
section("credits ledger")
st, _, j = req("GET", "/api/credits")
ok = st == 200 and isinstance(j, dict) and j.get("plan") == "Free" and isinstance(j.get("remaining"), int) and j.get("limit") == 30
check("credits summary", ok, f"{st} {j}")

# 6. import round-trips ---------------------------------------------------
section("import (upload exported files back)")
for fmt, expect_type in (("pptx", "slides"), ("docx", "doc"), ("xlsx", "sheet"), ("pdf", "pdf")):
    p = paths.get(fmt)
    if not p:
        check(f"import {fmt}", False, "no exported file")
        continue
    with open(p, "rb") as f:
        data = f.read()
    st, _, j = req("POST", "/api/import", files=(f"e2e.{fmt}", data))
    ok = st == 200 and isinstance(j, dict) and j.get("type") == expect_type and j.get("content")
    check(f"import {fmt} -> {expect_type}", ok, f"{st} {str(j)[:160]}")

# 7. documents CRUD -------------------------------------------------------
section("document persistence")
st, _, j = req("GET", "/api/documents")
check("list documents", st == 200 and isinstance(j, dict) and "documents" in j, st)
st, _, j = req("POST", "/api/documents", {"type": "doc", "title": "CRUD Doc", "prompt": "test", "content": DOC})
doc_id = j.get("id") if isinstance(j, dict) else None
check("create document", st == 200 and doc_id, f"{st} {j}")
if doc_id:
    st, _, j = req("GET", f"/api/documents/{doc_id}")
    check("read document", st == 200 and isinstance(j, dict) and j.get("id") == doc_id, st)
    DOC2 = json.loads(json.dumps(DOC))
    DOC2["blocks"].append({"id": "9", "kind": "paragraph", "text": "Added by e2e."})
    st, _, j = req("PUT", f"/api/documents/{doc_id}", {"title": "CRUD Doc v2", "content": DOC2, "type": "doc"})
    st2, _, j2 = req("GET", f"/api/documents/{doc_id}")
    blocks = j2.get("content", {}).get("blocks", []) if isinstance(j2, dict) else []
    check("update + reread document", st == 200 and st2 == 200 and len(blocks) == 5, f"{st}/{st2} n={len(blocks)}")

# 8. LLM: outline + full generation --------------------------------------
section("LLM generation pipeline (outline -> document)")
t0 = time.time()
st, _, j = req("POST", "/api/generate/outline", {
    "type": "slides", "prompt": "Introduction to photosynthesis for high-school students",
    "audience": "Students", "tone": "Professional", "language": "English", "length": 6, "extra": "",
}, timeout=120)
outline = j.get("outline") if isinstance(j, dict) else None
check("generate outline", st == 200 and outline is not None, f"{st} {str(j)[:140]} ({time.time()-t0:.1f}s)")

if outline:
    t0 = time.time()
    st, _, j = req("POST", "/api/generate/document", {
        "type": "slides", "prompt": "Introduction to photosynthesis for high-school students",
        "audience": "Students", "tone": "Professional", "language": "English", "length": 6,
        "extra": "", "outline": outline,
    }, timeout=300)
    ok = st == 200 and isinstance(j, dict) and j.get("id") and isinstance(j.get("content"), dict) and len(j["content"].get("slides", [])) >= 3
    check("generate full slides document", ok, f"{st} slides={len(j.get('content', {}).get('slides', [])) if isinstance(j.get('content'), dict) else '?'} ({time.time()-t0:.1f}s)")
    if ok:
        gen_id = j["id"]
        gen_content = j["content"]
        # 9. AI contextual edit on the generated deck
        t0 = time.time()
        st, _, j = req("POST", "/api/harness/edit", {
            "type": "slides", "title": j.get("title", "Deck"), "content": gen_content,
            "instruction": "Make the wording of each slide title more professional.",
        }, timeout=300)
        edited = isinstance(j, dict) and j.get("action") == "edit" and isinstance(j.get("content"), dict)
        check("AI contextual edit", st == 200 and edited, f"{st} {str(j)[:160]} ({time.time()-t0:.1f}s)")

        # 10. cross-format conversion: slides -> doc
        t0 = time.time()
        st, _, j = req("POST", "/api/harness/edit", {
            "type": "slides", "title": "Photosynthesis", "content": gen_content,
            "instruction": "Convert this presentation into a Word document",
        }, timeout=300)
        conv = isinstance(j, dict) and j.get("action") == "convert" and isinstance(j.get("doc"), dict)
        check("cross-format convert slides->doc", st == 200 and conv, f"{st} {str(j)[:160]} ({time.time()-t0:.1f}s)")

# ---------------------------------------------------------------- summary
print("\n" + "=" * 50)
print(f"PASS {len(PASS)}  FAIL {len(FAIL)}")
for f in FAIL:
    print("  - " + f)
sys.exit(1 if FAIL else 0)
