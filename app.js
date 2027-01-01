"use strict";
const $ = (s, r = document) => r.querySelector(s), esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const el = (h) => { const t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const IC = { x: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>', back: '<svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg>', go: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m10 7.5 4.5 4.5-4.5 4.5"/></svg>' };
const standalone = !!Bridge || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ver = () => Bridge ? Bridge.version() || APP_VERSION : APP_VERSION;
let toastT; function toast(t) { const o = $("#toast"); o.textContent = t; o.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => o.classList.remove("on"), 2600); }
const flagCss = i => `background-position:${-(i % 20) * 33}px ${-Math.floor(i / 20) * 24.75}px`;
const flag = (i, city) => `<span class="flag${city ? " city" : ""}" style="${flagCss(i)}"></span>`;
/* State and region flags: one small picture per country inside data/regions1.bin, opened only when that country is shown. */
const RF = { at: 0, buf: null, x: {}, url: {} };
function setRegionFlags(buf) { const n = new DataView(buf).getUint32(0, true); RF.x = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); RF.at = 4 + n; RF.buf = buf; for (const c in RF.x) RF.x[c][2].split(",").forEach((id, i) => { const s = BYC[c] && BYC[c].sb[id]; if (s) s.rf = i; }); }
function sflag(s) {
  if (s.rf == null) return flag(s.fi);
  const [o, l] = RF.x[s.c], u = RF.url[s.c] || (RF.url[s.c] = URL.createObjectURL(new Blob([new Uint8Array(RF.buf, RF.at + o, l)], { type: "image/webp" })));
  return `<span class="flag rf" style="background-image:url(${u});background-position:${-(s.rf % 10) * 33}px ${-Math.floor(s.rf / 10) * 24.75}px"></span>`;
}
const cntHtml = t => `<p><span class="been"><b>${t[1]}</b> Been</span><span class="lived"><b>${t[2]}</b> Lived</span><span class="want"><b>${t[3]}</b> Want</span></p>`;
const mini = t => `<span class="mini">${[1, 2, 3].map(i => t[i] ? `<span class="${ST_CLASS[i]}">${t[i]}</span>` : "<i>–</i>").join("")}</span>`;
const regionWord = c => ({ US: "States", CA: "Provinces", AU: "States", MX: "States", IN: "States", BR: "States", DE: "States", AT: "States", JP: "Prefectures", CH: "Cantons", ES: "Regions", GB: "Countries" })[c] || "Regions";

/* ---------- pop-ups ---------- */
let modalDone = null;
function modal(html, done) { const m = $("#modal"); m.innerHTML = '<div class="bg"></div><div class="pop">' + html + "</div>"; m.classList.add("on"); modalDone = done || null; $(".bg", m).onclick = closeModal; m.querySelectorAll("[data-close]").forEach(b => b.onclick = closeModal); return $(".pop", m); }
function closeModal() { const d = modalDone; modalDone = null; $("#modal").classList.remove("on"); $("#modal").innerHTML = ""; if (d) d(); }

/* ---------- marking ---------- */
const nameOf = (k, i) => k[0] === "@" ? (i != null ? cName(i) : D.marks[k][3]) : k.length === 2 ? BYC[k].n : BYC[k.slice(0, 2)].sb[k.slice(3)].n;
function pickStatus(k, i) {
  const own = ownOf(k), p = modal(`<h2>${esc(nameOf(k, i))}</h2>` + [[1, "been"], [2, "lived"], [3, "want"], [0, "mut"]].map(([v, c]) => `<button class="pick ${c}${own === v ? " on" : ""}" data-v="${v}"><i></i><span>${v ? ["", "Been there", "Lived there", "Want to go"][v] : "Not marked"}</span></button>`).join(""));
  p.querySelectorAll(".pick").forEach(b => b.onclick = () => { closeModal(); mark(k, +b.dataset.v, i); });
}
function mark(k, v, i) {
  const before = stampCount(); setMark(k, v, i); refresh();
  const now = stampCount(), e = statusOf(k);
  if (!v && e) toast("Still shown as " + ST_NAME[e] + " because of places marked inside it");
  else if (now.n > before.n) { const s = now.l.filter(x => !before.l.includes(x)).pop(); toast("New stamp: " + s); }
}
function stampCount() { const a = stampSets(), l = []; for (const s of [...a.world, ...a.cont, ...a.states]) for (const t of s.tiers) if (t.got) l.push(s.title + ", " + t.t); return { n: l.length, l }; }
function pill(k, i) { const v = statusOf(k), own = ownOf(k); return `<button class="pill ${v ? ST_CLASS[v] : "none"}${v && v !== own ? " auto" : ""}" data-k="${esc(k)}"${i != null ? ` data-i="${i}"` : ""} aria-label="Change status">${v ? ST_NAME[v] : "Mark"}</button>`; }

/* ---------- rows ---------- */
const countryRow = c => `<div class="row"><button class="n" data-go="${c.c}" style="display:flex;align-items:center;gap:13px">${flag(c.fi)}<span>${esc(c.n)}</span></button>${pill(c.c)}<button class="chev" data-go="${c.c}" tabindex="-1">›</button></div>`;
const stateRow = (s, sub) => `<div class="row"><button class="n" data-go="${s.key}" style="display:flex;align-items:center;gap:13px">${sflag(s)}<span>${esc(s.n)}${sub ? `<small>${esc(BYC[s.c].n)}</small>` : ""}</span></button>${pill(s.key)}<button class="chev" data-go="${s.key}" tabindex="-1">›</button></div>`;
function cityRow(k, n, c, s, i, alt) { const st = BYC[c].sb[s]; return `<div class="row"><button class="n" data-go="${esc(k)}"${i != null ? ` data-i="${i}"` : ""} style="display:flex;align-items:center;gap:15px">${flag(BYC[c].fi, 1)}<span>${esc(n)}<small>${BYC[c].st.length > 1 && st ? esc(st.n) + ", " : ""}${esc(BYC[c].n)}${alt ? " · " + esc(alt) : ""}</small></span></button>${pill(k, i)}</div>`; }
const ctRow = i => cityRow(cityKey(i), cName(i), cCountry(i).c, cState(i).s, i, cAlt(i)), cmRow = m => cityRow(m.key, m.n, m.c, m.s, null);
document.addEventListener("click", e => {
  const p = e.target.closest(".pill"); if (p) { pickStatus(p.dataset.k, p.dataset.i != null ? +p.dataset.i : null); return; }
  const g = e.target.closest("[data-go]"); if (g) go(g.dataset.go, g.dataset.i != null ? +g.dataset.i : null);
});
function go(k, i) {
  if (k[0] === "@") { const m = i != null ? null : CM.find(x => x.key === k); home(); select({ t: "city", k, i }); const lon = m ? m.lon : CT.lon[i], lat = m ? m.lat : CT.lat[i]; Globe.fly(lon, lat, 5000); return; }
  areaPage(k === "world" ? { t: "world" } : k.startsWith("~") ? { t: "cont", k: k.slice(1) } : k.length === 2 ? { t: "country", c: k } : { t: "state", c: k.slice(0, 2), s: k.slice(3) });
}

