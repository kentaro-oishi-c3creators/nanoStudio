import { readModel } from './model.js';

const libraryKey = 'nanostudio-library-v1';
const syncKey = 'nanostudio-library-code';
const endpoint = 'https://nanostudio-library.isikenn0223-c3creators.workers.dev/shelf';
const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder();
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2,'0')).join('');

export const newSyncCode = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const currentSyncCode = () => localStorage.getItem(syncKey) || '';

export function readLibrary() {
  const parsed = JSON.parse(localStorage.getItem(libraryKey) || '[]');
  return Array.isArray(parsed) ? parsed : [];
}

export function saveWork(work) {
  const works = readLibrary();
  const existing = works.find(item => item.id === work.id);
  const saved = { ...existing, ...work, updated: Math.max(Date.now(), (existing?.updated || 0) + 1) };
  const next = [...works.filter(item => item.id !== work.id), saved];
  localStorage.setItem(libraryKey, JSON.stringify(next));
  return saved;
}

export function snapshot(model, sample, mode, step, granularity) {
  return { model, sample, mode, step, granularity };
}

function merge(local, remote) {
  const latest = new Map(remote.map(item => [item.id, item]));
  for (const work of local) {
    if (!latest.has(work.id) || work.updated >= latest.get(work.id).updated) latest.set(work.id, work);
  }
  return [...latest.values()].sort((a,b) => a.id.localeCompare(b.id));
}

async function sync(code, connect) {
  const normalized = code.toLowerCase().trim();
  if (!/^[a-f0-9]{64}$/.test(normalized)) throw Error('64文字の同期キーを確認してください。');
  const raw = Uint8Array.from(normalized.match(/../g), byte => parseInt(byte,16));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode('nanostudio-auth:' + normalized));
  const headers = { Authorization: 'Bearer ' + hex(digest) };
  for (let attempt=0; attempt<3; attempt++) {
    const response = await fetch(endpoint,{headers, signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('同期サーバーに接続できませんでした。');
    let remote = [];
    if (response.status !== 204) {
      const cipher = Uint8Array.from(atob(await response.text()), c=>c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:cipher.slice(0,12)},key,cipher.slice(12));
      remote = JSON.parse(utf8Decoder.decode(plain));
      for (const work of remote) readModel(work.model);
    }
    if (!connect && currentSyncCode() !== normalized) return;
    // Read again after the network wait so a newer local edit survives.
    const local = readLibrary();
    const merged = merge(local,remote);
    if (JSON.stringify(merged) !== JSON.stringify(remote) || response.status === 204) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,utf8.encode(JSON.stringify(merged))));
      const binary = Array.from(iv, c=>String.fromCharCode(c)).join('') + Array.from(encrypted, c=>String.fromCharCode(c)).join('');
      const upload = await fetch(endpoint,{method:'PUT', headers:{...headers,'X-Revision':response.headers.get('X-Revision')}, body:btoa(binary), signal:AbortSignal.timeout(15000)});
      if (upload.status === 409) continue;
      if (upload.status === 413) throw Error('同期容量を超えました。端末には作品が残っています。');
      if (!upload.ok) throw Error('クラウドに保存できませんでした。');
    }
    if (!connect && currentSyncCode() !== normalized) return;
    localStorage.setItem(libraryKey,JSON.stringify(merge(readLibrary(),merged)));
    if (connect) localStorage.setItem(syncKey, normalized);
    return;
  }
  throw Error('別の端末から更新されました。もう一度同期してください。');
}

let pending = Promise.resolve();
export function syncLibrary(code = currentSyncCode(), connect = false) {
  if (!code) return Promise.resolve();
  const next = pending.then(()=>sync(code, connect));
  pending = next.catch(()=>{});
  return next;
}
export function disconnectLibrary() { localStorage.removeItem(syncKey); }
