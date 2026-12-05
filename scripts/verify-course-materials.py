"""Check the demo course materials end to end through the mobile API.

Usage:
  BASE=https://passionuniversty.lovable.app \
  STUDENT_TOKEN=<enrolled student access token> \
  OTHER_TOKEN=<signed-in, non-enrolled token> python3 scripts/verify-course-materials.py
"""
import os, requests
BASE = os.environ.get("BASE", "http://localhost:8080").rstrip("/")
COURSE = os.environ.get("COURSE", "44444444-4444-4444-8444-000000000003")
URL = f"{BASE}/api/mobile/v1/courses/{COURSE}/materials"
ok = True
def check(label, cond):
    global ok; ok &= cond; print(("PASS " if cond else "FAIL ") + label)

check("unauthenticated list -> 401", requests.get(URL).status_code == 401)
h = {"Authorization": "Bearer " + os.environ["STUDENT_TOKEN"]}
r = requests.get(URL, headers=h); check("enrolled list -> 200", r.status_code == 200)
data = r.json()["data"]; items = data.get("items", data) if isinstance(data, dict) else data
tests = [m for m in items if m.get("unit") == "Test materials"]
check("3 test materials listed", len(tests) == 3)
for m in tests:
    d = requests.get(BASE + m["file"]["downloadUrl"], headers=h).json().get("data") or {}
    url = d.get("url", "")
    check(f"{m['file']['fileName']}: absolute URL", url.startswith("http"))
    check(f"{m['file']['fileName']}: stream without token -> 401",
          requests.get(url, headers={"Range": "bytes=0-15"}).status_code == 401)
    f = requests.get(url, headers={**h, "Range": "bytes=0-15"})
    check(f"{m['file']['fileName']}: range request -> 206", f.status_code == 206)
    magic = {"pdf": b"%PDF", "docx": b"PK", "mp4": b"ftyp"}[m["file"]["fileName"].rsplit(".", 1)[1]]
    check(f"{m['file']['fileName']}: real file bytes", magic in f.content)
if os.environ.get("OTHER_TOKEN"):
    o = {"Authorization": "Bearer " + os.environ["OTHER_TOKEN"]}
    check("non-enrolled list -> 403", requests.get(URL, headers=o).status_code == 403)
    check("non-enrolled download -> 403",
          requests.get(URL + "/77777777-7777-4777-8777-000000000031/download", headers=o).status_code == 403)
raise SystemExit(0 if ok else 1)