/* ---------- stamps ---------- */
const ICON = {
  globe: '<circle cx="60" cy="52" r="17"/><ellipse cx="60" cy="52" rx="7" ry="17"/><path d="M43 52h34M46 43h28M46 61h28"/>',
  city: '<path d="M42 69V52h9v17M51 69V42h10v27M61 69V47h8v22M69 69V37h9v32M39 69h42M54 49h4M54 56h4M72 45h3M72 52h3"/>',
  key: '<circle cx="48" cy="53" r="8"/><circle cx="48" cy="53" r="2.5"/><path d="M56 53h24M74 53v7M68 53v5"/>',
  box: '<path d="M43 46l17-8 17 8v17l-17 8-17-8zM43 46l17 8 17-8M60 54v17"/>',
  compass: '<circle cx="60" cy="53" r="17"/><path d="M67 46l-4 10-10 4 4-10z"/>' };
let sid = 0;
function stamp(s, i, tilt) {
  const t = s.tiers[i], n = s.tiers.length, id = "a" + (++sid), up = x => esc(x.toUpperCase()), fit = x => x.length > 20 ? ` textLength="${104}" lengthAdjust="spacingAndGlyphs"` : "";
  const art = s.sil ? `<path transform="translate(35 32) scale(.5)" d="${s.sil}" style="fill:currentColor;stroke:none"/>` : `<g style="stroke-width:1.8">${ICON[s.icon]}</g>`;
  return `<svg class="stamp t${i}${t.got ? " got" : ""}" viewBox="0 0 120 120"${tilt ? ` style="transform:rotate(${tilt}deg)"` : ""} role="img" aria-label="${esc(s.title + ", " + t.t)}"><circle cx="60" cy="60" r="57" style="stroke-width:1.8"/><circle cx="60" cy="60" r="${i === n - 1 ? 53.5 : 50}" style="stroke-width:.9"/><defs><path id="${id}" d="M19 60a41 41 0 0 1 82 0"/><path id="${id}b" d="M12.5 60a47.5 47.5 0 0 0 95 0"/></defs><text text-anchor="middle"${fit(s.title)}><textPath href="#${id}" startOffset="50%">${up(s.title)}</textPath></text><text text-anchor="middle"${fit(t.t)}><textPath href="#${id}b" startOffset="50%">${up(t.t)}</textPath></text>${art}${s.tiers.map((_, k) => `<circle cx="${60 + (k - (n - 1) / 2) * 7}" cy="80" r="2.1" style="stroke-width:1;${k <= i ? "fill:currentColor" : ""}"/>`).join("")}</svg>`;
}
const tiltOf = (s, i) => ((s.id.charCodeAt(s.id.length - 1) * 7 + i * 13) % 27) - 13;
function strip(sets, next) {
  const l = sets.flatMap(s => s.tiers.map((t, i) => t.got ? stamp(s, i) : "").filter(Boolean)), nx = next && nextOf(next);
  const all = stampSets(), total = earned([...all.world, ...all.cont, ...all.states]);
  return `<div class="strip">${l.length ? l.join("") : stamp(sets[0], 0)}</div><div class="foot"><span>${nx ? `${nx.n - next.have} to go to ${esc(nx.t)}` : "Every stamp collected"}</span><b>Passport · ${total} ›</b></div>`;
}
function setsFor(a) { const s = stampSets(); return a.t === "world" ? [s.world, s.world[0]] : a.t === "cont" ? [[s.cont.find(x => x.id === "k" + a.k)], s.cont.find(x => x.id === "k" + a.k)] : (x => x ? [[x], x] : null)(s.states.find(x => x.id === "s" + a.c)); }

/* ---------- pages ---------- */
const stack = [];
function push(title, build) { const p = el('<div class="page"></div>'); $("#pages").append(p); const o = { p, build, title }; stack.push(o); build(p); return o; }
function pop() { const o = stack.pop(); if (o) o.p.remove(); if (stack.length) refreshTop(); else renderSheet(); return !!o; }
function home() { while (stack.length) stack.pop().p.remove(); renderSheet(); }
function refreshTop() { const o = stack[stack.length - 1]; if (o && o.update) o.update(); }
function refresh() { paintGlobe(); renderSheet(); refreshTop(); }
const backBtn = '<button class="ib" data-back aria-label="Back">' + IC.back + "</button>";
document.addEventListener("click", e => { if (e.target.closest("[data-back]")) pop(); });

