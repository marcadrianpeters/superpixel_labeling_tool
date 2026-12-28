// The picture. With a graphics chip everything is mixed there; without one, or when it draws slowly or is lost, paint2d.js takes over.
import { Paint2d } from './paint2d.js';
const VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}';
const FS = `#version 300 es
precision highp float;precision highp int;precision highp usampler2D;
uniform sampler2D img;uniform usampler2D lab,ids,info;uniform vec2 size,off,screen;uniform float scale,alpha,dpr,edgeA;uniform vec3 pal[33];uniform int brushc;uniform bvec4 on;out vec4 o;
uint L(vec2 p){return texelFetch(lab,ivec2(clamp(p,vec2(0),size-1.)),0).r;}
uint I(vec2 p){return texelFetch(ids,ivec2(clamp(p,vec2(0),size-1.)),0).r;}
uvec4 N(uint i){return texelFetch(info,ivec2(int(i)&1023,int(i)>>10),0);}
void main(){vec2 f=vec2(gl_FragCoord.x,screen.y-gl_FragCoord.y);vec2 p=(f-off)/scale;
if(p.x<0.||p.y<0.||p.x>=size.x||p.y>=size.y){o=vec4(.105,.115,.125,1);return;}
vec3 c=scale>=2.*dpr?texelFetch(img,ivec2(p),0).rgb:texture(img,p/size).rgb;
uint l=L(p),i=I(p);uvec4 n=N(i);float d=dpr/scale;vec2 X=vec2(d,0),Y=vec2(0,d);float s=mod(f.x+f.y,8.*dpr)/dpr;
if(on.x&&l>0u){c=mix(c,pal[l],alpha);if(L(p+X)!=l||L(p-X)!=l||L(p+Y)!=l||L(p-Y)!=l)c=mix(c,pal[l],.9);}
if(on.z&&l==0u&&n.r>0u){float w=1.+3.*float(n.g)/255.;c=mix(c,pal[n.r],s<w?.62:.06);}
if(on.w&&l==0u&&(!on.z||n.r==0u))c=mix(c,s<4.?vec3(1):vec3(0),.45);
bool e=I(p+X)!=i||I(p+Y)!=i;if(on.y&&e)c=mix(c,vec3(1),l>0u&&on.x?edgeA*.3:edgeA);
if(n.b>0u){c=mix(c,brushc>0?pal[brushc]:vec3(1),.45);if(N(I(p+X*1.5)).b==0u||N(I(p-X*1.5)).b==0u||N(I(p+Y*1.5)).b==0u||N(I(p-Y*1.5)).b==0u)c=vec3(1);}
o=vec4(c,1);}`;

