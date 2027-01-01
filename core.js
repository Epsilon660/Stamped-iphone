"use strict";
/* Data, storage, counting and stamps. No network anywhere. */
const APP = "Stamped", APP_VERSION = "1.2", KEY = "travelmap.v1";
const BEEN = 1, LIVED = 2, WANT = 3, ST_NAME = ["", "Been", "Lived", "Want"], ST_CLASS = ["", "been", "lived", "want"];
const COL = ["#eef0ef", "#86b95a", "#f0a04b", "#bd7cc4"];
const CONT = { AF: "Africa", AN: "Antarctica", AS: "Asia", EU: "Europe", NA: "North America", OC: "Oceania", SA: "South America" };
const Bridge = window.AndroidBridge || null;
const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[øØ]/g, "o").replace(/[łŁ]/g, "l").replace(/[đĐ]/g, "d").replace(/ß/g, "ss").replace(/[ʻʼ’‘'`.]/g, "").replace(/-/g, " ").toLowerCase();

/* ---------- places ---------- */
let PL = [], BYC = {}, SX = [], CSIL = {};           // countries, by code, flat state list in map order
function setPlaces(list, cont) {
  PL = list; CSIL = cont; BYC = {}; SX = []; let us = list.length;
  list.forEach((c, i) => { BYC[c.c] = c; c.fi = i; c.s0 = SX.length; c.nn = norm(c.n); c.sb = {};
    c.st = c.st.map((s, j) => { const o = { c: c.c, s: s[0], n: s[1], b: s.slice(2), key: c.c + "-" + s[0], i: SX.length, fi: c.c === "US" ? us++ : i, nn: norm(s[1]) }; c.sb[s[0]] = o; SX.push(o); return o; });
  });
}
const byName = (a, b) => a.n.localeCompare(b.n, "en");
/* Cities: kept as the downloaded bytes plus number columns. Names are read out one at a time when shown,
   because 170,000 separate strings cost a phone too much memory. */
const CT = { n: 0, raw: null, at: null, cc: null, st: null, lat: null, lon: null, pop: null, ids: null, order: null, cell: null, find: null };
function parseCities(u8) {
  let m = 0; for (let i = 0; i < u8.length; i++) if (u8[i] === 10) m++;
  CT.raw = u8; CT.at = new Uint32Array(m); CT.cc = new Uint8Array(m); CT.st = new Uint16Array(m); CT.lat = new Float32Array(m); CT.lon = new Float32Array(m); CT.pop = new Uint32Array(m); CT.ids = new Uint32Array(m);
  let i = 0, n = 0, c = null; const num = () => { let v = 0, s = 1; if (u8[i] === 45) { s = -1; i++; } while (u8[i] !== 9 && u8[i] !== 10) v = v * 10 + u8[i++] - 48; i++; return s * v; };
  while (i < u8.length) {
    if (u8[i] === 35) { c = BYC[String.fromCharCode(u8[i + 1], u8[i + 2])]; i += 4; continue; }
    CT.at[n] = i; while (u8[i] !== 9) i++; i++; CT.cc[n] = c.fi; CT.st[n] = num(); CT.lat[n] = num() / 1000; CT.lon[n] = num() / 1000; CT.pop[n] = num();
    let v = 0; while (u8[i] !== 10) { const k = u8[i++]; v = v * 36 + (k > 96 ? k - 87 : k - 48); } i++; CT.ids[n++] = v;
  }
  /* 5 degree cells, biggest place first in each */
  const cell = new Uint16Array(n), cnt = new Uint32Array(36 * 72 + 1); for (let k = 0; k < n; k++) { cell[k] = Math.min(35, Math.floor((CT.lat[k] + 90) / 5)) * 72 + Math.min(71, Math.floor((CT.lon[k] + 180) / 5)); cnt[cell[k] + 1]++; }
  for (let k = 1; k < cnt.length; k++) cnt[k] += cnt[k - 1]; const pos = cnt.slice(), ord = new Uint32Array(n); for (let k = 0; k < n; k++) ord[pos[cell[k]]++] = k;
  for (let k = 0; k + 1 < cnt.length; k++) if (cnt[k + 1] - cnt[k] > 1) ord.subarray(cnt[k], cnt[k + 1]).sort((a, b) => CT.pop[b] - CT.pop[a]);
  CT.order = ord; CT.cell = cnt; CT.n = n;
}
const utf = new TextDecoder(), cityText = i => { let e = CT.at[i]; while (CT.raw[e] !== 9) e++; return utf.decode(CT.raw.subarray(CT.at[i], e)).split("|"); };
const cName = i => cityText(i)[0], cAlt = i => cityText(i)[1], cCountry = i => PL[CT.cc[i]], cState = i => PL[CT.cc[i]].st[CT.st[i]], cityKey = i => "@" + CT.ids[i].toString(36);
/* One long text of plain lowercase names for searching, made the first time someone searches. */
function cityFind() {
  if (!CT.find) { const parts = [], p = new Uint32Array(CT.n + 1); let len = 0, buf = []; for (let i = 0; i < CT.n; i++) { const t = norm(cityText(i).join("|")) + "\n"; p[i] = len; len += t.length; buf.push(t); if (buf.length === 4000) { parts.push(buf.join("")); buf = []; } } parts.push(buf.join("")); p[CT.n] = len; CT.find = { t: parts.join(""), p }; }
  return CT.find;
}
/* "Saint Louis", "St Louis" and "St. Louis" all find each other. */
const spell = q => { const a = norm(q.trim()); return !a ? [] : [...new Set([a, a.replace(/\bsaint\b/g, "st"), a.replace(/\bst\b/g, "saint")])]; };
function findCities(q, test, max = 60) { const m = new Map(); for (const v of spell(q)) for (const [i, w] of findOne(v, test)) m.set(i, Math.max(w, m.get(i) || -9)); return [...m].sort((a, b) => b[1] - a[1]).slice(0, max).map(x => x[0]); }
function findOne(q, test) {
  if (!CT.n || q.includes("\n")) return []; const { t, p } = cityFind(), out = []; let at = 0, i = 0;
  while ((at = t.indexOf(q, at)) >= 0) {
    let lo = i, hi = CT.n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m] <= at) lo = m; else hi = m; } i = lo;
    const b = at ? t[at - 1] : "\n", e = t[at + q.length], start = b === "\n" || b === "|", w = start ? 1 : b === " " ? 0 : -1;
    if (!(w < 0 && q.length < 4) && (!test || test(i))) out.push([i, (start && (e === "\n" || e === "|") ? 3 : 0) + w * 2 + Math.log10(CT.pop[i] + 1) * .9]);
    at++;
  }
  return out;
}