const areaName = a => a.t === "world" ? "World" : a.t === "cont" ? CONT[a.k] : a.t === "country" ? BYC[a.c].n : BYC[a.c].sb[a.s].n;
const FILT = [["marked", "Marked"], ["all", "All"], ["1", "Been"], ["2", "Lived"], ["3", "Want"], ["0", "Not marked"]];
const RGB = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
/* One colour per state, then the sea, then one on/off entry per country for its state borders. */
function paint(colorOf, sea, borders) {
  const o = new Uint8Array((SX.length + 1 + PL.length) * 4); SX.forEach((s, i) => o.set([...colorOf(s), 255], i * 4));
  o.set([...sea, 255], SX.length * 4); PL.forEach((c, i) => { if (borders(c.c)) o[(SX.length + 1 + i) * 4 + 3] = 255; }); return o;
}
/* A country split into states but with none marked yet keeps its own colour. */
const splitColor = s => { const c = E.c[s.c] || 0; return !isSplit(s.c) || c === WANT && !E.s[s.key] || (c && !BYC[s.c].st.some(x => E.s[x.key])) ? c : E.s[s.key] || 0; };
const PAL = COL.map(RGB);
function mapColors(a) {
  const off = [212, 229, 198], by = a.t === "country" || a.t === "state";
  return paint(s => !inArea(a, s.c, s.s) ? off : PAL[a.t === "state" ? E.s[s.key] || 0 : by ? splitColor(s) : E.c[s.c] || 0], [159, 188, 200], c => by && c === a.c && isSplit(c));
}
const CBOX = { AF: [-26, -36, 58, 38], AN: [-180, -90, 180, -58], AS: [25, -12, 150, 56], EU: [-25, 34, 62, 72], NA: [-170, 6, -50, 74], OC: [110, -48, 180, 20], SA: [-92, -57, -32, 14] };
const boxOf = a => a.t === "world" ? [-180, -62, 180, 84] : a.t === "cont" ? CBOX[a.k] : a.t === "country" ? (a.c === "US" ? [-172, 17, -64, 72] : BYC[a.c].b) : BYC[a.c].sb[a.s].b;
function areaPage(a) {
  const S = { tab: a.t === "state" || (a.t === "country" && !isSplit(a.c)) ? "cities" : "main", q: "", f: "marked", shut: {}, max: 100 };
  const c = a.c && BYC[a.c], main = a.t === "country" ? regionWord(a.c) : "Countries", hasMain = a.t !== "state" && !(c && !isSplit(a.c));
  const crumbs = [["World", "world"]]; if (c) crumbs.push([CONT[c.k], "~" + c.k]); if (a.t === "state") crumbs.push([c.n, c.c]); crumbs.push([areaName(a)]); if (a.t === "world") crumbs.shift();
  if (S.tab === "main" && a.t === "country" && !countStates(a.c).slice(1).some(Boolean)) S.f = "all";
  const o = push(areaName(a), p => {
    p.innerHTML = `<div class="phead">${backBtn}<div class="crumb">${crumbs.map(([n, k]) => k ? `<button data-go="${k}">${esc(n)}</button><i>›</i>` : `<span>${esc(n)}</span>`).join("")}</div><div class="cnts"></div></div>
      <div class="scroll"><button class="paper"><canvas></canvas><div class="st"></div></button><div class="info"></div>
      <div class="stick">${hasMain ? `<div class="seg"><button data-t="main">${main}</button><button data-t="cities">Cities</button></div>` : ""}<div class="find"><input type="search" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"><button class="flt"></button></div></div><div class="list"></div></div>`;
    $(".paper", p).onclick = () => passport(a.t === "world" ? "world" : a.t === "cont" ? "cont" : "states");
    p.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { S.tab = b.dataset.t; S.q = ""; S.max = 100; $("input", p).value = ""; if (S.tab === "main" && a.t === "country" && !countStates(a.c).slice(1).some(Boolean)) S.f = "all"; list(); });
    $("input", p).oninput = e => { S.q = e.target.value; S.max = 100; rows(); };
    $(".flt", p).onclick = () => { const m = modal("<h2>Show</h2>" + FILT.map(([k, n]) => `<button class="pick${S.f === k ? " on" : ""}" data-f="${k}"><i></i><span>${n}</span></button>`).join("")); m.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { S.f = b.dataset.f; S.max = 100; closeModal(); list(); }); };
    $(".list", p).addEventListener("click", e => { const g = e.target.closest("[data-shut]"); if (g) { S.shut[g.dataset.shut] = !S.shut[g.dataset.shut]; rows(); } if (e.target.closest("[data-more]")) { S.max += 200; rows(); } });
    const info = () => {
      const q = $(".info", p); if (a.t === "state") { q.innerHTML = markBar(c.sb[a.s].key) + `<div style="height:12px"></div>`; wireMark(q); return; }
      if (a.t !== "country") return;
      const wiki = encodeURIComponent(c.n.replace(/ /g, "_")); let time = "";
      if (c.cap) try { const d = new Date(), t = new Intl.DateTimeFormat("en-GB", { timeZone: c.cap[2], hour: "2-digit", minute: "2-digit" }).format(d), z = (new Intl.DateTimeFormat("en-US", { timeZone: c.cap[2], timeZoneName: "longOffset" }).formatToParts(d).find(x => x.type === "timeZoneName") || {}).value || ""; time = t + " · " + (z.replace("GMT", "UTC").replace(/([+-])0(\d)/, "$1$2").replace(":00", "") || "UTC"); } catch (e) { }
      q.innerHTML = markBar(c.c) + (canSplit(c.c) ? `<button class="pick splitrow${isSplit(c.c) ? " on" : ""}"><span>Split into ${regionWord(c.c).toLowerCase()}<small>${c.st.length} of them, on the map and in lists</small></span><b class="sw"></b></button>` : "") + `<div style="height:12px"></div>` + (c.cap ? `<div class="two"><div class="tile"><small>LOCAL TIME</small>${time || "Not known"}</div><div class="tile"><small>CAPITAL</small>${esc(c.cap[0])}</div></div>` : "") + climate(c) +
        `<div class="two"><a class="tile" href="https://en.wikipedia.org/wiki/${wiki}" target="_blank" rel="noopener">Wikipedia</a><a class="tile" href="https://en.wikivoyage.org/wiki/${wiki}" target="_blank" rel="noopener">Wikivoyage</a></div>`;
      const sp = $(".splitrow", q); if (sp) sp.onclick = () => { setSplit(c.c, !isSplit(c.c)); stack.pop().p.remove(); paintGlobe(); areaPage(a); };
      wireMark(q); const k = $(".clim", q); if (k) k.onclick = () => { D.set.unit = D.set.unit === "F" ? "C" : "F"; save(); info(); };
    };
    const head = () => {
      $(".cnts", p).innerHTML = (a.t === "state" ? "" : `<div><span>${main}</span>${cntHtml(a.t === "country" ? countStates(a.c) : countCountries(a))}</div>`) + `<div><span>Cities</span>${cntHtml(countCities(a))}</div>`;
      if (a.t === "country" && !hasMain) $(".cnts", p).firstElementChild.remove();
      const s = a.t === "state" ? null : setsFor(a); $(".st", p).innerHTML = s ? strip(...s) : "";
      const cv = $("canvas", p), d = Math.min(devicePixelRatio || 1, 3), w = cv.clientWidth || 340; cv.width = w * d; cv.height = w * d * (a.t === "world" ? .46 : .5); cv.style.height = "auto";
      Globe.flat(cv, boxOf(a), mapColors(a), "#9fbcc8");
    };
    const ok = v => S.q ? true : S.f === "all" ? true : S.f === "marked" ? v > 0 : v === +S.f;
    const list = () => {
      p.querySelectorAll("[data-t]").forEach(b => b.classList.toggle("on", b.dataset.t === S.tab));
      const w = S.tab === "main" ? main.toLowerCase() : "cities"; $("input", p).placeholder = a.t === "world" ? `Search all ${w}` : `Search ${w} of ${areaName(a)}`; $(".flt", p).textContent = FILT.find(f => f[0] === S.f)[1] + " ▾"; rows();
    };
    const group = (k, t, inner) => { const shut = S.shut[k] && !S.q; return `<div class="grp"><button data-shut="${k}">${shut ? "›" : "⌄"}&nbsp; ${CONT[k]}</button>${mini(t)}<button class="go" data-go="~${k}" aria-label="Open ${CONT[k]}">${IC.go}</button></div>` + (shut ? "" : inner || `<div class="none">${S.q ? "No match" : S.f === "marked" ? "Nothing marked in " + CONT[k] + " yet" : "Nothing here"}</div>`); };
    const rows = () => {
      const L = $(".list", p), Q = spell(S.q), q = Q[0] || "", m = n => !q || Q.some(v => n.includes(v)); let h = "";
      if (S.tab === "main" && a.t === "country") h = c.st.filter(s => m(s.nn) && ok(E.s[s.key] || 0)).sort(byName).map(s => stateRow(s)).join("");
      else if (S.tab === "main") {
        const f = k => PL.filter(x => x.k === k && m(x.nn) && ok(E.c[x.c] || 0)).sort(byName).map(countryRow).join("");
        h = a.t === "cont" ? f(a.k) : Object.keys(CONT).map(k => { const r = f(k); return q && !r ? "" : group(k, countCountries({ t: "cont", k }), r); }).join("");
      } else if (!q && S.f !== "all" && S.f !== "0") {
        const M = CM.filter(x => inArea(a, x.c, x.s) && ok(x.v));
        h = a.t === "world" ? Object.keys(CONT).map(k => group(k, countCities({ t: "cont", k }), M.filter(x => BYC[x.c].k === k).map(cmRow).join(""))).join("") : M.map(cmRow).join("");
      } else if (!CT.n) h = '<div class="none">Loading cities</div>';
      else {
        let ix = []; const t = i => inArea(a, cCountry(i).c, cState(i).s);
        if (q) ix = findCities(q, t, S.max + 1); else { for (let i = 0; i < CT.n; i++) if (t(i) && ok(statusOf(cityKey(i)))) ix.push(i); ix.sort((x, y) => CT.pop[y] - CT.pop[x]); }
        h = ix.slice(0, S.max).map(ctRow).join("") + (ix.length > S.max ? '<button class="btn" data-more>Show more</button>' : "");
      }
      L.innerHTML = h || `<div class="none">${q ? "No match for that name" : S.f === "marked" ? "Nothing marked yet. Search for a name, or change Marked to All." : "Nothing here"}</div>`;
    };
    stack[stack.length - 1].update = () => { head(); info(); rows(); };
    head(); info(); list();
  });
  tip(a.t === "world" || a.t === "cont" ? "lists" : "country"); return o;
}
function climate(c) {
  if (!c.cl) return ""; const f = D.set.unit === "F", t = v => Math.round(f ? v * 9 / 5 + 32 : v) + "°", m = new Date().getMonth();
  return `<button class="clim"><small>CLIMATE IN ${esc(c.cap[0].toUpperCase())}</small><div>${"JFMAMJJASOND".split("").map((n, i) => `<span class="${i === m ? "now" : ""}"><em>${n}</em><b>${t(c.cl[0][i])}</b><em>${t(c.cl[1][i])}</em><u><i style="height:${c.cl[2][i]}%"></i></u></span>`).join("")}</div><small>High / low in °${f ? "F" : "C"} · chance of rain on a day · tap for °${f ? "C" : "F"}</small></button>`;
}
function markBar(k, i) { const v = statusOf(k); return `<div class="mark" data-mk="${esc(k)}"${i != null ? ` data-mi="${i}"` : ""}>${[1, 2, 3].map(x => `<button class="${ST_CLASS[x]}${v === x ? " on" : ""}" data-v="${x}"><span>${ST_NAME[x]}</span></button>`).join("")}</div>`; }
function wireMark(r) { r.querySelectorAll(".mark button").forEach(b => b.onclick = e => { e.stopPropagation(); const m = b.parentNode, k = m.dataset.mk, v = +b.dataset.v; mark(k, ownOf(k) === v ? 0 : v, m.dataset.mi != null ? +m.dataset.mi : null); }); }

