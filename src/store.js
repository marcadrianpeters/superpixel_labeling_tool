// Where a project lives: a real folder (Chrome, Edge) or, elsewhere, this browser plus a zip.
const IMG = /\.(png|jpe?g|webp|bmp|gif|tiff?|avif)$/i;
const sort = l => l.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
let dbp; const db = () => (dbp ||= new Promise((ok, no) => { const r = indexedDB.open('superpixel', 1); r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('recent'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const tx = async (s, mode, f) => { const t = (await db()).transaction(s, mode, { durability: 'strict' }), q = f(t.objectStore(s)); return new Promise((ok, no) => { t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };

// Chromium can drop its whole database after a crash while saving. So the labels kept in the browser lie a second time in its private file area, where there is one.
const flat = path => encodeURIComponent(path);
const spare = async create => (await navigator.storage.getDirectory()).getDirectoryHandle('superpixel-copy', { create });
const copy = {
  async read(path) { try { return new Uint8Array(await (await (await (await spare(false)).getFileHandle(flat(path))).getFile()).arrayBuffer()); } catch { return null; } },
  async write(path, bytes) { try { const w = await (await (await spare(true)).getFileHandle(flat(path), { create: true })).createWritable(); await w.write(bytes); await w.close(); } catch { /* no such area here, e.g. a page opened by double click */ } },
};

export const recent = {
  async list() { try { return (await tx('recent', 'readonly', s => s.getAll())).sort((a, b) => b.at - a.at); } catch { return []; } },
  async add(handle) { try { const l = await recent.list(); for (const r of l) if (r.id !== undefined && await r.handle.isSameEntry(handle)) await tx('recent', 'readwrite', s => s.delete(r.id)); const id = Date.now(); await tx('recent', 'readwrite', s => s.put({ id, at: id, name: handle.name, handle }, id)); for (const r of (await recent.list()).slice(5)) await tx('recent', 'readwrite', s => s.delete(r.id)); } catch { /* a list of recent folders is a comfort, not a need */ } },
};

export class FolderStore {
  constructor(handle) { this.root = handle; this.name = handle.name; this.folder = true; }
  async allowed() { const o = { mode: 'readwrite' }; return !this.root.queryPermission || await this.root.queryPermission(o) === 'granted' || await this.root.requestPermission(o) === 'granted'; }
  async images(count = () => {}) {
    let dir = this.root; try { dir = await this.root.getDirectoryHandle('input'); } catch { /* images lie in the folder itself */ }
    const out = []; for await (const [name, h] of dir.entries()) if (h.kind === 'file' && IMG.test(name)) { out.push({ name, file: () => h.getFile() }); if (!(out.length % 25)) count(out.length); } return sort(out);
  }
  async at(path, create) { const p = path.split('/'), f = p.pop(); let d = this.root; for (const s of p) d = await d.getDirectoryHandle(s, { create }); return d.getFileHandle(f, { create }); }
  async read(path) { try { return new Uint8Array(await (await (await this.at(path)).getFile()).arrayBuffer()); } catch (e) { if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return null; throw e; } }
  async write(path, bytes) { const w = await (await this.at(path, true)).createWritable(); try { await w.write(bytes); await w.close(); } catch (e) { await w.abort?.().catch(() => {}); throw e; } } // the old file stays until the new one is complete
}
let asked = false; // the browser is asked once not to clear this when the disk is full
export class BrowserStore {
  constructor(name, files) { this.name = name; this.folder = false; this.files = new Map(); const top = files.some(f => /^[^/]+\/input\/[^/]+$/.test(f.webkitRelativePath || '')); this.list = [];
    for (const f of files) { const p = (f.webkitRelativePath || f.name).split('/').slice(f.webkitRelativePath ? 1 : 0); this.files.set(p.join('/'), f); if (IMG.test(f.name) && (top ? p.length === 2 && p[0] === 'input' : p.length === 1)) this.list.push({ name: f.name, file: async () => f }); } }
  async allowed() { return true; }
  async images() { return sort([...this.list]); }
  async read(path) { const v = await tx('files', 'readonly', s => s.get(`${this.name}/${path}`)) || await copy.read(`${this.name}/${path}`); if (v) return v; const f = this.files.get(path); return f ? new Uint8Array(await f.arrayBuffer()) : null; }
  async write(path, bytes) { if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}); } await tx('files', 'readwrite', s => s.put(bytes, `${this.name}/${path}`)); await copy.write(`${this.name}/${path}`, bytes); }
}
export class ExampleStore extends BrowserStore {
  constructor(make) { super('Example', []); const kept = new Map(); this.example = true; this.list = Array.from({ length: 10 }, (_, i) => { const name = `leaf_${String(i + 1).padStart(2, '0')}.png`; return { name, file: () => { if (!kept.has(i)) { const p = make(i).then(b => new File([b], name, { type: 'image/png' })); kept.set(i, p); p.catch(() => kept.delete(i)); } return kept.get(i); } }; }); }
}