/* ---------- what the user marked ----------
   marks: "US" country, "US-MO" state -> 1 | 2 | 3;  "@<GeoNames id>" city -> [status, country, state, name, lat, lon] */
let D = { marks: {}, set: {} };
const blank = () => ({ app: "travelmap", v: 1, marks: {}, set: { cities: true, rivers: true, unit: "F" } });
function readStore() {
  const ok = t => { try { const d = JSON.parse(t); return d && d.marks ? d : null; } catch (e) { return null; } };
  let d = null; try { d = ok(localStorage.getItem(KEY)); } catch (e) { }
  if (!d && Bridge) d = ok(Bridge.readText("places.json"));
  const b = blank(); D = d ? { ...b, ...d, set: { ...b.set, ...d.set } } : b; D.set.split = startSplit(D.set, D.marks); recount(); return !!d;
}
let fileT = 0;
function save(changed) {
  if (changed) { D.set.changedAt = Date.now(); recount(); }
  const t = JSON.stringify(D); try { localStorage.setItem(KEY, t); } catch (e) { }
  if (Bridge) { clearTimeout(fileT); fileT = setTimeout(() => Bridge.writeText("places.json", JSON.stringify(D)), 400); }
}
/* A visited city marks its state and country, and a visited state marks its country. */
let E = { c: {}, s: {} }, CM = [];
const rank = v => v === LIVED ? 3 : v === BEEN ? 2 : v === WANT ? 1 : 0, best = (a, b) => rank(a) >= rank(b) ? a : b;
function recount() {
  E = { c: {}, s: {} }; CM = []; const up = v => v === WANT ? 0 : v;
  for (const k in D.marks) { const v = D.marks[k];
    if (k[0] === "@") { const m = { key: k, v: v[0], c: v[1], s: v[2], n: v[3], lat: v[4], lon: v[5] }; if (!BYC[m.c]) continue; CM.push(m); if (up(m.v)) { E.c[m.c] = best(E.c[m.c] || 0, m.v); const sk = m.c + "-" + m.s; E.s[sk] = best(E.s[sk] || 0, m.v); } }
    else if (k.length === 2) E.c[k] = best(E.c[k] || 0, v);
    else { const c = k.slice(0, 2); E.s[k] = best(E.s[k] || 0, v); if (up(v)) E.c[c] = best(E.c[c] || 0, v); } }
  CM.sort(byName);
}
const statusOf = k => k[0] === "@" ? (D.marks[k] ? D.marks[k][0] : 0) : k.length === 2 ? E.c[k] || 0 : E.s[k] || 0;
const ownOf = k => k[0] === "@" ? statusOf(k) : D.marks[k] || 0;
function setMark(k, v, i) {
  if (!v) delete D.marks[k];
  else if (k[0] === "@") D.marks[k] = i != null ? [v, cCountry(i).c, cState(i).s, cName(i), +CT.lat[i].toFixed(3), +CT.lon[i].toFixed(3)] : [v, ...D.marks[k].slice(1)];
  else D.marks[k] = v;
  save(true);
}
/* Countries the user wants broken down into states or regions; the rest stay whole. */
const canSplit = c => BYC[c].st.length > 1, isSplit = c => canSplit(c) && D.set.split.includes(c);
function startSplit(set, marks) {       // first time: the US, plus any country with a state marked by hand
  if (Array.isArray(set.split)) return set.split.filter(c => BYC[c] && canSplit(c));
  return [...new Set(["US", ...Object.keys(marks).filter(k => k[2] === "-").map(k => k.slice(0, 2))])];
}
function setSplit(c, on) { D.set.split = D.set.split.filter(x => x !== c); if (on) D.set.split.push(c); save(true); }
/* area: {t:"world"} | {t:"cont",k} | {t:"country",c} | {t:"state",c,s} */
const inArea = (a, c, s) => a.t === "world" || (a.t === "cont" ? BYC[c].k === a.k : a.t === "country" ? c === a.c : c === a.c && s === a.s);
function tally(list) { const t = [0, 0, 0, 0]; for (const v of list) t[v || 0]++; return t; }
const countCountries = a => tally(PL.filter(c => inArea(a, c.c)).map(c => E.c[c.c]));
const countStates = c => tally(BYC[c].st.map(s => E.s[s.key]));
const countCities = a => tally(CM.filter(m => inArea(a, m.c, m.s)).map(m => m.v));