/* ---------- which countries split into states ---------- */
function splitPage() {
  push("Split", p => {
    p.innerHTML = `<div class="phead">${backBtn}<div class="crumb">Countries split into states</div></div><div class="scroll"><p class="none" style="padding-top:0">Turn on the countries you want broken down. The rest stay whole.</p><div class="stick" style="padding-top:0"><div class="find" style="margin-top:0"><input type="search" placeholder="Search countries" autocomplete="off" autocorrect="off" spellcheck="false"><button data-none>Turn all off</button></div></div><div class="list"></div></div>`;
    const inp = $("input", p), L = $(".list", p), top = PL.filter(c => isSplit(c.c)).map(c => c.c);      // order stays put while tapping
    const grp = c => top.includes(c.c) ? 0 : E.c[c.c] ? 1 : 2, H = ["Split now", "Other places you marked", "Everywhere else"];
    const rows = () => { const Q = spell(inp.value); let last = -1; L.innerHTML = PL.filter(c => canSplit(c.c) && (!Q.length || Q.some(v => c.nn.includes(v)))).sort((a, b) => grp(a) - grp(b) || byName(a, b)).map(c => { const g = grp(c), h = g !== last && !Q.length ? `<h3 class="gh">${H[g]}</h3>` : ""; last = g; return h + `<button class="pick${isSplit(c.c) ? " on" : ""}" data-c="${c.c}">${flag(c.fi)}<span>${esc(c.n)}<small>${c.st.length} ${regionWord(c.c).toLowerCase()}</small></span><b class="sw"></b></button>`; }).join("") || '<div class="none">No match for that name</div>'; };
    L.onclick = e => { const b = e.target.closest("[data-c]"); if (!b) return; const on = !isSplit(b.dataset.c); setSplit(b.dataset.c, on); b.classList.toggle("on", on); paintGlobe(); };
    $("[data-none]", p).onclick = () => { D.set.split = []; save(true); paintGlobe(); rows(); }; inp.oninput = rows; rows();
  });
}

