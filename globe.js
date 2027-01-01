"use strict";
/* Draws the globe and the flat maps with WebGL 2. Shapes come from data/map3.bin (built by data-pipeline/geo.py):
   two detail levels, each with filled land, lakes, border lines and rivers, sorted into 15 degree tiles. */
const Globe = (() => {
  const RAD = Math.PI / 180, NT = 288;
  let cv, ov, gl, g2, W = 0, H = 0, dpr = 1, lod = [null, null], lost = false, dirty = true, drawnCb = () => {};
  let pFill, pLine, pSky, tex, N = 0, NS = 0;
  const V = { lon: 20, lat: 30, s: 300, cy: 0 };     // view centre, radius in css px, vertical shift in css px
  const opt = { rivers: true };
  const tileC = []; for (let t = 0; t < NT; t++) tileC.push(xyz(-180 + 15 * (t % 24) + 7.5, -90 + 15 * Math.floor(t / 24) + 7.5));
  function xyz(lon, lat) { const a = lon * RAD, b = lat * RAD, c = Math.cos(b); return [c * Math.sin(a), Math.sin(b), c * Math.cos(a)]; }
  const LLW = `uniform mat3 R;uniform vec2 K;uniform vec2 O;uniform int flat_;uniform vec4 F;
    vec3 pr(vec3 p,vec2 l){ if(flat_==1){ float d=l.x-F.x; d-=360.*floor((d+180.)/360.); if(F.w>.5) d=l.x-F.x; return vec3(d*F.z,(l.y-F.y),1.);} return R*p; }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, "#version 300 es\nprecision highp float;precision highp int;\n" + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  function prog(v, f) {
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const q = gl.getActiveUniform(p, i); u[q.name.replace("[0]", "")] = gl.getUniformLocation(p, q.name); }
    return { p, u, a: n => gl.getAttribLocation(p, n) };
  }
  function init(canvas, overlay, nStates, nCountries) {
    cv = canvas; ov = overlay; NS = nStates + 1; N = NS + nCountries; g2 = ov.getContext("2d");
    gl = cv.getContext("webgl2", { antialias: true, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error("webgl");
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; });
    cv.addEventListener("webglcontextrestored", () => { lost = false; setup(); if (files) { lod = [level(0), level(1)]; for (let t = 0; t < NT; t++) tile(lod[0], t); } dirty = true; });
    setup(); resize(); addEventListener("resize", resize); requestAnimationFrame(loop);
  }
  function setup() {
    shown = null;
    pFill = prog(LLW + `in vec3 p;in vec2 l;in float s;uniform sampler2D T;flat out vec4 c;out float z;
      void main(){vec3 q=pr(p,l);z=q.z;c=texelFetch(T,ivec2(int(s+.5),0),0);gl_Position=vec4(q.xy*K+O,0.,1.);}`,
      `flat in vec4 c;in float z;out vec4 o;void main(){if(z<0.||c.a<.01)discard;o=c;}`);
    pLine = prog(LLW + `in vec3 p;in vec2 l;in vec3 p2;in vec2 l2;in float t2;uniform sampler2D T;uniform int ns;uniform vec2 S;uniform float w[8];uniform vec4 C[8];flat out vec4 c;out float z;
      void main(){int k=int(t2+.5);bool off=false;if(k>15){off=texelFetch(T,ivec2(ns+k-16,0),0).a<.5;k=2;}vec2 e=vec2(float(gl_VertexID&1)*2.-1.,float(gl_VertexID>>1));
      if(t2<-.5||off||w[k]<=0.){gl_Position=vec4(2.,2.,2.,1.);z=-1.;c=vec4(0.);return;}
      vec3 a=pr(p,l),b=pr(p2,l2);vec2 A=(a.xy*K+O)*S,B=(b.xy*K+O)*S;vec2 d=B-A;float n=length(d);
      if(n<1e-4||(flat_==1&&n>S.x))d=vec2(1.,0.);else d/=n; float hw=w[k]*.5;
      vec2 q=mix(A-d*hw*.5,B+d*hw*.5,e.y)+vec2(-d.y,d.x)*e.x*hw; if(flat_==1&&n>S.x)q=vec2(-9e9);
      z=min(a.z,b.z);c=C[k];gl_Position=vec4(q/S,0.,1.);}`,
      `flat in vec4 c;in float z;out vec4 o;void main(){if(z<0.)discard;o=vec4(c.rgb*c.a,c.a);}`);
    pSky = prog(`out vec2 q;uniform vec2 S;void main(){vec2 e=vec2(float(gl_VertexID&1)*4.-1.,float(gl_VertexID>>1)*4.-1.);q=e*S;gl_Position=vec4(e,0.,1.);}`,
      `in vec2 q;uniform float r;uniform vec2 M;uniform int top;out vec4 o;void main(){float d=length(q-M)/r;
      vec3 glow=vec3(.42,.74,.98);
      if(top==1){if(d>1.)discard;float a=pow(d,9.)*.55;o=vec4(glow*a,a);return;}
      float e=1.5/r; vec3 sea=mix(vec3(.105,.43,.66),vec3(.09,.37,.58),d*d);
      float h=exp(-max(d-1.,0.)*26.)*.95; vec3 sp=vec3(0.)+glow*h*h;
      o=vec4(mix(sea,sp,smoothstep(1.-e,1.+e,d)),1.);}`);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /* ---------- reading map3.bin ----------
     The low detail globe stays loaded. Detailed tiles are unpacked only when they come on screen and thrown away
     again later: loading them all at once made iPhones run out of memory (fixed in 1.0.1). */
  const KEEP = 36;
  function reader(u8, i) {
    const u = () => { let v = 0, m = 1, b; do { b = u8[i++]; v += (b & 127) * m; m *= 128; } while (b > 127); return v; };
    const r = () => { const v = u(); return v & 1 ? -(v + 1) / 2 : v / 2; }; r.at = () => i; r.skip = n => { i += n; }; return r;
  }
  function index(u8) { const r = reader(u8, 0), n = r(), o = {}; for (let k = 0; k < n; k++) { const t = r(), len = r(); o[t] = r.at(); r.skip(len); } return { u8, at: o }; }
  function put(a, o, x, y, s) { const q = xyz(x / 10000, y / 10000); a[o] = q[0]; a[o + 1] = q[1]; a[o + 2] = q[2]; a[o + 3] = x / 10000; a[o + 4] = y / 10000; a[o + 5] = s; }
  function unpackFill(f, t) {
    if (f.at[t] === undefined) return null;
    const r = reader(f.u8, f.at[t]), nv = r(), ni = r(), v = new Float32Array(nv * 6), ix = nv < 65535 ? new Uint16Array(ni) : new Uint32Array(ni); let x = 0, y = 0, s = 0, p = 0;
    for (let j = 0; j < nv; j++) { s += r(); x += r(); y += r(); put(v, j * 6, x, y, s); }
    for (let j = 0; j < ni; j++) { p += r(); ix[j] = p; }
    return { v, ix };
  }
  const upload = (kind, data) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
  function fillTile(f, t) {
    const d = unpackFill(f, t); if (!d) return null; gl.bindVertexArray(null); const vb = upload(gl.ARRAY_BUFFER, d.v), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    for (const [n, c, o] of [["p", 3, 0], ["l", 2, 12], ["s", 1, 20]]) { const a = pFill.a(n); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, c, gl.FLOAT, false, 24, o); }
    const ib = upload(gl.ELEMENT_ARRAY_BUFFER, d.ix); gl.bindVertexArray(null);
    return { vao, b: [vb, ib], n: d.ix.length, type: d.ix.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT };
  }
  function lineTile(f, t) {
    if (f.at[t] === undefined) return null;
    const r = reader(f.u8, f.at[t]), ns = r(), np = r(), v = new Float32Array((ns + np) * 6); let x = 0, y = 0, o = 0;
    for (let j = 0; j < np; j++) { const ty = r(), n = r(); for (let m = 0; m < n; m++) { x += r(); y += r(); put(v, o, x, y, m ? ty : -1); o += 6; } }
    gl.bindVertexArray(null); const vb = upload(gl.ARRAY_BUFFER, v), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    for (const [n, c, q] of [["p", 3, 0], ["l", 2, 12], ["p2", 3, 24], ["l2", 2, 36], ["t2", 1, 44]]) { const a = pLine.a(n); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, c, gl.FLOAT, false, 24, q); gl.vertexAttribDivisor(a, 1); }
    gl.bindVertexArray(null); return { vao, b: [vb], n: ns + np - 1 };
  }
  const KINDS = ["land", "lake", "line", "riv"];
  let files = null, useT = 0;
  function level(i) { return { f: Object.fromEntries(KINDS.map((k, j) => [k, files[i * 4 + j]])), tiles: new Map() }; }
  function tile(L, t) {
    let q = L.tiles.get(t); if (!q) { q = {}; for (const k of KINDS) q[k] = k === "land" || k === "lake" ? fillTile(L.f[k], t) : lineTile(L.f[k], t); L.tiles.set(t, q); }
    q.used = useT; return q;
  }
  function trim(L) {
    if (L.tiles.size <= KEEP) return;
    for (const [t, q] of [...L.tiles].sort((a, b) => a[1].used - b[1].used)) { if (L.tiles.size <= KEEP || q.used === useT) break; for (const k of KINDS) if (q[k]) { gl.deleteVertexArray(q[k].vao); q[k].b.forEach(b => gl.deleteBuffer(b)); } L.tiles.delete(t); }
  }
  function load(ab) {
    const h = new Uint32Array(ab, 0, 8); let o = 32; files = []; for (const n of h) { files.push(index(new Uint8Array(ab, o, n))); o += n; }
    lod = [level(0), level(1)]; for (let t = 0; t < NT; t++) tile(lod[0], t); dirty = true;
  }
  /* Tiles to draw. Detailed ones are unpacked a few per frame; until then the low detail tile stands in. */
  function pick(vis, detail, all) {
    useT++; if (!detail) return vis.map(t => tile(lod[0], t)); let n = 0;
    const o = vis.map(t => { const H = lod[1]; if (!H.tiles.has(t) && !all && n >= 2) { dirty = true; return tile(lod[0], t); } if (!H.tiles.has(t)) n++; return tile(H, t); });
    trim(lod[1]); return o;
  }
  /* ---------- drawing ---------- */
  function rot() {
    const a = V.lon * RAD, b = V.lat * RAD, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
    return [ca, -sb * sa, cb * sa, 0, cb, sb, -sa, -sb * ca, cb * ca];   // columns
  }
  const hex = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
  let shown = null;
  function setColors(a) { if (a === shown) return; shown = a; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); }
  let globeCol = null;
  const setGlobeColors = a => { globeCol = a; dirty = true; };
  function tilesFor(test) { const o = []; for (let t = 0; t < NT; t++) if (test(t)) o.push(t); return o; }
  function pass(T, set, w, col, wd, riv) {
    gl.useProgram(pFill.p); set(pFill.u); gl.uniform1i(pFill.u.T, 0);
    for (const k of ["land", "lake"]) for (const t of T) { const q = t[k]; if (q) { gl.bindVertexArray(q.vao); gl.drawElements(gl.TRIANGLES, q.n, q.type, 0); } }
    gl.useProgram(pLine.p); set(pLine.u); gl.uniform1i(pLine.u.T, 0); gl.uniform1i(pLine.u.ns, NS); gl.uniform2f(pLine.u.S, w[0] / 2, w[1] / 2); gl.uniform1fv(pLine.u.w, wd); gl.uniform4fv(pLine.u.C, col);
    for (const k of riv ? ["riv", "line"] : ["line"]) for (const t of T) { const q = t[k]; if (q && q.n > 0) { gl.bindVertexArray(q.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.n); } }
    gl.bindVertexArray(null);
  }
  const colors = o => new Float32Array([0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => { const c = o[i] || ["#000000", 0]; return [...hex(c[0]), c[1]]; }));
  const LINE = colors([["#4a4d50", 1], ["#55585b", 1], ["#7c8084", .9], ["#3f6f92", .8], ["#5aa2d0", .9], ["#5aa2d0", .8], ["#5aa2d0", .7]]);
  const home = () => Math.min(W * .62, H * .46);
  const SMAX = 26000;
  function draw() {
    if (!lod[0] || !globeCol || lost) return;
    const z = V.s / home(), pw = cv.width, ph = cv.height, s = V.s * dpr, oy = V.cy * dpr;
    gl.viewport(0, 0, pw, ph); gl.disable(gl.SCISSOR_TEST); setColors(globeCol);
    const sky = top => { gl.useProgram(pSky.p); gl.uniform2f(pSky.u.S, pw / 2, ph / 2); gl.uniform1f(pSky.u.r, s); gl.uniform2f(pSky.u.M, 0, oy); gl.uniform1i(pSky.u.top, top); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    gl.bindVertexArray(null); sky(0);
    const c = xyz(V.lon, V.lat), half = Math.hypot(pw / 2, ph / 2 + Math.abs(oy)) / s, va = half >= 1 ? Math.PI / 2 : Math.asin(half), lim = Math.cos(Math.min(Math.PI, va + 11.5 * RAD));
    const vis = tilesFor(t => tileC[t][0] * c[0] + tileC[t][1] * c[1] + tileC[t][2] * c[2] > lim);
    const R = new Float32Array(rot()), set = u => { gl.uniformMatrix3fv(u.R, false, R); gl.uniform2f(u.K, 2 * s / pw, 2 * s / ph); gl.uniform2f(u.O, 0, 2 * oy / ph); gl.uniform1i(u.flat_, 0); gl.uniform4f(u.F, 0, 0, 1, 0); };
    const k = dpr * Math.min(1.5, .75 + z * .1), r = opt.rivers ? 1 : 0;
    pass(pick(vis, s > 1500), set, [pw, ph], LINE,
      new Float32Array([1.1 * k, 1.1 * k, .8 * k, z > 3 ? .5 * k : 0, r * .8 * k, z > 5 ? r * .8 * k : 0, z > 14 ? r * .7 * k : 0, 0]), true);
    if (half > .8) sky(1);
    gl.useProgram(null);
  }
  /* A flat map of one area, drawn with the same shapes and copied onto a normal canvas. */
  function flat(out, b, cols, ocean) {
    if (!lod[0] || lost) return false;
    const fit = Math.min(1, cv.width / out.width, cv.height / out.height), w = Math.floor(out.width * fit), h = Math.floor(out.height * fit), la = (b[1] + b[3]) / 2, ck = Math.max(.3, Math.cos(Math.min(70, Math.abs(la)) * RAD)), world = b[2] - b[0] > 300;
    const kx = world ? 1 : ck, sc = Math.min(w / ((b[2] - b[0]) * kx), h / (b[3] - b[1])) * (world ? 1 : .9), lo = (b[0] + b[2]) / 2, o = hex(ocean);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h); gl.clearColor(...o, 1); gl.clear(gl.COLOR_BUFFER_BIT); setColors(cols);
    const hw = w / 2 / sc / kx, hh = h / 2 / sc, vis = tilesFor(t => { const x = -180 + 15 * (t % 24) + 7.5, y = -90 + 15 * Math.floor(t / 24) + 7.5; let d = Math.abs(x - lo) % 360; d = Math.min(d, 360 - d); return d < hw + 7.6 && Math.abs(y - la) < hh + 7.6; });
    const set = u => { gl.uniformMatrix3fv(u.R, false, new Float32Array(9)); gl.uniform2f(u.K, 2 * sc / w, 2 * sc / h); gl.uniform2f(u.O, 0, 0); gl.uniform1i(u.flat_, 1); gl.uniform4f(u.F, lo, la, kx, world ? 1 : 0); };
    const k = dpr, detail = sc * 7000 / 111000 > 1.5;
    pass(pick(vis, detail && vis.length <= KEEP, true), set, [w, h], colors([["#55585b", 1], ["#55585b", 1], ["#6b6f72", 1], ["#7fa3b3", .8], ["#8fc4da", .9], ["#8fc4da", .9]]),
      new Float32Array([.8 * k, .9 * k, .8 * k, 0, .7 * k, detail ? .6 * k : 0, 0, 0]), !world);
    gl.disable(gl.SCISSOR_TEST); gl.useProgram(null);
    const c = out.getContext("2d"); c.drawImage(cv, 0, cv.height - h, w, h, 0, 0, out.width, out.height);
    dirty = true; draw(); return true;
  }
  /* ---------- where things are ---------- */
  function project(lon, lat) {
    const q = xyz(lon, lat), r = rot(), x = r[0] * q[0] + r[3] * q[1] + r[6] * q[2], y = r[1] * q[0] + r[4] * q[1] + r[7] * q[2], z = r[2] * q[0] + r[5] * q[1] + r[8] * q[2];
    return [W / 2 + x * V.s, H / 2 - V.cy - y * V.s, z];
  }
  function unproject(px, py) {
    const x = (px - W / 2) / V.s, y = (H / 2 - V.cy - py) / V.s, d = x * x + y * y; if (d > 1) return null;
    const z = Math.sqrt(1 - d), r = rot(), X = r[0] * x + r[1] * y + r[2] * z, Y = r[3] * x + r[4] * y + r[5] * z, Z = r[6] * x + r[7] * y + r[8] * z;
    return [Math.atan2(X, Z) / RAD, Math.asin(Math.max(-1, Math.min(1, Y))) / RAD];
  }
  /* State under a point, or the nearest small place within `slop` px. */
  let hitT = {};
  function hit(px, py, slop = 14) {
    const at = (x, y) => {
      const n = Math.min(11, Math.floor((y + 90) / 15)) * 24 + Math.min(23, Math.floor((x + 180) / 15)); if (hitT.n !== n) hitT = { n, d: unpackFill(files[4], n) };
      if (!hitT.d) return -1; const v = hitT.d.v, I = hitT.d.ix;
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 6, c = I[i + 1] * 6, d = I[i + 2] * 6, x1 = v[a + 3] - x, x2 = v[c + 3] - x, x3 = v[d + 3] - x;
        if ((x1 > 0 && x2 > 0 && x3 > 0) || (x1 < 0 && x2 < 0 && x3 < 0)) continue;
        const y1 = v[a + 4] - y, y2 = v[c + 4] - y, y3 = v[d + 4] - y; if ((y1 > 0 && y2 > 0 && y3 > 0) || (y1 < 0 && y2 < 0 && y3 < 0)) continue;
        const p = x1 * y2 - x2 * y1, q = x2 * y3 - x3 * y2, r = x3 * y1 - x1 * y3; if ((p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0)) return Math.round(v[a + 5]);
      }
      return -1;
    };
    for (const r of [0, slop / 2, slop]) for (let k = 0; k < (r ? 8 : 1); k++) { const g = unproject(px + r * Math.cos(k * Math.PI / 4), py + r * Math.sin(k * Math.PI / 4)); if (!g) continue; const s = at(g[0], g[1]); if (s >= 0) return s; }
    return -1;
  }
  let odpr = 1;
  function resize() {
    const w = cv.clientWidth, h = cv.clientHeight, d = devicePixelRatio || 1; if (!w) return; W = w; H = h; dpr = Math.min(d, window.AndroidBridge ? 2.5 : 2); odpr = Math.min(d, 3);
    for (const [c, k] of [[cv, dpr], [ov, odpr]]) { const x = Math.round(W * k), y = Math.round(H * k); if (c.width !== x || c.height !== y) { c.width = x; c.height = y; } } dirty = true;
  }
  /* ---------- moving ---------- */
  let anim = null, vel = null;
  const clampS = s => Math.max(home() * .55, Math.min(SMAX, s)), wrap = x => ((x + 540) % 360) - 180;
  function pan(dx, dy) { V.lon = wrap(V.lon - dx / V.s / RAD / Math.max(.15, Math.cos(V.lat * RAD))); V.lat = Math.max(-89, Math.min(89, V.lat + dy / V.s / RAD)); dirty = true; }
  function zoomAt(f, x, y) {
    const a = unproject(x, y); V.s = clampS(V.s * f); dirty = true; if (!a) return; const b = unproject(x, y); if (!b) return;
    const d = wrap(a[0] - b[0]); if (Math.abs(d) < 40) { V.lon = wrap(V.lon + d); V.lat = Math.max(-89, Math.min(89, V.lat + a[1] - b[1])); }
  }
  function fly(lon, lat, s, ms = 900) {
    s = clampS(s); const o = { ...V }, dl = wrap(lon - V.lon), far = Math.hypot(dl, lat - V.lat), t0 = performance.now(), dip = Math.max(0, Math.min(1.6, Math.log(Math.min(o.s, s) * far * RAD / (W * .8) || 1)));
    vel = null; anim = t => { const k = Math.min(1, (t - t0) / ms), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; V.lon = wrap(o.lon + dl * e); V.lat = o.lat + (lat - o.lat) * e; V.s = Math.max(home() * .55, Math.exp(Math.log(o.s) + (Math.log(s) - Math.log(o.s)) * e - dip * Math.sin(Math.PI * e))); dirty = true; if (k >= 1) anim = null; };
  }
  function flyBox(b) { const la = (b[1] + b[3]) / 2, w = (b[2] - b[0]) * Math.cos(la * RAD) * RAD, h = (b[3] - b[1]) * RAD; fly(wrap((b[0] + b[2]) / 2), Math.max(-80, Math.min(80, la)), Math.min(W * .8 / Math.max(w, .004), H * .5 / Math.max(h, .004), 9000)); }
  function gestures(el, onTap) {
    const P = new Map(); let moved = 0, t0 = 0, last = null, tapT = 0, tapXY = null, multi = false, timer;
    const mid = () => { const a = [...P.values()]; return a.length > 1 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) } : { x: a[0].x, y: a[0].y, d: 0 }; };
    const xy = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    el.addEventListener("pointerdown", e => { try { el.setPointerCapture(e.pointerId); } catch (x) { } P.set(e.pointerId, xy(e)); anim = vel = null; if (P.size === 1) { moved = 0; multi = false; t0 = e.timeStamp; } else multi = true; last = mid(); });
    el.addEventListener("pointermove", e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, xy(e)); const m = mid(), dx = m.x - last.x, dy = m.y - last.y; moved += Math.hypot(dx, dy);
      if (moved < 6 && !multi) return;
      pan(dx, dy); if (m.d && last.d) zoomAt(m.d / last.d, m.x, m.y);
      const dt = Math.max(1, e.timeStamp - (last.t || e.timeStamp - 16)); vel = multi ? null : { x: dx / dt * .6 + (vel ? vel.x * .4 : 0), y: dy / dt * .6 + (vel ? vel.y * .4 : 0), t: e.timeStamp, hold: true }; last = m; last.t = e.timeStamp;
    });
    const up = e => {
      if (!P.has(e.pointerId)) return; const p = P.get(e.pointerId); P.delete(e.pointerId);
      if (P.size) { last = mid(); return; }
      if (vel) { vel.hold = false; if (e.timeStamp - vel.t > 60) vel = null; }
      if (e.type === "pointerup" && !multi && moved < 8 && e.timeStamp - t0 < 400) {
        if (e.timeStamp - tapT < 300 && Math.hypot(p.x - tapXY.x, p.y - tapXY.y) < 30) { clearTimeout(timer); tapT = 0; const g = unproject(p.x, p.y); if (g) fly(V.lon + wrap(g[0] - V.lon) * .5, V.lat + (g[1] - V.lat) * .5, V.s * 2, 350); }
        else { tapT = e.timeStamp; tapXY = p; timer = setTimeout(() => onTap(p.x, p.y), 260); }
      }
    };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", e => { e.preventDefault(); const p = xy(e); anim = null; zoomAt(Math.exp(-e.deltaY * .0015), p.x, p.y); }, { passive: false });
  }
  let pt = 0;
  function loop(t) {
    requestAnimationFrame(loop); const dt = Math.min(50, t - pt); pt = t;
    if (!W && cv.clientWidth) resize();
    if (anim) anim(t);
    if (vel && !vel.hold) { pan(vel.x * dt, vel.y * dt); const f = Math.exp(-dt / 320); vel.x *= f; vel.y *= f; if (Math.hypot(vel.x, vel.y) < .01) vel = null; }
    if (!dirty || document.hidden || !lod[0]) return; dirty = false; draw();
    g2.setTransform(odpr, 0, 0, odpr, 0, 0); g2.clearRect(0, 0, W, H); drawnCb(g2, W, H, V.s / home());
  }
  return { init, load, V, opt, setGlobeColors, flat, project, unproject, hit, fly, flyBox, gestures, home, resize, redraw: () => { dirty = true; }, onDraw: f => { drawnCb = f; }, ready: () => !!lod[0], tiles: () => lod[1].tiles.size, gl: () => gl, size: () => [W, H], busy: () => !!(anim || dirty) };
})();