/* ---------- stamps ---------- */
const PCT = [0, .25, .5, .75, 1], need = (n, i) => Math.max(1, Math.ceil(n * PCT[i]));
const fixed = (id, title, icon, have, T, unit, next) => ({ id, title, icon, have, unit, tiers: T.map(([n, t]) => ({ n, t, got: have >= n })), next });
const pctSet = (id, title, sil, have, total, T, unit) => ({ id, title, sil, have, total, unit, tiers: T.map((t, i) => ({ n: need(total, i), t, got: have >= need(total, i) })) });
function stampSets() {
  const w = { t: "world" }, c = countCountries(w), m = countCities(w), v = t => t[1] + t[2];
  const conts = Object.keys(CONT).filter(k => v(countCountries({ t: "cont", k })) > 0).length;
  const world = [
    fixed("w", "World", "globe", v(c), [[1, "First Stamp"], [10, "Explorer"], [25, "Globetrotter"], [75, "World Wanderer"], [150, "Trailblazer"], [PL.length, "Whole World"]], "countries"),
    fixed("ct", "Cities", "city", v(m), [[1, "First City"], [25, "City Hopper"], [75, "Metropolitan"], [200, "City Collector"], [500, "City Legend"]], "cities"),
    fixed("h", "Called Home", "key", c[2], [[1, "Home Base"], [2, "Second Home"], [4, "Expat"], [7, "Citizen of Everywhere"]], "countries lived in"),
    fixed("mv", "On the Move", "box", m[2], [[1, "Hometown"], [3, "Relocated"], [6, "Serial Mover"], [10, "Nomad"]], "cities lived in"),
    fixed("co", "Continents", "compass", conts, [[1, "First Landfall"], [3, "Three Corners"], [5, "Five Continents"], [7, "All Seven"]], "continents")];
  const cont = Object.keys(CONT).map(k => { const a = { t: "cont", k }; return pctSet("k" + k, CONT[k], CSIL[k], v(countCountries(a)), PL.filter(x => x.k === k).length, ["Arrival", "Explorer", "Adventurer", "Expert", "Complete"], "countries"); });
  const st = PL.filter(x => isSplit(x.c)).sort(byName).map(x => pctSet("s" + x.c, x.n, x.s, v(countStates(x.c)), x.st.length, ["Newcomer", "Explorer", "Wanderer", "Expert", "Completionist"], x.c === "US" ? "states" : "regions"));
  return { world, cont, states: st };
}
const earned = l => l.reduce((n, s) => n + s.tiers.filter(t => t.got).length, 0);
const nextOf = s => s.tiers.find(t => !t.got);

/* ---------- backup ---------- */
function checkBackup(t) {
  let d; try { d = JSON.parse(t); } catch (e) { throw new Error("That file isn't a " + APP + " backup."); }
  if (!d || d.app !== "travelmap" || typeof d.marks !== "object" || !d.marks) throw new Error("That file isn't a " + APP + " backup.");
  const m = {}; let skipped = 0;
  for (const k in d.marks) { const v = d.marks[k], ok = x => x === 1 || x === 2 || x === 3;
    if (k[0] === "@" ? Array.isArray(v) && ok(v[0]) && BYC[v[1]] && BYC[v[1]].sb[v[2]] && typeof v[3] === "string" && isFinite(v[4]) && isFinite(v[5]) : ok(v) && (BYC[k] || (k[2] === "-" && BYC[k.slice(0, 2)] && BYC[k.slice(0, 2)].sb[k.slice(3)]))) m[k] = v; else skipped++; }
  return { marks: m, skipped, set: d.set || {} };
}
const backupText = () => JSON.stringify({ app: "travelmap", v: 1, savedAt: new Date().toISOString(), marks: D.marks, set: { split: D.set.split, cities: D.set.cities, rivers: D.set.rivers, unit: D.set.unit } }, null, 1);
function backupDue() {
  const s = D.set, day = 864e5, now = Date.now(); if (Object.keys(D.marks).length < 3 || !s.changedAt) return false;
  if (s.backupAt && s.backupAt >= s.changedAt) return false;
  return now - (s.backupAt || s.firstAt || now) > 14 * day && now > (s.backupSnooze || 0);
}