/* ---------- passport ---------- */
function passport(tab = "world") {
  push("Passport", p => {
    const draw = () => {
      const A = stampSets(), all = [...A.world, ...A.cont, ...A.states], n = earned(all), T = [["world", "WORLD"], ["cont", "CONTINENT"], ["states", "STATES & REGIONS"]];
      const go = s => s.id === "w" || s.id === "ct" || s.id === "h" || s.id === "mv" || s.id === "co" ? "world" : s.id[0] === "k" ? "~" + s.id.slice(1) : s.id.slice(1);
      const sec = s => { const nx = nextOf(s), g = s.tiers.filter(t => t.got).length; return `<div class="pass"><div class="hd"><h3>${esc(s.title)}</h3><button data-all="${s.id}">ALL STAMPS ›</button></div><div class="hd"><span><b>${s.have}${s.total ? " / " + s.total : s.id === "w" ? " / " + PL.length : ""}</b> ${s.unit}${s.total || s.id === "w" ? ` <b class="gold">${(100 * s.have / (s.total || PL.length)).toFixed(1)}%</b>` : ""}</span><button data-go="${go(s)}">LIST ›</button></div>${g ? `<div class="desk">${s.tiers.map((t, i) => t.got ? stamp(s, i, tiltOf(s, i)) : "").join("")}</div>` : ""}<p class="hint">${nx ? `${nx.n - s.have} to go to ${esc(nx.t)}` : "Every stamp collected"}</p></div>`; };
      const L = tab === "world" ? A.world : tab === "cont" ? A.cont : A.states.filter(s => s.have).sort((a, b) => b.have - a.have), y = $(".scroll", p), top = y ? y.scrollTop : 0;
      p.innerHTML = `<div class="phead">${backBtn}<div class="kick">PASSPORT</div><h2>${n} stamp${n === 1 ? "" : "s"}</h2></div><div class="ptab">${T.map(([k, t]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${t}</button>`).join("")}</div><div class="scroll">${L.map(sec).join("") || '<p class="none">Stamps show up here for countries you split into states. Pick them in Menu, Countries split into states.</p>'}${tab === "states" ? '<button class="btn" data-full>Full collection</button>' : ""}</div>`;
      $(".scroll", p).scrollTop = top;
      p.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; $(".scroll", p).scrollTop = 0; draw(); });
      p.querySelectorAll("[data-all]").forEach(b => b.onclick = () => collection(b.dataset.all)); const f = $("[data-full]", p); if (f) f.onclick = () => collection("states");
    };
    stack[stack.length - 1].update = draw; draw();
  });
  tip("passport");
}
function collection(id) {
  push("Stamps", p => {
    const A = stampSets(), all = [...A.world, ...A.cont, ...A.states], L = id === "states" ? A.states : all.filter(s => s.id === id);
    p.innerHTML = `<div class="phead">${backBtn}<div class="kick">FULL COLLECTION</div><h2>${id === "states" ? "States & Regions" : esc(L[0].title)}</h2></div><div class="scroll"></div>`;
    const box = $(".scroll", p); let at = 0; const more = () => { box.insertAdjacentHTML("beforeend", L.slice(at, at + 8).map(s => `<div class="pass"><div class="hd"><h3>${esc(s.title)}</h3><span class="gold"><b>${s.tiers.filter(t => t.got).length}/${s.tiers.length}</b></span></div><div class="grid">${s.tiers.map((t, i) => `<div>${stamp(s, i)}${esc(t.t)}<small>${t.n} ${s.unit.replace(/ lived in/, "")}</small></div>`).join("")}</div></div>`).join("")); at += 8; };
    more(); box.onscroll = () => { if (at < L.length && box.scrollTop + box.clientHeight > box.scrollHeight - 900) more(); };
  });
}

/* ---------- search ---------- */
function searchPage() {
  push("Search", p => {
    p.innerHTML = `<div class="phead" style="display:flex;align-items:center;padding-right:14px">${backBtn}<input class="big" type="search" placeholder="Country, state or city" autocomplete="off" autocorrect="off" spellcheck="false"></div><div class="scroll list"></div>`;
    const inp = $("input", p), run = () => {
      const Q = spell(inp.value), q = Q[0], L = $(".list", p); if (!q) { L.innerHTML = '<div class="none">Type any part of a name. Tap Mark to add it, or the name to see it on the globe.</div>'; return; }
      const f = (l, n) => l.filter(x => Q.some(v => x.nn.includes(v))).sort((a, b) => b.nn.startsWith(q) - a.nn.startsWith(q) || byName(a, b)).slice(0, n);
      L.innerHTML = f(PL, 6).map(countryRow).join("") + f(SX.filter(s => isSplit(s.c)), 6).map(s => stateRow(s, 1)).join("") + findCities(q, null, 50).map(ctRow).join("") || `<div class="none">${CT.n ? "No match for that name" : "Loading cities"}</div>`;
    };
    inp.oninput = run; stack[stack.length - 1].update = run; run(); setTimeout(() => inp.focus(), 60);
  });
}

/* ---------- home sheet ---------- */
let sel = { t: "world" }, snap = 1, sheetTab = "cont";    // snap: 0 hidden, 1 low, 2 half, 3 full
const X = `<button class="ib x" data-x aria-label="Close">${IC.x}</button>`;
function select(s, sn) { sel = s; renderSheet(); setSnap(sn || 1); Globe.redraw(); }
function renderSheet() {
  if (!PL.length) return; const H = $("#sheetHead"), B = $("#sheetBody"), w = { t: "world" };
  if (sel.t === "city") {
    const i = sel.i, m = CM.find(x => x.key === sel.k); if (i == null && !m) { sel = w; return renderSheet(); }
    if (m) sel.at = m; const c = m ? m.c : cCountry(i).c, s = m ? m.s : cState(i).s, n = m ? m.n : cName(i);
    H.innerHTML = `<div class="ttl">${flag(BYC[c].fi, 1)}<h2>${esc(n)}<small>${BYC[c].st.length > 1 ? esc(BYC[c].sb[s].n) + ", " : ""}${esc(BYC[c].n)}</small></h2>${X}</div>${markBar(sel.k, i)}`;
    B.innerHTML = `${isSplit(c) ? `<button class="open" data-go="${c}-${s}">${esc(BYC[c].sb[s].n)}</button>` : ""}<button class="open" data-go="${c}">${esc(BYC[c].n)}</button>`;
  } else if (sel.t === "state") {
    const c = BYC[sel.c], s = c.sb[sel.s];
    H.innerHTML = `<div class="ttl">${sflag(s)}<h2>${esc(s.n)}<small>${esc(c.n)}</small></h2>${X}</div>${markBar(s.key)}<button class="open" data-go="${s.key}">Cities ›</button>`;
    B.innerHTML = `<button class="open" data-go="${c.c}">${esc(c.n)} ›</button>`;
  } else if (sel.t === "country") {
    const c = BYC[sel.c], st = sel.s && isSplit(c.c) ? c.sb[sel.s] : null;
    H.innerHTML = `<div class="ttl">${flag(c.fi)}<h2>${esc(c.n)}<small>${CONT[c.k]}${c.cap ? " · " + esc(c.cap[0]) : ""}</small></h2>${X}</div>${markBar(c.c)}<button class="open" data-go="${c.c}">${isSplit(c.c) ? regionWord(c.c) + " and cities" : "Cities and details"} ›</button>`;
    B.innerHTML = `${st ? `<div class="none">You tapped</div>${stateRow(st)}<div style="height:14px"></div>` : ""}<div class="cnts">${isSplit(c.c) ? `<div><span>${regionWord(c.c)}</span>${cntHtml(countStates(c.c))}</div>` : ""}<div><span>Cities</span>${cntHtml(countCities({ t: "country", c: c.c }))}</div></div>`;
  } else {
    H.innerHTML = `<div class="ttl"><h2><button data-go="world" style="font-weight:700">World ›</button></h2>${X}</div><div class="cnts"><div><span>Countries</span>${cntHtml(countCountries(w))}</div><div><span>Cities</span>${cntHtml(countCities(w))}</div></div>`;
    const conts = Object.keys(CONT);
    B.innerHTML = (backupDue() ? `<div class="note">Your places are only on this phone. Save a backup so you can't lose them.<div><button data-bk>Back up now</button><button data-later>Later</button></div></div>` : "") +
      `<button class="paper" data-pass>${strip(...setsFor(w))}</button><div class="seg"><button data-st="cont" class="${sheetTab === "cont" ? "on" : ""}">Continents</button><button data-st="city" class="${sheetTab === "city" ? "on" : ""}">Cities</button></div><div style="height:6px"></div>` +
      (sheetTab === "cont" ? conts.map(k => `<button class="row" data-go="~${k}"><span class="n">${CONT[k]}</span>${mini(countCountries({ t: "cont", k }))}<span class="chev">›</span></button>`).join("")
        : CM.map(cmRow).join("") || '<div class="none">No cities yet. Use the search button at the top to add one.</div>');
    $("[data-pass]", B).onclick = () => passport(); B.querySelectorAll("[data-st]").forEach(b => b.onclick = () => { sheetTab = b.dataset.st; renderSheet(); });
    const bk = $("[data-bk]", B); if (bk) { bk.onclick = doBackup; $("[data-later]", B).onclick = () => { D.set.backupSnooze = Date.now() + 7 * 864e5; save(); renderSheet(); }; }
  }
  wireMark(H); $("[data-x]", H).onclick = () => { if (sel.t !== "world") select({ t: "world" }); else setSnap(0); };
  $("#openSheet").textContent = "Show my places"; if (!$("#sheet").classList.contains("drag")) placeSheet();
}
function snapY(n) { const h = $("#sheet").offsetHeight, low = $("#grab").offsetHeight + $("#sheetHead").offsetHeight; return n === 0 ? h + 10 : n === 1 ? h - low : n === 2 ? Math.min(h * .48, h - low - 40) : 0; }
function placeSheet() { $("#sheet").style.transform = `translateY(${snapY(snap)}px)`; $("#openSheet").hidden = snap !== 0; }
function setSnap(n) { snap = n; placeSheet(); const low = n ? $("#grab").offsetHeight + $("#sheetHead").offsetHeight : 0; Globe.V.cy = n === 2 ? $("#mapbox").clientHeight * .24 : low / 2; Globe.redraw(); if (n < 2) $("#sheetBody").scrollTop = 0; }
function wireSheet() {
  const s = $("#sheet"); let y0 = 0, b = 0, y = 0, t0 = 0, id = null, mv = 0;
  for (const g of [$("#grab"), $("#sheetHead")]) {
    g.addEventListener("pointerdown", e => { id = e.pointerId; y0 = e.clientY; b = y = snapY(snap); t0 = e.timeStamp; mv = 0; });
    g.addEventListener("pointermove", e => { if (e.pointerId !== id) return; mv = Math.max(mv, Math.abs(e.clientY - y0)); if (mv < 6) return; if (!s.classList.contains("drag")) { s.classList.add("drag"); try { g.setPointerCapture(id); } catch (x) { } } y = Math.max(0, b + e.clientY - y0); s.style.transform = `translateY(${y}px)`; });
    const up = e => { if (e.pointerId !== id) return; id = null; s.classList.remove("drag"); if (mv < 6) { if (g.id === "grab") setSnap(snap === 1 ? 2 : snap === 2 ? 3 : 1); return; } const v = (y - b) / Math.max(1, e.timeStamp - t0); let n = [1, 2, 3].sort((p, q) => Math.abs(snapY(p) - y) - Math.abs(snapY(q) - y))[0]; if (Math.abs(v) > .4) n = Math.max(1, Math.min(3, v < 0 ? Math.max(n, snap + 1) : Math.min(n, snap - 1))); setSnap(n); };
    g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
  }
  /* Swipe the list down from its top to lower the sheet; swipe up at half to raise it. */
  let ty = 0, tx = 0; const B = $("#sheetBody"); B.addEventListener("touchstart", e => { ty = e.touches[0].clientY; tx = B.scrollTop; }, { passive: true });
  B.addEventListener("touchend", e => { const d = e.changedTouches[0].clientY - ty; if (snap === 2 && d < -50) setSnap(3); else if (tx <= 0 && d > 70) setSnap(snap - 1 || 1); }, { passive: true });
}

