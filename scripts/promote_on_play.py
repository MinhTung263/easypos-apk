"""Công khai bản cài tay khi Google Play đã phát hành đủ 100% đúng versionCode đó.

Chạy bởi GitHub Actions (xem .github/workflows/promote-on-play.yml), cứ vài phút một lần:
  1. Đọc track Play (CHỈ ĐỌC) -> danh sách versionCode đã phát hành đủ.
  2. Với mỗi Release đang ở dạng pre-release có tag dạng v<tên>-<versionCode>:
     nếu versionCode đó đã có trên Play -> chuyển thành "mới nhất" (QR + thông báo cập nhật đổi theo).
Khoá Play lấy từ secret PLAY_JSON_KEY (nên là tài khoản dịch vụ CHỈ XEM, không phải khoá phát hành).
"""
import json, os, re, sys, urllib.request

import google.auth.transport.requests
from google.oauth2 import service_account

PKG = os.environ.get("PLAY_PACKAGE", "vn.softdreams.easypos")
TRACK = os.environ.get("PLAY_TRACK", "production")
REPO = os.environ["GITHUB_REPOSITORY"]
GH = os.environ["GITHUB_TOKEN"]


def call(url, method="GET", headers=None, body=None):
    req = urllib.request.Request(url, method=method, headers=headers or {}, data=body)
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
        return json.loads(data) if data else {}


def play_completed_codes():
    info = json.loads(os.environ["PLAY_JSON_KEY"])
    cred = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/androidpublisher"])
    cred.refresh(google.auth.transport.requests.Request())
    h = {"Authorization": f"Bearer {cred.token}", "Content-Type": "application/json"}
    base = f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PKG}/edits"
    edit = call(base, "POST", h, b"{}")
    try:
        track = call(f"{base}/{edit['id']}/tracks/{TRACK}", headers=h)
    finally:
        try:
            call(f"{base}/{edit['id']}", "DELETE", h)
        except Exception:
            pass
    codes = set()
    for rel in track.get("releases", []):
        if rel.get("status") == "completed":
            codes.update(int(c) for c in rel.get("versionCodes", []))
    return codes


def gh(path, method="GET", body=None):
    h = {"Authorization": f"Bearer {GH}", "Accept": "application/vnd.github+json"}
    data = json.dumps(body).encode() if body is not None else None
    return call(f"https://api.github.com/repos/{REPO}/{path}", method, h, data)


def main():
    pending = [r for r in gh("releases?per_page=30") if r["prerelease"] and not r["draft"]]
    if not pending:
        print("Không có bản nào đang chờ.")
        return
    codes = play_completed_codes()
    print("Play đã phát hành đủ:", sorted(codes))
    for r in sorted(pending, key=lambda r: r["tag_name"]):
        m = re.search(r"-(\d+)$", r["tag_name"])
        if not m or int(m.group(1)) not in codes:
            print("Chưa:", r["tag_name"])
            continue
        if not any(a["name"] == "latest.json" for a in r["assets"]):
            print("Bỏ qua (thiếu latest.json):", r["tag_name"])
            continue
        gh(f"releases/{r['id']}", "PATCH", {"prerelease": False, "draft": False, "make_latest": "true"})
        print("ĐÃ CÔNG KHAI:", r["tag_name"])


if __name__ == "__main__":
    sys.exit(main())