const SLOW = 16; // a frame longer than this on the graphics side: the processor does it better
class PaintGl {
  constructor(view) {
    this.v = view; const cv = this.cv = document.createElement('canvas'), g = this.gl = cv.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true }); if (!g) throw new Error('no WebGL 2'); this.el = [cv];
    const pr = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(h) || 'graphics lost'); g.attachShader(pr, h); } g.linkProgram(pr); g.useProgram(pr);
    this.u = {}; for (const n of ['img', 'lab', 'ids', 'info', 'size', 'off', 'screen', 'scale', 'alpha', 'dpr', 'edgeA', 'pal', 'brushc', 'on']) this.u[n] = g.getUniformLocation(pr, n);
    this.t = [0, 1, 2, 3].map(() => g.createTexture()); ['img', 'lab', 'ids', 'info'].forEach((n, i) => g.uniform1i(this.u[n], i)); g.pixelStorei(g.UNPACK_ALIGNMENT, 1); this.max = g.getParameter(g.MAX_TEXTURE_SIZE); this.jobs = []; this.ready = []; this.whole = false;
    const e = g.getExtension('WEBGL_debug_renderer_info'); this.name = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER));
    cv.addEventListener('webglcontextlost', ev => { ev.preventDefault(); view.lost(this); }); cv.addEventListener('webglcontextrestored', () => view.back(this));
  }
  close() { this.cv.remove(); }
  free() { this.closed = true; this.close(); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  size(w, h) { this.cv.width = w; this.cv.height = h; }
  tex(i, inner, w, h, fmt, type, data, filter) { const g = this.gl; g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, this.t[i]); g.texImage2D(g.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, data); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter || g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter ? g.LINEAR : g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); }
  /** Big pictures go to the chip in bands, a few per frame, so the page never stands still. */
  send(i, inner, w, h, fmt, type, data, per, then) { const g = this.gl; g.deleteTexture(this.t[i]); this.t[i] = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, this.t[i]); g.texStorage2D(g.TEXTURE_2D, i ? 1 : Math.floor(Math.log2(Math.max(w, h))) + 1, inner, w, h); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, i ? g.NEAREST : g.LINEAR], [g.TEXTURE_MAG_FILTER, i ? g.NEAREST : g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); this.ready[i] = true; this.jobs = this.jobs.filter(j => j.i !== i); this.jobs.push({ i, w, h, fmt, type, data, per, then, y: 0 }); }
  work(ms) { const g = this.gl, end = performance.now() + ms; while (this.jobs.length) { const j = this.jobs[0], n = Math.min(j.h - j.y, Math.max(1, Math.floor(1e6 / j.w))); g.activeTexture(g.TEXTURE0 + j.i); g.texSubImage2D(g.TEXTURE_2D, 0, 0, j.y, j.w, n, j.fmt, j.type, j.data.subarray(j.y * j.w * j.per, (j.y + n) * j.w * j.per)); j.y += n; if (j.y >= j.h) { this.jobs.shift(); j.then?.(); } if (performance.now() > end) break; } }
  picture(w, h, rgba) { const g = this.gl; this.jobs = []; this.whole = false; this.ready = []; this.send(0, g.RGBA8, w, h, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.length), 4, () => { g.activeTexture(g.TEXTURE0); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); }); this.tex(1, g.R8UI, 1, 1, g.RED_INTEGER, g.UNSIGNED_BYTE, new Uint8Array(1)); this.tex(2, g.R16UI, 1, 1, g.RED_INTEGER, g.UNSIGNED_SHORT, new Uint16Array(1)); this.tex(3, g.RGBA8UI, 1, 1, g.RGBA_INTEGER, g.UNSIGNED_BYTE, new Uint8Array(4)); }
  labels(d) { const g = this.gl; this.send(1, g.R8UI, d.w, d.h, g.RED_INTEGER, g.UNSIGNED_BYTE, d.labels, 1); }
  pieces(d) { const g = this.gl, small = d.ids instanceof Uint16Array; this.whole = false; this.send(2, small ? g.R16UI : g.R32UI, d.w, d.h, g.RED_INTEGER, small ? g.UNSIGNED_SHORT : g.UNSIGNED_INT, d.ids, 1, () => { this.whole = true; }); }
  paint(moved, b, infoDirty) {
    const v = this.v, g = this.gl, d = v.doc, u = this.u, k = v.look; g.viewport(0, 0, this.cv.width, this.cv.height);
    if (!d) { g.clearColor(0.105, 0.115, 0.125, 1); g.clear(g.COLOR_BUFFER_BIT); return; } this.work(26); const on = this.whole;
    if (b && this.ready[1]) { const x = Math.max(0, b[0]), y = Math.max(0, b[1]), w = Math.min(d.w - 1, b[2]) - x + 1, h = Math.min(d.h - 1, b[3]) - y + 1; if (w > 0 && h > 0) { g.activeTexture(g.TEXTURE1); g.pixelStorei(g.UNPACK_ROW_LENGTH, d.w); g.pixelStorei(g.UNPACK_SKIP_PIXELS, x); g.pixelStorei(g.UNPACK_SKIP_ROWS, y); g.texSubImage2D(g.TEXTURE_2D, 0, x, y, w, h, g.RED_INTEGER, g.UNSIGNED_BYTE, d.labels); g.pixelStorei(g.UNPACK_ROW_LENGTH, 0); g.pixelStorei(g.UNPACK_SKIP_PIXELS, 0); g.pixelStorei(g.UNPACK_SKIP_ROWS, 0); } }
    this.fresh ||= !!infoDirty; if (this.fresh && on) { this.fresh = false; this.tex(3, g.RGBA8UI, 1024, v.rows, g.RGBA_INTEGER, g.UNSIGNED_BYTE, v.info); }
    g.uniform2f(u.size, d.w, d.h); g.uniform2f(u.off, v.x, v.y); g.uniform2f(u.screen, this.cv.width, this.cv.height); g.uniform1f(u.scale, v.scale); g.uniform1f(u.alpha, k.alpha); g.uniform1f(u.dpr, v.dpr); g.uniform1i(u.brushc, k.active); g.uniform1f(u.edgeA, v.edgeA);
    const p = new Float32Array(99); k.palette.forEach((c, i) => { if (c && i < 33) p.set(c.map(x => x / 255), i * 3); }); g.uniform3fv(u.pal, p); g.uniform4i(u.on, on && k.labels ? 1 : 0, on && k.edges ? 1 : 0, on && k.suggest ? 1 : 0, on && k.open ? 1 : 0); g.drawArrays(g.TRIANGLES, 0, 3); if (this.jobs.length) v.draw();
  }
  /** Milliseconds for one full frame, really finished: the only honest sign that a graphics chip is at work. */
  probe() { // a small patch, labelled and cut in pieces, drawn over the whole canvas
    const g = this.gl, u = this.u, W = this.cv.width, H = this.cv.height, n = 64, o = new Uint8Array(4); let best = Infinity; this.picture(n, n, new Uint8ClampedArray(n * n * 4).fill(90)); this.work(1e3); this.tex(1, g.R8UI, n, n, g.RED_INTEGER, g.UNSIGNED_BYTE, new Uint8Array(n * n).fill(1)); g.viewport(0, 0, W, H);
    g.uniform2f(u.size, n, n); g.uniform2f(u.off, 0, 0); g.uniform2f(u.screen, W, H); g.uniform1f(u.scale, Math.max(W, H) / n); g.uniform1f(u.alpha, 0.5); g.uniform1f(u.dpr, this.v.dpr); g.uniform1i(u.brushc, 1); g.uniform1f(u.edgeA, 0.3); g.uniform4i(u.on, 1, 1, 1, 1);
    for (let i = 0; i < 4 && best > 8 && best < 3 * SLOW || i < 2; i++) { const t = performance.now(); g.drawArrays(g.TRIANGLES, 0, 3); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, o); if (i) best = Math.min(best, performance.now() - t); } return best;
  }
}