/* ---------- globe colours and labels ---------- */
function paintGlobe() { Globe.opt.rivers = D.set.rivers !== false; Globe.setGlobeColors(paint(s => PAL[splitColor(s)], [27, 107, 165], isSplit)); }
let dots = [];
function labels(g, W, H, z) {
  const boxes = [], R = Math.PI / 180; dots = []; const free = (x, y, w, h) => { for (const b of boxes) if (x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1]) return false; boxes.push([x, y, x + w, y + h]); return true; };
  g.textAlign = "center"; g.lineJoin = "round"; const fillC = ["#e0241b", "#5f8f38", "#d8801f", "#9b55a6"];
  const on = (x, y, d) => d > .1 && x > -40 && x < W + 40 && y > -20 && y < H + 20;
  const dot = (x, y, r, v) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fillC[v]; g.fill(); g.lineWidth = 1.2; g.strokeStyle = v ? "#26301c" : "#7a0d08"; g.stroke(); };
  const text = (t, x, y, f, col) => { g.font = f; g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.75)"; g.strokeText(t, x, y); g.fillStyle = col || "#15181a"; g.fillText(t, x, y); };
  if (sel.t === "city") { const m = sel.at, lon = m ? m.lon : CT.lon[sel.i], lat = m ? m.lat : CT.lat[sel.i], [x, y, d] = Globe.project(lon, lat); if (on(x, y, d)) { g.beginPath(); g.arc(x, y, 15, 0, 7); g.lineWidth = 3; g.strokeStyle = "#10202c"; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = "#fff"; g.stroke(); } }
  if (z > 1.9 && z < 11) for (const c of [...PL].sort((a, b) => b.a - a.a)) { const need = 9 / Math.sqrt(c.a + .03); if (z < need * 1.5) continue; const [x, y, d] = Globe.project(c.p[0], c.p[1]); if (d < .35 || !on(x, y, d)) continue; const t = c.n.toUpperCase(); g.font = "700 11px M,sans-serif"; const w = g.measureText(t).width; if (w > z * 32 * Math.sqrt(c.a) * .5 + 30) continue; if (free(x - w / 2, y - 8, w, 14)) text(t, x, y + 3, "700 11px M,sans-serif", "#3c4347"); }
  if (z > 3.5) for (const s of SX) { if (!isSplit(s.c)) continue; const w0 = (s.b[2] - s.b[0]), h0 = s.b[3] - s.b[1], px = Globe.V.s * R; if (w0 * px < 46 || w0 > 90) continue; const [x, y, d] = Globe.project((s.b[0] + s.b[2]) / 2, (s.b[1] + s.b[3]) / 2); if (d < .3 || !on(x, y, d)) continue; g.font = "600 10.5px M,sans-serif"; const w = g.measureText(s.n).width; if (w > w0 * px * 1.1) continue; if (free(x - w / 2, y - 8, w, 13)) text(s.n, x, y + 3, "600 10.5px M,sans-serif", "#4b5358"); }
  if (D.set.cities === false) return;
  const cand = []; if (z > 2) for (const m of CM) { const [x, y, d] = Globe.project(m.lon, m.lat); if (on(x, y, d)) cand.push({ x, y, v: m.v, n: m.n, k: m.key, p: 1e9 }); }
  if (z > 4 && CT.n) {
    const minPop = z < 6 ? 3e6 : z < 9 ? 1e6 : z < 14 ? 3e5 : z < 22 ? 8e4 : z < 34 ? 2e4 : z < 50 ? 6e3 : 0, half = Math.hypot(W, H) / 2 / Globe.V.s, a = Math.min(60, Math.asin(Math.min(1, half)) / R + 1), lo = Globe.V.lon, la = Globe.V.lat, dl = Math.min(180, a / Math.max(.05, Math.cos(Math.min(89, Math.abs(la) + a) * R)));
    for (let r = Math.max(0, Math.floor((la - a + 90) / 5)); r <= Math.min(35, Math.floor((la + a + 90) / 5)); r++) for (let q = Math.floor((lo - dl + 180) / 5), n = 0; q <= Math.floor((lo + dl + 180) / 5) && n < 72; q++, n++) {
      const g0 = r * 72 + ((q % 72) + 72) % 72, l = CT.order.subarray(CT.cell[g0], CT.cell[g0 + 1]); let c = 0;
      for (const i of l) { if (CT.pop[i] < minPop) break; const [x, y, d] = Globe.project(CT.lon[i], CT.lat[i]); if (!on(x, y, d)) continue; const k = cityKey(i); if (D.marks[k]) continue; cand.push({ x, y, v: 0, n: null, i, k, p: CT.pop[i] }); if (++c > 130) break; }
    }
  }
  cand.sort((a, b) => b.p - a.p); let n = 0;
  for (const c of cand) {
    if (n > 90) break; const r = c.v ? (z > 9 ? 5 : 3.6) : c.p > 1e6 ? 5 : c.p > 2e5 ? 4 : 3; if (!free(c.x - r - 1, c.y - r - 1, r * 2 + 2, r * 2 + 2) && !c.v) continue; n++; dot(c.x, c.y, r, c.v); dots.push(c);
    if (z > 4 || (c.v && z > 3)) { const f = `600 ${c.p > 1e6 && !c.v ? 12 : 11}px M,sans-serif`, t = c.n || cName(c.i); g.font = f; const w = g.measureText(t).width; if (free(c.x - w / 2, c.y + r + 2, w, 12)) text(t, c.x, c.y + r + 12, f); }
  }
}
function tapGlobe(x, y) {
  let b = null, bd = 24; for (const d of dots) { const q = Math.hypot(d.x - x, d.y - y); if (q < bd) { bd = q; b = d; } }
  const z = Globe.V.s / Globe.home();
  if (b && (z > 4 || bd < 10)) return select({ t: "city", k: b.k, i: b.i });
  const i = Globe.hit(x, y); if (i < 0 || !SX[i]) { if (sel.t !== "world") select({ t: "world" }); return; }
  select({ t: isSplit(SX[i].c) && z > 2 ? "state" : "country", c: SX[i].c, s: SX[i].s });
}

