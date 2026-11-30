// 共有ロジック（ページとService Workerの両方で読み込む）
'use strict';

const NR = (() => {
  const DB_NAME = 'notif-reader';
  const TAG = 'nreader';
  let dbp = null;

  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('articles')) db.createObjectStore('articles', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => { dbp = null; rej(r.error); };
    });
    return dbp;
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function os(name, mode) { const db = await openDB(); return db.transaction(name, mode).objectStore(name); }

  const db = {
    all: async () => req((await os('articles', 'readonly')).getAll()),
    get: async id => req((await os('articles', 'readonly')).get(id)),
    put: async a => req((await os('articles', 'readwrite')).put(a)),
    del: async id => req((await os('articles', 'readwrite')).delete(id)),
    getKV: async k => req((await os('kv', 'readonly')).get(k)),
    setKV: async (k, v) => req((await os('kv', 'readwrite')).put(v, k)),
  };

  const DEFAULTS = { chunkSize: 300, tapAction: 'close', buttons: 'prevnext' };
  async function settings() { return Object.assign({}, DEFAULTS, (await db.getKV('settings')) || {}); }

  // 長すぎる文を自然な位置（読点・空白）で切る
  function hardCut(s, size) {
    const out = [];
    while (s.length > size) {
      let cut = -1;
      for (let i = size; i > size * 0.6; i--) {
        if ('、，,　 ・'.includes(s[i - 1])) { cut = i; break; }
      }
      if (cut < 0) cut = size;
      out.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (s) out.push(s);
    return out;
  }

  // 段落単位で、おおむね size 文字以内の表示単位に分割
  function chunkText(text, size = 300) {
    size = Math.max(50, size | 0);
    const paras = text.replace(/\r\n?/g, '\n').split(/\n+/).map(s => s.trim()).filter(Boolean);
    const chunks = [];
    let buf = '';
    const flush = () => { if (buf) { chunks.push(buf); buf = ''; } };
    for (const p of paras) {
      if (p.length > size) {
        // 直前の短い段落（見出し等）は次の段落の頭にまとめる
        let seg = '';
        if (buf && buf.length < size * 0.25) { seg = buf + '\n'; buf = ''; } else flush();
        // 文で区切ってから size 以内に詰める
        const sents = p.split(/(?<=[。．！？!?][」』）)”"']*)|(?<=[.;:])\s+/).map(s => s.trim()).filter(Boolean);
        for (const s0 of sents) {
          for (const s of (s0.length > size ? hardCut(s0, size) : [s0])) {
            const joined = seg ? seg + (/[　-鿿＀-￯\n]$/.test(seg) ? '' : ' ') + s : s;
            if (joined.length > size && seg.trim()) { chunks.push(seg.trim()); seg = s; } else seg = joined;
          }
        }
        // 末尾が短すぎる場合は前と結合（少しのはみ出しは許容）
        if (seg) {
          const last = chunks[chunks.length - 1];
          if (last && seg.length < size * 0.25 && last.length + seg.length <= size * 1.25) chunks[chunks.length - 1] = last + seg;
          else chunks.push(seg);
        }
      } else if (!buf) {
        buf = p;
      } else if (buf.length + 1 + p.length <= size) {
        buf += '\n' + p;
      } else {
        flush(); buf = p;
      }
    }
    flush();
    return chunks.length ? chunks : [''];
  }

  function makeArticle(title, text, size) {
    text = text.replace(/\r\n?/g, '\n').trim();
    const firstLine = text.split('\n').find(s => s.trim()) || '無題';
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      title: (title || '').trim() || firstLine.trim().slice(0, 40),
      text, chunks: chunkText(text, size), pos: 0,
      created: Date.now(), read: Date.now(),
    };
  }

  // 分割サイズ変更時：読んでいた位置（文字オフセット）を保って再分割
  function rechunk(a, size) {
    const before = a.chunks.slice(0, a.pos).join('').length;
    a.chunks = chunkText(a.text, size);
    let acc = 0, pos = 0;
    for (let i = 0; i < a.chunks.length; i++) { if (acc + a.chunks[i].length > before) { pos = i; break; } acc += a.chunks[i].length; pos = i; }
    a.pos = pos;
    return a;
  }

  async function show(reg, a, pos) {
    const st = await settings();
    const n = a.chunks.length;
    pos = Math.max(0, Math.min(pos, n - 1));
    const max = typeof Notification !== 'undefined' && Notification.maxActions ? Notification.maxActions : 2;
    const all = { prev: { action: 'prev', title: '◀ 前へ' }, next: { action: 'next', title: '次へ ▶' }, close: { action: 'close', title: '✕ 消去' } };
    let order = st.buttons === 'nextclose' ? ['next', 'close', 'prev'] : ['prev', 'next', 'close'];
    const actions = order.slice(0, Math.max(2, Math.min(3, max))).map(k => all[k]);
    const end = pos === n - 1 ? '（終）' : '';
    await reg.showNotification(`${a.title}　${pos + 1}/${n}${end}`, {
      body: a.chunks[pos], tag: TAG, renotify: false, silent: true,
      requireInteraction: true, actions, data: { id: a.id, pos },
      icon: 'icon-192.png', badge: 'badge-96.png',
    });
    return pos;
  }

  async function closeAll(reg) { for (const n of await reg.getNotifications({ tag: TAG })) n.close(); }

  // action: 'prev' | 'next' | 'close' | 'body'
  async function handle(reg, action, data) {
    if (!data || !data.id) return;
    let act = action;
    if (act === 'body') {
      const st = await settings();
      act = st.tapAction; // 'close' | 'next' | 'open'
    }
    if (act === 'close') { await closeAll(reg); return 'closed'; }
    if (act === 'open') return 'open';
    const a = await db.get(data.id);
    if (!a) { await closeAll(reg); return; }
    const delta = act === 'next' ? 1 : act === 'prev' ? -1 : 0;
    a.pos = Math.max(0, Math.min(data.pos + delta, a.chunks.length - 1));
    a.read = Date.now();
    await db.put(a);
    await show(reg, a, a.pos);
    return 'moved';
  }

  return { db, settings, chunkText, makeArticle, rechunk, show, handle, closeAll, TAG, DEFAULTS };
})();

if (typeof module !== 'undefined') module.exports = NR;