export class View {
  constructor(stage, over) {
    this.stage = stage; this.over = over; this.g2 = over.getContext('2d'); this.x = 0; this.y = 0; this.scale = 1; this.dpr = 1; this.look = { labels: true, edges: true, suggest: true, open: false, alpha: 0.45, palette: [], active: 1 }; this.doc = null; this.rgba = null; this.drawOver = null; this.marked = []; this.top = 52; this.fitted = false; this.losses = 0; this.edgeA = 0; this.lags = []; this.frame = null; this.event = 0;
    this.pen = null; try { this.use(new PaintGl(this)); } catch { this.use(new Paint2d(this)); }
    new ResizeObserver(() => this.resize()).observe(stage); this.resize();
  }
  get gl() { return this.pen.gl || null; }
  get canvas() { return this.pen.el[0]; }
  /** Is a graphics chip drawing? Measured once, before the first picture. */
  check() { if (this.frame !== null || !this.pen.gl) return; this.frame = -1; try { this.frame = this.pen.probe(); } catch { return; } if (this.pen.gl.isContextLost()) return; if (this.frame > SLOW) { const old = this.pen; this.slowGl = old.name; this.use(new Paint2d(this)); old.free(); } }
  use(pen) {
    const old = this.pen; if (old === pen) return; this.pen = pen; for (const c of pen.el) this.over.before(c); old?.close(); if (this.W) { pen.size(this.W, this.H, this.dpr); if (this.doc && this.rgba) { pen.picture(this.doc.w, this.doc.h, this.rgba); if (this.doc.ids) { pen.labels(this.doc); pen.pieces(this.doc); this.infoDirty = 'all'; } } this.moved = true; this.paint(); }
  }
  lost(pen) { if (pen.closed) return; this.losses++; if (pen === this.pen) this.use(new Paint2d(this)); if (pen === this.wide) this.wide = null; } // the picture stays on the screen, drawn by the processor
  back(pen) { if (pen.closed || this.losses > 2) return; pen.closed = true; try { const fresh = new PaintGl(this); if (this.doc && Math.max(this.doc.w, this.doc.h) > fresh.max) this.wide = fresh; else this.use(fresh); } catch { /* the processor keeps drawing */ } }
  resize() { const r = this.stage.getBoundingClientRect(), d = this.dpr = window.devicePixelRatio || 1; this.W = Math.max(1, Math.round(r.width * d)); this.H = Math.max(1, Math.round(r.height * d)); this.pen.size(this.W, this.H, d); this.over.width = this.W; this.over.height = this.H; if (this.fitted) this.fit(); this.moved = true; this.draw(true); }
  /** The photo alone, at once; labels and pieces follow with show(). doc needs only w and h here. */
  picture(doc, rgba) { this.check(); const big = Math.max(doc.w, doc.h); if (big > this.pen.max) { const gl = this.pen; this.doc = null; this.use(new Paint2d(this)); this.wide = gl; } else if (this.wide && big <= this.wide.max) { const gl = this.wide; this.doc = null; this.wide = null; this.use(gl); } // wider than the chip can hold
    this.doc = doc; this.rgba = rgba; this.info = new Uint8Array(4); this.rows = 1; this.marked = []; this.pen.picture(doc.w, doc.h, rgba); this.moved = true; this.draw(); }
  show(doc, rgba) { if (this.rgba !== rgba) this.picture(doc, rgba); this.doc = doc; this.pen.labels(doc); doc.takeDirty(); this.pieces(); }
  clear() { this.doc = null; this.rgba = null; this.moved = true; this.draw(); }
  pieces() { const d = this.doc; this.pen.pieces(d); this.rows = Math.max(1, Math.ceil(d.n / 1024)); this.info = new Uint8Array(1024 * this.rows * 4); this.marked = []; this.infoDirty = 'all'; this.draw(); }
  suggest(s) { if (!this.info || !this.doc?.ids) return; for (let i = 0; i < this.doc.n; i++) { this.info[i * 4] = s ? s.cls[i] : 0; this.info[i * 4 + 1] = s ? s.sure[i] : 0; } this.infoDirty = 'all'; this.draw(); }
  mark(set) { const l = [...set]; if (l.length === this.marked.length && l.every((v, i) => v === this.marked[i])) return; for (const i of this.marked) this.info[i * 4 + 2] = 0; for (const i of l) this.info[i * 4 + 2] = 1; this.marked = l; this.infoDirty ||= 'marks'; this.draw(); }
  fit() { const d = this.doc; if (!d) return; const W = this.W, top = this.top * this.dpr, H = this.H - top; this.scale = Math.min(W * 0.96 / d.w, (H - 10 * this.dpr) / d.h); this.x = (W - d.w * this.scale) / 2; this.y = top + (H - 10 * this.dpr - d.h * this.scale) / 2; this.fitted = true; this.go(); }
  zoom(k, sx, sy) { this.fitted = false; const s = Math.min(80 * this.dpr, Math.max(0.02, this.scale * k)), r = s / this.scale; sx *= this.dpr; sy *= this.dpr; this.x = sx - (sx - this.x) * r; this.y = sy - (sy - this.y) * r; this.scale = s; this.go(); }
  pan(dx, dy) { this.fitted = false; this.x += dx * this.dpr; this.y += dy * this.dpr; this.go(); } // no limits: a border may sit in the middle
  centre(ix, iy, minScale = 0) { this.fitted = false; this.scale = Math.max(this.scale, minScale * this.dpr); this.x = this.W / 2 - ix * this.scale; this.y = this.H / 2 - iy * this.scale; this.go(); }
  toImage(sx, sy) { return [(sx * this.dpr - this.x) / this.scale, (sy * this.dpr - this.y) / this.scale]; }
  toScreen(ix, iy) { return [(ix * this.scale + this.x) / this.dpr, (iy * this.scale + this.y) / this.dpr]; }
  go() { this.moved = true; this.draw(); } // everything on the screen changes, not only a part
  draw(now) { if (now) return this.paint(); if (!this.queued) { this.queued = true; requestAnimationFrame(() => { this.queued = false; this.paint(); }); } }
  paint() {
    const d = this.doc, k = this.look, b = d?.ids ? d.takeDirty() : null, key = d && `${k.labels}${k.edges}${k.suggest}${k.open}${k.alpha}${k.palette}`; if (key !== this.key) { this.key = key; this.moved = true; }
    if (d?.ids) this.edgeA = Math.max(0, Math.min(0.5, (Math.sqrt(d.w * d.h / Math.max(1, d.n)) * this.scale / this.dpr - 5) / 40)); // small pieces: lines fade instead of covering the picture
    this.pen.paint(this.moved, b, this.infoDirty); this.moved = false; this.infoDirty = null;
    this.g2.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.g2.clearRect(0, 0, this.over.width, this.over.height); this.drawOver?.(this.g2);
    if (this.event) { this.lags.push(performance.now() - this.event); if (this.lags.length > 60) this.lags.shift(); this.event = 0; }
  }
  /** From the hand to the screen, median of the last movements, in ms. */
  lag() { return this.lags.length < 20 ? null : [...this.lags].sort((a, b) => a - b)[this.lags.length >> 1]; }
}