/* ---------- share, random, menu ---------- */
function shareMap() {
  const c = document.createElement("canvas"), w = 1080, h = 1000; c.width = w; c.height = h; const g = c.getContext("2d"), a = { t: "world" }, m = document.createElement("canvas"); m.width = 1000; m.height = 470;
  Globe.flat(m, boxOf(a), mapColors(a), "#1b4f72"); g.fillStyle = "#1e1e1e"; g.fillRect(0, 0, w, h); g.textAlign = "center"; g.fillStyle = "#f4f4f4"; g.font = "700 60px M,sans-serif"; g.fillText("Where I've been", w / 2, 105); g.drawImage(m, 40, 155);
  const A = countCountries(a), B = countCities(a), T = [[A[1] + A[2], "countries"], [B[1] + B[2], "cities"], [Math.round(100 * (A[1] + A[2]) / PL.length) + "%", "of the world"]];
  T.forEach(([n, t], i) => { const x = 200 + i * 340; g.fillStyle = COL[1]; g.font = "700 84px M,sans-serif"; g.fillText(n, x, 760); g.fillStyle = "#c4c4c4"; g.font = "500 32px M,sans-serif"; g.fillText(t, x, 812); });
  [["Been", 1], ["Lived", 2], ["Want to go", 3]].forEach(([t, i], k) => { const x = 250 + k * 250; g.fillStyle = COL[i]; g.beginPath(); g.arc(x, 900, 13, 0, 7); g.fill(); g.textAlign = "left"; g.fillStyle = "#f4f4f4"; g.font = "500 30px M,sans-serif"; g.fillText(t, x + 26, 911); });
  const url = c.toDataURL("image/png"), name = "my-travel-map.png";
  if (Bridge) { const r = JSON.parse(Bridge.shareImage(name, url.split(",")[1])); if (!r.ok) toast("Couldn't share the picture"); return; }
  c.toBlob(async b => { const f = new File([b], name, { type: "image/png" }); try { if (navigator.canShare && navigator.canShare({ files: [f] })) return await navigator.share({ files: [f] }); } catch (e) { return; } download(name, b); }, "image/png");
}
function download(name, blob) { const u = URL.createObjectURL(blob), l = document.createElement("a"); l.href = u; l.download = name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
function random() { const l = PL.filter(c => !E.c[c.c] && c.cap && c.k !== "AN"); if (!l.length) return toast("You have marked every country"); const c = l[Math.floor(Math.random() * l.length)]; select({ t: "country", c: c.c }); Globe.flyBox(c.b); }
async function doBackup() {
  const d = new Date(), name = `stamped-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`, t = backupText(), done = w => { D.set.backupAt = Date.now(); save(); toast(w); renderSheet(); };
  if (Bridge) { const r = JSON.parse(Bridge.saveBackup(name, t)); return r.ok ? done("Saved to " + r.where) : toast("Couldn't save: " + r.error); }
  const f = new File([t], name, { type: "application/json" }); try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return done("Backup saved"); } } catch (e) { return; } download(name, f); done("Backup saved");
}
function doRestore() {
  const i = el('<input type="file" accept="application/json,.json" hidden>'); document.body.append(i);
  i.onchange = async () => {
    const f = i.files[0]; i.remove(); if (!f) return; let b; try { b = checkBackup(await f.text()); } catch (e) { return toast(e.message); }
    const n = Object.keys(b.marks).length, have = Object.keys(D.marks).length, put = () => { closeModal(); D.marks = b.marks; for (const k of ["cities", "rivers", "unit"]) if (k in b.set) D.set[k] = b.set[k]; D.set.split = startSplit(b.set, b.marks); save(true); D.set.backupAt = Date.now(); save(); home(); select({ t: "world" }); refresh(); toast(n + " places loaded" + (b.skipped ? ", " + b.skipped + " not recognised" : "")); };
    if (!have) return put(); const p = modal(`<h2>Replace your places?</h2><p>This file has ${n} places. They replace the ${have} on this phone now.</p><button class="btn main" data-y>Replace</button><button class="btn" data-close>Keep what I have</button>`); $("[data-y]", p).onclick = put;
  }; i.click();
}
function menu() {
  const sw = (k, t) => `<button class="pick${D.set[k] !== false && D.set[k] ? " on" : ""}" data-s="${k}"><span>${t}</span><b class="sw"></b></button>`;
  const p = modal(`<h2>Menu</h2>${[["pass", "Passport"], ["list", "All my places"], ["share", "Share my map"]].map(([k, t]) => `<button class="pick" data-m="${k}"><span>${t}</span><em>›</em></button>`).join("")}<h3>On the globe</h3><button class="pick" data-m="split"><span>Countries split into states</span><em>${D.set.split.filter(isSplit).length} ›</em></button>${sw("cities", "City names")}${sw("rivers", "Rivers")}<h3>Keep your places safe</h3>${[["bk", "Save a backup"], ["rs", "Load places from a file"]].map(([k, t]) => `<button class="pick" data-m="${k}"><span>${t}</span><em>›</em></button>`).join("")}<h3>Help</h3>${[["guide", "How to use Stamped"], ["tips", "Show the tips again"], ["new", "What's new"], ["about", "About"]].map(([k, t]) => `<button class="pick" data-m="${k}"><span>${t}</span><em>${k === "about" ? ver() : "›"}</em></button>`).join("")}`);
  p.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { const k = b.dataset.s; D.set[k] = !D.set[k]; save(); b.classList.toggle("on", D.set[k]); paintGlobe(); });
  const F = { split: splitPage, pass: () => passport(), list: () => areaPage({ t: "world" }), share: shareMap, bk: doBackup, rs: doRestore, guide, tips: () => { D.set.tips = {}; D.set.noTips = false; save(); toast("Tips are back on"); setTimeout(() => tip("globe"), 300); }, new: () => whatsNew(CHANGES), about };
  p.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { closeModal(); F[b.dataset.m](); });
}

