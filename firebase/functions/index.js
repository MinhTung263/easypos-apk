/**
 * Công khai bản cài tay (APK ngoài store) khi Google Play đã phát hành đủ 100% đúng versionCode đó.
 *
 * Cứ 5 phút:
 *  1. Lấy các GitHub Release đang ở dạng pre-release (đăng bằng `publish_github_release.sh --stage`).
 *     Không có bản nào chờ thì dừng luôn, không gọi Play.
 *  2. Đọc track Play (CHỈ ĐỌC) bằng tài khoản dịch vụ của chính function (không có file khoá).
 *  3. Bản chờ nào có versionCode (số cuối của tag, vd v5.12.3-400568) đã "completed" trên Play
 *     thì chuyển thành "mới nhất": QR + trang tải + thông báo "Có bản mới" trong app đổi theo.
 *
 * Cần: secret GITHUB_TOKEN (fine-grained, chỉ repo easypos-apk, quyền Contents: read/write);
 * tài khoản dịch vụ chạy function được mời vào Play Console với quyền xem thông tin ứng dụng.
 */
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const { google } = require("googleapis");

const GITHUB_TOKEN = defineSecret("GITHUB_TOKEN");
const REPO = "MinhTung263/easypos-apk";
const PACKAGE = "vn.softdreams.easypos";
const TRACK = "production";

async function gh(path, method = "GET", body) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN.value()}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function playCompletedCodes() {
  const auth = new google.auth.GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/androidpublisher"],
  });
  const publisher = google.androidpublisher({ version: "v3", auth });
  // "Edit" chỉ là phiên đọc tạm; xoá ngay, không sửa gì trên Play.
  const { data: edit } = await publisher.edits.insert({ packageName: PACKAGE });
  try {
    const { data: track } = await publisher.edits.tracks.get({
      packageName: PACKAGE,
      editId: edit.id,
      track: TRACK,
    });
    const codes = new Set();
    for (const rel of track.releases || []) {
      if (rel.status === "completed") (rel.versionCodes || []).forEach((c) => codes.add(Number(c)));
    }
    return codes;
  } finally {
    await publisher.edits.delete({ packageName: PACKAGE, editId: edit.id }).catch(() => {});
  }
}

exports.promoteSideload = onSchedule(
  {
    schedule: "every 5 minutes",
    region: "asia-southeast1",
    timeZone: "Asia/Ho_Chi_Minh",
    secrets: [GITHUB_TOKEN],
    timeoutSeconds: 120,
    maxInstances: 1,
    retryCount: 0,
  },
  async () => {
    const releases = await gh("releases?per_page=30");
    const pending = releases.filter((r) => r.prerelease && !r.draft);
    if (pending.length === 0) {
      logger.info("Không có bản cài tay nào đang chờ.");
      return;
    }
    const codes = await playCompletedCodes();
    logger.info("Play đã phát hành đủ", { codes: [...codes] });
    for (const r of pending.sort((a, b) => a.tag_name.localeCompare(b.tag_name))) {
      const m = /-(\d+)$/.exec(r.tag_name);
      if (!m || !codes.has(Number(m[1]))) {
        logger.info("Chưa phát hành trên Play", { tag: r.tag_name });
        continue;
      }
      if (!r.assets.some((a) => a.name === "latest.json")) {
        logger.warn("Bỏ qua, thiếu latest.json", { tag: r.tag_name });
        continue;
      }
      await gh(`releases/${r.id}`, "PATCH", { prerelease: false, draft: false, make_latest: "true" });
      logger.info("ĐÃ CÔNG KHAI bản cài tay", { tag: r.tag_name });
    }
  },
);
