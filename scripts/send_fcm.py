#!/usr/bin/env python3
"""Gửi tin FCM tới chủ đề `sideload-update` để máy đã cài bản cài tay kiểm tra bản mới NGAY.

Dùng khóa tài khoản dịch vụ chỉ có quyền gửi FCM, đặt trong secret FCM_JSON_KEY.
Không có secret thì bỏ qua (thoát 0), không làm hỏng việc phát hành.
Cách dùng: python scripts/send_fcm.py <tag>
"""
import json
import os
import sys

key = os.environ.get("FCM_JSON_KEY", "").strip()
tag = sys.argv[1] if len(sys.argv) > 1 else ""
if not key:
    print("Chưa có FCM_JSON_KEY: bỏ qua bước báo máy qua FCM.")
    sys.exit(0)

from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account

info = json.loads(key)
creds = service_account.Credentials.from_service_account_info(
    info, scopes=["https://www.googleapis.com/auth/firebase.messaging"]
)
session = AuthorizedSession(creds)
body = {
    "message": {
        "topic": "sideload-update",
        "notification": {
            "title": "EasyPOS có bản mới",
            "body": "Mở app để cập nhật" + (f" lên {tag}" if tag else "") + ".",
        },
        "data": {"code": "SIDELOAD_UPDATE", "tag": tag},
        "android": {"priority": "HIGH", "ttl": "3600s"},
    }
}
res = session.post(
    f"https://fcm.googleapis.com/v1/projects/{info['project_id']}/messages:send", json=body, timeout=30
)
print("FCM:", res.status_code, res.text[:300])
sys.exit(0 if res.ok else 1)