/* ---------- help ---------- */
const CHANGES = [{ v: "1.2", items: ["States and regions show their own flags: England, Scotland, Wales and Northern Ireland, Canadian provinces, German states, Japanese prefectures and about 1,500 more.", "Places with no flag of their own keep the country's flag."] }, { v: "1.1", items: ["You choose which countries split into states or regions: Menu, Countries split into states, or the switch on a country's page.", "State borders, state lists and state stamps now show only for those countries. Nothing you marked is lost when one is off."] }, { v: "1.0.1", items: ["Zooming in uses much less memory, to stop the page closing on iPhones.", "Map detail loads only for the area on screen."] }, { v: "1.0", items: ["First version: globe, countries, states and regions, cities, and passport stamps.", "Works with no signal. No ads, no account."] }];
function whatsNew(l, done) { modal(`<h2>What's new</h2>${l.map(c => `<h3>Version ${c.v}</h3><ul>${c.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>`).join("")}<button class="btn main" data-close>Got it</button>`, done); }
function guide() {
  modal(`<h2>How to use Stamped</h2>
  <h3>Mark a place</h3><ul><li>Tap a country on the globe, then Been, Lived or Want. Tap the same one again to clear it.</li><li>Or tap the search button and type any country, state or city.</li><li>Marking a city also marks its state and country. Those show with no outline around the word.</li></ul>
  <h3>The globe</h3><ul><li>Drag to spin, pinch to zoom, double tap to zoom in.</li><li>City names appear as you zoom in. Tap one to mark it.</li><li>Menu, Countries split into states lets you pick which countries break down. Zoom in and tap a state to mark it.</li></ul>
  <h3>Lists</h3><ul><li>Pull up the bottom panel for continents and cities. Tap a name to open it.</li><li>The Marked button changes what the list shows: All, Been, Lived, Want or Not marked.</li></ul>
  <h3>Passport</h3><ul><li>You earn stamps as you mark places. All Stamps shows what's left.</li></ul>
  <h3>Top buttons</h3><ul><li>Share makes a picture of your map.</li><li>The crossed arrows show you somewhere you haven't been.</li></ul>
  <h3>Backup</h3><ul><li>Your places stay on this phone only. Menu, Save a backup makes a file you can load on another phone.</li></ul><button class="btn main" data-close>Got it</button>`);
}
function about() { modal(`<h2>Stamped ${ver()}</h2><p>No ads, no account, no tracking. ${Bridge ? "The app doesn't have permission to use the internet." : "Everything stays on this phone."} Wikipedia and Wikivoyage buttons open your browser.</p><h3>Where the data comes from</h3><ul><li>Map: Natural Earth (public domain)</li><li>Cities: GeoNames (CC BY 4.0)</li><li>Climate: NOAA GHCN-Daily</li><li>Flags: flag-icons (MIT), us-state-flags (ISC), iso3166-flags (MIT, drawings from Wikimedia Commons)</li><li>Font: Montserrat (OFL)</li></ul><p class="mut">Borders are a guide, not a position on any dispute.</p><button class="btn main" data-close>Close</button>`); }
const TIPS = { globe: ["Your globe", ["Tap a country to mark it Been, Lived or Want.", "Pinch to zoom in and city names appear.", "Pull up the panel at the bottom for lists and your passport."]], lists: ["Lists", ["Tap the button on the right of a name to change it.", "Tap Marked to show every place, not only yours."]], country: ["Inside a country", ["Mark the whole country at the top, or its cities below.", "Turn on Split to break it down into states or regions.", "Tap the climate box to switch between °F and °C."]], passport: ["Passport", ["Stamps appear as you mark places.", "All Stamps shows the ones you can still earn."]] };
function tip(k) {
  const s = D.set; s.tips = s.tips || {}; if (s.noTips || s.tips[k] || $("#modal").classList.contains("on")) return; s.tips[k] = 1; save();
  const p = modal(`<h2>${TIPS[k][0]}</h2><ul>${TIPS[k][1].map(t => `<li>${t}</li>`).join("")}</ul><button class="btn main" data-close>Got it</button><button class="btn" data-no>Don't show tips again</button>`); $("[data-no]", p).onclick = () => { s.noTips = true; save(); closeModal(); };
}
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function firstRun() {
  const p = modal(`<h2>Welcome to Stamped</h2><p>Keep track of every country, state and city you've been to. It works with no signal and has no ads.</p><button class="btn main" data-close>Start with an empty map</button><button class="btn" data-ld>Load my places from a file</button>`, () => tip("globe"));
  $("[data-ld]", p).onclick = () => { modalDone = null; closeModal(); doRestore(); };
}

/* ---------- start ---------- */
/* Safari zooms the whole page on a pinch outside the globe; keep the pinch for the globe only. */
for (const k of ["gesturestart", "gesturechange"]) document.addEventListener(k, e => e.preventDefault(), { passive: false });
window.onAndroidBack = () => { if ($("#modal").classList.contains("on")) { closeModal(); return true; } if (stack.length) { pop(); return true; } if (sel.t !== "world") { select({ t: "world" }); return true; } if (snap > 1) { setSnap(1); return true; } return false; };
async function start() {
  if (!standalone && /iPhone|iPad|iPod/.test(navigator.userAgent)) { const b = $("#ios"); b.hidden = false; b.textContent = "To install: tap Share, then Add to Home Screen. Open it from there so your places are kept."; }
  const J = f => fetch("data/" + f).then(r => { if (!r.ok) throw new Error(f); return r; });
  const [pl, ct, bin] = await Promise.all([J("places.json").then(r => r.json()), J("continents.json").then(r => r.json()), J("map3.bin").then(r => r.arrayBuffer())]);
  setPlaces(pl, ct); const had = readStore(); if (!had) { D.set.firstAt = Date.now(); D.set.seen = APP_VERSION; }
  try { Globe.init($("#gl"), $("#labels"), SX.length, PL.length); } catch (e) { $("#loading").textContent = "This phone can't draw the globe. Update Android System WebView in the Play Store, then open Stamped again."; return; }
  Globe.V.s = Globe.home(); Globe.onDraw(labels); paintGlobe(); Globe.load(bin); $("#loading").remove();
  Globe.gestures($("#labels"), tapGlobe); wireSheet(); renderSheet(); setSnap(1); addEventListener("resize", () => { Globe.resize(); setSnap(snap); });
  const hb = Object.keys(E.c).find(c => E.c[c] === LIVED); if (hb) { Globe.V.lon = BYC[hb].p[0]; Globe.V.lat = Math.max(10, Math.min(45, BYC[hb].p[1])); }
  $("#bMenu").onclick = menu; $("#bSearch").onclick = searchPage; $("#bShare").onclick = shareMap; $("#bRandom").onclick = random;
  document.fonts && document.fonts.load("700 12px M").then(() => Globe.redraw());
  const seen = D.set.seen; D.set.seen = APP_VERSION; save();
  if (!had) firstRun(); else if (seen && newer(APP_VERSION, seen)) whatsNew(CHANGES.filter(c => newer(c.v, seen)), () => tip("globe")); else tip("globe");
  J("regions1.bin").then(r => r.arrayBuffer()).then(b => { setRegionFlags(b); refresh(); }).catch(e => console.warn("region flags", e));
  J("cities.txt").then(r => r.arrayBuffer()).then(t => setTimeout(() => { parseCities(new Uint8Array(t)); Globe.redraw(); refreshTop(); window.__ready = true; }, 300));
  if (!Bridge && navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if (!Bridge && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
}
start().catch(e => { console.error(e); const l = $("#loading"); if (l) l.textContent = "Couldn't load the map. Close the app and open it again."; });
