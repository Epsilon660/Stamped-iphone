"use strict";
/* Data, storage, counting and stamps. No network anywhere. */
const APP = "Stamped", APP_VERSION = "1.0", KEY = "travelmap.v1";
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
/* Cities: columns, so 147,000 of them stay light. Loaded after the map shows. */
const CT = { n: 0, name: [], alt: [], c: [], s: [], lat: null, lon: null, pop: null, id: [], range: {}, grid: null, nn: null, ix: null };
function parseCities(txt) {
  const L = txt.split("\n"), m = L.length; CT.lat = new Float32Array(m); CT.lon = new Float32Array(m); CT.pop = new Uint32Array(m); CT.grid = new Map(); CT.ix = new Map(); let n = 0, cc = null;
  for (const l of L) {
    if (!l) continue;
    if (l[0] === "#") { if (cc) CT.range[cc.c][1] = n; cc = BYC[l.slice(1)]; CT.range[cc.c] = [n, n]; continue; }
    const a = l.split("\t"), b = a[0].indexOf("|"); CT.name[n] = b < 0 ? a[0] : a[0].slice(0, b); if (b >= 0) CT.alt[n] = a[0].slice(b + 1);
    CT.c[n] = cc; CT.s[n] = cc.st[+a[1]]; CT.lat[n] = a[2] / 1000; CT.lon[n] = a[3] / 1000; CT.pop[n] = +a[4]; CT.id[n] = a[5]; CT.ix.set(a[5], n);
    const g = Math.floor((CT.lat[n] + 90) / 5) * 72 + Math.floor((CT.lon[n] + 180) / 5); let q = CT.grid.get(g); if (!q) CT.grid.set(g, q = []); q.push(n); n++;
  }
  if (cc) CT.range[cc.c][1] = n; CT.n = n; for (const q of CT.grid.values()) q.sort((a, b) => CT.pop[b] - CT.pop[a]);
}
const cityKey = i => "@" + CT.id[i];
function cityNorm() { if (!CT.nn) { CT.nn = new Array(CT.n); for (let i = 0; i < CT.n; i++) CT.nn[i] = norm(CT.name[i]) + (CT.alt[i] ? "|" + norm(CT.alt[i]) : ""); } return CT.nn; }
/* "Saint Louis", "St Louis" and "St. Louis" all find each other. */
const spell = q => { const a = norm(q.trim()); return !a ? [] : [...new Set([a, a.replace(/\bsaint\b/g, "st"), a.replace(/\bst\b/g, "saint")])]; };
function findCities(q, test, max = 60) { const m = new Map(); for (const v of spell(q)) for (const [i, w] of findOne(v, test)) m.set(i, Math.max(w, m.get(i) || -9)); return [...m].sort((a, b) => b[1] - a[1]).slice(0, max).map(x => x[0]); }
function findOne(q, test) {
  if (!CT.n) return []; const A = cityNorm(), out = [];
  for (let i = 0; i < CT.n; i++) { if (test && !test(i)) continue; const p = A[i].indexOf(q); if (p < 0) continue; const st = p === 0 || A[i][p - 1] === "|", ex = A[i] === q || A[i].startsWith(q + "|") || A[i].endsWith("|" + q), w = st ? 1 : /[ |]/.test(A[i][p - 1]) ? 0 : -1; if (w < 0 && q.length < 4) continue; out.push([i, (ex ? 3 : 0) + w * 2 + Math.log10(CT.pop[i] + 1) * .9]); }
  return out;
}

/* ---------- what the user marked ----------
   marks: "US" country, "US-MO" state -> 1 | 2 | 3;  "@<GeoNames id>" city -> [status, country, state, name, lat, lon] */
let D = { marks: {}, set: {} };
const blank = () => ({ app: "travelmap", v: 1, marks: {}, set: { states: false, cities: true, rivers: true, unit: "F" } });
function readStore() {
  const ok = t => { try { const d = JSON.parse(t); return d && d.marks ? d : null; } catch (e) { return null; } };
  let d = null; try { d = ok(localStorage.getItem(KEY)); } catch (e) { }
  if (!d && Bridge) d = ok(Bridge.readText("places.json"));
  const b = blank(); D = d ? { ...b, ...d, set: { ...b.set, ...d.set } } : b; recount(); return !!d;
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
  else if (k[0] === "@") D.marks[k] = i != null ? [v, CT.c[i].c, CT.s[i].s, CT.name[i], +CT.lat[i].toFixed(3), +CT.lon[i].toFixed(3)] : [v, ...D.marks[k].slice(1)];
  else D.marks[k] = v;
  save(true);
}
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
  const st = PL.filter(x => x.st.length > 1).sort(byName).map(x => pctSet("s" + x.c, x.n, x.s, v(countStates(x.c)), x.st.length, ["Newcomer", "Explorer", "Wanderer", "Expert", "Completionist"], x.c === "US" ? "states" : "regions"));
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
const backupText = () => JSON.stringify({ app: "travelmap", v: 1, savedAt: new Date().toISOString(), marks: D.marks, set: { states: D.set.states, cities: D.set.cities, rivers: D.set.rivers, unit: D.set.unit } }, null, 1);
function backupDue() {
  const s = D.set, day = 864e5, now = Date.now(); if (Object.keys(D.marks).length < 3 || !s.changedAt) return false;
  if (s.backupAt && s.backupAt >= s.changedAt) return false;
  return now - (s.backupAt || s.firstAt || now) > 14 * day && now > (s.backupSnooze || 0);
}
