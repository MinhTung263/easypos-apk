// Trang quản lý phát hành: liệt kê bản chờ, bấm Phát hành là công khai (PATCH Release).
const REPO = 'MinhTung263/easypos-apk';
const API = `https://api.github.com/repos/${REPO}`;
// Tag vừa phát hành thành công: ẩn nút ngay (GitHub cập nhật chậm, tải lại danh sách có thể còn thấy "chờ").
const released = new Set();

const ICON_TRAY = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 13.5 6.2 6.3A2 2 0 0 1 8.1 5h7.8a2 2 0 0 1 1.9 1.3l2.7 7.2"/><path d="M3.5 13.5v4a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4h-5.2a1 1 0 0 0-.9.6 3 3 0 0 1-5.8 0 1 1 0 0 0-.9-.6z"/></svg>';
const ICON_WARN = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.2 21 19.5H3z"/><path d="M12 10v4.2"/><path d="M12 17.1h.01"/></svg>';
const TOKEN_KEY = 'easypos_release_token';

function parseReleases(list) {
  const rels = list.filter((r) => !r.draft);
  const live = rels.find((r) => !r.prerelease) || null;
  // Như App Store: chỉ có MỘT bản đang chờ (bản đăng mới nhất); bản chờ cũ hơn đã bị thay thế.
  const pending = rels.filter((r) => r.prerelease).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 1);
  return { live, pending };
}

function versionOf(r) {
  const m = /^v(.+)-(\d+)$/.exec(r.tag_name);
  return m ? { name: m[1], code: m[2] } : { name: r.tag_name, code: '' };
}

function notesOf(r) {
  const m = /Thay đổi:\s*([\s\S]*?)(?:\n## |$)/.exec(r.body || '');
  if (!m) return '';
  // Mỗi gạch đầu dòng "- " một dòng, kể cả khi ghi chú bị dính liền trên một dòng.
  return m[1].trim().replace(/\s+-\s+/g, '\n- ').replace(/^-?\s*/, '- ');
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
      throw new Error(`GitHub đang chặn tạm vì mạng này gọi quá nhiều (60 lượt mỗi giờ). Thử lại lúc ${at} nhé, hoặc mở bằng điện thoại.`);
    }
    if (!res.ok) throw new Error(`Không tải được danh sách (${res.status})`);
    return parseReleases(await res.json());
  }

  // Mở sẵn issue "Phát hành <tag>": workflow công khai bản đó (chỉ chủ repo kích hoạt được), không cần token.
  function issueUrl(tag) {
    const t = encodeURIComponent('Phát hành ' + tag);
    const b = encodeURIComponent('Bấm Submit new issue là bản này được phát hành. Xong sẽ tự đóng.');
    return `https://github.com/${REPO}/issues/new?title=${t}&body=${b}`;
  }

  function card(r, kind) {
    const v = versionOf(r);
    const notes = notesOf(r);
    const live = kind === 'live';
    const done = released.has(r.tag_name) && !live;
    const size = sizeMb(r);
    let action = '';
    if (done) {
      action = '<div class="msg good">Đã phát hành. QR và máy đã cài sẽ báo bản mới sau khoảng 1 đến 2 phút.</div>';
    } else if (!live) {
      action = `<div class="actions"><a class="btn primary" href="${issueUrl(r.tag_name)}" target="_blank" rel="noopener">Phát hành</a>
        <button class="btn ghost" data-id="${r.id}" data-tag="${esc(r.tag_name)}">Phát hành ngay bằng token</button></div><div class="msg" id="msg-${r.id}"></div>`;
    }
    return `<div class="card fresh">
      <div class="hero"><img class="icon" src="logo.png" alt="">
        <div class="t"><p class="name">EasyPOS</p><p class="vline">Phiên bản ${esc(v.name)}</p>
          <span class="badge ${live ? 'live' : 'wait'}">${live ? 'ĐANG PHÁT HÀNH' : 'ĐANG CHỜ'}</span></div></div>
      <div class="stats">
        <div class="stat"><b>${esc(v.code || '–')}</b><span>Build</span></div>
        <div class="stat"><b>${size ? size.replace(' MB', '') : '–'}</b><span>MB</span></div>
        <div class="stat"><b>${new Date(r.created_at).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</b><span>Đăng</span></div>
      </div>
      ${notes ? `<div class="news"><p class="h">Có gì mới</p><p>${esc(notes)}</p></div>` : ''}
      ${action}
      <a class="more" href="${esc(r.html_url)}" target="_blank" rel="noopener">Xem trên GitHub</a>
    </div>`;
  }

  function empty(icon, title) {
    return `<div class="card fresh empty"><div class="ring">${icon}</div><b>${title}</b></div>`;
  }

  function render({ live, pending }) {
    let html = '';
    if (pending.length) html += pending.map((r) => card(r, 'wait')).join('');
    else html += empty(ICON_TRAY, live ? 'Chưa có bản nào đang chờ' : 'Chưa có bản nào');
    if (live) html += '<h2>Đang phát hành</h2>' + card(live, 'live');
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
      btn.parentElement.remove();
      msg.className = 'msg good';
      msg.textContent = 'Đã phát hành. QR và máy đã cài sẽ báo bản mới sau khoảng 1 đến 2 phút.';
      setTimeout(() => load().then(render), 2500);
    } catch (e) {
      btn.disabled = false; msg.className = 'msg err'; msg.textContent = e.message;
    }
  }

  $('today').textContent = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' });
  load().then(render).catch((e) => { $('app').innerHTML = `<div class="card empty"><div class="ring">${ICON_WARN}</div><b>Chưa tải được</b><span>${esc(e.message)}</span></div>`; });
}
