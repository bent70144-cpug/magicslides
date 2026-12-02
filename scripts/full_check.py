#!/usr/bin/env python3
"""Full-pipeline check: generation for all 4 formats + edit + convert + export
+ import + validation. Retries nothing — a failure is reported so it can be
fixed and the loop re-run."""

import json
import sys
import time
import urllib.request
import urllib.error
import os

BASE = "http://localhost:3000"
OUT = "/tmp/check-out"
os.makedirs(OUT, exist_ok=True)

# gentle pacing between LLM-bound steps to avoid self-inflicted 429s
PACE = float(os.environ.get("PACE", "6"))


def breathe():
    time.sleep(PACE)


PASS, FAIL = [], []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    print(f"  {'ok ' if cond else 'FAIL'} {name}  {'' if cond else detail}")


def post_json(path, body, timeout=300):
    req = urllib.request.Request(
        BASE + path, data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read()), time.time() - t0
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read()), time.time() - t0
        except Exception:
            return e.code, {}, time.time() - t0


def upload(path, fname, data, timeout=300):
    boundary = "----chkBoundary7MA4YWxk"
    head = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
        f'filename="{fname}"\r\nContent-Type: application/octet-stream\r\n\r\n'
    ).encode()
    b = head + data + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(
        BASE + path, data=b, method="POST")
    req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read()), time.time() - t0
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read()), time.time() - t0
        except Exception:
            return e.code, {}, time.time() - t0


def get(path, timeout=60):
    try:
        with urllib.request.urlopen(BASE + path, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


GEN = {
    "slides": {"prompt": "Introduction to photosynthesis for students", "length": 6},
    "doc": {"prompt": "A short guide to urban composting for beginners", "length": 600},
    "sheet": {"prompt": "Quarterly household budget tracker with categories", "length": 12},
    "pdf": {"prompt": "Two-page safety briefing for a small office", "length": 800},
}

# ------------------------------------------------------------------
# 1. outline + full generation, per format
# ------------------------------------------------------------------
print("== generation: outline -> document (all 4 formats) ==")
docs = {}
for t, p in GEN.items():
    breathe()
    st, j, dt = post_json("/api/generate/outline", {
        "type": t, "prompt": p["prompt"], "audience": "General",
        "tone": "Professional", "language": "English", "length": p["length"],
        "extra": ""}, timeout=280)
    check(f"outline {t}", st == 200 and isinstance(j.get("outline"), (dict, list)), f"{st} {str(j)[:120]} ({dt:.1f}s)")

    breathe()
    outline = j.get("outline") if isinstance(j, dict) else None
    st, j, dt = post_json("/api/generate/document", {
        "type": t, "prompt": p["prompt"], "audience": "General",
        "tone": "Professional", "language": "English", "length": p["length"],
        "extra": "", "outline": outline}, timeout=300)
    ok = st == 200 and isinstance(j, dict) and j.get("id") and j.get("content")
    check(f"generate document {t}", ok, f"{st} {str(j)[:150]} ({dt:.1f}s)")
    if ok:
        docs[t] = j
        c = j["content"]
        if t == "slides":
            print(f"      -> {len(c.get('slides', []))} slides")
        elif t in ("doc", "pdf"):
            print(f"      -> {len(c.get('blocks', []))} blocks")
        elif t == "sheet":
            print(f"      -> {len(c.get('sheets', []))} sheets, rows: {[len(s['rows']) for s in c['sheets']]}")

# ------------------------------------------------------------------
# 2. AI edit per format (contextual, targeted)
# ------------------------------------------------------------------
print("== AI contextual edit (all 4 formats) ==")
EDIT_INSTR = {
    "slides": "Add one final slide titled 'Thank You' with a closing message.",
    "doc": "Add a short concluding paragraph at the end.",
    "sheet": "Rename the first sheet to 'Summary'.",
    "pdf": "Add a short conclusion section at the end.",
}
for t, j in docs.items():
    breathe()
    st, r, dt = post_json("/api/harness/edit", {
        "type": t, "title": j["title"], "content": j["content"],
        "instruction": EDIT_INSTR[t]}, timeout=300)
    ok = st == 200 and isinstance(r, dict) and r.get("action") == "edit" and r.get("content")
    check(f"AI edit {t}", ok, f"{st} {str(r)[:150]} ({dt:.1f}s)")

# ------------------------------------------------------------------
# 3. cross-format conversion (slides->doc, doc->pdf, sheet->slides)
# ------------------------------------------------------------------
print("== cross-format conversion ==")
CONV = [("slides", "doc", "Convert this presentation into a Word document"),
        ("doc", "pdf", "Convert this document into a PDF report"),
        ("sheet", "slides", "Convert this spreadsheet into a presentation")]
for src, tgt, instr in CONV:
    if src not in docs:
        check(f"convert {src}->{tgt}", False, "source doc missing")
        continue
    breathe()
    st, r, dt = post_json("/api/harness/edit", {
        "type": src, "title": docs[src]["title"], "content": docs[src]["content"],
        "instruction": instr}, timeout=300)
    ok = st == 200 and isinstance(r, dict) and r.get("action") == "convert" and isinstance(r.get("doc"), dict)
    check(f"convert {src}->{tgt}", ok, f"{st} {str(r)[:150]} ({dt:.1f}s)")

# ------------------------------------------------------------------
# 4. export + import round-trip per format
# ------------------------------------------------------------------
print("== export + import (all 4 formats) ==")
FMT = {"slides": "pptx", "doc": "docx", "sheet": "xlsx", "pdf": "pdf"}
for t, j in docs.items():
    try:
        req = urllib.request.Request(
            BASE + "/api/export", data=json.dumps({
                "format": FMT[t], "title": j["title"], "docType": t,
                "content": j["content"]}).encode(),
            headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
            st, hdrs = r.status, dict(r.headers)
    except urllib.error.HTTPError as e:
        st, data = e.code, e.read()
    magic = b"PK" if FMT[t] != "pdf" else b"%PDF-"
    check(f"export {FMT[t]}", st == 200 and bytes(data[:4]).startswith(magic[:2]) and len(data) > 1500,
          f"{st} len={len(data)} body={data[:140]}")

    if st != 200:
        check(f"import {FMT[t]} -> {t}", False, "export failed")
        continue
    p = os.path.join(OUT, f"chk.{FMT[t]}")
    with open(p, "wb") as f:
        f.write(data)
    st, r, dt = upload("/api/import", f"chk.{FMT[t]}", data)
    ok = st == 200 and isinstance(r, dict) and r.get("type") == t and r.get("content")
    check(f"import {FMT[t]} -> {t}", ok, f"{st} {str(r)[:120]}")

# ------------------------------------------------------------------
# 5. validation + render + document CRUD + skills
# ------------------------------------------------------------------
print("== infrastructure ==")
st, raw = get("/api/skills")
check("skills", st == 200, st)
st, raw = get("/api/documents")
check("documents list", st == 200, st)

for t, j in docs.items():
    st, r, dt = post_json("/api/validate", {"type": t, "content": j["content"]})
    check(f"validate {t}", st == 200 and isinstance(r, dict) and r.get("ok"), f"{st} {str(r)[:120]}")

# ------------------------------------------------------------------
print("\n" + "=" * 52)
print(f"PASS {len(PASS)}  FAIL {len(FAIL)}")
for f in FAIL:
    print("  - " + f)
sys.exit(1 if FAIL else 0)
