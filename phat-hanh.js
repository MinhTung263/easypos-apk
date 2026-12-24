// Trang quản lý phát hành: liệt kê bản chờ, bấm Phát hành là công khai (PATCH Release).
const REPO = 'MinhTung263/easypos-apk';
const API = `https://api.github.com/repos/${REPO}`;
// Tag vừa phát hành thành công: ẩn nút ngay (GitHub cập nhật chậm, tải lại danh sách có thể còn thấy "chờ").
const released = new Set();

const TOKEN_KEY = 'easypos_release_token';

function parseReleases(list) {
  const rels = list.filter((r) => !r.draft);
  const live = rels.find((r) => !r.prerelease) || null;
  const pending = rels.filter((r) => r.prerelease).sort((a, b) => b.tag_name.localeCompare(a.tag_name));
  return { live, pending };
}

function versionOf(r) {
  const m = /^v(.+)-(\d+)$/.exec(r.tag_name);
  return m ? { name: m[1], code: m[2] } : { name: r.tag_name, code: '' };
}

function notesOf(r) {
  const m = /Thay đổi:\s*(.+)/.exec(r.body || '');
  return m ? m[1].trim() : '';
}

function sizeMb(r) {
  const apk = (r.assets || []).find((a) => /\.apk$/i.test(a.name));
  return apk ? `${(apk.size / 1048576).toFixed(0)} MB` : '';
}

if (typeof module !== 'undefined') module.exports = { parseReleases, versionOf, notesOf, sizeMb };

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const date = (s) => new Date(s).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

  async function load() {
    // Có token thì gọi bằng token (5000 lượt/giờ); không có thì ẩn danh (chỉ 60 lượt/giờ cho mỗi mạng, dễ hết).
    const headers = { Accept: 'application/vnd.github+json' };
    const t = localStorage.getItem(TOKEN_KEY);
    if (t) headers.Authorization = `Bearer ${t}`;
    let res = await fetch(`${API}/releases?per_page=30`, { headers });
    if (res.status === 401 && t) { // token cũ hết hạn: thử lại ẩn danh
      res = await fetch(`${API}/releases?per_page=30`, { headers: { Accept: headers.Accept } });
    }
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
      const at = reset ? new Date(reset).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : 'ít phút nữa';
      throw new Error(`GitHub tạm giới hạn lượt xem danh sách (mạng này dùng quá 60 lượt/giờ). Thử lại lúc ${at}, hoặc xem trên điện thoại.`);
    }
    if (!res.ok) throw new Error(`Không tải được danh sách (${res.status})`);
    return parseReleases(await res.json());
  }

  // Mở sẵn issue "Phát hành <tag>": workflow công khai bản đó (chỉ chủ repo kích hoạt được), không cần token.
  function issueUrl(tag) {
    const t = encodeURIComponent('Phát hành ' + tag);
    const b = encodeURIComponent('Bấm Submit new issue để công khai bản này. Workflow sẽ tự xử lý rồi đóng issue.');
    return `https://github.com/${REPO}/issues/new?title=${t}&body=${b}`;
  }

  function card(r, kind) {
    const v = versionOf(r);
    const notes = notesOf(r);
    const live = kind === 'live';
    return `<div class="card">
      <span class="tag ${live ? 'live' : 'wait'}">${live ? 'ĐANG PHÁT HÀNH (khách đang thấy)' : 'ĐANG CHỜ PHÁT HÀNH'}</span>
      <div class="ver">${esc(v.name)} <small style="font-weight:600;color:var(--muted)">(build ${esc(v.code)})</small></div>
      <div class="meta">Đăng lúc ${date(r.created_at)}${sizeMb(r) ? ' · ' + sizeMb(r) : ''}</div>
      ${notes ? `<div class="notes"><b>Có gì mới:</b> ${esc(notes)}</div>` : ''}
      ${(live || released.has(r.tag_name)) ? (released.has(r.tag_name) && !live ? '<div class="msg good">Đã phát hành, QR và thông báo cập nhật đổi sau 1 đến 2 phút.</div>' : '') : `<a class="go" href="${issueUrl(r.tag_name)}" target="_blank" rel="noopener">Phát hành bản ${esc(v.code)}<small>Không cần token: GitHub mở sẵn, bạn chỉ bấm Submit new issue</small></a><button class="alt" data-id="${r.id}" data-tag="${esc(r.tag_name)}">Hoặc phát hành ngay bằng token</button><div class="msg" id="msg-${r.id}"></div>`}
      <a class="link" href="${esc(r.html_url)}" target="_blank" rel="noopener">Xem trên GitHub</a>
    </div>`;
  }

  function render({ live, pending }) {
    let html = '';
    if (pending.length === 0 && !live) {
      html += '<div class="card"><b>Chưa có bản nào trên GitHub.</b><div class="meta">Đăng bản cài tay đầu tiên bằng Cmd+Shift+R, chọn [S]. Bản vừa đăng sẽ hiện ở đây để bạn bấm Phát hành.</div></div>';
    } else if (pending.length === 0) {
      html += '<div class="card"><b>Không có bản nào đang chờ.</b><div class="meta">Khách đang dùng bản mới nhất bên dưới. Muốn phát hành bản mới, đăng bằng Cmd+Shift+R, chọn [S].</div></div>';
    } else {
      html += pending.map((r) => card(r, 'wait')).join('');
    }
    if (live) html += card(live, 'live');
    $('app').innerHTML = html;
    document.querySelectorAll('button[data-id]').forEach((b) => b.addEventListener('click', () => publish(b)));
  }

  function getToken() {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t) {
      t = (prompt('Dán token GitHub (chỉ repo easypos-apk, quyền Contents: Read and write):') || '').trim();
      if (t) localStorage.setItem(TOKEN_KEY, t);
    }
    return t;
  }

  async function publish(btn) {
    const tag = btn.dataset.tag;
    const msg = $('msg-' + btn.dataset.id);
    if (!confirm(`Phát hành ${tag} cho toàn bộ khách?`)) return;
    const token = getToken();
    if (!token) return;
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Đang phát hành…';
    try {
      const res = await fetch(`${API}/releases/${btn.dataset.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
        body: JSON.stringify({ draft: false, prerelease: false, make_latest: 'true' }),
      });
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        localStorage.removeItem(TOKEN_KEY);
        throw new Error('Token sai hoặc thiếu quyền. Bấm lại để nhập token mới.');
      }
      if (!res.ok) throw new Error(`Lỗi ${res.status}`);
      released.add(tag);
      btn.remove();
      msg.className = 'msg good';
      msg.textContent = 'Đã phát hành! QR và thông báo cập nhật đổi sau 1 đến 2 phút.';
      setTimeout(() => load().then(render), 2500);
    } catch (e) {
      btn.disabled = false; msg.className = 'msg err'; msg.textContent = e.message;
    }
  }

  $('forget').addEventListener('click', (e) => {
    e.preventDefault(); localStorage.removeItem(TOKEN_KEY); alert('Đã xóa token khỏi trình duyệt này.');
  });
  load().then(render).catch((e) => { $('app').innerHTML = `<div class="card err">${esc(e.message)}</div>`; });
}
