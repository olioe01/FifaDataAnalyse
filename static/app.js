'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const main = $('#main');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const fmt = (n, d = 1) => n == null ? '–' : n.toLocaleString('hu-HU', { maximumFractionDigits: d });
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const key = s => s.trim().toLocaleLowerCase('hu');
const SIDES = ['home', 'away'], other = s => s === 'home' ? 'away' : 'home';
const date = s => new Date(s).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const localNow = (t = Date.now()) => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
let D = { all: [], players: [], matches: [], names: ['', ''] }, draft = null, busy = false, dirty = false;
const filter = { n: '0', team: '' }, pf = { q: '', user: '', line: '', min: '1', sort: 'goals', dir: -1 };

// A nyilvános oldalon (static/site) nincs szerver: az adat egy fájl, a képek a mellette lévő mappában vannak.
const SITE = window.FC_SITE, artUrl = p => SITE ? 'art/' + p.replace(/\.jpg-(\w+)$/, '-$1.jpg') : '/art/' + p;
async function api(method, url, body) {
  if (SITE) { if (method + url !== 'GET/api/data') throw Error('Ez az oldal csak olvasható'); const d = await (await fetch('data.json?v=' + SITE)).json(); d.noart.forEach(p => badArt.add('/art/' + p)); return d; }
  let r;
  try { r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
  catch { throw Error('A szerver nem elérhető. Fut a server.py?'); }
  const j = await r.json();
  if (!r.ok) throw Error(j.error || 'Hiba történt');
  return j;
}
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 4000); }
const hue = i => ['#07f468', '#7df3ff', '#ffb454', '#ff7ac6', '#b08cff', '#ffe45c', '#ff6b5e', '#5b8cff'][i] || `hsl(${i * 137.5 % 360} 85% 68%)`; // az első kettő a style.css-ben is ez
async function load() {
  D = await api('GET', '/api/data'); C = {};
  D.players ??= D.names.map((name, id) => ({ id, name })); // frissítés után, amíg a régi szerver fut
  D.all = D.matches; D.all.forEach(m => { m.away_user ??= 1 - m.home_user; });
  D.players.forEach((_, i) => { if (i > 1) document.documentElement.style.setProperty('--u' + i, hue(i)); });
  applyView();
  const names = new Set, teams = new Set;
  for (const m of D.all) for (const s of SIDES) { teams.add(m[s].team); m[s].players.forEach(p => names.add(p.name)); }
  indexArt();
  if (SITE) return;
  const fill = (id, v) => $(id).innerHTML = [...v].sort((a, b) => a.localeCompare(b, 'hu')).map(x => `<option value="${esc(x)}">`).join('');
  fill('#dl-names', names); fill('#dl-teams', teams); fill('#dl-tstats', [...D.teamStats, ...D.extraStats]); fill('#dl-pstats', D.playerStats);
}

/* ---------- kinek a meccsei ---------- */
// Az oldalak két emberrel számolnak: 0 = bal, 1 = jobb. Itt dől el, ki ez a kettő. a: null = mindenki, b: null = a többiek együtt.
// Ha mindenki látszik, a sorszám a D.players sorrendje. A D.all mindig az összes meccs, az eredeti azonosítókkal.
let view = { a: 0, b: 1 };
try { view = JSON.parse(localStorage.getItem('fc-view')) || view; } catch { /* privát ablakban nincs tároló */ }
const many = () => D.players.length > 2;
const nameOf = id => D.players.find(p => p.id === id)?.name ?? '?';
function applyView() {
  const ids = D.players.map(p => p.id), ok = x => ids.includes(x);
  if (!many()) view = { a: ids[0], b: ids[1] };
  if (view.a != null && !ok(view.a)) view = { a: ids[0], b: ids[1] };
  if (!ok(view.b) || view.b === view.a) view.b = null;
  const { a, b } = view, inIt = m => [m.home_user, m.away_user];
  D.everyone = a == null;
  D.names = D.everyone ? D.players.map(p => p.name) : [nameOf(a), b == null ? 'Többiek' : nameOf(b)];
  const seat = id => D.everyone ? ids.indexOf(id) : id === a ? 0 : 1;
  D.matches = D.all.filter(m => D.everyone || inIt(m).includes(a) && (b == null || inIt(m).includes(b)))
    .map(m => ({ ...m, home_user: seat(m.home_user), away_user: seat(m.away_user), who: { home: nameOf(m.home_user), away: nameOf(m.away_user) } }));
}
function setView(a, b) {
  view = { a, b }; filter.team = ''; pf.user = ''; applyView();
  try { localStorage.setItem('fc-view', JSON.stringify(view)); } catch { /* akkor csak eddig a betöltésig él */ }
}
function viewBar(page) {
  const add = '<a class="btn" href="#beallitasok">Játékos hozzáadása</a>';
  if (!many()) return page === 'attekintes' ? `<div class="row viewbar"><span class="muted">${D.names.map(esc).join(' és ')} meccsei</span>${add}</div>` : '';
  const list = D.players.map(p => [p.id, p.name]);
  return `<div class="row viewbar"><span class="muted">Kinek a meccsei?</span><select data-view="a" aria-label="Játékos">${opts([['', 'Mindenki'], ...list], view.a ?? '')}</select>${D.everyone ? '' : `<span class="muted">ellenfele</span><select data-view="b" aria-label="Ellenfél">${opts([['', 'Bárki'], ...list.filter(p => p[0] !== view.a)], view.b ?? '')}</select>`}${page === 'attekintes' ? add : ''}</div>`;
}
const pairOnly = title => `<h1>${title}</h1><section class="card"><p class="muted" style="margin:0">Ez az oldal egy játékosról vagy két ember párharcáról szól. Fent válaszd ki, kié legyen.</p></section>`;

/* ---------- képek a képernyőképekből ---------- */
// Kivágási helyek 1920x1080-as képen. Az Events fül négy sorhelye (h1-h4, a1-a4) fix, ha épp nem görög.
const CUT = { face: [162, 188, 96, 126], homecrest: [778, 32, 92, 92], awaycrest: [1050, 32, 92, 92], thumb: [0, 0, 1920, 1080] };
[0, 1, 2, 3].forEach(i => { CUT['h' + (i + 1)] = [778, 350 + i * 150, 68, 75]; CUT['a' + (i + 1)] = [1073, 350 + i * 150, 68, 75]; });
const HEAT = [740, 297, 458, 612], SHOTS = { home: [131, 530, 436, 293], away: [1351, 530, 436, 293] };
let faces = new Map, crests = new Map;
const badArt = new Set; // fejlécnek jelölt képek, amelyeken nincs is fejléc
const fkey = (name, team) => key(name) + '|' + key(team);
let archiveArt;
function indexArt() { // a legfrissebb meccs képe számít; a kártya szebb, mint az Events fül kis képe
  [faces, crests] = artOf(D.all); archiveArt = artOf(D.all.filter(archived)); // a régi cikkek képei a régi arcképekkel készülnek
}
function artOf(ms) {
  const faces = new Map, crests = new Map;
  for (const m of ms) for (const s of SIDES) {
    if (m.art?.header) { const k = key(m[s].team); crests.set(k, [`${m.art.header}-${s}crest`, ...crests.get(k) || []]); }
    for (const p of m[s].players) {
      const k = fkey(p.name, m[s].team), old = faces.get(k) || {};
      faces.set(k, { src: p.face && (p.card || !old.card) ? p.face : old.src, card: p.card || old.card, ovr: p.ovr ?? old.ovr, full: p.full || old.full });
    }
  }
  return [faces, crests];
}
const faceOf = (name, team, from = faces) => from.get(fkey(name || '', team || '')) || {};
const initials = n => (n || '?').split(/[\s.]+/).filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const face = (name, team, cls = '') => { const f = faceOf(name, team); return `<span class="face ${cls}" title="${esc(f.full || name)}"><b>${esc(initials(name))}</b>${f.src ? `<img class="art" src="${artUrl(f.src)}" alt="">` : ''}</span>`; };
const crestSrc = (team, from = crests) => (from.get(key(team)) || []).find(c => !badArt.has('/art/' + c)); // a legfrissebb jó kép
const crest = (team, cls = '') => { const c = crestSrc(team); return `<span class="crest ${cls}">${c ? `<img class="art" data-crest="${esc(team)}" src="${artUrl(c)}" alt="">` : ''}</span>`; };
// Kivágás CSS-sel, külön fájl nélkül (nagyobb ábrákhoz)
const cut = (img, [x, y, w, h], label) => `<div class="cut" role="img" aria-label="${esc(label)}" style="aspect-ratio:${w}/${h};background-image:url(/images/${img});background-size:${192000 / w}% ${108000 / h}%;background-position:${100 * x / (1920 - w)}% ${100 * y / (1080 - h)}%"></div>`;
const grade = r => r == null ? 'none' : r > 8 ? 'top' : r > 7 ? 'good' : r > 6 ? 'mid' : r > 5 ? 'low' : 'bad';
const ring = (r, cls = '') => `<span class="ring ${grade(r)} ${cls}" style="--p:${(r ?? 0) * 10}%"><b>${r == null ? '–' : r.toLocaleString('hu-HU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b></span>`;

// Ami még nincs kivágva, azt a böngésző vágja ki egyszer, és elteszi a szerveren.
let artQueue = Promise.resolve(), source = {};
const loadImg = src => new Promise((ok, no) => { const i = new Image; i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function makeArt(path) {
  const [, name, kind] = path.match(/^\/art\/(.+)-(\w+)$/);
  if (source.name !== name) source = { name, img: await loadImg('/images/' + name) };
  const i = source.img, [x, y, w, h] = CUT[kind], k = i.naturalWidth / 1920;
  if (kind !== 'thumb' && Math.abs(i.naturalWidth / i.naturalHeight - 16 / 9) > .02) throw Error('más képarány');
  const c = document.createElement('canvas'), z = kind === 'thumb' ? .2 : Math.min(1, k);
  c.width = Math.round(w * z); c.height = Math.round(h * z);
  const g = c.getContext('2d');
  if (/^[ha]\d$/.test(kind)) { // csak akkor jó, ha a perc köre pontosan a sorhelyen van, vagyis a lista nem görgött épp
    c.width = 100; c.height = 9; g.drawImage(i, 910 * k, (y + 36) * k, 100 * k, 9 * k, 0, 0, 100, 9);
    const d = g.getImageData(0, 0, 100, 9).data, lum = (a, b) => { let m = 0; for (let q = a; q < b; q++) m = Math.max(m, d[(4 * 100 + q) * 4 + 1]); return m; };
    if (lum(13, 20) < lum(2, 8) + 25 || lum(80, 87) < lum(92, 98) + 25) throw Error('elcsúszott sor');
    c.width = Math.round(w * z); c.height = Math.round(h * z);
  }
  if (kind.endsWith('crest')) { // a Match Facts fejléce alatt végig vékony világos vonal fut; ha nincs meg, ez nem fejléc
    c.width = 120; c.height = 7; g.drawImage(i, (x + w / 2 - 60) * k, 124 * k, 120 * k, 7 * k, 0, 0, 120, 7);
    const d = g.getImageData(0, 0, 120, 7).data, lum = (q, r) => { const j = (r * 120 + q) * 4; return d[j] + d[j + 1] + d[j + 2]; };
    let n = 0; for (let q = 0; q < 120; q++) if (lum(q, 3) > Math.max(lum(q, 0), lum(q, 6)) + 9) n++;
    if (n < 90) { badArt.add(path); throw Error('nincs fejléc'); }
    c.width = Math.round(w * z); c.height = Math.round(h * z);
  }
  if (kind === 'thumb') g.drawImage(i, 0, 0, c.width, c.height); else g.drawImage(i, x * k, y * k, w * k, h * k, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', .9);
  await api('PUT', path, { image: url.split(',')[1] }).catch(() => 0); // ha nem sikerül eltenni, most akkor is látszik
  return url;
}
const made = new Map;
document.addEventListener('error', e => {
  const t = e.target; if (!t.matches?.('img.art') || t.dataset.tried) return;
  if (SITE) return t.remove();
  const path = new URL(t.src).pathname; t.dataset.tried = 1; t.style.visibility = 'hidden';
  if (!made.has(path)) { const job = artQueue.then(() => makeArt(path)); made.set(path, job); artQueue = job.catch(() => 0); }
  made.get(path).then(url => { t.src = url; t.style.visibility = ''; }, () => {
    const next = t.dataset.crest && crestSrc(t.dataset.crest);
    if (!next || path === '/art/' + next) return t.remove();
    delete t.dataset.tried; t.style.visibility = ''; t.src = '/art/' + next; // ugyanez a címer egy korábbi meccsről
  });
}, true);

/* ---------- számítások ---------- */
const sideOf = (m, u) => m.home_user === u ? 'home' : 'away';
const userOf = (m, s) => m[s + '_user'];
const winSide = m => userOf(m, 'home') === winner(m) ? 'home' : 'away'; // csak ha van győztes
function winner(m) { // a győztes sorszáma, null = döntetlen
  const h = m.home, a = m.away, d = h.goals - a.goals || (h.pens ?? 0) - (a.pens ?? 0);
  return d ? userOf(m, d > 0 ? 'home' : 'away') : null;
}
const minute = e => { const [b, x] = (e.minute || '').split('+'); return b ? +b + (+x || 0) / 100 : null; };
const sorted = ev => [...ev].sort((a, b) => (minute(a) ?? 999) - (minute(b) ?? 999));
const stat = (m, s, label) => m.stats.find(x => x.label === label)?.[s] ?? null;
const cardCount = (m, s, type) => Math.max(m.events.filter(e => e.type === type && e.side === s).length, stat(m, s, type === 'red' ? 'Piros lapok' : 'Sárga lapok') ?? 0);
const extraTime = m => m.clock >= 105 || m.events.some(e => parseInt(e.minute) > 90);
const scoreText = m => `${m.home.goals}–${m.away.goals}` + (m.home.pens != null ? ` (${m.home.pens}–${m.away.pens} tiz.)` : '');

const LINES = { gk: 'Kapus', def: 'Védő', mid: 'Középpályás', att: 'Támadó' };
const lineOf = pos => /^GK$/.test(pos) ? 'gk' : /^([LR]?CB|[LR]W?B|SW)$/.test(pos) ? 'def' : /^[LRC]*[DA]?M$/.test(pos) ? 'mid' : /^([LR]?[SCLR]?[FWST]|ST)$/.test(pos) ? 'att' : null;
function mainLine(games) { // ahol a legtöbbször játszott; egyenlőnél a legutóbbi számít
  const c = {}; let best = null;
  for (const g of [...games].reverse()) { const l = lineOf(g.pos || ''); if (l) c[l] = (c[l] || 0) + 1; }
  for (const l in c) if (!best || c[l] > c[best]) best = l;
  return best;
}
function playerRows(ms) {
  const map = new Map;
  for (const m of ms) for (const s of SIDES) {
    const inMatch = new Map;
    const get = name => {
      const k = key(name);
      if (!inMatch.has(k)) inMatch.set(k, { name, m, s, rating: null, goals: 0, assists: 0, yellow: 0, red: 0 });
      return inMatch.get(k);
    };
    m[s].players.forEach(p => { const r = get(p.name); r.rating = p.rating; r.pos = p.pos; r.ovr = p.ovr; r.potm = p.potm; r.card = p.card; r.heat = p.heat; r.stats = p.stats; });
    for (const e of m.events) {
      if (e.type === 'goal') {
        if (e.side !== s) continue;
        if (e.player && !e.own_goal) get(e.player).goals++;
        if (e.assist) get(e.assist).assists++;
      } else if (e.side !== s) continue;
      else if (e.type === 'sub') { if (e.player) get(e.player).on = minute(e); }
      else if (e.type === 'injury') { if (e.player) get(e.player); }
      else if (e.player) get(e.player)[e.type]++;
    }
    // Az értékelési lista gól- és gólpasszszáma teljesebb, mint az események: ahol megvan, az számít.
    m[s].players.forEach(p => { const r = get(p.name); r.goals = p.goals ?? r.goals; r.assists = p.assists ?? r.assists; });
    const u = userOf(m, s);
    for (const [k, r] of inMatch) {
      const id = u + '|' + k + '|' + key(m[s].team);
      if (!map.has(id)) map.set(id, { id, name: r.name, team: m[s].team, user: u, games: [], goals: 0, assists: 0, yellow: 0, red: 0, potm: 0 });
      const p = map.get(id); p.games.push(r);
      for (const f of ['goals', 'assists', 'yellow', 'red']) p[f] += r[f];
      if (r.potm) p.potm++;
    }
  }
  for (const p of map.values()) {
    const rs = p.games.map(g => g.rating).filter(r => r != null);
    p.line = mainLine(p.games); p.n = p.games.length; p.rated = rs.length; p.avg = avg(rs); p.best = rs.length ? Math.max(...rs) : null; p.ovr = faceOf(p.name, p.team).ovr ?? null;
  }
  return [...map.values()];
}

function facts(ms) {
  const out = [], N = D.names, add = (t, d, pic = '') => out.push([t, d, pic]);
  const pic = p => face(p.name, p.team), gp = g => face(g.name, g.m[g.s].team), ps1 = (g, l) => g.stats?.find(x => x.label === l)?.value ?? null;
  const title = m => `${m.home.team} ${scoreText(m)} ${m.away.team}, ${date(m.played_at)}`;
  const top = (a, f) => a.reduce((b, x) => f(x) > (b ? f(b) : -Infinity) ? x : b, null);
  const ps = playerRows(ms);
  // emberenként összegezve, akárhányan vagytok; csak azok, akik játszottak ezeken a meccseken
  const U = D.names.map((_, u) => u).filter(u => ms.some(m => SIDES.some(s => userOf(m, s) === u))), per = (f, list = ms) => D.names.map((_, u) => list.reduce((n, m) => n + SIDES.reduce((k, s) => k + (userOf(m, s) === u ? f(m, s) : 0), 0), 0));
  const each = (v, say = x => x) => U.map(u => `${N[u]} ${say(v[u])}`).join(', '), some = v => v.some(Boolean);
  const sc = top(ps, p => p.goals); if (sc?.goals) add(`${sc.name} a gólkirály: ${sc.goals} gól`, `${N[sc.user]}, ${sc.team}, ${sc.n} meccs`, pic(sc));
  const need = Math.min(3, ms.length);
  const br = top(ps.filter(p => p.rated >= need), p => p.avg); if (br) add(`${br.name} a legjobb átlagértékelésű: ${fmt(br.avg, 2)}`, `${N[br.user]}, legalább ${need} értékelt meccsből`, pic(br));
  const bg = top(ps.flatMap(p => p.games), g => g.rating ?? -1); if (bg?.rating != null) add(`A legjobb egyéni meccs: ${bg.name}, ${fmt(bg.rating)}`, title(bg.m), gp(bg));
  const hat = ps.map(p => [p, p.games.filter(g => g.goals >= 3).length]).filter(x => x[1]); const ht = top(hat, x => x[1]); if (ht) add(`Mesterhármasok: ${hat.reduce((n, x) => n + x[1], 0)}, a legtöbb ${ht[0].name} neve mellett (${ht[1]})`, `${N[ht[0].user]}, ${ht[0].team}`, pic(ht[0]));
  const xm = ms.filter(m => SIDES.every(s => stat(m, s, 'Várható gól (xG)') != null));
  if (xm.length) { const d = per((m, s) => m[s].goals - stat(m, s, 'Várható gól (xG)'), xm), in_ = U.filter(u => xm.some(m => SIDES.some(s => userOf(m, s) === u))).sort((a, b) => d[b] - d[a]), sg = x => (x > 0 ? '+' : '') + fmt(x); add(`${N[in_[0]]} használja ki jobban a helyzeteit: ${sg(d[in_[0]])} gól a várhatóhoz képest`, `${in_.slice(1).map(u => `${N[u]}: ${sg(d[u])}`).join(', ')} (${xm.length} meccs xG-adata alapján)`); }
  const cd = top(ps, p => p.yellow + 3 * p.red); if (cd && cd.yellow + cd.red) add(`${cd.name} a legdurvább: ${cd.yellow} sárga, ${cd.red} piros`, `${N[cd.user]}, ${cd.team}`, pic(cd));
  const bw = top(ms, m => Math.abs(m.home.goals - m.away.goals)); if (bw && bw.home.goals !== bw.away.goals) add(`Legnagyobb győzelem: ${bw.who[winSide(bw)]}`, title(bw), crest(bw[winSide(bw)].team));
  let best = 0, who = null; const run = D.names.map(() => 0);
  for (const m of ms) { const w = winner(m); for (const s of SIDES) { const u = userOf(m, s); run[u] = u === w ? run[u] + 1 : 0; if (run[u] > best) { best = run[u]; who = u; } } }
  if (best > 1) add(`Leghosszabb győzelmi sorozat: ${best} meccs`, N[who]);
  // Csak ott számolható, ahol minden gólnak megvan a perce.
  const full = ms.filter(m => { const g = m.events.filter(e => e.type === 'goal'); return g.length === m.home.goals + m.away.goals && g.length && g.every(e => minute(e) != null); });
  const back = D.names.map(() => 0);
  for (const m of full) { const w = winner(m); if (w == null) continue; const ws = winSide(m); let d = 0, behind = false; for (const e of sorted(m.events)) if (e.type === 'goal') { d += e.side === ws ? 1 : -1; if (d < 0) behind = true; } if (behind) back[w]++; }
  if (some(back)) add(`Fordítások: ${each(back)}`, `Hátrányból megnyert meccsek (${full.length} meccsnél ismert minden gól perce)`);
  const games = ps.flatMap(p => p.games), when = g => title(g.m);
  const pm = D.names.map((_, u) => ps.filter(p => p.user === u).reduce((n, p) => n + p.potm, 0)); if (some(pm)) add(`Meccs embere díjak: ${each(pm)}`, 'Hányszor volt nálatok a meccs legjobbja');
  const hero = top(games.filter(g => g.ovr && g.rating >= 8), g => 100 - g.ovr); if (hero) add(`Olcsó hős: ${hero.name}, ${hero.ovr}-es összértékkel ${fmt(hero.rating)}-t játszott`, when(hero), gp(hero));
  const flop = top(games.filter(g => g.ovr >= 85 && g.rating != null && g.rating < 6.5), g => g.ovr - 3 * g.rating); if (flop) add(`Sztár, aki eltűnt: ${flop.name} (${flop.ovr}), értékelése ${fmt(flop.rating)}`, when(flop), gp(flop));
  const joker = top(games.filter(g => g.on != null && g.goals), g => g.goals); if (joker) add(`A legjobb csere: ${joker.name}, ${Math.floor(joker.on)}. percben beállt és ${joker.goals} gólt lőtt`, when(joker), gp(joker));
  const most = (label, say) => { const g = top(games.filter(x => ps1(x, label) != null), x => ps1(x, label)); if (g && ps1(g, label) > 0) add(say(g.name, fmt(ps1(g, label))), when(g), gp(g)); };
  most('Megtett táv (km)', (n, v) => `Maratonfutó: ${n}, ${v} km egy meccsen`);
  most('Sprint táv (km)', (n, v) => `Sprintkirály: ${n}, ${v} km teljes gázzal`);
  most('Labdavesztések', (n, v) => `Lyukas zseb: ${n}, ${v} labdavesztés egy meccsen`);
  most('Cselek', (n, v) => `Cselgép: ${n}, ${v} csel egy meccsen`);
  most('Labdaszerzések', (n, v) => `Porszívó: ${n}, ${v} labdaszerzés egy meccsen`);
  const goals = ms.flatMap(m => m.events.filter(e => e.type === 'goal' && minute(e) != null).map(e => ({ e, m, t: minute(e) })));
  const fast = top(goals, g => -g.t); if (fast) add(`Leggyorsabb gól: ${fast.e.player || fast.m[fast.e.side].team}, ${fast.e.minute}. perc`, title(fast.m), fast.e.player ? face(fast.e.player, fast.m[fast.e.side].team) : crest(fast.m[fast.e.side].team));
  const late = D.names.map((_, u) => goals.filter(g => g.t >= 85 && userOf(g.m, g.e.side) === u).length); if (some(late)) add(`Gólok a 85. perc után: ${each(late)}`, 'Hosszabbítással együtt');
  const shots = l => per((m, s) => stat(m, s, l) ?? 0);
  const fin = shots('Csavart lövésből gól'), box = shots('Gólok a 16-oson kívül');
  if (some(fin)) add(`Csavart gólok: ${each(fin)}`, `16-oson kívülről: ${each(box)}`);
  const rob = top(ms.filter(m => winner(m) != null && SIDES.every(s => stat(m, s, 'Várható gól (xG)') != null)), m => { const w = winSide(m); return stat(m, other(w), 'Várható gól (xG)') - stat(m, w, 'Várható gól (xG)'); });
  if (rob) { const w = winSide(rob), a = stat(rob, w, 'Várható gól (xG)'), b = stat(rob, other(w), 'Várható gól (xG)'); if (b > a) add(`Legnagyobb rablás: ${rob.who[w]} nyert ${fmt(a, 2)} xG-vel ${fmt(b, 2)} ellen`, title(rob), crest(rob[w].team)); }
  const et = ms.filter(extraTime).length; if (et) add(`Hosszabbítás: ${et} meccs`, `${ms.length} meccsből`);
  const inj = D.names.map((_, u) => u).map(u => ms.flatMap(m => m.events.filter(e => e.type === 'injury' && userOf(m, e.side) === u).map(e => e.player || `ismeretlen (${m[e.side].team})`)));
  const tallied = a => [...new Set(a)].map(n => [n, a.filter(x => x === n).length]).sort((a, b) => b[1] - a[1]).map(([n, c]) => c > 1 ? `${n} (${c})` : n).join(', ');
  if (inj.some(a => a.length)) add(`Sérülések: ${each(inj, a => a.length)}`, U.filter(u => inj[u].length).map(u => `${N[u]}: ${tallied(inj[u])}`).join('\n'));
  return out;
}

const factList = list => `<ul class="facts">${list.map(([a, b, c]) => `<li>${c || '<span class="face none"></span>'}<div>${esc(a)}<small>${esc(b)}</small></div></li>`).join('') || '<li class="muted">Rögzíts gólokat és értékeléseket, és itt megjelennek.</li>'}</ul>`;
function personFacts(u, ms) { // egy ember érdekességei a „Mindenki” nézetben
  const out = [], add = (t, d, pic = '') => out.push([t, d, pic]), side = m => userOf(m, 'home') === u ? 'home' : 'away';
  const mine = ms.filter(m => SIDES.some(s => userOf(m, s) === u)), title = m => `${m.home.team} ${scoreText(m)} ${m.away.team}, ${m.who[other(side(m))]} ellen`;
  const top = (a, f) => a.reduce((b, x) => f(x) > (b ? f(b) : 0) ? x : b, null), group = f => { const g = new Map; for (const m of mine) { const [k, name] = f(m), r = g.get(k) || { name, n: 0, w: 0, l: 0 }; r.n++; const w = winner(m); if (w === u) r.w++; else if (w != null) r.l++; g.set(k, r); } return [...g.values()]; };
  const ps = playerRows(mine).filter(p => p.user === u), sc = top(ps, p => p.goals), need = Math.min(2, mine.length), av = top(ps.filter(p => p.rated >= need), p => p.avg), cd = top(ps, p => p.yellow + 3 * p.red);
  if (sc) add(`Gólkirálya: ${sc.name}, ${sc.goals} gól`, `${sc.team}, ${sc.n} meccs`, face(sc.name, sc.team));
  if (av) add(`Legjobb átlaga: ${av.name}, ${fmt(av.avg, 2)}`, `${av.team}, ${av.rated} értékelt meccs`, face(av.name, av.team));
  const tm = top(group(m => [key(m[side(m)].team), m[side(m)].team]), r => r.n + r.w / 100); if (tm) add(`Kedvenc csapata: ${tm.name}`, `${tm.n} meccs, ${tm.w} győzelem`, crest(tm.name));
  const gd = m => m[side(m)].goals - m[other(side(m))].goals, win = top(mine, gd), loss = top(mine, m => -gd(m));
  if (win) add('Legnagyobb győzelme', title(win), crest(win[side(win)].team)); if (loss) add('Legnagyobb égése', title(loss), crest(loss[other(side(loss))].team));
  let run = 0, best = 0; for (const m of mine) best = Math.max(best, run = winner(m) === u ? run + 1 : 0); if (best > 1) add(`Leghosszabb győzelmi sorozata: ${best} meccs`, `${mine.length} meccsből ${mine.filter(m => winner(m) === u).length} győzelem`);
  const foes = group(m => [m.who[other(side(m))], m.who[other(side(m))]]), bad = top(foes.filter(r => r.l > r.w), r => r.l), good = top(foes.filter(r => r.w > r.l), r => r.w);
  if (bad) add(`Mumusa: ${bad.name}`, `${bad.n} meccsből ${bad.l} vereség ellene`); if (good) add(`Kedvenc ellenfele: ${good.name}`, `${good.n} meccsből ${good.w} győzelem ellene`);
  if (cd) add(`A legdurvább embere: ${cd.name}`, `${cd.yellow} sárga, ${cd.red} piros, ${cd.team}`, face(cd.name, cd.team));
  return mine.length ? factList(out) : '<p class="muted" style="margin:0">Még nincs meccse ebben a szűrésben.</p>';
}

/* ---------- grafikonok ---------- */
const legend = () => `<div class="legend">${[0, 1].map(u => `<span><i class="dot" style="background:var(--u${u})"></i>${esc(D.names[u])}</span>`).join('')}</div>`;
const niceStep = max => max <= 4 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 50) * 10;
// Oszlop lekerekített adatvéggel, az alapvonalnál szögletesen
function col(x, w, y0, y1, fill) {
  const up = y1 < y0, h = Math.abs(y1 - y0); if (!h) return '';
  const r = Math.min(4, w / 2, h), k = up ? r : -r;
  return `<path fill="${fill}" d="M${x} ${y0}V${y1 + k}Q${x} ${y1} ${x + r} ${y1}H${x + w - r}Q${x + w} ${y1} ${x + w} ${y1 + k}V${y0}Z"/>`;
}
function diffChart(ms) {
  const W = 520, H = 230, L = 34, T = 14, B = 14, d = ms.map(m => m[sideOf(m, 0)].goals - m[sideOf(m, 1)].goals);
  const max = Math.max(1, ...d.map(Math.abs)), st = niceStep(max), top = Math.ceil(max / st) * st;
  const y = v => T + (top - v) / (2 * top) * (H - T - B), band = (W - L) / ms.length, w = Math.min(24, Math.max(1.5, band - 2));
  let s = '';
  for (let v = -top; v <= top; v += st) s += `<line class="g" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${Math.abs(v)}</text>`;
  ms.forEach((m, i) => {
    const x = L + i * band;
    s += d[i] ? col(x + (band - w) / 2, w, y(0), y(d[i]), `var(--u${d[i] > 0 ? 0 : 1})`) : `<circle cx="${x + band / 2}" cy="${y(0)}" r="4" fill="var(--draw)"/>`;
    s += `<rect class="hit" x="${x}" y="${T}" width="${band}" height="${H - T - B}" data-tip="${esc(`${m.home.team} ${scoreText(m)} ${m.away.team}\nHazai: ${m.who.home}\n${date(m.played_at)}`)}"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gólkülönbség meccsenként">${s}</svg>`;
}
function minuteChart(ms) {
  const labs = ['1–15', '16–30', '31–45', '46–60', '61–75', '76–90', '91+'], c = labs.map(() => [0, 0]); let miss = 0;
  for (const m of ms) for (const e of m.events) if (e.type === 'goal') { const t = minute(e); if (t == null) { miss++; continue; } c[Math.min(6, Math.max(0, Math.ceil(Math.floor(t) / 15) - 1))][userOf(m, e.side)]++; }
  const max = Math.max(...c.flat()); if (!max) return '<p class="muted">Még nincs gól rögzített perccel.</p>';
  const W = 520, H = 230, L = 34, T = 14, B = 26, st = niceStep(max), top = Math.ceil(max / st) * st, y = v => T + (top - v) / top * (H - T - B), band = (W - L) / 7, w = 22;
  let s = '';
  for (let v = 0; v <= top; v += st) s += `<line class="g" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  labs.forEach((l, i) => {
    const x = L + i * band, cx = x + band / 2;
    s += col(cx - w - 1, w, y(0), y(c[i][0]), 'var(--u0)') + col(cx + 1, w, y(0), y(c[i][1]), 'var(--u1)') + `<text x="${cx}" y="${H - 8}" text-anchor="middle">${l}</text>`;
    s += `<rect class="hit" x="${x}" y="${T}" width="${band}" height="${H - T - B}" data-tip="${esc(`${l}. perc\n${D.names[0]}: ${c[i][0]} gól\n${D.names[1]}: ${c[i][1]} gól`)}"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gólok a meccs szakaszai szerint">${s}</svg>${miss ? `<p class="muted small">${miss} gólnál nincs perc, ezek kimaradtak.</p>` : ''}`;
}

/* ---------- erőviszonyok ---------- */
const EVEN = 20; // becslés: egy pont OVR-különbség ennyi Élő-pontot ér
const signed = (n, d = 0) => (n > 0 ? '+' : '') + fmt(n, d);
const chance = d => 1 / (1 + 10 ** (-d / 400));
function teamOvrs(ms = D.all) { // csapat -> az ismert játékosok OVR-átlaga, ha legalább négyen megvannak
  const by = new Map, out = new Map;
  for (const m of ms) for (const s of SIDES) for (const p of m[s].players) if (p.ovr) { const k = key(m[s].team); if (!by.has(k)) by.set(k, { name: m[s].team, v: new Map }); by.get(k).v.set(key(p.name), p.ovr); }
  for (const [k, t] of by) if (t.v.size >= 4) out.set(k, { key: k, name: t.name, ovr: avg([...t.v.values()]) });
  return out;
}
function eloAll(ms = D.all) { // mindenkinek egy pontszáma van, az összes meccséből, bárki ellen játszotta
  const ov = teamOvrs(), e = new Map(D.players.map(p => [p.id, 1000])), log = [];
  for (const m of ms) {
    const [a, b] = [m.home_user, m.away_user], [oa, ob] = SIDES.map(s => ov.get(key(m[s].team))?.ovr), gap = oa && ob ? oa - ob : null, w = winner(m);
    const lead = e.get(a) - e.get(b) + EVEN * (gap ?? 0), p = chance(lead), diff = Math.abs(m.home.goals - m.away.goals), mult = Math.min(2, 1 + .25 * Math.max(0, diff - 1)), was = [e.get(a), e.get(b)];
    const step = 40 * mult * ((w == null ? .5 : w === a ? 1 : 0) - p);
    e.set(a, e.get(a) + step); e.set(b, e.get(b) - step); log.push({ m, gap, step, e: new Map(e), was, p, mult, diff, lead, ov: [oa, ob] });
  }
  return { now: e, log };
}
/* egy meccs pontcseréje: aki nyert rajta, és hogy miért épp annyit */
const eloOf = id => once('elo', () => new Map(eloAll().log.map(x => [x.m.id, x]))).get(id);
function eloCell(id) {
  const x = eloOf(id), up = x.step >= 0 ? x.m.home_user : x.m.away_user, i = D.players.findIndex(p => p.id === up), n = Math.round(Math.abs(x.step));
  return `<button type="button" class="elo" data-elo="${id}" aria-label="${n} Élő-pont, ${esc(nameOf(up))} kapta. Miért ennyi?">${n ? `<i class="dot" style="background:var(--u${D.everyone || many() ? i : view.a === up ? 0 : 1})"></i>+${n}` : '0'}</button>`;
}
function eloWhy(id) {
  const x = eloOf(id), { m } = x, u = x.step >= 0 ? 0 : 1, U = [m.home_user, m.away_user], N = U.map(i => esc(nameOf(i))), n = Math.round(Math.abs(x.step)), w = winner(m), pw = u ? 1 - x.p : x.p, after = [x.was[0] + x.step, x.was[1] - x.step];
  const base = Math.abs((w == null ? .5 : 1) - pw), row = (t, v, s = '') => `<li><div><b>${t}</b><small>${s}</small></div><span class="score">${v}</span></li>`, P = v => fmt(100 * v, 0) + '%', g = x.gap == null ? null : u ? -x.gap : x.gap;
  const d = document.createElement('dialog'); d.className = 'party elowhy'; d.setAttribute('aria-label', 'Miért ennyi pont?');
  d.innerHTML = `<h2>${N[u]} +${n} pont</h2><p class="muted" style="text-align:center">${esc(m.home.team)} ${esc(scoreText(m))} ${esc(m.away.team)}<br>${N[1 - u]} ugyanennyit veszített.</p><ul>
  ${row('Pontszám a meccs előtt', `${fmt(x.was[u], 0)} – ${fmt(x.was[1 - u], 0)}`, `${N[u]} és ${N[1 - u]}`)}
  ${g == null ? row('Csapatok ereje', '–', 'Valamelyik csapaté nem ismert, ezért nem számított.') : row('Csapatok ereje', `${fmt(x.ov[u])} – ${fmt(x.ov[1 - u])}`, Math.round(Math.abs(g) * EVEN) ? `Annyit ért, mintha ${N[g > 0 ? u : 1 - u]} ${fmt(Math.abs(g) * EVEN, 0)} ponttal feljebb állna.` : 'Egyforma erejű csapatok.')}
  ${row(`${N[u]} esélye a meccs előtt`, P(pw), pw < .4 ? 'Nem ő volt az esélyes, ezért többet kapott.' : pw > .6 ? 'Ő volt az esélyes, ezért kevesebbet kapott.' : 'Nagyjából egyforma esélyek.')}
  ${row(w == null ? 'Döntetlen' : 'Győzelem', fmt(40 * base), `40 pont × ${P(base)}. ${w == null ? 'A döntetlen fél győzelem: az esélytelenebb nyer vele pontot.' : 'Minél kisebb volt az esélye, annál több jár.'}`)}
  ${w == null ? '' : row(`Gólkülönbség: ${x.diff}`, `×${fmt(x.mult, 2)}`, x.diff > 1 ? 'Az első utáni minden gól 25%-ot ad hozzá, legfeljebb a dupláját.' : 'Egygólos győzelemért nem jár ráadás.')}
  ${row('Új pontszám', `${fmt(after[u], 0)} – ${fmt(after[1 - u], 0)}`, `${N[u]} és ${N[1 - u]}`)}</ul><form method="dialog"><button class="primary">Rendben</button></form>`;
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', e => e.target === d && d.close()); document.body.append(d); d.showModal();
}
const price = p => Math.min(15, Math.max(1.05, Math.round(100 / p) / 100));
/* a győztesen kívüli tippek oddsai: milyen gyakori volt eddig, főleg ennek a két embernek a meccsein. A kulcsokat a szerver ismeri. */
const YES = {
  red: m => cardCount(m, 'home', 'red') + cardCount(m, 'away', 'red') > 0, early: m => m.events.some(e => e.type === 'goal' && e.minute && parseInt(e.minute) <= 10), late: m => m.events.some(e => e.type === 'goal' && parseInt(e.minute) >= 85),
  hattrick: m => playerRows([m]).some(p => p.goals >= 3), penalty: m => m.events.some(e => e.type === 'goal' && e.penalty), injury: m => m.events.some(e => e.type === 'injury'), zero: m => !m.home.goals || !m.away.goals, rout: m => Math.abs(m.home.goals - m.away.goals) >= 4, extra: m => extraTime(m) || m.home.pens != null };
function sideOdds(a, b, ms = D.all) {
  const near = ms.filter(m => [a, b].some(u => u === m.home_user || u === m.away_user)), out = {};
  const spread = (name, f, ranges, base) => { // a korábbi meccsek eloszlása a két ember átlagára igazítva, meccsek nélkül egy sima becslés
    const all = ms.map(f), mean = (all.reduce((x, y) => x + y, 0) + 8 * base) / (all.length + 8), mu = (near.reduce((n, m) => n + f(m), 0) + 10 * mean) / (near.length + 10), fact = [1]; for (let k = 1; k < 40; k++) fact[k] = fact[k - 1] * k;
    for (const [lo, hi] of ranges) { let p = 0; for (let k = lo; k <= Math.min(hi, 39); k++) p += Math.exp(-mu) * mu ** k / fact[k]; const n = all.filter(x => { const v = Math.round(x * mu / mean); return v >= lo && v <= hi; }).length; out[`${name}:${lo}-${hi < 99 ? hi : ''}`] = price((n + 12 * p) / (all.length + 12)); }
  };
  spread('goals', m => m.home.goals + m.away.goals, [[0, 4], [5, 6], [7, 8], [9, 99]], 6); spread('yellow', m => cardCount(m, 'home', 'yellow') + cardCount(m, 'away', 'yellow'), [[0, 1], [2, 3], [4, 99]], 2.5);
  for (const [k, f] of Object.entries(YES)) { const all = (ms.filter(f).length + 1) / (ms.length + 4); out[k] = price((near.filter(f).length + 10 * all) / (near.length + 10)); }
  return out;
}
/* mennyivel gyakoribb két esemény együtt, mint ha függetlenek lennének: ezzel lesz igazságos a kötések oddsa */
function pairLifts(ms = D.all) {
  const span = (n, f, l) => l.map(([lo, hi]) => [`${n}:${lo}-${hi < 99 ? hi : ''}`, m => { const v = f(m); return v >= lo && v <= hi; }]), n = ms.length, out = {}; if (!n) return out;
  const all = [...span('goals', m => m.home.goals + m.away.goals, [[0, 4], [5, 6], [7, 8], [9, 99]]), ...span('yellow', m => cardCount(m, 'home', 'yellow') + cardCount(m, 'away', 'yellow'), [[0, 1], [2, 3], [4, 99]]), ...Object.entries(YES)].map(([k, f]) => [k, ms.map(f)]);
  all.forEach(([a, x], i) => all.slice(0, i).forEach(([b, y]) => { if (a.split(':')[0] === b.split(':')[0]) return; const both = x.filter((v, k) => v && y[k]).length, want = x.filter(Boolean).length * y.filter(Boolean).length / n, l = Math.round(100 * (both + 4) / (want + 4)) / 100; if (Math.abs(l - 1) > .04) out[`${b}|${a}`] = Math.min(3, Math.max(.5, l)); }));
  return out;
}
/* esélyek bármely két emberre és csapatra, a tippek oddsaihoz: minden tényező Élő-pontban */
const LINE = 8; // becslés: egy sorozat minden győztes vagy vesztes meccse ennyit ér, legfeljebb öt meccsig
function outlook(a, b, ta, tb, ms = D.all) {
  const ov = teamOvrs(), { now, log } = eloAll(ms), ka = key(ta), kb = key(tb), N = [nameOf(a), nameOf(b)], parts = [];
  const add = (v, t) => { if (Math.abs(v) >= 1) parts.push({ v, t }); return v; };
  const rest = u => log.filter(x => x.m.home_user === u || x.m.away_user === u).map(x => { const h = x.m.home_user === u, r = x.m.home.goals - x.m.away.goals - x.lead / GOAL; return { m: x.m, r: h ? r : -r, team: key(x.m[h ? 'home' : 'away'].team), foe: h ? x.m.away_user : x.m.home_user, w: winner(x.m) }; });
  const L = [rest(a), rest(b)], pull = (l, k) => GOAL * l.reduce((n, x) => n + x.r, 0) / (l.length + k);
  let d = add((now.get(a) ?? 1000) - (now.get(b) ?? 1000), `Élő-pontszám: ${N[0]} ${fmt(now.get(a), 0)}, ${N[1]} ${fmt(now.get(b), 0)}`);
  const oa = ov.get(ka)?.ovr, ob = ov.get(kb)?.ovr; if (oa && ob) d += add(EVEN * (oa - ob), `Csapaterő: ${ta} ${fmt(oa)}, ${tb} ${fmt(ob)}`);
  [a, b].forEach((u, i) => {
    const s = i ? -1 : 1, t = i ? tb : ta, own = L[i].filter(x => x.team === key(t)), last = L[i].at(-1)?.w;
    if (own.length) d += add(s * pull(own, 14), `${N[i]} ${own.length} meccset játszott ezzel a csapattal (${t}), ${own.filter(x => x.w === u).length} győzelem`);
    if (last != null) { let n = 0; const won = last === u; for (const x of [...L[i]].reverse()) { if (x.w == null || (x.w === u) !== won) break; n++; } if (n > 1) d += add(s * (won ? 1 : -1) * LINE * Math.min(n, 5), `${N[i]} sorozatban ${n} meccset ${won ? 'nyert' : 'vesztett'}`); }
  });
  const h = L[0].filter(x => x.foe === b); if (h.length) d += add(pull(h, 40), `Egymás ellen: ${N[0]} ${h.filter(x => x.w === a).length}, ${N[1]} ${h.filter(x => x.w === b).length} győzelem, a várthoz képest`);
  const e = chance(.75 * d), dr = (ms.filter(m => winner(m) == null).length + 2) / (ms.length + 20), px = Math.min(.4, dr * 4 * e * (1 - e) * 1.15), p = [Math.max(.02, e - px / 2), px, Math.max(.02, 1 - e - px / 2)], z = p[0] + p[1] + p[2];
  const [home, draw, away] = p.map(x => price(x / z));
  return { d, p: p.map(x => x / z), odds: { home, draw, away, ...sideOdds(a, b, ms) }, parts, why: parts.map(x => `${x.t} (${x.v > 0 ? N[0] : N[1]} javára ${fmt(Math.abs(x.v), 0)} pont)`) };
}
function elo() { // ugyanez a kiválasztott kettő szemszögéből: a log csak az ő meccseik, a pontszám a közös
  const all = eloAll(), raw = new Map(all.log.map(x => [x.m.id, x])), foes = new Set, me = view.a;
  const log = D.matches.map(m => {
    const x = raw.get(m.id), k = m.home_user === 0 ? 1 : -1, foe = k > 0 ? x.m.away_user : x.m.home_user; foes.add(foe);
    return { m, gap: x.gap == null ? null : k * x.gap, w: winner(m), lead: all.now.get(me) - all.now.get(foe) };
  });
  return { now: [all.now.get(me), view.b != null ? all.now.get(view.b) : avg([...foes].map(id => all.now.get(id))) ?? 1000], log };
}
function eloChart() { // két embernél ők ketten, egynél csak ő, különben mindenki, aki már játszott
  const all = eloAll(), played = new Set(D.all.flatMap(m => [m.home_user, m.away_user]));
  const who = (D.everyone ? D.players.map((p, u) => ({ id: p.id, u })) : [view.a, view.b].map((id, u) => ({ id, u }))).filter(p => played.has(p.id)), ids = who.map(p => p.id);
  const log = all.log.filter(x => ids.includes(x.m.home_user) || ids.includes(x.m.away_user)); if (!log.length) return '';
  const pts = [new Map(ids.map(id => [id, 1000])), ...log.map(x => x.e)], vals = pts.flatMap(p => ids.map(id => p.get(id)));
  const W = 1080, H = 260, L = 44, R = 90, T = 14, B = 14, step = Math.max(50, Math.ceil((Math.max(...vals) - Math.min(...vals)) / 250) * 50);
  const lo = Math.floor(Math.min(...vals) / step) * step, hi = Math.max(lo + step, Math.ceil(Math.max(...vals) / step) * step);
  const x = i => L + i * (W - L - R) / (pts.length - 1), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  let s = '', low = -Infinity;
  for (let v = lo; v <= hi; v += step) s += `<line class="g" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  for (const { id, u } of [...who].sort((a, b) => all.now.get(b.id) - all.now.get(a.id))) {
    const end = y(all.now.get(id)); low = Math.max(end, low + 15); // a közeli nevek egymás alá csúsznak
    s += `<polyline fill="none" stroke="var(--u${u})" stroke-width="2" stroke-linejoin="round" points="${pts.map((p, i) => x(i) + ',' + y(p.get(id))).join(' ')}"/><circle cx="${x(pts.length - 1)}" cy="${end}" r="4" fill="var(--u${u})"/><text class="lab" x="${W - R + 10}" y="${low + 4}">${esc(nameOf(id).slice(0, 12))}</text>`;
  }
  const band = (W - L - R) / (pts.length - 1);
  log.forEach(({ m, e, step }, i) => { s += `<rect class="hit" x="${x(i + 1) - band / 2}" y="${T}" width="${band}" height="${H - T - B}" data-tip="${esc(`${m.home.team} ${scoreText(m)} ${m.away.team}\n${nameOf(m.home_user)}: ${fmt(e.get(m.home_user), 0)} (${signed(step)})\n${nameOf(m.away_user)}: ${fmt(e.get(m.away_user), 0)} (${signed(-step)})`)}"/>`; });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Élő-pontszám meccsenként">${s}</svg>`;
}
const eloNote = '<p class="muted small">Mindenki 1000 pontról indul, és minden meccse számít, bárki ellen játszotta. A győzelem annál többet ér, minél nagyobb a gólkülönbség, minél jobb az ellenfél és minél erősebb csapatot vertél meg.</p>';
const GOAL = 140; // becslés az eddigi gólkülönbségekből: egy gól ennyi Élő-pontnak felel meg
const pct = d => Math.min(99, Math.max(1, Math.round(100 * chance(d))));
function odds() { // kinek melyik csapat fekszik: a várthoz képesti gólkülönbség, kevés meccsnél erősen a nulla felé húzva
  const ov = teamOvrs(), { now, log } = elo(), gap = now[0] - now[1], by = [new Map, new Map], goals = new Map, all = avg(D.matches.map(m => m.home.goals + m.away.goals)) ?? 0;
  for (const x of log) {
    const g = x.m[sideOf(x.m, 0)].goals - x.m[sideOf(x.m, 1)].goals, r = g - (x.lead + EVEN * (x.gap ?? 0)) / GOAL;
    for (const u of [0, 1]) {
      const t = x.m[sideOf(x.m, u)].team, k = key(t), v = by[u].get(k) || { name: t, n: 0, r: 0, w: 0, gd: 0 };
      v.n++; v.r += u ? -r : r; v.w += x.w === u; v.gd += u ? -g : g; by[u].set(k, v);
      const q = goals.get(k) || [0, 0]; q[0]++; q[1] += x.m.home.goals + x.m.away.goals; goals.set(k, q);
    }
  }
  const fit = (u, k) => { const v = by[u].get(k); return v ? GOAL * v.r / (v.n + 6) : 0; };
  const fun = k => { const q = goals.get(k) || [0, 0]; return (q[1] + 3 * all) / (q[0] + 3) - all; }; // átlag fölötti gól a csapat meccsein
  return { ov, by, fit, fun, diff: (a, b) => gap + (ov.has(a) && ov.has(b) ? EVEN * (ov.get(a).ovr - ov.get(b).ovr) : 0) + fit(0, a) - fit(1, b) };
}
const headStart = d => Math.min(3, Math.round(Math.abs(d) / GOAL));
const levelled = d => d - Math.sign(d) * GOAL * headStart(d); // a gólelőny utáni különbség
const startText = d => { const h = headStart(d), u = d > 0 ? 1 : 0; return h ? `${D.names[u]} ${h} gól előnnyel indul, így az esélye kb. ${pct(u ? -levelled(d) : levelled(d))}%` : 'gólelőny nem kell, így is szorosnak ígérkezik'; };
const duel = { t: ['', ''], mode: 'fair', msg: '' };
function drawTeams() {
  const O = odds(), list = [...O.ov.values()], pairs = [], recent = new Set(D.matches.slice(-2).flatMap(m => SIDES.map(s => key(m[s].team))));
  for (const a of list) for (const b of list) if (a !== b) {
    const d = O.diff(a.key, b.key), rest = (recent.has(a.key) || recent.has(b.key) ? 1 : 0);
    // OVR-pontban mérve: maradék különbség, kevés gólelőny, erős csapatok, gólgazdag meccsek
    pairs.push({ a, b, bad: rest + (duel.mode === 'even' ? Math.abs(a.ovr - b.ovr) : Math.abs(levelled(d)) / EVEN + 1.5 * headStart(d) - .15 * (a.ovr + b.ovr) / 2 - .3 * (O.fun(a.key) + O.fun(b.key))) });
  }
  if (!pairs.length) return toast('Legalább két csapat kell, amelynél megvan négy játékos OVR-je.');
  pairs.sort((p, q) => p.bad - q.bad);
  const top = pairs.slice(0, Math.max(6, Math.ceil(pairs.length * (duel.mode === 'even' ? .08 : .04)))), p = top[Math.floor(Math.random() * top.length)];
  duel.t = [p.a.key, p.b.key]; duel.msg = `Hazai pálya: ${D.names[Math.random() < .5 ? 0 : 1]}`;
}
function bestTeams() {
  const O = odds();
  return `<section class="card"><h2>Kinek melyik csapat fekszik?</h2><div class="grid2">${[0, 1].map(u => `<div><i class="dot" style="background:var(--u${u})"></i>${esc(D.names[u])}<ul class="facts" style="margin-top:12px">${[...O.by[u]].sort((a, b) => O.fit(u, b[0]) - O.fit(u, a[0])).slice(0, 3).map(([, v]) => `<li>${crest(v.name)}<div>${esc(v.name)}<small>${v.n} meccs, ${v.w} győzelem, gólkülönbség ${signed(v.gd)}</small></div></li>`).join('')}</ul></div>`).join('')}</div>
  <p class="muted small" style="margin-bottom:0">Ahhoz képest, amit a pontszámotok és a csapatok ereje alapján várni lehetett. Egy-két meccsből ez még inkább csak szerencse, ezért a sorsolásban is keveset számít.</p></section>`;
}
/* ---------- Párbaj oldal ---------- */
// Saját szűrője van: üres = mindenki. Két embernél párharc és sorsolás, különben ranglista. A színek itt mindig az ember saját színei.
const arena = { ids: [], n: null, pick: null };
const arenaIds = () => arena.ids.length ? arena.ids : D.players.length === 2 ? D.players.map(p => p.id) : [];
const arenaMatches = ids => ids.length ? D.all.filter(m => ids.includes(m.home_user) || ids.includes(m.away_user)) : D.all;
const arenaN = () => arena.n ?? (arenaIds().length ? 15 : 5); // ennyi meccs látszik a grafikonon, 0 = mind
const hueOf = id => hue(D.players.findIndex(p => p.id === id));
const dotOf = id => `<i class="dot" style="background:${hueOf(id)}"></i>`;
function withPair([a, b], f) { // a párharc számításai a kiválasztott kettővel dolgoznak; a többi oldal választása nem változik
  const was = view; view = { a, b }; applyView();
  try { return f(); } finally { view = was; applyView(); }
}
const formOf = (id, n = 5) => D.all.filter(m => m.home_user === id || m.away_user === id).slice(-n).map(m => { const w = winner(m); return `<i class="chip ${w == null ? 'd' : w === id ? 'w' : 'l'}" title="${esc(`${m.home.team} ${scoreText(m)} ${m.away.team}`)}">${w == null ? 'D' : w === id ? 'Gy' : 'V'}</i>`; }).join('');
function arenaBar() {
  if (!many()) return '';
  const chip = (v, t, on) => `<button type="button" class="pill" data-arena="${v}" aria-pressed="${on}">${t}</button>`;
  return `<div class="pills" role="group" aria-label="Kik látszanak?">${chip('', 'Mindenki', !arena.ids.length)}${D.players.map(p => chip(p.id, dotOf(p.id) + esc(p.name), arena.ids.includes(p.id))).join('')}</div>`;
}
function spark(id) {
  const v = [1000, ...eloAll().log.filter(x => x.m.home_user === id || x.m.away_user === id).map(x => x.e.get(id))].slice(-16); if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), at = (n, i) => `${4 + i * 112 / (v.length - 1)},${4 + (hi - n) / (hi - lo || 1) * 32}`;
  return `<svg class="spark" viewBox="0 0 120 40" aria-hidden="true"><polyline fill="none" stroke="${hueOf(id)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${v.map(at).join(' ')}"/></svg>`;
}
function rankCards(ids) {
  const { now } = eloAll(), rows = D.players.map(p => { const ms = arenaMatches([p.id]), w = ms.filter(m => winner(m) === p.id).length, d = ms.filter(m => winner(m) == null).length; return { ...p, n: ms.length, w, d, l: ms.length - w - d, pts: now.get(p.id) }; });
  rows.sort((a, b) => !a.n - !b.n || b.pts - a.pts);
  return `<div class="ranks">${rows.map((r, i) => ({ ...r, rank: i + 1 })).filter(r => !ids.length || ids.includes(r.id)).map(r => `<button type="button" class="card rank" data-arena="${r.id}" style="--c:${hueOf(r.id)}" aria-pressed="${arena.ids.includes(r.id)}"><span class="pos">${r.n ? r.rank + '.' : '–'}</span><span class="nm"><b>${esc(r.name)}</b><small>${r.n ? `${r.w} győzelem, ${r.d} döntetlen, ${r.l} vereség` : 'Még nem játszott'}</small></span><span class="pts">${r.n ? fmt(r.pts, 0) : '–'}</span>${r.n ? `<span class="form">${formOf(r.id)}</span>${spark(r.id)}` : ''}</button>`).join('')}</div>`;
}
const chartCard = () => `<section class="card"><div class="row between"><h2>Élő-pontszám</h2><div class="segbtn" role="group" aria-label="Hány meccs látszik?">${[[5, 'Utolsó 5'], [15, 'Utolsó 15'], [0, 'Mind']].map(([n, t]) => `<button type="button" data-range="${n}" aria-pressed="${arenaN() === n}">${t}</button>`).join('')}</div></div><div id="arenachart"></div><details class="small muted"><summary>Hogyan számoljuk?</summary>${eloNote}</details></section>`;
function arenaLog() {
  const ids = arenaIds(), log = eloAll().log.filter(x => !ids.length || ids.includes(x.m.home_user) || ids.includes(x.m.away_user)), n = arenaN();
  return n ? log.slice(-n) : log;
}
/* a doboz valódi szélességére rajzol, így a betűk iPaden és telefonon is olvashatók; koppintásra a legközelebbi meccs adatai jönnek */
function drawArena() {
  const box = $('#arenachart'); if (!box) return;
  const log = arenaLog(); if (!log.length) { box.innerHTML = '<p class="muted">Még nincs meccs.</p>'; return; }
  const sel = arenaIds(), played = new Set(D.all.flatMap(m => [m.home_user, m.away_user])), ids = (sel.length ? sel : D.players.map(p => p.id)).filter(id => played.has(id));
  let k = log.findIndex(x => x.m.id === arena.pick); if (k < 0) k = log.length - 1;
  const first = new Map(log[0].e); first.set(log[0].m.home_user, log[0].was[0]); first.set(log[0].m.away_user, log[0].was[1]);
  const pts = [first, ...log.map(x => x.e)], vals = pts.flatMap(p => ids.map(id => p.get(id))), min = Math.min(...vals), max = Math.max(...vals);
  const W = Math.max(280, box.clientWidth), H = W < 560 ? 300 : 360, L = 46, R = W < 560 ? 84 : 112, T = 16, B = 16;
  const step = [10, 20, 25, 50, 100, 200, 250, 500].find(v => (max - min) / v <= 5) ?? 1000, lo = Math.floor(min / step) * step, hi = Math.max(lo + step, Math.ceil(max / step) * step);
  const x = i => L + i * (W - L - R) / (pts.length - 1), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  let s = '';
  for (let v = lo; v <= hi; v += step) s += `<line class="g" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 5}" text-anchor="end">${v}</text>`;
  s += `<line class="cur" x1="${x(k + 1)}" x2="${x(k + 1)}" y1="${T}" y2="${H - B}"/>`;
  const end = pts.at(-1), labs = ids.map(id => ({ id, y: y(end.get(id)) })).sort((a, b) => a.y - b.y), gap = 20;
  labs.forEach((l, i) => { if (i) l.y = Math.max(l.y, labs[i - 1].y + gap); });
  for (let i = labs.length - 1, top = H - 8; i >= 0; i--, top -= gap) labs[i].y = Math.min(labs[i].y, top); // a közeli nevek nem takarják egymást, és nem lógnak ki
  const m = log[k].m;
  for (const { id, y: ly } of labs) {
    const c = hueOf(id), mine = id === m.home_user || id === m.away_user;
    s += `<polyline fill="none" stroke="${c}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round" points="${pts.map((p, i) => x(i) + ',' + y(p.get(id))).join(' ')}"/>`;
    if (log.length <= 20) log.forEach((q, i) => { if (q.m.home_user === id || q.m.away_user === id) s += `<circle cx="${x(i + 1)}" cy="${y(q.e.get(id))}" r="4" fill="${c}"/>`; });
    if (mine) s += `<circle cx="${x(k + 1)}" cy="${y(log[k].e.get(id))}" r="8" fill="${c}" stroke="var(--solid)" stroke-width="3"/>`;
    s += `<text class="lab" x="${W - R + 12}" y="${ly + 5}" style="fill:${c}">${esc(nameOf(id).slice(0, W < 560 ? 8 : 12))}</text>`;
  }
  const side = (h, d) => { const id = m[h + '_user']; return `<div class="ps">${crest(m[h].team)}<div><b>${dotOf(id)}${esc(nameOf(id))}</b><small>${esc(m[h].team)}</small></div><span class="score">${fmt(log[k].e.get(id), 0)} <small>(${signed(d)})</small></span></div>`; };
  const nav = (i, t, l) => `<button type="button" data-pickm="${log[i]?.m.id ?? ''}" ${log[i] ? '' : 'disabled'} aria-label="${l}">${t}</button>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Élő-pontszám az utolsó ${log.length} meccsen">${s}</svg>
  <div class="picked" aria-live="polite">${nav(k - 1, '‹', 'Előző meccs')}<div class="pm"><small>${esc(date(m.played_at))}</small>${side('home', log[k].step)}<div class="res">${esc(scoreText(m))}</div>${side('away', -log[k].step)}<div class="row"><button type="button" data-elo="${m.id}">Miért ennyi pont?</button><a class="btn" href="#meccs/${m.id}">Meccs megnyitása</a></div></div>${nav(k + 1, '›', 'Következő meccs')}</div>`;
  const svg = $('svg', box);
  svg.addEventListener('click', e => { const r = svg.getBoundingClientRect(), i = Math.round(((e.clientX - r.left) * W / r.width - L) / (W - L - R) * (pts.length - 1)) - 1; arena.pick = log[Math.min(log.length - 1, Math.max(0, i))].m.id; drawArena(); });
}
function pairView(ids) { // withPair-en belül fut
  const O = odds(), { now, log } = elo(), t = duel.t.map(k => O.ov.get(k)), known = t[0] && t[1], d = O.diff(...duel.t), n = pct(d), N = D.names.map(esc), won = u => log.filter(x => x.w === u).length;
  const g = log.filter(x => x.gap != null), str = [0, 1].map(u => g.filter(x => u ? x.gap <= -1 : x.gap >= 1)), mean = avg(g.map(x => x.gap));
  return [`<section class="card fight"><div class="sides">${[0, 1].map(u => `<div><b class="nm">${N[u]}</b><span class="big">${fmt(now[u], 0)}</span><small>Élő-pont</small><div class="form" aria-label="Utolsó 5 meccs">${formOf(ids[u])}</div></div>`).join(`<div class="mid"><small>Egymás ellen</small><b>${won(0)}–${won(1)}</b><small>${log.length - won(0) - won(1)} döntetlen</small></div>`)}</div>
  <div class="odd"><b>${n}%</b><small>győzelmi esély</small><b>${100 - n}%</b></div><div class="seg" aria-hidden="true"><i style="flex:${n};background:var(--u0)"></i><i style="flex:${100 - n};background:var(--u1)"></i></div></section>
  <section class="card"><div class="row between"><h2>Következő meccs</h2><div class="segbtn" role="group" aria-label="Sorsolás módja">${[['fair', 'Legszorosabb'], ['even', 'Egyforma csapatok']].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${duel.mode === k}">${l}</button>`).join('')}</div></div>
  <div class="teams">${[0, 1].map(u => `<button type="button" data-teampick="${u}" style="--c:var(--u${u})"><small>${N[u]}</small>${t[u] ? `${crest(t[u].name, 'lg')}<b>${esc(t[u].name)}</b><small>Csapaterő: ${fmt(t[u].ovr)}</small>` : '<span class="plus" aria-hidden="true">+</span><b>Válassz csapatot</b>'}</button>`).join('')}</div>
  <button type="button" class="primary drawbig" id="draw">Sorsolás</button>
  ${known ? `<p><b>Hogy szoros legyen:</b> ${esc(startText(d))}.</p>` : ''}${duel.msg ? `<p>${esc(duel.msg)}</p>` : ''}
  <p class="muted small" style="margin-bottom:0">Becslés a pontszámokból, a csapatok erejéből és abból, kinek melyik csapat fekszik. ${log.length < 40 ? `Még csak ${log.length} közös meccs van, úgyhogy tévedhet. ` : ''}A gólelőnyt fejben adjátok az eredményhez, a naplóba a valódi eredmény kerül.</p></section>`,
  `${g.length ? `<section class="card"><h2>Mennyi múlik a csapaton?</h2><ul class="facts"><li><div>${Math.abs(mean) < .5 ? 'Átlagosan egyforma erejű csapatokkal játszotok' : `Átlagosan ${N[mean > 0 ? 0 : 1]} csapata az erősebb, ${fmt(Math.abs(mean))} OVR-rel`}<small>${g.length} meccs alapján, ahol mindkét csapat ereje ismert</small></div></li>${[0, 1].map(u => str[u].length ? `<li><div>${N[u]} erősebb csapattal: ${str[u].length} meccsből ${str[u].filter(x => x.w === u).length} győzelem<small>Legalább 1 OVR előnnyel</small></div></li>` : '').join('')}</ul></section>` : ''}${log.length ? bestTeams() : ''}`];
}
function arenaPage() {
  if (!D.all.length) return empty();
  arena.ids = arena.ids.filter(id => D.players.some(p => p.id === id));
  const ids = arenaIds(), head = `<h1>Párbaj</h1>${arenaBar()}`;
  if (ids.length !== 2) return `<div class="arena">${head}${rankCards(ids)}${chartCard()}${ids.length < 2 ? `<p class="muted" style="margin:0">${ids.length ? 'Válassz mellé még egy embert' : 'Válassz ki fent két embert'}, és jön az esély meg a csapatsorsolás.</p>` : ''}</div>`;
  const [left, more] = withPair(ids, () => pairView(ids)), own = `style="--u0:${hueOf(ids[0])};--u1:${hueOf(ids[1])}"`;
  return `<div class="arena">${head}<div class="duo"><div ${own}>${left}</div><div>${chartCard()}<div class="stack" ${own}>${more}</div></div></div></div>`;
}
function pickTeam(u) {
  const ov = [...teamOvrs().values()].sort((a, b) => a.name.localeCompare(b.name, 'hu')), d = document.createElement('dialog');
  d.className = 'party teampick'; d.setAttribute('aria-label', 'Csapatválasztó');
  d.innerHTML = `<h2>${esc(nameOf(arenaIds()[u]))} csapata</h2><div class="tgrid">${ov.map(t => `<button type="button" data-t="${esc(t.key)}" aria-pressed="${duel.t[u] === t.key}">${crest(t.name)}<b>${esc(t.name)}</b><small>${fmt(t.ovr, 0)}</small></button>`).join('')}</div><form method="dialog"><button>Mégse</button></form>`;
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { duel.t[u] = b.dataset.t; duel.msg = ''; d.close(); redrawArena(`[data-teampick="${u}"]`); } else if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
}
function redrawArena(focus) { const y = scrollY; render(); scrollTo(0, y); $(focus)?.focus({ preventScroll: true }); }
function arenaClick(d) { // igaz, ha a Párbaj oldal gombja volt
  if ('arena' in d) {
    const id = +d.arena, on = arena.ids.includes(id), ids = d.arena === '' ? [] : on ? arena.ids.filter(x => x !== id) : [...arena.ids, id];
    arena.ids = ids.length === D.players.length ? [] : D.players.map(p => p.id).filter(x => ids.includes(x)); // játékossorrendben, hogy a bal és a jobb oldal ne ugráljon
    arena.n = arena.pick = null; duel.t = ['', '']; duel.msg = ''; redrawArena(`.pill[data-arena="${d.arena}"]`);
  }
  else if (d.range) { arena.n = +d.range; redrawArena(`[data-range="${d.range}"]`); }
  else if (d.mode) { duel.mode = d.mode; redrawArena(`[data-mode="${d.mode}"]`); }
  else if (d.pickm) { const l = +d.pickm < (arena.pick ?? Infinity); arena.pick = +d.pickm; drawArena(); const b = $$('[data-pickm]'); (b[l ? 0 : 1].disabled ? b[l ? 1 : 0] : b[l ? 0 : 1])?.focus({ preventScroll: true }); }
  else if (d.teampick) pickTeam(+d.teampick);
  else return false;
  return true;
}
addEventListener('resize', () => { clearTimeout(drawArena.t); drawArena.t = setTimeout(drawArena, 120); });

/* ---------- Premier League ---------- */
// A 2026/27-es sorsolás: fordulónként 10 meccs, betűpárok (hazai, vendég) a PL_CLUBS sorrendjében. Forrás: openfootball (közkincs).
const PL_CLUBS = ['AFC Bournemouth|bournemouth', 'Arsenal', 'Aston Villa', 'Brentford', 'Brighton|brighton and hove albion', 'Chelsea', 'Coventry City|coventry', 'Crystal Palace', 'Everton', 'Fulham',
  'Hull City|hull', 'Ipswich|ipswich town', 'Leeds United|leeds|leeds utd', 'Liverpool', 'Manchester City|man city', 'Man Utd|manchester united|manchester utd|man united', 'Newcastle Utd|newcastle|newcastle united', "Nott'm Forest|nottingham forest", 'Sunderland', 'Spurs|tottenham|tottenham hotspur'].map(x => x.split('|'));
const PL_ROUNDS = 'bgkplsrmihdtoaecqnjf honraigktqsjfemdplcb lnqartogemdsjhkcipbf hlnjcradfktisbgepomq dftcilebqkrganmhosjp bmsefaljcdptkihrnogq ifjkoldnqcasmpehrbtg lrcobigjftnehqpakdsm fpoeamgskldrthcjnbqi bkromtjqighnsflaedpc fmojcsnpkeartldighqb mglcbopdinjarfeqsthk tjnskrfhcidbglomqpae tbpgmlqsfndoakchreij srhpkteilqgcbaofnmjd mjelridqokshagbpntfc cmisjetaldknqogfprhb kmteiojbgdqrpshacnlf miepdhblskngrjacfqot bdearkicsnjthflgmopq alorfsdecptmginhkbqj lkidsgrabqmfjcpneoht tsdpqekhgmajfrniobcl bnekschgltiqjomapfrd imgnkscahdqfjrtopelb oqahdgflnkbjrpetsimc hspblegairjmcftnqdko rqatoibhmkspncejdlfg metrhjnlgoaqfbckpisd daegoplhbsjnkfrcitqm slmrpkfjnqgbaohitdce efjsdmrnkgbclpohqtia foabtkphiersqlcgdjmn sqergpkaodjinfbthclm onmbjlrhdcqgestfikap kjpmhecqfigtsandlobr dkqhtpmsenrlafjgiboc libenagrctkqpjsofdhm'.split(' ').map(r => r.match(/../g).map(p => [...p].map(c => c.charCodeAt(0) - 97)));
const plKey = t => (t || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z ]/g, '').split(/\s+/).filter(w => w && w !== 'fc' && w !== 'afc').join(' ');
const plIndex = new Map(PL_CLUBS.flatMap((names, i) => names.map(n => [plKey(n), i])));
const plClub = t => plIndex.get(plKey(t));
// Mindig az első be nem fejezett forduló él: csak az ahhoz tartozó párosítás számít bele, a többi barátságos.
// A pálya mindegy, mert a játékban nem mindig a sorsolás szerinti csapat a hazai.
function league() {
  const pairs = D.matches.map(m => ({ m, c: SIDES.map(s => plClub(m[s].team)) })).filter(x => x.c[0] != null && x.c[1] != null);
  const find = (r, c) => PL_ROUNDS[r].findIndex(f => f.includes(c[0]) && f.includes(c[1]) && c[0] !== c[1]);
  const hits = PL_ROUNDS.map((_, r) => pairs.slice(0, 10).filter(x => find(r, x.c) >= 0).length), start = hits.indexOf(Math.max(...hits)); // ott kezdtétek, ahová az első meccsek illenek
  const order = PL_ROUNDS.map((_, i) => (start + i) % 38), done = PL_ROUNDS.map(r => r.map(() => null)), names = PL_CLUBS.map(c => c[0]), where = new Map;
  let at = 0;
  for (const { m, c } of pairs) {
    SIDES.forEach((s, i) => { names[c[i]] = m[s].team; });
    if (at === 38) continue;
    const r = order[at], i = find(r, c);
    if (i < 0 || done[r][i]) continue;
    done[r][i] = { m, h: c[0] === PL_ROUNDS[r][i][0] ? 'home' : 'away' }; where.set(m.id, r);
    if (done[r].every(Boolean)) at++;
  }
  const now = at < 38 ? order[at] : null;
  return { start, order, done, names, where, now, next: now == null ? null : PL_ROUNDS[now][done[now].indexOf(null)] };
}
function nextFixture(L) {
  if (!L.next) return '<section class="card"><h2>Vége a szezonnak</h2><p class="muted">Mind a 380 meccset lejátszottátok.</p></section>';
  const t = L.next.map(c => L.names[c]), k = t.map(key), O = odds(), d = [O.diff(k[0], k[1]), O.diff(k[1], k[0])], i = Math.abs(d[0]) <= Math.abs(d[1]) ? 0 : 1; // melyik felállás szorosabb
  const hint = k.every(x => O.ov.has(x)) ? `Legszorosabb így: ${D.names[0]} ${t[i]}, ${D.names[1]} ${t[1 - i]} (${pct(d[i])}–${100 - pct(d[i])}%). Javaslat: ${startText(d[i])}.` : '';
  return `<section class="card"><h2>Következő meccs, ${L.now + 1}. forduló</h2><div class="scoreline">${t.map(x => `<div class="side">${crest(x, 'lg')}<span>${esc(x)}</span></div>`).join('<div class="muted">–</div>')}</div>
  <div class="row between" style="margin-top:16px"><span class="muted small">${esc(hint)}</span><button class="primary" id="plnew">Meccs rögzítése</button></div></section>`;
}
function leaguePage(id) {
  const L = league(), r = +id >= 1 && +id <= 38 ? Math.floor(+id) - 1 : L.now ?? L.order[37], N = D.names.map(esc), all = L.done.flat().filter(Boolean);
  const tally = list => { const w = [0, 0]; let d = 0; for (const x of list) { const u = winner(x.m); u == null ? d++ : w[u]++; } return { w, d, p: w.map(v => 3 * v + d) }; };
  const T = tally(all), one = tally(L.done[r].filter(Boolean));
  const tb = PL_CLUBS.map((_, i) => ({ i, n: 0, w: 0, d: 0, l: 0, f: 0, a: 0 }));
  L.done.forEach((row, k) => row.forEach((x, i) => { if (x) PL_ROUNDS[k][i].forEach((c, j) => {
    const s = j ? other(x.h) : x.h, f = x.m[s].goals, a = x.m[other(s)].goals, t = tb[c]; t.n++; t.f += f; t.a += a; f > a ? t.w++ : f < a ? t.l++ : t.d++;
  }); }));
  const pts = t => 3 * t.w + t.d;
  tb.sort((a, b) => pts(b) - pts(a) || (b.f - b.a) - (a.f - a.a) || b.f - a.f || L.names[a.i].localeCompare(L.names[b.i]));
  const rows = PL_ROUNDS[r].map((f, i) => {
    const x = L.done[r][i], n = f.map(c => L.names[c]), dot = s => x ? `<i class="dot" style="background:var(--u${userOf(x.m, s)});margin:0 6px" title="${esc(x.m.who[s])}"></i>` : '';
    const sc = x ? `${x.m[x.h].goals}–${x.m[other(x.h)].goals}` : '–', w = x && winner(x.m);
    return `<tr ${x ? `class="click" data-go="#meccs/${x.m.id}"` : ''}><td class="n">${esc(n[0])}${crest(n[0], 'sm r')}${dot(x?.h)}</td><td class="score" style="text-align:center">${x ? `<a href="#meccs/${x.m.id}">${sc}</a>` : sc}</td><td>${dot(x && other(x.h))}${crest(n[1], 'sm')}${esc(n[1])}</td><td>${!x ? `<span class="muted">${f === L.next ? 'Következő' : 'Hátravan'}</span>` : w == null ? 'Döntetlen' : esc(x.m.who[winSide(x.m)])}</td></tr>`;
  }).join('');
  const label = k => { const n = L.done[k].filter(Boolean).length; return `${k + 1}. forduló${n === 10 ? ' (kész)' : n ? ` (${n}/10)` : ''}`; };
  return `<h1>Premier League 2026/27</h1>${nextFixture(L)}
  <section class="card"><div class="h2h">${[0, 1].map(u => `<div><i class="dot" style="background:var(--u${u})"></i>${N[u]}<div class="big">${T.p[u]}</div><span class="muted small">pont, ${T.w[u]} győzelem</span></div>`).join(`<div class="muted" style="text-align:center">${T.d} döntetlen<br><span class="small">${all.length} / 380 meccs</span></div>`)}</div></section>
  <section class="card"><div class="row between" style="margin-bottom:12px"><h2 style="margin:0">${r + 1}. forduló${one.w[0] + one.w[1] + one.d ? `: ${N[0]} ${one.p[0]}, ${N[1]} ${one.p[1]} pont` : ''}</h2><div class="filters"><select data-round aria-label="Forduló">${L.order.map(k => `<option value="${k + 1}" ${k === r ? 'selected' : ''}>${label(k)}</option>`).join('')}</select></div></div>
  <div class="scroll"><table><tr><th class="n">Hazai</th><th></th><th>Vendég</th><th>Győztes</th></tr>${rows}</table></div>
  <p class="muted small" style="margin-bottom:0">A valódi sorsolás. A fordulón belül bármilyen sorrendben játszhattok, a mentett meccs magától a helyére kerül, és az is mindegy, a játékban ki a hazai. A következő forduló akkor nyílik meg, ha mind a tíz meccs megvan.</p></section>
  <section class="card"><h2>Tabella</h2><div class="scroll"><table><tr><th class="n">#</th><th>Csapat</th><th class="n">M</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">GK</th><th class="n">Pont</th></tr>${tb.map((t, i) => `<tr><td class="n muted">${i + 1}</td><td>${crest(L.names[t.i], 'sm')}${esc(L.names[t.i])}</td><td class="n">${t.n}</td><td class="n">${t.w}</td><td class="n">${t.d}</td><td class="n">${t.l}</td><td class="n">${t.f}–${t.a}</td><td class="n">${signed(t.f - t.a)}</td><td class="n score">${pts(t)}</td></tr>`).join('')}</table></div></section>`;
}

/* ---------- miért dőlt el így ---------- */
function goalFlow(m) { // a gólok sorrendben a pillanatnyi állással, vagy null, ha nincs meg mind
  const g = sorted(m.events.filter(e => e.type === 'goal')); if (g.length !== m.home.goals + m.away.goals || g.some(e => minute(e) == null)) return null;
  const n = { home: 0, away: 0 }; return g.map(e => { n[e.side]++; return { e, t: minute(e), home: n.home, away: n.away }; });
}
function why(m) {
  const wu = winner(m); if (wu == null) return null;
  const W = winSide(m), L = other(W), w = m.who[W], l = m.who[L], st = (s, x) => stat(m, s, x), out = [], add = (score, t) => out.push([score, t]);
  const both = x => st(W, x) != null && st(L, x) != null, flow = goalFlow(m), xw = st(W, 'Várható gól (xG)'), xl = st(L, 'Várható gól (xG)');
  for (const e of m.events.filter(e => e.type === 'red' && e.side === L && minute(e) != null)) { const after = m.events.filter(x => x.type === 'goal' && x.side === W && minute(x) > minute(e)).length; if (after) add(6 + after, `${e.player || 'Egy játékos'} kiállítása (${e.minute}. perc) után ${l} még ${after} gólt kapott.`); }
  if (xw != null && xl != null) {
    if (xl > xw + .3) add(8, `${l} jobb helyzeteket dolgozott ki (${fmt(xl, 2)} xG a ${fmt(xw, 2)} ellen), de nem lőtte be őket.`);
    else if (xw - xl >= .7) add(4 + xw - xl, `${w} sokkal jobb helyzetekig jutott: ${fmt(xw, 2)} xG a ${fmt(xl, 2)} ellen.`);
    if (m[W].goals - xw >= 1.5) add(4 + m[W].goals - xw, `${w} szinte mindent belőtt: ${m[W].goals} gól ${fmt(xw, 2)} várható gólból.`);
    if (xl <= xw + .3 && xl - m[L].goals >= 1) add(5, `${l} ${fmt(xl, 2)} várható gólból ${m[L].goals ? `csak ${m[L].goals} gólt` : 'egyetlen gólt sem'} szerzett.`);
  }
  if (both('Labdabirtoklás %') && both('Lövések') && st(L, 'Labdabirtoklás %') >= 52 && st(L, 'Lövések') < st(W, 'Lövések')) add(5.5, `Hiába volt többet a labda ${l} csapatánál (${fmt(st(L, 'Labdabirtoklás %'))}%), csak ${st(L, 'Lövések')} lövés lett belőle a ${st(W, 'Lövések')} ellen.`);
  if (both('Passzpontosság %') && st(W, 'Passzpontosság %') - st(L, 'Passzpontosság %') >= 8) add(4, `Pontatlan passzok: ${l} ${fmt(st(L, 'Passzpontosság %'))}%, ${w} ${fmt(st(W, 'Passzpontosság %'))}%.`);
  if (both('Sikeres szerelések') && st(W, 'Sikeres szerelések') >= 1.8 * st(L, 'Sikeres szerelések') && st(W, 'Sikeres szerelések') - st(L, 'Sikeres szerelések') >= 5) add(4, `${w} keményebben védekezett: ${st(W, 'Sikeres szerelések')} sikeres szerelés a ${st(L, 'Sikeres szerelések')} ellen.`);
  if (flow) {
    const lead = flow.filter(f => f[L] > f[W]).at(-1); if (lead) add(6, `A ${lead.e.minute}. percben még ${l} vezetett (${lead[L]}–${lead[W]}).`);
    const at = flow.filter(f => f.t < 80).at(-1), level = !at || at[W] <= at[L], late = flow.filter(f => f.t >= 80 && f.e.side === W).length; if (level && late) add(7, `A végén dőlt el: ${w} a 80. perc után ${late} gólt lőtt.`);
  }
  const star = playerRows([m]).filter(p => p.user === wu && p.goals >= 3).sort((a, b) => b.goals - a.goals)[0]; if (star) add(5 + star.goals / 2, `${star.name} egymaga ${star.goals} gólt szerzett.`);
  const ov = teamOvrs(), a = ov.get(key(m[W].team))?.ovr, b = ov.get(key(m[L].team))?.ovr; if (a && b && a - b >= 2.5) add(4.5, `${w} csapata erősebb is volt, ${fmt(a - b)} OVR-rel.`); else if (a && b && b - a >= 4) add(4.2, `A csapaton nem múlt: ${l} csapata ${fmt(b - a)} OVR-rel erősebb volt.`);
  return out.length ? { l, t: out.sort((x, y) => y[0] - x[0]).slice(0, 3).map(x => x[1]) } : null;
}

/* ---------- trófeák ---------- */
// A trófeák 10x10-es pixelképei. Egy betű egy pixel színe, a pont átlátszó, a / új sor.
const PIX_COL = { w: '#f5f7f8', k: '#2b343d', a: '#9aa5ae', d: '#5d6872', g: '#07f468', G: '#0b8a45', y: '#ffd23f', o: '#ff9330', r: '#ff4b3e', R: '#a3211c', b: '#4a86ff', c: '#7df3ff', p: '#b08cff', m: '#ff7ac6', s: '#f2c095', n: '#8a5a34' };
const PIX = {
  donut: '..mmmmmm../.mmwmmcmm./mmmmmmmmym/mymm..mmmm/mmm....mwm/mcm....mmm/ommm..mymo/oommmmmmoo/.oooooooo./..oooooo..',
  cockade: '..rrrrrr../.rrwwwwrr./rrwwGGwwrr/rrwGGGGwrr/rrwGGGGwrr/rrwwGGwwrr/.rrwwwwrr./..rrrrrr../..rw..wr../.rrG..Grr.',
  jester: 'y........y/pp......gg/ppp.yy.ggg/.pppyyggg./.ppppgggg./..pppggg../..yyyyyy../..ssssss../..skssks../..ssrrss..',
  sausage: '.......rr./......rroo/.....rrrrr/....rryrr./...rryrr../..rryrr.../.rryrr..../rryrr...../ooorr...../.rr.......',
  shades: '........../........../kkkkkkkkkk/kbbkkkkbbk/kbwbkkbwbk/kbbbkkbbbk/kkbkkkkbkk/.kkk..kkk./........../..........',
  sun: 'y...yy...y/.y..yy..y./...oooo.../..oyyyyo../yyoyyyyoyy/yyoyyyyoyy/..oyyyyo../...oooo.../.y..yy..y./y...yy...y',
  firework: 'r...yy...b/.r..yy..b./..r....b../....ww..../yyy.ww.yyy/....ww..../..g....m../.g..oo..m./g...oo...m/....oo....',
  exam: '.kkkkkkkk./.kwwwwwwk./.kwwrrwwk./.kwrrrwwk./.kwwrrwwk./.kwwrrwwk./.kwrrrrwk./.kwwwwwwk./.kaaaawwk./.kkkkkkkk.',
  pumpkin: '....GG..../....G...../.oooooooo./oooooooooo/ookooookoo/okkkookkko/oooooooooo/okokokokok/ookokokoko/.oooooooo.',
  fog: 'aa......../......aaaa/..kkkk..../.kyyyyk.yy/kyywwyyk../kyywwyykyy/.kyyyyk.../..kkkk..yy/aaaa....../.....aaaaa',
  bejgli: '..nnnnnn../.nooooonn./nokkkkkoon/noknnnnkon/noknkknkon/noknkonkon/noknnnnkon/nookkkkoon/.nooooonn./..nnnnnn..',
  cup: '.yyyyyyyy./yyywyyyyyy/y.ywyyyy.y/y.ywyyyy.y/.yyyyyyyy./...yyyy.../....yy..../....oo..../...nnnn.../..nnnnnn..',
  drop: '....rr..../....rr..../...rrrr.../...rrrr.../..rrrrrr../..rwrrrr../.rwrrrrrr./.rwrrrrrr./..rrrrrr../...rrrr...',
  fire: '....r...../....rr..../..r.rrr.../..rrrorr../.rrroorrr./.rrooyorr./.rroyyorr./.rroyyyor./..royyor../...rrrr...',
  rocket: '....ww..../...wwww.../...wccw.../...wccw.../...wwww.../..rwwwwr../.rrwwwwrr./.r..oo..r./....oy..../....y.....',
  wall: 'rrrkrrrkrr/rrrkrrrkrr/kkkkkkkkkk/rkrrrkrrrk/rkrrrkrrrk/kkkkkkkkkk/rrrkrrrkrr/rrrkrrrkrr/kkkkkkkkkk/rkrrrkrrrk',
  shield: '.aaaaaaaa./.abbbwwwa./.abbbwwwa./.abbbwwwa./.awwwbbba./.awwwbbba./..awwbba../..awwbba../...awba.../....aa....',
  rain: '...aaaa.../..aaaaaa../.aaaaaaaa./aaaaaaaaaa/........../.w...w...w/........../...w...w../........../.w...w...w',
  crown: '........../y...yy...y/yy..yy..yy/yyy.yy.yyy/yyyyyyyyyy/yryybbyyry/yyyyyyyyyy/yyyyyyyyyy/oooooooooo/..........',
  hat: '...kkkk.../..kddddk../..kddddk../..kddddk../..kddddk../..krrrrk../..krrrrk../kkkkkkkkkk/dddddddddd/..........',
  factory: '.aa......./aaaa.aa.../..a..a..../..n..n..../..n..n..../.rnrrnr.../.rrrrrrrrr/.ryrryrryr/.rrrrrrrrr/.rrrnnrrrr',
  phoenix: '....oo..../...ooyo.../r...oo...r/rr.oooo.rr/rrroyyorrr/.rroyyorr./..roooor../...rrrr.../...r..r.../..r....r..',
  clock: '...wwww.../..wwwwww../.wwwkwwww./wwwwkwwwww/wwwwkwwwww/wwwwkkkwww/wwwwwwwwww/.wwwwwwww./..wwwwww../...wwww...',
  shoe: '........../........../.bb......./.bbb....../.bbbbw..../.bbbbbwb../.bbbbbbbbb/.bbbbbbbbb/.wwwwwwwww/..........',
  sling: 'nn......nn/nna....ann/.na....an./.nn....nn./..nn..nn../...nnnn.../....nn..../....nn..../....nn..../....nn....',
  coin: '...yyyy.../..yyyyyy../.yyyooyyy./.yyoyyoyy./.yyoyyyyy./.yyoyyyyy./.yyoyyoyy./.yyyooyyy./..yyyyyy../...yyyy...',
  mask: '........../.dddddddd./dddddddddd/dwwwddwwwd/dwkwddwkwd/dddddddddd/.dddddddd./..ssssss../..ssrrss../...ssss...',
  bow: '........../rr......rr/rrr....rrr/rrrr..rrrr/rrrrRRrrrr/rrrrRRrrrr/rrrr..rrrr/rrr....rrr/rr......rr/..........',
  halo: '..yyyyyy../.y......y./..yyyyyy../........../...ssss.../..ssssss../..skssks../..ssssss../..ssrrss../...ssss...',
  passes: 'ww......ww/ww.....www/..g...g.../...g.g..../....g...../...g.g..../..g...g.../.g.....g../ww......ww/ww......ww',
  curve: '......ggg./....gg...g/...g....../..g......./..g......./.g......../.g......../www......./wkw......./www.......',
  bomb: '......oy../.....n.r../....n...../..kddk..../.kddddk.../kdwddddk../kdwddddk../kddddddk../.kddddk.../..kkkk....',
  globe: '...bbbb.../..bggbbb../.bgggbbgb./bbgggbbggb/bbbggbbggb/bbbgbbbggb/bbbggbbbgb/.bbggbbbb./..bbbbbb../...bbbb...',
  hundred: '........../g.www.www./g.w.w.w.w./g.w.w.w.w./g.w.w.w.w./g.w.w.w.w./g.www.www./........../yyyyyyyyyy/..........',
  hand: '...s.s..../.s.s.s.s../.s.s.s.s../.s.s.s.s../.sssssss../.sssssss.s/.sssssssss/..sssssss./...sssss../...sssss..',
  egg: '........../....yy..../..y.oo.y../...oooo.../.yooooooy./...oooo.../..y.oo.y../....yy..../GGGGGGGGGG/gggggggggg',
  chair: '.nn......./.nn......./.nn......./.nn......./.rrrrrrr../.nnnnnnn../.nn...nn../.nn...nn../.nn...nn../..........',
  pig: '........../.mm....mm./.mmmmmmmm./mmkmmmmkmm/mmmmmmmmmm/mmmssssmmm/mmskssksmm/mmmssssmmm/.mmmmmmmm./..mmmmmm..',
  mic: '...aaaa.../..adadad../..dadada../..adadad../..dadada../...kkkk.../....kk..../....kk..../....kk..../...kkkk...',
  team: '........../.r..b..g../rrrbbbggg./.r..b..g../rrrbbbggg./rrrbbbggg./r.rb.bg.g./r.rb.bg.g./........../..........',
  arrows: '......r.../......rr../rrrrrrrrr./rrrrrrrrr./......rr../..b...r.../.bb......./bbbbbbbbb./.bb......./..b.......',
  glove: '.g.g.g..../.g.g.g.g../.g.g.g.g../.ggggggg../gggggggg../gggwwggg../.ggwwggg../.gggggg.../.wwwwww.../.GGGGGG...',
  head: '....ww..../...wkkw.../....ww..../..nnnnnn../.nnnnnnnn./.nssssssn./.skssssks./.ssssssss./..ssrrss../...ssss...',
  chip: '....gg..../..gg..gg../.g......g./.g......g./g........./g......www/g......www/n......www/nn......../nnnn......',
  bolt: '.....yyy../....yyy.../...yyy..../..yyyyyy../.yyyyyy.../....yyy.../...yyy..../..yyy...../..yy....../..y.......',
  net: 'wwwwwwwwww/w.a.a.a.aw/wa.a.a.a.w/w.a.rr.a.w/wa.rrrr..w/w..rrrr.aw/wa..rr.a.w/w.a.a.a.aw/wa.a.a.a.w/w........w',
  book: '........../.bbbbbbbb./.bwwwwwwb./.bwkkkkwb./.bwwwwwwb./.bwkkkwwb./.bwwwwwwb./.bwkkkkwb./.bbbbbbbb./..........',
  ice: '....c...../.c..c..c../..c.c.c.../...ccc..../ccccwcccc./...ccc..../..c.c.c.../.c..c..c../....c...../..........',
  gift: '..rr..rr../...rrrr.../bbbbrrbbbb/bbbbrrbbbb/........../.bbbrrbbb./.bbbrrbbb./.bbbrrbbb./.bbbrrbbb./.bbbrrbbb.',
  hair: '.....g..../....g...../.....g..../....g...../.....g..../y...g....y/yy...g..yy/.yy.g..yy./..yyyyyy../...yyyy...',
  truck: '........../........../..b......./rrrrrrr.../raaaaarrr./rrrrrrrccr/rrrrrrrccr/yyyyyyyyyy/.kk...kk../.kk...kk..',
  stop: '..rrrrrr../.rrrrrrrr./rrrrrrrrrr/rwwwwwwwwr/rwwwwwwwwr/rwwwwwwwwr/rrrrrrrrrr/rrrrrrrrrr/.rrrrrrrr./..rrrrrr..',
  fist: '........../..ssssss../.ssnsnsns./.ssnsnsns./.ssnsnsns./sssssssss./.ssssssss./..ssssss../..rrrrrr../..rrrrrr..',
  dove: '........../......ww../.w...wkwo./.ww..www../.wwwwwww../..wwwwww../...wwww.../..ww.....G/.w....GGG./..........',
  ticket: '........../........../yyyyyyykyy/ykkkkyyyyy/yyyyyyykyy/ykkkyyyyyy/yyyyyyykyy/yyyyyyyyyy/........../..........',
  moon: '...yyy..../..yyy...w./.yyy....../.yyy....../.yyy...w../.yyyy...../..yyyy..y./...yyyyyy./....yyyy../..........',
  door: '.nnnnnnnnn/.nooooooon/.nooooooon/.nooooooon/.noooooyon/.nooooooon/.nooooooon/.nooooooon/.nooooooon/.nooooooon',
  sofa: '........../........../..pppppp../..pppppp../pp.pppp.pp/pppppppppp/pppppppppp/pppppppppp/.n......n./..........',
  bus: '........../yyyyyyyyyy/yccyccyccy/yccyccyccy/yyyyyyyyyy/yyyyyyyyyy/rryyyyyyrr/yyyyyyyyyy/.kk....kk./.kk....kk.',
  ball: '..wwwwww../.wwwkkwww./wwwkkkkwww/kwwwkkwwwk/kkwwwwwwkk/kwwwwwwwwk/wwkkwwkkww/wwkkwwkkww/.wwwwwwww./..wwkkww..',
  piggy: '....oy..../....yo..../.mmmmmm..m/mmmmmmmmm./mkmmmmmmm./smmmmmmmm./mmmmmmmmm./.mmmmmmm../.mm...mm../.mm...mm..',
  target: '...rrrr.../..rwwwwr../.rwwwwwwr./rwwrrrrwwr/rwwryyrwwr/rwwryyrwwr/rwwrrrrwwr/.rwwwwwwr./..rwwwwr../...rrrr...',
  octo: '...pppp.../..pppppp../.pppppppp./.pwkppwkp./.pppppppp./.pppppppp./p.pp..pp.p/p.p....p.p/.p.p..p.p./.p.p..p.p.',
  bag: '...n..n.../....nn..../...oooo.../..nnnnnn../.nnnyynnn./nnnyynnnnn/nnnnyyynnn/nnnyyynnnn/.nnnnnnnn./..nnnnnn..',
  ban: '...rrrr.../.rr....rr./.r.....rr./r.....rr.r/r....rr..r/r...rr...r/r..rr....r/.rrr....r./.rr....rr./...rrrr...',
  potato: '...w..w.../..w..w..../...w..w.../........../...nnnn.../..nnnonn../.nonnnnnn./.nnnnnonn./.nnonnnn../..nnnn....',
  flag: '..arr...../..arrrr.../..arrrrrr./..arrrr.../..arr...../..a......./..a......./..a......./..a......./.ggggg....',
  star: '....yy..../....yy..../...yyyy.../yyyyyyyyyy/.yyyyyyyy./..yyyyyy../..yyyyyy../.yyyyyyyy./.yyy..yyy./.y......y.',
  mail: '........../........../wwwwwwwwww/wawwwwwwaw/wwawwwwaww/wwwawwawww/wwwwaawwww/wwwwwwwwww/wwwwwwwwww/..........',
  swap: '...g....../..ggg...../.ggggg..../...g...r../...g...r../...g...r../...g...r../....rrrrr./.....rrr../......r...',
  tag: '........../.....ooooo/....oookoo/...ooooooo/..oooooooo/.oooooooo./oooooooo../.oooooo.../..oooo..../...oo.....',
  paw: '........../..nn..nn../..nn..nn../nn......nn/nn.nnnn.nn/..nnnnnn../.nnnnnnnn./.nnnnnnnn./..nn..nn../..........',
  lungs: '....aa..../....aa..../..m.aa.m../.mm.aa.mm./mmmaaaammm/mmma..ammm/mmmm..mmmm/mmmm..mmmm/mmm....mmm/.m......m.',
  cleaver: '........../aaaaaaa.../awwwwwa.../awwwwwa.../awwwwwannn/awwwwwannn/awwwwwa.../rrrrrra.../.r..r...../.r........',
  redcard: '........../...rrrrr../...rrrrr../...rrrrr../...rrrrr../...rrrrr../...rrrrr../..sssrr.../..sss...../..ss......',
  cards: '........../.....yyyy./..yyyoyyy./yyyyoyyyy./yyyoyyyyy./yyyoyyyyy./yyyoyyyyy./yyyoyyyy../yyyy....../..........',
  boot: '........../....rrr.../....rrr.../....rrr.../....rrrr../...rrrrr../rrrrrrrr../rrrrrrrr../w.w.w.w.../..........',
  plaster: '......nss./.....nssss/....nsssss/...swwsss./..swnwwss./.sswwnws../.ssswws.../sssssn..../ssssn...../.ssn......',
  suit: '..ssssss../..skssks../..ssssss../...ssss.../kkwwrrwwkk/kkkwrrwkkk/kkkkrrkkkk/kkkkrrkkkk/kkkkrrkkkk/kkkkkkkkkk',
  pad: '........../..aaaaaa../.aaaaaaaa./adaaaaarba/dddaaaagya/adaaaaaaaa/aaaaddaaaa/aaa....aaa/aa......aa/a........a',
  battery: '........../........../.wwwwwww../.w.....w../.wr....ww./.wr....ww./.wr....ww./.w.....w../.wwwwwww../..........',
  party: '.c...y..../...m....g./.g..c.y.../......p..m/...oo...../...ooo..y./..ooooo.../..ypyo..../.oooo...../.oo.......',
  code: 'kkkkkkkkkk/krkykgkkkk/kkkkkkkkkk/kgkkkkkkkk/kkgkkkkkkk/kkkgkkkkkk/kkgkkkkkkk/kgkkwwwkkk/kkkkkkkkkk/....kk....',
  giant: '..nnnnnn../..ssssss../..skssks../...ssss.../ssGGGGGGss/ssGGGGGGss/ssGGGGGGss/..nnnnnn../..nn..nn../.nnn..nnn.',
  grave: '...aaaa.../..aaaaaa../.aaakkaaa./.akkkkkka./.aaakkaaa./.aaakkaaa./.aaakkaaa./.aaaaaaaa./.aaaaaaaa./gggggggggg',
  goal: '........../wwwwwwwwww/w.d.d.d.dw/wd.d.d.d.w/w.d.d.d.dw/wd.d.d.d.w/w.d.d.d.dw/wd.d.d.d.w/w.d.d.d.dw/gggggggggg',
  vase: '..bbbbbb../...bbbb.../...cbbc.../..bbbbbb../.bcbccbcb./.bbcbbcbb./.bcbccbcb./..bbbbbb../...bbbb.../..bbbbbb..',
  oops: '........../..yyyyyy../.yyyyyyyy./.ykkyykky./.yyyyyyyy./.yyyyyyyy./.yyykkyyy./.yykyykyy./..yyyyyy../..........',
  offside: 'ryryr...../yryry...../ryryr...../yryry...../a........./a........./a........./a........./a........./a.........',
  thousand: '........../g.yy.yy.yy/g.yy.yy.yy/g.yy.yy.yy/g.yy.yy.yy/g.yy.yy.yy/........../.yyyyyyyy./..oooooo../..........',
  house: '....rr..../...rrrr.../..rrrrrr../.rrrrrrrr./rrrrrrrrrr/.wwwwwwww./.wbbwwbbw./.wbbwwbbw./.wwwnnwww./.wwwnnwww.',
  throne: '.y......y./.yyyyyyyy./.yrrrrrry./.yrrrrrry./.yrrrrrry./yyrrrrrryy/yrrrrrrrry/yyyyyyyyyy/.yy....yy./.yy....yy.',
  bunker: '........../....g...../....g...../...GGGG.../.GGGGGGGG./GGGGGGGGGG/GkkkGGkkkG/GGGGGGGGGG/GGGGGGGGGG/nnnnnnnnnn',
  hats: '...pppp.../...pppp.../...yyyy.../..pppppp../...bbbb.../...yyyy.../..bbbbbb../...rrrr.../...yyyy.../.rrrrrrrr.',
  statue: '....yy..../....yy..../..yyyyyy../.y.yyyy.y./...yyyy.../...y..y.../...y..y.../..aaaaaa../.aaaaaaaa./aaaaaaaaaa',
  lion: '..oooooo../.oooooooo./ooyyyyyyoo/ooykyykyoo/ooyyyyyyoo/ooyynnyyoo/ooywwwwyoo/.ooyyyyoo./..oooooo../...oooo...',
  list: '.wwwwwwww./.wgwkkkkw./.wwwwwwww./.wgwkkkkw./.wwwwwwww./.wgwkkkkw./.wwwwwwww./.wgwkkkkw./.wwwwwwww./..........',
  plane: '....ww..../....ww..../....ww..../...wwww.../.wwwwwwww./wwwwwwwwww/ww..ww..ww/....ww..../...wwww.../...r..r...',
  chess: '..w.ww.w../..wwwwww../..wwwwww../...wwww.../...wwww.../...wwww.../...wwww.../..wwwwww../.wwwwwwww./.aaaaaaaa.',
  diamond: '........../..cccccc../.cwwccccc./cwwccccccc/cccccccccc/.cccccccb./..ccccbb../...ccbb.../....cb..../..........',
  sunrise: '....y...../.y..y..y../..y...y.../...yyy..../..yyyyy.../yyyyyyyyy./oooooooooo/bbbbbbbbbb/bcbbccbbcb/bbbbbbbbbb',
  safe: 'aaaaaaaaaa/adddddddda/addyyydaaa/adydydydda/adyyyyydda/adydydydda/addyyydaaa/adddddddda/aaaaaaaaaa/.kk....kk.',
  columns: '....ww..../..wwwwww../wwwwwwwwww/.aaaaaaaa./.ww.ww.ww./.ww.ww.ww./.ww.ww.ww./.ww.ww.ww./aaaaaaaaaa/wwwwwwwwww',
  ufo: '...cccc.../..cwcccc../..cccccc../.aaaaaaaa./arayagabaa/.aaaaaaaa./...g..g.../..g.gg.g../..g....g../.g..gg..g.',
  zombie: '..GGGGGG../.GgggggGG./.gggggggg./.grrggkkg./.gggggggg./.ggGGgggg./.gkwkwkwg./.gggggggg./..gggggg../..bb..bb..',
  mountain: '....r...../....rr..../....a...../...www..../...wwww.../..wwaaww../..aaaaaa../.aaaadaaa./aaadaaadaa/dddddddddd',
  twocards: '........../.RRRR...../.RRRRrrrr./.RRRRrrrr./.RRRRrrrr./.RRRRrrrr./.RRRRrrrr./.....rrrr./.....rrrr./..........',
  bullet: '....oo..../...oooo.../...oooo.../..oooooo../..yyyyyy../..ywyyyy../..ywyyyy../..ywyyyy../..yyyyyy../..nnnnnn..',
  scalpel: '.......ww./......www./.....www../....www.../....ww..../...aa...../..aa....../.aa......./aa......../a.......r.',
  stars: '..y....y../.yyy..yyy./..y....y../....yy..../....yy..../..yyyyyy../...yyyy.../..yy..yy../.y......y./yyy....yyy',
  crazy: '.g.g..g.g./..gggggg../.ssssssss./.swwsswws./.swkssrws./.swwsswws./.ssssssss./.skwkwkws./..ssssss../...ssss...',
  platinum: 'ccwwwwwwcc/c.wwwwww.c/c.wwyyww.c/c.wyyyyw.c/.cwwyywwc./...wwww.../....cc..../....cc..../..wwwwww../..cccccc..',
  sixseven: '........../.ccc.yyyyy/c........y/c.......y./cccc...y../c..c..y.../c..c..y.../.cc...y.../........../..........',
};
const TROPHY_PIX = { 'Első vér': 'drop', 'Sorozatgyilkos': 'fire', 'Megállíthatatlan': 'rocket', 'Fal': 'wall', 'Betonvédelem': 'shield', 'Gólzápor': 'rain', 'Megalázás': 'crown', 'Mesterhármas': 'hat', 'Gólgyáros': 'factory', 'Feltámadás': 'phoenix', 'Az utolsó percben': 'clock', 'Maratonista': 'shoe', 'Dávid': 'sling', 'Filléres csapat': 'coin', 'Rablás': 'mask', 'Úriember': 'bow', 'Szent': 'halo', 'Tiki-taka': 'passes', 'Csavarmester': 'curve', 'Távoli bomba': 'bomb', 'Világjáró': 'globe',
  'Százas klub': 'hundred', 'Kézilabda': 'hand', 'Bemelegítés minek?': 'egg', 'Még le se ült': 'chair', 'Hagyjál másnak is': 'pig', 'Magánszám': 'mic', 'Mindenki sorra kerül': 'team', 'Rossz helyen áll, jó helyre lő': 'arrows', 'Eltévedt kapus': 'glove', 'Kobakkal': 'head', 'Pimasz': 'chip', 'Le se tette': 'bolt', 'Hálószaggató': 'net', 'Ezt gyakoroltuk': 'book', 'Hidegvér': 'ice', 'Köszi, tesó': 'gift',
  'Hajszálon': 'hair', 'Tűzoltó': 'truck', 'Ünneprontó': 'stop', 'Na most figyelj': 'fist', 'Kesztyűs kéz': 'glove', 'Békegalamb': 'dove', 'Bérletes': 'ticket', 'Menj haza': 'door', 'Holnap meló': 'moon', 'Nincs jobb dolgunk': 'sofa',
  'Buszsofőr': 'bus', 'Az én labdám': 'ball', 'Spórolós': 'piggy', 'Mesterlövész': 'target', 'Polip': 'octo', 'Zsebtolvaj': 'bag', 'Minek passzolni?': 'ban', 'Forró krumpli': 'potato', 'Szögletkirály': 'flag',
  'Tízes': 'star', 'Postás': 'mail', 'Aranycsere': 'swap', 'Bolhapiaci Messi': 'tag', 'Házi kedvenc': 'paw', 'Három tüdő': 'lungs',
  'Hentes': 'cleaver', 'Tízen is elég': 'redcard', 'Kártyagyűjtő': 'cards', 'Bokavadász': 'boot', 'Fél lábbal is': 'plaster',
  'Edzőváltás': 'suit', 'Kontroller a falon': 'pad', 'Biztos lemerült': 'battery', 'Már ünnepeltem': 'party', 'A script volt': 'code', 'Góliát': 'giant', 'Hősi halál': 'grave', 'Kapu? Milyen kapu?': 'goal', 'Átjáróház': 'door', 'Drága díszlet': 'vase', 'Rossz kapu': 'oops', 'Partjelző barátja': 'offside',
  'Ezer gól': 'thousand', 'Családi vállalkozás': 'house', 'Trónfosztó': 'throne', 'Bunker': 'bunker', 'Kalaposmester': 'hats', 'Klublegenda': 'statue', 'Az egész liga': 'lion', 'Mindenkit megvertem': 'list', 'Világutazó': 'plane', 'Nagymester': 'chess', 'Legyőzhetetlen': 'diamond', 'Tökéletes este': 'sunrise', 'Áthatolhatatlan': 'safe', 'Történelmi': 'columns', 'Nem evilági': 'ufo', 'Halottaiból': 'zombie', 'Lehetetlen küldetés': 'mountain', 'Nyolc ember': 'twocards', 'Six seven': 'sixseven', 'Egy golyó': 'bullet', 'Sebészi pontosság': 'scalpel', 'Csillagos tizenegy': 'stars', 'Őrült kapus': 'crazy', 'Platina': 'platinum' };
function pixel(name, on) { // on: valaki már megszerezte; különben szürke
  return `<svg class="pix${on ? '' : ' off'}" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true">${pixRects(TROPHY_PIX[name] || name)}</svg>`;
}
const pixRects = pic => (PIX[pic] || PIX.star).split('/').map((r, y) => [...r.matchAll(/([a-zA-Z])\1*/g)].map(m => `<rect x="${m.index}" y="${y}" width="${m[0].length}" height="1" fill="${PIX_COL[m[1]]}"/>`).join('')).join('');
// Emberenként az összes meccséből, bárki ellen játszotta. Az u itt az eredeti azonosító, a meccsek a D.all-ból jönnek.
function trophies(u) {
  const all = D.all.filter(m => m.home_user === u || m.away_user === u);
  const foeRun = m => { const foe = userOf(m, op(m)), old = D.all.slice(0, D.all.indexOf(m)).filter(x => x.home_user === foe || x.away_user === foe).slice(-3); return old.length === 3 && old.every(x => winner(x) === foe); }; // az ellenfél 3 győzelemmel érkezett
  const ov = teamOvrs(), gapOf = m => { const a = ov.get(key(m[sideOf(m, u)].team))?.ovr, b = ov.get(key(m[op(m)].team))?.ovr; return a && b ? { own: a, gap: a - b } : null; };
  const me = m => sideOf(m, u), op = m => other(sideOf(m, u)), won = m => winner(m) === u, x = (m, l) => stat(m, me(m), l) ?? 0;
  const count = f => ms => ms.filter(f).length, sum = f => ms => ms.reduce((n, m) => n + f(m), 0), streak = f => ms => { let r = 0, b = 0; for (const m of ms) b = Math.max(b, r = f(m) ? r + 1 : 0); return b; };
  const memo = f => { const c = new Map; return m => { if (!c.has(m)) c.set(m, f(m)); return c.get(m); }; }; // a lista sokszor végigmegy a meccseken
  const mine = memo(m => playerRows([m]).filter(p => p.user === u).flatMap(p => p.games)), flow = memo(goalFlow), some = f => count(m => mine(m).some(f));
  const hat = m => mine(m).some(g => g.goals >= 3), lost = m => winner(m) != null && !won(m), gf = m => m[me(m)].goals, ga = m => m[op(m)].goals, has = (m, l) => stat(m, me(m), l) != null, XG = 'Várható gól (xG)';
  const pstat = (g, l) => g.stats?.find(z => z.label === l)?.value ?? 0, evs = (m, s, t) => m.events.filter(e => e.type === t && e.side === s), most = f => ms => Math.max(0, ...f(ms));
  const tally = (ms, f) => { const c = new Map; for (const m of ms) for (const g of mine(m)) { const k = key(g.name) + '|' + key(m[me(m)].team); c.set(k, (c.get(k) || 0) + f(g)); } return c.values(); };
  const lead = (m, a, b) => Math.max(0, ...(flow(m) || []).map(f => f[a] - f[b]));
  const after = f => ms => ms.filter((m, i) => i && f(m, ms[i - 1])).length;
  const plWins = (ms, side) => new Set(ms.filter(won).map(m => plClub(m[side(m)].team)).filter(c => c != null)).size;
  let rated; const rating = () => rated ||= new Map(eloAll().log.map(z => [z.m.id, z.e.get(u)]));
  const list = [
    'Alapok',
    ['Első vér', 'Nyerj egy meccset', 1, count(won)], ['Sorozatgyilkos', 'Nyerj 3 meccset zsinórban', 3, streak(won)], ['Megállíthatatlan', 'Nyerj 10 meccset zsinórban', 10, streak(won)],
    ['Fal', 'Nyerj kapott gól nélkül', 1, count(m => won(m) && m[op(m)].goals === 0)], ['Betonvédelem', '5 meccs kapott gól nélkül', 5, count(m => m[op(m)].goals === 0)],
    ['Gólzápor', 'Lőj 5 gólt egy meccsen', 1, count(m => m[me(m)].goals >= 5)], ['Megalázás', 'Nyerj legalább 5 góllal', 1, count(m => m[me(m)].goals - m[op(m)].goals >= 5)],
    ['Mesterhármas', 'Egy játékosod lőjön 3 gólt egy meccsen', 1, count(hat)], ['Gólgyáros', 'Lőj összesen 50 gólt', 50, sum(m => m[me(m)].goals)],
    ['Feltámadás', 'Nyerj hátrányból', 1, count(m => won(m) && flow(m)?.some(f => f[me(m)] < f[op(m)]))],
    ['Az utolsó percben', 'Lőj győztes gólt a 85. perc után', 1, count(m => { const f = flow(m), g = f?.find(z => z[me(m)] === m[op(m)].goals + 1 && z.e.side === me(m)); return won(m) && !!g && g.t >= 85; })],
    ['Maratonista', 'Nyerj hosszabbításban', 1, count(m => won(m) && extraTime(m))], ['Dávid', 'Verj meg egy legalább 4 OVR-rel erősebb csapatot', 1, count(m => won(m) && gapOf(m)?.gap <= -4)],
    ['Filléres csapat', 'Nyerj 75-ös OVR alatti csapattal', 1, count(m => won(m) && gapOf(m)?.own < 75)], ['Rablás', 'Nyerj legalább 0,5-del kevesebb xG-vel', 1, count(m => won(m) && stat(m, op(m), 'Várható gól (xG)') != null && stat(m, me(m), 'Várható gól (xG)') != null && stat(m, op(m), 'Várható gól (xG)') - x(m, 'Várható gól (xG)') >= .5)],
    ['Úriember', '3 meccs zsinórban piros lap nélkül', 3, streak(m => !cardCount(m, me(m), 'red'))], ['Szent', 'Nyerj egyetlen lap nélkül', 1, count(m => won(m) && !cardCount(m, me(m), 'red') && !cardCount(m, me(m), 'yellow'))],
    ['Tiki-taka', '85% passzpontosság egy meccsen', 1, count(m => x(m, 'Passzpontosság %') >= 85)], ['Csavarmester', '10 csavart gól', 10, sum(m => x(m, 'Csavart lövésből gól'))],
    ['Távoli bomba', 'Gól a 16-oson kívülről', 1, sum(m => x(m, 'Gólok a 16-oson kívül'))], ['Világjáró', 'Nyerj 10 különböző csapattal', 10, ms => new Set(ms.filter(won).map(m => key(m[me(m)].team))).size],
    'Gólok',
    ['Százas klub', 'Lőj összesen 100 gólt', 100, sum(gf)], ['Kézilabda', 'Nyerj olyan meccset, ahol összesen legalább 10 gól esett', 1, count(m => won(m) && gf(m) + ga(m) >= 10)],
    ['Bemelegítés minek?', 'Lőj gólt az első 5 percben', 1, count(m => evs(m, me(m), 'goal').some(e => minute(e) != null && minute(e) <= 5))],
    ['Még le se ült', 'Lőj két gólt 3 percen belül', 1, count(m => { const t = sorted(evs(m, me(m), 'goal')).map(minute).filter(z => z != null); return t.some((z, i) => i && z - t[i - 1] <= 3); })],
    ['Hagyjál másnak is', 'Egy játékosod lőjön 5 gólt egy meccsen', 1, some(g => g.goals >= 5)], ['Magánszám', 'Egy játékosod lője a csapat összes gólját, legalább hármat', 1, count(m => mine(m).some(g => g.goals >= 3 && g.goals === gf(m)))],
    ['Mindenki sorra kerül', '5 különböző gólszerző egy meccsen', 1, count(m => mine(m).filter(g => g.goals).length >= 5)], ['Rossz helyen áll, jó helyre lő', 'Lőj gólt védővel', 1, some(g => g.goals && /^(L|R)?C?B$|^[LR]WB$/.test(g.pos || ''))],
    ['Eltévedt kapus', 'Lőj gólt a kapusoddal', 1, some(g => g.goals && g.pos === 'GK')], ['Kobakkal', 'Lőj fejesgólt', 1, sum(m => x(m, 'Fejesgólok'))], ['Pimasz', 'Lőj gólt emelésből', 1, sum(m => x(m, 'Emelésből gól'))],
    ['Le se tette', 'Lőj kapásgólt', 1, sum(m => x(m, 'Kapásgólok'))], ['Hálószaggató', 'Lőj gólt erőlövésből', 1, sum(m => x(m, 'Erőlövésből gól'))], ['Ezt gyakoroltuk', '5 gól pontrúgásból', 5, sum(m => x(m, 'Pontrúgásgólok'))],
    ['Hidegvér', 'Lőj gólt tizenegyesből', 1, count(m => evs(m, me(m), 'goal').some(e => e.penalty))], ['Köszi, tesó', 'Az ellenfél lőjön öngólt neked', 1, count(m => evs(m, me(m), 'goal').some(e => e.own_goal))],
    'Meccsek és sorozatok',
    ['Hajszálon', 'Nyerj 5 meccset egyetlen góllal', 5, count(m => won(m) && gf(m) - ga(m) === 1)], ['Tűzoltó', 'Nyerj kétgólos hátrányból', 1, count(m => won(m) && lead(m, op(m), me(m)) >= 2)],
    ['Ünneprontó', 'Szakítsd meg a másik legalább 3 meccses győzelmi sorozatát', 1, count(m => won(m) && foeRun(m))],
    ['Na most figyelj', 'Nyerj rögtön egy legalább 4 gólos vereség után', 1, after((m, prev) => won(m) && ga(prev) - gf(prev) >= 4)], ['Kesztyűs kéz', 'Nyerj tizenegyespárbajt', 1, count(m => won(m) && m.home.pens != null)],
    ['Six seven', '6–7 vagy 7–6 legyen a végeredmény, mindketten megkapjátok', 1, count(m => Math.min(gf(m), ga(m)) === 6 && Math.max(gf(m), ga(m)) === 7)],
    ['Békegalamb', 'Játsszatok döntetlent', 1, count(m => winner(m) == null)], ['Bérletes', 'Játssz 10 meccset egy este', 10, most(ms => evenings(ms).map(e => e.length))], ['Menj haza', 'Nyerj 7 meccset egy este', 7, most(ms => evenings(ms).map(e => e.filter(won).length))],
    ['Holnap meló', 'Nyerj este 11 után', 1, count(m => won(m) && (h => h >= 23 || h < 5)(new Date(m.played_at).getHours()))], ['Nincs jobb dolgunk', 'Játssz 100 meccset', 100, ms => ms.length],
    'Taktika',
    ['Buszsofőr', 'Nyerj legfeljebb 45% labdabirtoklással', 1, count(m => won(m) && has(m, 'Labdabirtoklás %') && x(m, 'Labdabirtoklás %') <= 45)], ['Az én labdám', '57% labdabirtoklás egy meccsen', 1, count(m => x(m, 'Labdabirtoklás %') >= 57)],
    ['Spórolós', 'Nyerj legfeljebb 6 lövésből', 1, count(m => won(m) && has(m, 'Lövések') && x(m, 'Lövések') <= 6)], ['Mesterlövész', '90% lövéspontosság legalább 8 lövésből', 1, count(m => x(m, 'Lövések') >= 8 && x(m, 'Lövéspontosság %') >= 90)],
    ['Polip', '8 védés egy meccsen', 1, count(m => x(m, 'Védések') >= 8)], ['Zsebtolvaj', '25 labdaszerzés egy meccsen', 1, count(m => x(m, 'Labdaszerzések') >= 25)], ['Minek passzolni?', 'Nyerj 80 passz alatt', 1, count(m => won(m) && has(m, 'Passzok') && x(m, 'Passzok') < 80)],
    ['Forró krumpli', '140 passz egy meccsen', 1, count(m => x(m, 'Passzok') >= 140)], ['Szögletkirály', '6 szöglet egy meccsen', 1, count(m => x(m, 'Szögletek') >= 6)],
    'Játékosok',
    ['Tízes', 'Legyen egy 10-es értékelésű játékosod', 1, some(g => g.rating >= 10)], ['Postás', 'Egy játékosod adjon 3 gólpasszt egy meccsen', 1, some(g => g.assists >= 3)], ['Aranycsere', 'Lőj gólt becserélt játékossal', 1, some(g => g.goals && g.on != null)],
    ['Bolhapiaci Messi', 'Mesterhármas legfeljebb 76-os OVR játékossal', 1, some(g => g.goals >= 3 && g.ovr && g.ovr <= 76)], ['Házi kedvenc', 'Egy játékosod lőjön összesen 10 gólt ugyanabban a csapatban', 10, most(ms => [...tally(ms, g => g.goals)])],
    ['Három tüdő', 'Egy játékosod fusson 16 km-t egy meccsen', 1, some(g => pstat(g, 'Megtett táv (km)') >= 16)],
    'Durvulás',
    ['Hentes', '5 sárga lap egy meccsen', 1, count(m => cardCount(m, me(m), 'yellow') >= 5)], ['Tízen is elég', 'Nyerj piros lappal', 1, count(m => won(m) && cardCount(m, me(m), 'red'))], ['Kártyagyűjtő', 'Gyűjts össze 50 sárga lapot', 50, sum(m => cardCount(m, me(m), 'yellow'))],
    ['Bokavadász', '7 szabálytalanság egy meccsen', 1, count(m => x(m, 'Szabálytalanságok') >= 7)], ['Fél lábbal is', 'Nyerj úgy, hogy megsérült egy játékosod', 1, count(m => won(m) && evs(m, me(m), 'injury').length)],
    'Legendás',
    ['Ezer gól', 'Lőj összesen 1000 gólt', 1000, sum(gf)], ['Családi vállalkozás', 'Játssz 1000 meccset', 1000, ms => ms.length], ['Trónfosztó', 'Nyerj 250 meccset', 250, count(won)],
    ['Bunker', '50 meccs kapott gól nélkül', 50, count(m => ga(m) === 0)], ['Kalaposmester', 'Szerezz mesterhármast 100 meccsen', 100, count(hat)],
    ['Klublegenda', 'Egy játékosod lőjön összesen 100 gólt ugyanabban a csapatban', 100, ms => Math.max(0, ...tally(ms, g => g.goals))],
    ['Az egész liga', 'Nyerj mind a 20 Premier League-csapattal', 20, ms => plWins(ms, me)], ['Mindenkit megvertem', 'Győzd le mind a 20 Premier League-csapatot', 20, ms => plWins(ms, op)],
    ['Világutazó', 'Nyerj 50 különböző csapattal', 50, ms => new Set(ms.filter(won).map(m => key(m[me(m)].team))).size],
    ['Nagymester', 'Érd el az 1500 Élő-pontot', 1500, ms => Math.floor(Math.max(0, ...ms.map(m => rating().get(m.id))))],
    ['Legyőzhetetlen', 'Nyerj 30 meccset zsinórban', 30, streak(won)], ['Tökéletes este', 'Nyerj 15 meccset zsinórban egyetlen este', 15, most(ms => evenings(ms).map(streak(won)))],
    ['Áthatolhatatlan', '5 meccs zsinórban kapott gól nélkül', 5, streak(m => ga(m) === 0)], ['Történelmi', 'Nyerj legalább 12 góllal', 1, count(m => gf(m) - ga(m) >= 12)],
    ['Nem evilági', 'Egy játékosod lőjön 10 gólt egy meccsen', 1, some(g => g.goals >= 10)], ['Halottaiból', 'Nyerj négygólos hátrányból', 1, count(m => won(m) && lead(m, op(m), me(m)) >= 4)],
    ['Lehetetlen küldetés', 'Verj meg egy legalább 12 OVR-rel erősebb csapatot', 1, count(m => won(m) && gapOf(m)?.gap <= -12)], ['Nyolc ember', 'Nyerj három piros lappal', 1, count(m => won(m) && cardCount(m, me(m), 'red') >= 3)],
    ['Egy golyó', 'Nyerj egyetlen lövéssel', 1, count(m => won(m) && x(m, 'Lövések') === 1)], ['Sebészi pontosság', '97% passzpontosság legalább 100 passzból', 1, count(m => x(m, 'Passzpontosság %') >= 97 && x(m, 'Passzok') >= 100)],
    ['Csillagos tizenegy', '8 játékosod kapjon legalább 9-es értékelést egy meccsen', 1, count(m => mine(m).filter(g => g.rating >= 9).length >= 8)], ['Őrült kapus', 'Lőj mesterhármast a kapusoddal', 1, some(g => g.goals >= 3 && g.pos === 'GK')],
    'Szégyenfal',
    ['Edzőváltás', 'Kapj ki legalább 5 góllal', 1, count(m => ga(m) - gf(m) >= 5)], ['Kontroller a falon', 'Kapj ki legalább 7 góllal', 1, count(m => ga(m) - gf(m) >= 7)], ['Biztos lemerült', 'Kapj ki 5 meccsen zsinórban', 5, streak(lost)],
    ['Már ünnepeltem', 'Kapj ki kétgólos előnyből', 1, count(m => lost(m) && lead(m, me(m), op(m)) >= 2)], ['A script volt', 'Kapj ki legalább 0,5-del több xG-vel', 1, count(m => lost(m) && has(m, XG) && stat(m, op(m), XG) != null && x(m, XG) - stat(m, op(m), XG) >= .5)],
    ['Góliát', 'Kapj ki legalább 4 OVR-rel erősebb csapattal', 1, count(m => lost(m) && gapOf(m)?.gap >= 4)], ['Hősi halál', 'Kapj ki úgy, hogy volt mesterhármasod', 1, count(m => lost(m) && hat(m))], ['Kapu? Milyen kapu?', 'Ne lőj gólt egy meccsen', 1, count(m => gf(m) === 0)],
    ['Átjáróház', 'Kapj összesen 100 gólt', 100, sum(ga)], ['Drága díszlet', 'Egy legalább 85-ös OVR játékosod kapjon 6 alatti értékelést', 1, some(g => g.ovr >= 85 && g.rating != null && g.rating < 6)],
    ['Rossz kapu', 'Lőj öngólt', 1, count(m => evs(m, op(m), 'goal').some(e => e.own_goal))], ['Partjelző barátja', '4 les egy meccsen', 1, count(m => x(m, 'Lesek') >= 4)]];
  let cat = '';
  const out = list.flatMap(row => { if (typeof row === 'string') { cat = row; return []; } const [name, desc, goal, f] = row, have = f(all); let when = null; if (have >= goal) when = all.find((m, i) => f(all.slice(0, i + 1)) >= goal); return { cat, name, desc, goal, have: Math.min(have, goal), when }; });
  // a legvégső: minden más, a Szégyenfal nélkül
  const rest = out.filter(z => z.cat !== 'Szégyenfal'), got = rest.filter(z => z.when), end = rest.findLastIndex(z => z.cat === 'Legendás');
  out.splice(out.indexOf(rest[end]) + 1, 0, { cat: 'Legendás', name: 'Platina', desc: 'Szerezd meg az összes többi trófeát, a Szégyenfalat nem számítva', goal: rest.length, have: got.length, when: got.length === rest.length ? all.find(m => m.id === got.reduce((a, b) => all.indexOf(b.when) > all.indexOf(a) ? b.when : a, got[0].when).id) : null });
  return out;
}
let trophyHidden = []; // akiket kikapcsoltál; az új játékos így magától megjelenik
try { trophyHidden = JSON.parse(localStorage.getItem('fc-trophies')) || []; } catch { /* privát ablakban nincs tároló */ }
function trophyPick(id) { // null = mindenki
  trophyHidden = id == null ? [] : trophyHidden.includes(id) ? trophyHidden.filter(x => x !== id) : [...trophyHidden, id];
  try { localStorage.setItem('fc-trophies', JSON.stringify(trophyHidden)); } catch { /* csak eddig a betöltésig él */ }
}
function trophyPage() {
  if (!D.all.length) return empty();
  const who = D.players.map((p, i) => ({ ...p, i })).filter(p => !trophyHidden.includes(p.id)), t = who.map(p => trophies(p.id)), dot = i => `<i class="dot" style="background:var(--u${i})"></i>`;
  const picker = `<div class="row picks" role="group" aria-label="Kiknek a trófeái"><span class="muted">Kiknek a trófeái?</span>${D.players.map((p, i) => `<button type="button" data-trophy="${p.id}" aria-pressed="${!trophyHidden.includes(p.id)}">${dot(i)}${esc(p.name)}</button>`).join('')}${who.length < D.players.length ? '<button type="button" data-trophy="">Mindenki</button>' : ''}</div>`;
  const got = l => l.filter(x => x.when).length, cell = x => x.when ? `<a class="cup" href="#meccs/${x.when.id}">🏆 <small>${esc(date(x.when.played_at))}</small></a>` : x.goal > 1 ? `<span class="muted">${x.have} / ${x.goal}</span>` : '<span class="muted">Még nincs meg</span>';
  const head = `<h1>Trófeák</h1>${picker}`; if (!who.length) return `${head}<section class="card"><p class="muted" style="margin:0">Válassz ki legalább egy embert.</p></section>`;
  return `${head}<section class="card"><div class="scroll"><table class="trophies" style="--w:${Math.min(21, Math.floor(62 / who.length))}%"><tr><th>Kihívás</th>${who.map((p, k) => `<th>${dot(p.i)}${esc(p.name)} (${got(t[k])}/${t[k].length})</th>`).join('')}</tr>${t[0].map((a, i) => `${a.cat !== t[0][i - 1]?.cat ? `<tr class="cat"><th>${a.cat}</th>${t.map(l => { const c = l.filter(x => x.cat === a.cat); return `<th>${got(c)} / ${c.length}</th>`; }).join('')}</tr>` : ''}<tr><td><div class="trophy">${pixel(a.name, t.some(l => l[i].when))}<div><b>${a.name}</b><small>${a.desc}</small></div></div></td>${t.map(l => `<td>${cell(l[i])}</td>`).join('')}</tr>`).join('')}</table></div>
  <p class="muted small" style="margin-bottom:0">Mindenkinek az összes meccse számít, bárki ellen játszotta.</p></section>`;
}

/* ---------- az este képe ---------- */
function evenings(ms = D.matches) { const out = []; ms.forEach((m, i) => { if (!i || new Date(m.played_at) - new Date(ms[i - 1].played_at) >= 216e5) out.push([]); out.at(-1).push(m); }); return out; }
const day = m => new Date(m.played_at).toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
function eveningPage(id) {
  const ev = evenings(); if (!ev.length) return empty();
  const i = ev[id] ? +id : ev.length - 1; setTimeout(() => drawEvening(ev[i]).catch(x => toast('Nem sikerült a kép: ' + x.message)));
  return `<div class="row between"><h1>Esti összefoglaló</h1><div class="row filters"><select data-evening aria-label="Alkalom">${ev.map((e, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(day(e[0]))}, ${e.length} meccs</option>`).reverse().join('')}</select><button class="primary" id="evsave" disabled>Kép letöltése</button></div></div><section class="card"><canvas id="evening" role="img" aria-label="Az este összefoglaló képe"></canvas></section>`;
}
async function artImg(path) { if (!path) return null; try { return await loadImg(artUrl(path)); } catch { if (SITE) return null; try { const p = '/art/' + path; if (!made.has(p)) { const j = artQueue.then(() => makeArt(p)); made.set(p, j); artQueue = j.catch(() => 0); } return await loadImg(await made.get(p)); } catch { return null; } } }
async function drawEvening(ms) {
  const c = $('#evening'), g = c.getContext('2d'), X = 60, WD = 1080, css = getComputedStyle(document.documentElement), col = v => css.getPropertyValue(v).trim(), N = D.names;
  const games = playerRows(ms).flatMap(p => p.games).filter(x => x.rating != null), pts = x => x.rating * 10 + x.goals * 3 + x.assists * 2 + (x.potm ? 5 : 0);
  const hero = [...games].sort((a, b) => pts(b) - pts(a))[0], bad = [...games].sort((a, b) => a.rating - b.rating || (b.ovr ?? 0) - (a.ovr ?? 0)), flop = bad[0], loss = [...ms].filter(m => winner(m) != null).sort((a, b) => Math.abs(b.home.goals - b.away.goals) - Math.abs(a.home.goals - a.away.goals))[0];
  const field = lineOf(flop?.pos || '') === 'gk' ? bad.find(g => ![null, 'gk'].includes(lineOf(g.pos || ''))) : null; // ha kapus a csalódás, kell egy mezőnyjátékos is
  const src = x => x && faceOf(x.name, x.m[x.s].team).src, crestImg = async t => { for (let c, last; (c = crestSrc(t)) && c !== last; last = c) { const i = await artImg(c); if (i) return i; } return null; };
  const [hi, fi, mi] = [await artImg(src(hero)), await artImg(src(flop)), await artImg(src(field))], cr = new Map; for (const m of ms) for (const s of SIDES) if (!cr.has(key(m[s].team))) cr.set(key(m[s].team), await crestImg(m[s].team));
  if (!c.isConnected) return;
  const ROW = 58, top = 400, cards = top + ms.length * ROW + 40, below = cards + (hero ? 270 : 0) + (field ? 270 : 0), H = below + (loss ? 130 : 0) + 50;
  c.width = WD; c.height = H;
  const font = (s, w = 400) => g.font = `${w} ${s}px system-ui,"Segoe UI",sans-serif`;
  const text = (t, x, y, s, w, fill = col('--text'), align = 'left', max = 960) => { font(s, w); g.fillStyle = fill; g.textAlign = align; while (g.measureText(t).width > max && s > 14) font(--s, w); g.fillText(t, x, y, max); };
  const box = (x, y, w, h) => { g.fillStyle = col('--panel'); g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill(); };
  const round = (i, x, y, d) => { if (!i) return; g.save(); g.beginPath(); g.arc(x + d / 2, y + d / 2, d / 2, 0, 7); g.clip(); g.drawImage(i, x, y, d, d); g.restore(); };
  g.fillStyle = col('--page'); g.fillRect(0, 0, WD, H);
  for (const [x, clr] of [[0, '#1d3044'], [WD, '#17402b']]) { const r = g.createRadialGradient(x, 0, 0, x, 0, 700); r.addColorStop(0, clr); r.addColorStop(1, 'transparent'); g.fillStyle = r; g.fillRect(0, 0, WD, H); }
  const w = [0, 1].map(u => ms.filter(m => winner(m) === u).length), gf = [0, 1].map(u => ms.reduce((n, m) => n + m[sideOf(m, u)].goals, 0)), dr = ms.length - w[0] - w[1];
  text(day(ms[0]), WD / 2, 80, 28, 400, col('--muted'), 'center');
  for (const u of [0, 1]) { const x = u ? 810 : 270; g.fillStyle = col('--u' + u); g.fillRect(x - 60, 292, 120, 5); text(N[u], x, 145, 40, 700, undefined, 'center', 420); text(String(w[u]), x, 275, 130, 800, undefined, 'center'); }
  text(dr ? `${dr} döntetlen` : 'győzelem', WD / 2, 235, 26, 400, col('--muted'), 'center'); text(`Gólok: ${gf[0]}–${gf[1]}`, WD / 2, 345, 28, 600, undefined, 'center');
  ms.forEach((m, i) => { // bal oldalon mindig az első játékos csapata
    const y = top + i * ROW, a = sideOf(m, 0), b = sideOf(m, 1), win = winner(m);
    if (i % 2 === 0) { g.fillStyle = '#ffffff0b'; g.fillRect(X, y, 960, ROW); }
    text(m[a].team, 390, y + 38, 26, win === 0 ? 700 : 400, win === 0 ? undefined : col('--muted'), 'right', 320); text(m[b].team, 690, y + 38, 26, win === 1 ? 700 : 400, win === 1 ? undefined : col('--muted'), 'left', 320);
    round(cr.get(key(m[a].team)), 398, y + 4, 50); round(cr.get(key(m[b].team)), 632, y + 4, 50);
    text(`${m[a].goals}–${m[b].goals}`, WD / 2, y + 40, 32, 800, undefined, 'center'); if (win != null) { g.fillStyle = col('--u' + win); g.fillRect(win ? 1014 : X, y, 6, ROW); }
  });
  const person = (x, title, p, img, cy = cards, w = 470) => {
    box(x, cy, w, 240); if (img) { g.save(); g.beginPath(); g.roundRect(x + 24, cy + 58, 120, 158, 10); g.clip(); const k = Math.max(120 / img.width, 158 / img.height); g.drawImage(img, x + 84 - img.width * k / 2, cy + 58, img.width * k, img.height * k); g.restore(); } else { g.fillStyle = '#ffffff14'; g.fillRect(x + 24, cy + 58, 120, 158); text(initials(p.name), x + 84, cy + 152, 40, 700, col('--muted'), 'center'); }
    text(title, x + 24, cy + 40, 22, 600, col('--muted')); text(p.name, x + 168, cy + 92, 32, 700, undefined, 'left', w - 190); text(`${p.m.who[p.s]}, ${p.m[p.s].team}`, x + 168, cy + 126, 22, 400, col('--muted'), 'left', w - 190);
    text(fmt(p.rating), x + 168, cy + 188, 48, 800, col({ top: '--top', good: '--good', mid: '--mid', low: '--low', bad: '--badr' }[grade(p.rating)])); text(`${p.goals} gól, ${p.assists} gólpassz${p.ovr ? ', OVR ' + p.ovr : ''}`, x + 168, cy + 216, 20, 400, col('--muted'), 'left', w - 190);
  };
  if (hero) { person(X, 'Az este embere', hero, hi); person(550, 'Az este csalódása', flop, fi); }
  if (field) person(X, 'Az este csalódása a mezőnyben', field, mi, cards + 270, 960);
  if (loss) { const y = below, l = loss.who[other(winSide(loss))]; box(X, y, 960, 100); text('A legnagyobb égés', X + 24, y + 38, 22, 600, col('--muted')); text(`${l}: ${loss.home.team} ${scoreText(loss)} ${loss.away.team}`, X + 24, y + 76, 28, 700, undefined, 'left', 900); }
  text('FC Napló', WD - X, H - 18, 18, 600, col('--muted'), 'right'); $('#evsave').disabled = false;
}

/* ---------- a hónap öve ---------- */
// Minden hónapnak saját öve van: név, pixelkép, szíj színe, lemez színe, mottó.
const BELTS = [
  ['Fagyos Kontroller', 'ice', '#17415f', '#cfeeff', 'Januárban nemcsak a csatárok fagynak le.'],
  ['Szalagos Fánk', 'donut', '#7a2f55', '#ffc9e2', 'Farsangi öv. Aki elveszti, annak marad a lyuk.'],
  ['Márciusi Ifjú', 'cockade', '#1e4d2f', '#ffffff', 'Itt az idő, most vagy soha.'],
  ['Bolondok Öve', 'jester', '#4b2f86', '#ffe27a', 'Április végéig nevet, akin rajta marad.'],
  ['Virslikirály', 'sausage', '#7c2a1c', '#ffd9a0', 'Mustárral adjuk át, kenyér nélkül.'],
  ['Vakáció Ura', 'shades', '#0d6275', '#ffe98a', 'Bizonyítvány helyett.'],
  ['Hőguta', 'sun', '#9a3412', '#bfe6ff', 'Július, 38 fok, zárt ablak, két kontroller.'],
  ['Tűzijáték', 'firework', '#1b2560', '#ffd3a1', 'Augusztus 20-a után is durran.'],
  ['Pótvizsga', 'exam', '#5b4636', '#f4ecd8', 'Szeptemberben mindenki kap még egy esélyt.'],
  ['Tökfej', 'pumpkin', '#3a2147', '#ffb066', 'Október legijesztőbb derékszíja.'],
  ['Ködlámpa', 'fog', '#38434d', '#ffe9a8', 'Novemberben úgysem lát senki semmit.'],
  ['Arany Bejgli', 'bejgli', '#14532d', '#ffd98a', 'Diós vagy mákos, de csak egy derékra fér fel.'],
];
const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
const DAY = 864e5, BELT_IDLE = 14; // ennyi nap kihagyás után elvész az öv, ha közben a többiek játszanak
const seasonAt = t => { const d = new Date(t - 5 * 36e5); return d.getFullYear() * 12 + d.getMonth(); }; // hajnal 5-ig még az előző nap számít
const seasonEnd = s => +new Date(Math.floor(s / 12), s % 12 + 1, 1, 5), seasonName = s => `${Math.floor(s / 12)}. ${MONTHS[s % 12]}`;
const time = m => +new Date(m.played_at);
let C = {}; // betöltésenként egyszer számolt dolgok
const once = (k, f) => C[k] ??= f();
const who = id => { const i = D.players.findIndex(p => p.id === id); return `<i class="dot" style="background:var(--u${i})"></i>${esc(nameOf(id))}`; };
function belts(ms) { // havonta egy szezon: uralkodások, és meccsenként az, hogy mi történt az övvel
  return once(ms ? 'belts0' : 'belts', () => {
    const seasons = [], at = new Map;
    for (const m of ms || D.all) {
      const s = seasonAt(time(m)), t = time(m), two = [m.home_user, m.away_user], w = winner(m);
      let b = seasons.at(-1); if (b?.s !== s) seasons.push(b = { s, reigns: [], n: 0, last: new Map });
      let r = b.reigns.at(-1), lost = false; b.n++;
      if (r && !two.includes(r.u) && t - b.last.get(r.u) > BELT_IDLE * DAY) { r.to = m; r.idle = lost = true; r = null; } else if (r?.to) r = null;
      const take = (type, from) => { b.reigns.push({ u: w, from: m, def: 0, to: null }); at.set(m.id, { s, type, u: w, from }); };
      if (!r) { if (w != null) take(lost ? 'vacant' : 'first'); }
      else if (two.includes(r.u)) { if (w == null || w === r.u) { r.def++; at.set(m.id, { s, type: 'kept', u: r.u, def: r.def }); } else { r.to = m; take('change', r.u); } }
      two.forEach(u => b.last.set(u, t));
    }
    const now = seasonAt(Date.now());
    for (const b of seasons) { const r = b.reigns.at(-1); b.over = b.s < now; b.holder = r && !r.idle ? r.u : null; b.champ = b.over ? b.holder : null; for (const x of b.reigns) x.days = ((x.to ? time(x.to) : Math.min(Date.now(), seasonEnd(b.s))) - time(x.from)) / DAY; }
    return { seasons, at };
  });
}
function beltArt(i, on = true) { // on: van már gazdája
  const [name, pic, strap, plate] = BELTS[i], id = `bp${i}${on ? '' : 'x'}`;
  return `<svg class="belt${on ? '' : ' off'}" viewBox="0 0 320 120" role="img" aria-label="${esc(name)}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3bf"/><stop offset=".45" stop-color="#e0a92e"/><stop offset="1" stop-color="#8a5a10"/></linearGradient></defs>
  <path d="M0 38 Q160 22 320 38 V86 Q160 102 0 86Z" fill="${strap}"/><path d="M4 45 Q160 29 316 45 M4 79 Q160 95 316 79" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="5 4"/>
  ${[52, 268].map(x => `<rect x="${x - 23}" y="36" width="46" height="50" rx="9" fill="url(#${id})"/><rect x="${x - 17}" y="42" width="34" height="38" rx="6" fill="${strap}"/><path d="M${x} 48l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="url(#${id})"/>`).join('')}
  <ellipse cx="160" cy="61" rx="72" ry="57" fill="url(#${id})"/><ellipse cx="160" cy="61" rx="63" ry="48" fill="${strap}"/><ellipse cx="160" cy="61" rx="58" ry="43" fill="${plate}"/><svg x="129" y="30" width="62" height="62" viewBox="0 0 10 10" shape-rendering="crispEdges">${pixRects(pic)}</svg></svg>`;
}
const days = n => n < 1 / 24 ? `${Math.max(1, Math.round(n * 1440))} perc` : n < 1 ? `${Math.round(n * 24)} óra` : `${Math.round(n)} nap`;
function beltStrip() { // kis sáv az áttekintésen
  const b = belts().seasons.at(-1); if (!b || b.over || b.holder == null) return '';
  const r = b.reigns.at(-1), left = Math.ceil((seasonEnd(b.s) - Date.now()) / DAY);
  return `<a class="card beltstrip" href="#ov">${beltArt(b.s % 12)}<div><small>A hónap öve: ${esc(BELTS[b.s % 12][0])}</small><b>${who(r.u)}</b><small>${r.def ? `${r.def} sikeres védés` : 'Még nem kellett megvédenie'}, ${left <= 1 ? 'ma dől el, kié marad' : `még ${left} nap a hónap végéig`}</small></div></a>`;
}
function beltPage(id) {
  const B = belts().seasons, now = seasonAt(Date.now()), cur = B.find(b => b.s === +id) || B.find(b => b.s === now) || { s: now, reigns: [], n: 0, holder: null };
  const i = cur.s % 12, y = Math.floor(cur.s / 12), r = cur.holder != null ? cur.reigns.at(-1) : null, left = Math.ceil((seasonEnd(cur.s) - Date.now()) / DAY), live = cur.s === now;
  const title = m => `<a href="#meccs/${m.id}">${esc(m.home.team)} ${scoreText(m)} ${esc(m.away.team)}</a>`;
  const years = [...new Set([...B.map(b => Math.floor(b.s / 12)), Math.floor(now / 12)])].sort();
  const all = B.flatMap(b => b.reigns), rec = D.players.map(p => { const x = all.filter(q => q.u === p.id); return { p, won: B.filter(b => b.champ === p.id).length, took: x.length, def: x.reduce((n, q) => n + q.def, 0), best: Math.max(0, ...x.map(q => q.def)), days: Math.max(0, ...x.map(q => q.days)) }; }).filter(x => x.took).sort((a, b) => b.won - a.won || b.def - a.def);
  return `<h1>Az öv</h1><section class="card belthero"><div class="beltbig">${beltArt(i, r || live)}</div><div><small>${seasonName(cur.s)}</small><h2>${esc(BELTS[i][0])}</h2><p class="muted">${esc(BELTS[i][4])}</p>
  ${r ? `<div class="big">${who(r.u)}</div><p>${live ? `${cap(days(r.days))} óta nála van, ${r.def ? `${r.def} alkalommal védte meg` : 'még nem kellett megvédenie'}. ${left <= 1 ? 'Ma este dől el, kié marad.' : `Még ${left} nap a hónap végéig.`}` : `A hónap bajnoka. ${r.def ? `A végén ${r.def} sikeres védéssel tartotta meg.` : 'Az utolsó pillanatban szerezte meg.'}`}</p>` : `<p>${live ? 'Gazdátlan. A hónap következő győztese viszi el.' : 'Ebben a hónapban nem lett gazdája.'}</p>`}</div></section>
  ${cur.reigns.length ? `<section class="card"><h2>Kinél járt ebben a hónapban?</h2><div class="scroll"><table><tr><th>Kinél</th><th>Itt szerezte meg</th><th class="n">Védés</th><th class="n">Meddig</th></tr>${[...cur.reigns].reverse().map(x => `<tr><td>${who(x.u)}</td><td>${title(x.from)} <small>${esc(date(x.from.played_at))}</small></td><td class="n">${x.def}</td><td class="n">${x === r && live ? 'most is nála' : x.idle ? 'kihagyás miatt elvesztette' : days(x.days)}</td></tr>`).join('')}</table></div></section>` : ''}
  <section class="card"><div class="row between" style="margin-bottom:14px"><h2 style="margin:0">Bajnokok, ${y}</h2><div class="row">${years.map(v => { const to = B.findLast(b => Math.floor(b.s / 12) === v)?.s ?? now; return `<a class="btn" ${v === y ? 'aria-current="true"' : ''} href="#ov/${to}">${v}</a>`; }).join('')}</div></div>
  <div class="beltwall">${BELTS.map((b, k) => { const s = y * 12 + k, x = B.find(q => q.s === s), in_ = `${beltArt(k, x?.holder != null)}<small>${MONTHS[k]}</small><b>${esc(b[0])}</b><span>${x?.champ != null ? who(x.champ) : x?.holder != null ? `most ${who(x.holder)}` : `<span class="muted">${s < (B[0]?.s ?? now) ? 'még nem volt napló' : s < now ? 'nem volt gazdája' : s === now ? 'gazdátlan' : 'később'}</span>`}</span>`; return x ? `<a href="#ov/${s}" ${s === cur.s ? 'aria-current="true"' : ''}>${in_}</a>` : `<div>${in_}</div>`; }).join('')}</div></section>
  ${rec.length ? `<section class="card"><h2>Örök rekordok</h2><div class="scroll"><table><tr><th>Játékos</th><th class="n">Megnyert öv</th><th class="n">Hányszor szerezte meg</th><th class="n">Összes védés</th><th class="n">Legtöbb védés egyhuzamban</th><th class="n">Leghosszabb uralkodás</th></tr>${rec.map(x => `<tr><td>${who(x.p.id)}</td><td class="n score">${x.won}</td><td class="n">${x.took}</td><td class="n">${x.def}</td><td class="n">${x.best}</td><td class="n">${days(x.days)}</td></tr>`).join('')}</table></div></section>` : ''}
  <section class="card"><h2>Szabályok</h2><ul class="why"><li>Minden hónap elején gazdátlan az öv, az első győztes viszi el.</li><li>Aki legyőzi a birtokosát, azé lesz. Döntetlennél marad, tizenegyespárbajnál a győztes viszi.</li><li>Akinél a hónap végén van, az a hónap bajnoka. Az éjszakába nyúló este hajnali 5-ig még az előző naphoz számít.</li><li>Ha a birtokosa több mint ${BELT_IDLE} napig nem játszik, a többiek következő győztese kapja meg.</li></ul></section>`;
}

/* ---------- mentés utáni ünneplés ---------- */
let sound = true;
try { sound = localStorage.getItem('fc-sound') !== '0'; } catch { /* privát ablakban nincs tároló */ }
function jingle(n) { // régi játékgépes dallam, trófeánként egy hanggal hosszabb
  if (!sound) return;
  try {
    const a = jingle.a ??= new AudioContext, t0 = a.currentTime + .05; a.resume();
    [523, 659, 784, 1047, 1319, 1568].slice(0, Math.min(6, 3 + n)).forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(), t = t0 + i * .1; o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.0008, t + .28); o.connect(g).connect(a.destination); o.start(t); o.stop(t + .3); });
  } catch { /* hang nélkül is megy */ }
}
function celebrate(id) {
  const m = D.all.find(x => x.id === id); if (!m) return;
  const out = [], b = belts().at.get(id), cup = cupMatches().get(id);
  if (cup?.final && cup.state.champ != null) out.push([pixel('cup', true), `${nameOf(cup.state.champ)} nyerte: ${cup.cup.name}`, 'Kupagyőzelem', 'big']);
  if (b && b.type !== 'kept') out.push([beltArt(b.s % 12), b.type === 'change' ? `${nameOf(b.u)} elvette az övet` : `${nameOf(b.u)} derekán az öv`, BELTS[b.s % 12][0], 'big']);
  for (const u of [m.home_user, m.away_user]) for (const t of trophies(u)) if (t.when?.id === id) out.push([pixel(t.name, true), t.name, `${nameOf(u)}: ${t.desc}`, t.cat === 'Szégyenfal' ? 'shame' : t.cat === 'Legendás' ? 'legend' : '']);
  if (!out.length) return;
  const n = out.filter(x => x[3] !== 'big').length, d = document.createElement('dialog'); d.className = 'party'; d.setAttribute('aria-label', 'Amit ezzel a meccsel szereztetek');
  d.innerHTML = `<h2>${n ? n === 1 ? 'Új trófea!' : `${n} új trófea!` : 'Ez most ünnep!'}</h2><ul>${out.map(([pic, t, s, c], i) => `<li class="${c}" style="--i:${Math.min(i, 12)}">${pic}<div><b>${esc(t)}</b><small>${esc(s)}</small></div></li>`).join('')}</ul><form method="dialog" class="row between"><button type="button" data-sound>${sound ? 'Hang ki' : 'Hang be'}</button><button class="primary">Tovább</button></form>`;
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); jingle(out.length);
}

/* ---------- kupa ---------- */
// A szerver csak a sorsolást őrzi. A meccsek párosítás szerint, a kezdés után lejátszottak közül kerülnek a helyükre.
const CUP_FORMATS = { series: 'Párharc', final: 'Körmérkőzés és döntő', league: 'Körmérkőzés', ko: 'Egyenes kiesés' };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function roundRobin(ids) { // kör-módszer: fordulónként mindenki legfeljebb egyszer
  const p = ids.length % 2 ? [...ids, null] : [...ids], out = [];
  for (let r = 0; r < p.length - 1; r++) { out.push([...Array(p.length / 2)].map((_, i) => [p[i], p[p.length - 1 - i]]).filter(x => !x.includes(null)).map(x => r % 2 ? x.reverse() : x)); p.splice(1, 0, p.pop()); }
  return out;
}
function cupState(c) {
  const ms = D.all.filter(m => m.played_at >= c.start && !c.skip.includes(m.id)), used = new Set, where = new Map;
  // a két ember első, még fel nem használt meccse; kieséses szakaszban a döntetlen nem dönt, azt újra kell játszani
  const game = (a, b, label, { after = -1, decide = false, teams } = {}) => {
    const g = { a, b, label, teams: teams || [a, b].map(p => c.format === 'series' ? '' : c.teams[c.players.indexOf(p)] || ''), m: null, i: -1 }; if (a == null || b == null) return g;
    g.i = ms.findIndex((m, i) => i > after && !used.has(i) && [m.home_user, m.away_user].includes(a) && [m.home_user, m.away_user].includes(b) && (!decide || winner(m) != null));
    if (g.i >= 0) { used.add(g.i); g.m = ms[g.i]; g.w = winner(g.m); where.set(g.m.id, label); }
    return g;
  };
  const S = { rounds: [], table: null, champ: null, second: null, where, final: null }, last = l => Math.max(-1, ...l.map(g => g.i)), end = g => { if (g.m && g.w != null) { S.champ = g.w; S.second = g.w === g.a ? g.b : g.a; S.final = g.m.id; } };
  if (c.format === 'series') {
    const [a, b] = c.players, need = (c.best + 1) / 2, games = []; S.score = [0, 0];
    for (let k = 0; k < c.best && Math.max(...S.score) < need; k++) { const g = game(a, b, `${k + 1}. meccs`, { decide: true, teams: c.teams[k] || ['', ''], after: last(games) }); games.push(g); if (g.m) S.score[g.w === a ? 0 : 1]++; }
    S.rounds.push({ title: `${need} győzelemig`, games }); if (Math.max(...S.score) >= need) end(games.at(-1));
  } else if (c.format === 'ko') {
    let size = 1; while (size < c.players.length) size *= 2;
    const byes = size - c.players.length, slots = c.players.slice(0, byes).map(p => [p, null]); for (let i = byes; i < c.players.length; i += 2) slots.push([c.players[i], c.players[i + 1]]);
    // az erőnyerők szétosztva, hogy ne egymás ellen kezdjenek
    const free = slots.filter(s => s[1] == null), play = slots.filter(s => s[1] != null), order = []; while (free.length || play.length) { if (free.length) order.push(free.shift()); if (play.length) order.push(play.shift()); }
    const name = n => n === 1 ? 'Döntő' : n === 2 ? 'Elődöntő' : 'Negyeddöntő';
    let now = order.map(([a, b]) => b == null ? { a, b: null, bye: true, w: a, i: -1 } : game(a, b, name(size / 2), { decide: true })); S.rounds.push({ title: name(now.length), games: now });
    while (now.length > 1) { const next = []; for (let i = 0; i < now.length; i += 2) next.push(game(now[i].w ?? null, now[i + 1].w ?? null, name(now.length / 2), { decide: true, after: last([now[i], now[i + 1]]) })); now = next; S.rounds.push({ title: name(now.length), games: now }); }
    end(now[0]);
  } else {
    const rr = roundRobin(c.players), legs = c.legs === 2 ? [...rr, ...rr.map(r => r.map(([a, b]) => [b, a]))] : rr, t = new Map(c.players.map(p => [p, { p, n: 0, w: 0, d: 0, l: 0, f: 0, a: 0, pts: 0 }]));
    legs.forEach((r, i) => S.rounds.push({ title: `${i + 1}. forduló`, games: r.map(([a, b]) => game(a, b, `${i + 1}. forduló`)) }));
    const games = S.rounds.flatMap(r => r.games), full = games.every(g => g.m);
    for (const g of games) if (g.m) for (const s of SIDES) { const x = t.get(userOf(g.m, s)); x.n++; x.f += g.m[s].goals; x.a += g.m[other(s)].goals; if (g.w == null) { x.d++; x.pts++; } else if (g.w === x.p) { x.w++; x.pts += 3; } else x.l++; }
    const direct = (x, y) => games.reduce((n, g) => n + (g.m && [x.p, y.p].every(p => [g.a, g.b].includes(p)) ? g.w === x.p ? 1 : g.w === y.p ? -1 : 0 : 0), 0);
    S.table = [...t.values()].sort((x, y) => y.pts - x.pts || y.f - y.a - x.f + x.a || y.f - x.f || direct(y, x) || c.players.indexOf(x.p) - c.players.indexOf(y.p));
    if (c.format === 'final') { const g = game(full ? S.table[0].p : null, full ? S.table[1].p : null, 'Döntő', { decide: true, after: last(games) }); S.rounds.push({ title: 'Döntő', games: [g] }); end(g); }
    else if (full) { S.champ = S.table[0].p; S.second = S.table[1].p; S.final = ms[last(games)].id; }
  }
  return S;
}
const cups = () => once('cups', () => (D.cups || []).map(c => ({ c, S: cupState(c) })));
const cupMatches = () => once('cupMatches', () => { const out = new Map; for (const { c, S } of cups()) for (const [id, label] of S.where) out.set(id, { cup: c, state: S, label, final: S.final === id }); return out; });

const cupForm = { who: null, format: '', best: 3, legs: 1, teams: 'draw', name: '' };
function drawCupTeams(format, n, best) { // egyforma erejű csapatok; üres, ha nincs elég ismert
  const list = [...teamOvrs().values()].sort((a, b) => b.ovr - a.ovr), near = (k, room, from = list) => { const w = Math.min(from.length, k + room), i = Math.floor(Math.random() * (from.length - w + 1)); return shuffle(from.slice(i, i + w)).slice(0, k); };
  if (format !== 'series') return list.length < n ? [] : near(n, 3).map(t => t.name);
  if (list.length < 2) return [];
  let left = [...list]; return [...Array(best)].map(() => { if (left.length < 2) left = [...list]; const p = near(2, 2, left); left = left.filter(t => !p.includes(t)); return p.map(t => t.name); });
}
function cupNew() {
  const F = cupForm; if (!F.who) { const u = lastUsers(); F.who = [u.home_user, u.away_user]; }
  F.who = F.who.filter(id => D.players.some(p => p.id === id));
  const n = F.who.length, can = n === 2 ? ['series'] : ['final', 'league', 'ko']; if (!can.includes(F.format)) F.format = can[0];
  const matches = F.format === 'series' ? `${(F.best + 1) / 2}–${F.best} meccs` : F.format === 'ko' ? `${n - 1} meccs` : `${n * (n - 1) / 2 * F.legs + (F.format === 'final')} meccs`;
  return `<section class="card"><h2>Új kupa</h2><div class="row picks" role="group" aria-label="Kik játszanak?"><span class="muted">Kik játszanak?</span>${D.players.map(p => `<button type="button" data-cupwho="${p.id}" aria-pressed="${F.who.includes(p.id)}">${who(p.id)}</button>`).join('')}<a class="btn" href="#beallitasok">Játékos hozzáadása</a></div>
  ${n < 2 || n > 8 ? '<p class="muted">Kettőtől nyolc emberig lehet kupát játszani.</p>' : `<div class="row filters" style="margin-top:14px;align-items:end"><label class="f">Név<input data-cup="name" maxlength="40" value="${esc(F.name)}" placeholder="${esc(cupName())}"></label>
  <label class="f">Lebonyolítás<select data-cup="format">${opts(can.map(k => [k, CUP_FORMATS[k]]), F.format)}</select></label>
  ${F.format === 'series' ? `<label class="f">Hossz<select data-cup="best">${opts([[3, '2 győzelemig'], [5, '3 győzelemig'], [7, '4 győzelemig']], F.best)}</select></label>` : F.format === 'ko' ? '' : `<label class="f">Körök<select data-cup="legs">${opts([[1, 'Mindenki mindenkivel egyszer'], [2, 'Oda-vissza']], F.legs)}</select></label>`}
  <label class="f">Csapatok<select data-cup="teams">${opts([['draw', 'Sorsolt, hasonló erejű'], ['free', 'Mindenki választ']], F.teams)}</select></label><button class="primary" id="cupgo">Sorsolás és indulás</button></div><p class="muted small" style="margin-bottom:0">${matches}. Amit az indulás után egymás ellen játszotok és elmentetek, az magától a helyére kerül.</p>`}</section>`;
}
const cupName = () => `${(D.cups || []).length + 1}. Kanapé Kupa`;
function cupView({ c, S }) {
  const played = S.where.size, team = (g, i) => g.teams?.[i] ? `<small>${esc(g.teams[i])}</small>` : '';
  let k = 0;
  const gameBox = g => {
    if (g.bye) return `<div class="cg"><div class="won">${who(g.a)}</div><div class="muted small">Erőnyerő</div></div>`;
    const row = (p, i) => { const s = g.m && (g.m.home_user === p ? 'home' : 'away'); return `<div class="${g.m && g.w === p ? 'won' : g.m && g.w != null ? 'lost' : ''}">${p == null ? '<span class="muted">Még nem dőlt el</span>' : `<span class="nm">${who(p)}${team(g, i)}</span>`}<b>${s ? g.m[s].goals + (g.m[s].pens != null ? ` <small>(${g.m[s].pens})</small>` : '') : ''}</b></div>`; };
    const me = k++;
    return `<div class="cg${g.a != null && g.b != null && !g.m && S.champ == null ? ' next' : ''}">${row(g.a, 0)}${row(g.b, 1)}${g.m ? `<div class="cgfoot"><a href="#meccs/${g.m.id}">Meccs</a><a href="#ujsag/${g.m.id}">Cikk</a><button type="button" data-cupskip="${g.m.id}" data-cupid="${c.id}" title="Ez a meccs nem a kupához tartozott">Nem ide való</button></div>` : g.a != null && g.b != null ? `<div class="cgfoot"><button type="button" data-cupplay="${me}" data-cupid="${c.id}">Meccs felvétele</button></div>` : ''}</div>`;
  };
  return `<section class="card"><div class="row between"><div><small>${esc(date(c.start))}, ${CUP_FORMATS[c.format].toLowerCase()}</small><h2 style="margin:0;font-size:22px">${esc(c.name)}</h2></div><div class="row">${played ? '' : `<button type="button" data-cupredraw="${c.id}">Újrasorsolás</button>`}<button type="button" class="danger" data-cupdel="${c.id}">Törlés</button></div></div>
  ${S.champ != null ? `<div class="cupwin">${pixel('cup', true)}<div><small>Kupagyőztes</small><div class="big">${who(S.champ)}</div><small>A döntőben alulmaradt: ${esc(nameOf(S.second))}</small></div></div>`.replace('A döntőben alulmaradt', c.format === 'league' ? 'Második' : c.format === 'series' ? 'Alulmaradt' : 'A döntőben alulmaradt') : ''}
  ${S.score ? `<div class="scoreline" style="margin:16px 0"><div>${who(c.players[0])}</div><div class="big">${S.score[0]} : ${S.score[1]}</div><div>${who(c.players[1])}</div></div>` : ''}
  <div class="bracket${c.format === 'ko' ? ' ko' : ''}">${S.rounds.map(r => `<div class="round"><h3>${esc(r.title)}</h3>${r.games.map(gameBox).join('')}</div>`).join('')}</div>
  ${S.table ? `<h3>Tabella</h3><div class="scroll"><table><tr><th class="n">#</th><th>Játékos</th><th class="n">M</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">Pont</th></tr>${S.table.map((x, i) => `<tr><td class="n muted">${i + 1}</td><td><span class="nm">${who(x.p)}${c.teams.length ? `<small>${esc(c.teams[c.players.indexOf(x.p)])}</small>` : ''}</span></td><td class="n">${x.n}</td><td class="n">${x.w}</td><td class="n">${x.d}</td><td class="n">${x.l}</td><td class="n">${x.f}–${x.a}</td><td class="n score">${x.pts}</td></tr>`).join('')}</table></div>` : ''}
  <p class="muted small" style="margin-bottom:0">${c.format === 'league' ? 'Pontegyenlőségnél a gólkülönbség, a lőtt gólok, majd az egymás elleni eredmény dönt.' : (c.format === 'final' ? 'A körmérkőzésen a döntetlen egy pontot ér, a döntőben' : 'A döntetlen nem számít, azt') + ' újra kell játszani. Ha a játékban tizenegyesek döntenek, azt írjátok be a meccshez.'}</p></section>`;
}
function cupPage(id) {
  if (!D.cups) return '<h1>Kupa</h1><section class="card"><p style="margin:0">A kupához újra kell indítani a programot: Beállítások, FC Napló leállítása, aztán az asztali ikon.</p></section>';
  const all = cups(), open = all.findLast(x => x.S.champ == null), show = all.find(x => x.c.id === +id) || open || all.at(-1); // a legutóbbi győztes a következő kupáig kint marad
  const rec = D.players.map(p => { const mine = all.filter(x => x.c.players.includes(p.id)); return { p, n: mine.length, w: mine.filter(x => x.S.champ === p.id).length, s: mine.filter(x => x.S.second === p.id).length }; }).filter(x => x.n).sort((a, b) => b.w - a.w || b.s - a.s || a.n - b.n);
  return `<h1>Kupa</h1>${show ? cupView(show) : ''}${open ? '' : cupNew()}
  ${rec.length ? `<div class="grid2"><section class="card"><h2>Örökranglista</h2><div class="scroll"><table><tr><th>Játékos</th><th class="n">Kupa</th><th class="n">Második hely</th><th class="n">Indulás</th></tr>${rec.map(x => `<tr><td>${who(x.p.id)}</td><td class="n score">${x.w}</td><td class="n">${x.s}</td><td class="n">${x.n}</td></tr>`).join('')}</table></div></section>
  <section class="card"><h2>Eddigi kupák</h2><div class="scroll"><table>${[...all].reverse().map(x => `<tr class="click" data-go="#kupa/${x.c.id}"><td><a href="#kupa/${x.c.id}">${esc(x.c.name)}</a></td><td>${x.S.champ != null ? who(x.S.champ) : '<span class="muted">folyamatban</span>'}</td><td class="n muted">${esc(date(x.c.start))}</td></tr>`).join('')}</table></div></section></div>` : ''}`;
}
async function cupSave(c, id) { const r = await api(id ? 'PUT' : 'POST', '/api/cups' + (id ? '/' + id : ''), c); await load(); render(); return r; }
async function cupClick(t, d) { // igaz, ha a gomb a kupáé volt
  if (d.cupwho) { const id = +d.cupwho, w = cupForm.who; cupForm.who = w.includes(id) ? w.filter(x => x !== id) : [...w, id]; const y = scrollY; render(); scrollTo(0, y); $(`[data-cupwho="${id}"]`)?.focus(); return true; }
  const c = D.cups?.find(x => x.id === +(d.cupid || d.cupredraw || d.cupdel));
  if (t.id === 'cupgo') {
    const F = cupForm, players = shuffle(F.who), teams = F.teams === 'draw' ? drawCupTeams(F.format, players.length, F.best) : [];
    t.disabled = true; try { await cupSave({ name: F.name.trim() || cupName(), format: F.format, start: localNow(), players, best: F.best, legs: F.legs, teams, skip: [] }); F.name = ''; toast(F.teams === 'draw' && !teams.length ? 'Kész. Nincs elég ismert csapat a sorsoláshoz, ezért mindenki választ.' : 'Kész a sorsolás.'); } catch (x) { toast(x.message); t.disabled = false; }
  } else if (!c) return false;
  else if (d.cupredraw) { const players = shuffle(c.players); try { await cupSave({ ...c, players, start: localNow(), teams: c.teams.length ? drawCupTeams(c.format, players.length, c.best) : [] }, c.id); toast('Új sorsolás.'); } catch (x) { toast(x.message); } }
  else if (d.cupdel) { if (confirm(`Törlöd a kupát (${c.name})? A meccsek megmaradnak.`)) try { await api('DELETE', '/api/cups/' + c.id); await load(); location.hash === '#kupa' ? render() : location.hash = '#kupa'; toast('Kupa törölve.'); } catch (x) { toast(x.message); } }
  else if (d.cupskip) { if (confirm('Kiveszed ezt a meccset a kupából? A naplóban megmarad.')) try { await cupSave({ ...c, skip: [...c.skip, +d.cupskip] }, c.id); } catch (x) { toast(x.message); } }
  else if (d.cupplay) {
    if (dirty && !confirm('Van egy be nem mentett meccsed. Elveted, és újat kezdesz?')) return true;
    const g = cupState(c).rounds.flatMap(r => r.games).filter(g => !g.bye)[+d.cupplay]; draft = blank(); dirty = false;
    draft.home_user = g.a; draft.away_user = g.b; draft.home.team = g.teams[0]; draft.away.team = g.teams[1]; location.hash = '#uj';
  } else return false;
  return true;
}

/* ---------- újság ---------- */
// A cikkek a mentett adatokból készülnek, sablonmondatokból, internet és Claude nélkül. Amit nem tudunk a meccsről, azt nem állítjuk.
const PAPER = 'Nemzeti Kanapé';
// Magyar ragok nevekhez: a mély vagy magas alak az utolsó magánhangzókból
const vowels = n => n.toLowerCase().match(/[aáeéiíoóöőuúüű]/g) || ['e'];
let legacy = false; // az archív cikkek a régi ragozással maradnak
function harmony(n) { const v = vowels(n), l = v.at(-1); if (!legacy && /é$/i.test(n) && v.some(x => /[aáoóuú]/.test(x))) return 0; return /[aáoóuú]/.test(l) ? 0 : /[öőüű]/.test(l) ? 2 : /[ií]/.test(l) && v.some(x => /[aáoóuú]/.test(x)) ? 0 : 1; }
const endsVowel = n => /[aáeéiíoóöőuúüű]$/i.test(n), stem = n => n.replace(/a$/, 'á').replace(/e$/, 'é') + (/\p{L}$/u.test(n) ? '' : '-');
const rag = (n, back, front, round = front) => stem(n) + [back, front, round][harmony(n)];
const nak = n => rag(n, 'nak', 'nek'), nal = n => rag(n, 'nál', 'nél'), tol = n => rag(n, 'tól', 'től');
const on = n => endsVowel(n) ? stem(n) + 'n' : rag(n, 'on', 'en', 'ön');
function val(n) {
  if (endsVowel(n) || !/\p{L}$/u.test(n)) return rag(n, 'val', 'vel');
  const two = n.match(/(sz|zs|cs|gy|ly|ny|ty)$/i)?.[0], end = ['al', 'el', 'el'][harmony(n)];
  return two ? n.slice(0, -2) + two[0] + two + end : /(.)\1$/i.test(n) ? n + end : n + n.at(-1).toLowerCase() + end;
}
const NUM = ['nulla', 'egy', 'két', 'három', 'négy', 'öt', 'hat', 'hét', 'nyolc', 'kilenc', 'tíz', 'tizenegy', 'tizenkét', 'tizenhárom', 'tizennégy', 'tizenöt', 'tizenhat', 'tizenhét', 'tizennyolc', 'tizenkilenc', 'húsz'];
const TIMES = ['', 'egyszer', 'kétszer', 'háromszor', 'négyszer', 'ötször', 'hatszor', 'hétszer', 'nyolcszor', 'kilencszer', 'tízszer'];
const num = n => NUM[n] ?? String(n), cap = s => s && s[0].toLocaleUpperCase('hu') + s.slice(1);
const LANDS = { England: 'Anglia', Spain: 'Spanyolország', Germany: 'Németország', Morocco: 'Marokkó', France: 'Franciaország', Italy: 'Olaszország', Portugal: 'Portugália', Netherlands: 'Hollandia', Holland: 'Hollandia', Belgium: 'Belgium', Croatia: 'Horvátország', Hungary: 'Magyarország', Poland: 'Lengyelország', Scotland: 'Skócia', Wales: 'Wales', Ireland: 'Írország', Austria: 'Ausztria', Switzerland: 'Svájc', Denmark: 'Dánia', Sweden: 'Svédország', Norway: 'Norvégia', Finland: 'Finnország', Czechia: 'Csehország', Ukraine: 'Ukrajna', Romania: 'Románia', Türkiye: 'Törökország', Argentina: 'Argentína', Brazil: 'Brazília', Mexico: 'Mexikó', USA: 'Amerika', 'United States': 'Amerika', Ghana: 'Ghána', Iceland: 'Izland', Greece: 'Görögország' };
const the = n => LANDS[n] || (/^[aáeéiíoóöőuúüű]/i.test(n) || /^[FLMNRSX](?![a-zà-ÿ])/.test(n) ? 'az ' : 'a ') + n; // az Arsenal, az FC Barcelona, a Fulham
const deep = n => n % 10 ? [3, 6, 8].includes(n % 10) : n % 100 !== 10; // 3-ra, 6-ra, 8-ra, 0-ra, 20-ra, de 10-re
const sc = (a, b) => `${Math.max(a, b)}–${Math.min(a, b)}`, ra = s => s + (deep(+s.split('–').at(-1)) ? '-ra' : '-re'), rol = s => s + (deep(+s.split('–').at(-1)) ? '-ról' : '-ről');
const listed = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' és ' + a.at(-1) : a[0] || '';
const smooth = t => cap(t.replace(/(^|[\s(])([aA]) (?=(?:5\d?|1)(?!\d))/g, '$1$2z ').replace(/(?<=\d)[–-](?=[\drb])/g, '\u2060$&\u2060')); // az 5., az 50., az 1. előtt
const surname = n => (n || '').replace(/^\S\.\s*/, '');
const WHAT = { cupfinal: 13, pens: 10, record: 10, late: 9, et: 8, back2: 9, rout: 8, herobig: 8, upset: 7, fest: 6, back1: 5, rob: 6, broke: 6, shut: 4, hat: 5, belt: 4, big: 3, two: 1, tight: 2, draw: 2 }; // hírérték

/* ---------- újság: a bővebb cikkek ---------- */
// Az első 59 meccs cikke lezárt archívum: a szövegük és a képük nem változik. Ami itt van, csak az újabb meccsekre vonatkozik.
const ARCHIVE = 59, archived = m => m.id <= ARCHIVE;
const ARCHIVE_SCENES = 'trio album bus wanted red versus heist flight ship goliath net podium flight wanted album red trio bus trio ship podium wanted flight net net net goliath heist album trio podium ship album flight wanted versus red ship flight versus versus podium flight heist goliath trio podium album album ship ship trio net bus wanted podium lottery heist red'.split(' ');
// további címek; x: w, l = emberek, W, L = csapatok névelővel, S = eredmény, H = főszereplő
const MORE = {
  'h-late': x => ['Már a kabátját vette mindenki', `${x.l} fejben már a zuhany alatt volt`, 'Az utolsó pillanatban borult minden'], 'h-et': () => ['Ráadás, de nem ajándék', 'A másnapi munkahely nem örül ennek a meccsnek'],
  'h-back2': x => [`${x.l} már a győzelmi beszédet írta`, 'A feltámadás napja', 'Innen szép nyerni, mondják. Hát, szép volt'], 'h-back1': x => [`${x.l} kölcsönkapta az előnyt, aztán vissza kellett adni`, 'Rossz kezdés, jó vége'],
  'h-rout': x => [`${cap(x.L)} bejelentés nélkül szabadságra ment`, 'Hívjanak valakit, aki ezt megállítja', `${x.S}, és ez még a szebbik szám`, 'A kapufa volt a legjobb védő', 'Statáriális eljárás'], 'h-record': () => ['Bekeretezik, kiteszik, mutogatják', 'Erről még az unokák is hallani fognak'],
  'h-herobig': x => [`${x.H} hazavitte a labdát, a hálót meg a kapufát`, `Egy ember, egy hadsereg: ${x.H}`], 'h-hat': x => [`Három a magyar igazság, és ${x.H} igazsága`, `${x.H} ma nem kért segítséget`], 'h-upset': x => [`A számológép ${nak(x.l)} szurkolt`, 'Papíron ez nem történt meg'],
  'h-broke': x => [`${x.l} is halandó`, 'Elszakadt a fonal'], 'h-rob': x => [`${x.l} játszott, ${x.w} aratott`, 'Fényes nappal, tanúk előtt'], 'h-fest': x => ['Védekezni ciki volt', `Kinek kell középpálya? ${x.S}`, 'Mindkét kapus új állást keres'], 'h-shut': x => [`${cap(x.W)} hétre zárta a kaput`, `${x.l} rossz címre kézbesített`],
  'h-belt': x => ['Új derék, régi öv', `${x.l} mostantól gumis nadrágban jár`], 'h-big': x => ['Nem volt kérdés, csak válasz', `${x.w} közben megírta a bevásárlólistát`, 'Sétagalopp'], 'h-tight': x => ['Egy gól, két idegösszeomlás', `${x.w} a körmét is lerágta`, 'Vékony jégen, száraz lábbal'],
  'h-two': x => ['Kipipálva', `${x.w} elvégezte a házi feladatot`, 'Se több, se kevesebb'], 'h-draw': () => ['Ezért kár volt leülni', 'Mindenki nyert egy pontot és vesztett egy estét'], 'h-pens': () => ['Tizenegy lépés az idegösszeomlásig', 'A kapus irányt tippelt, a sors is'], 'h-cupfinal': x => [`${x.w} felmosta a serleget is`, 'A kupa hazatalált'],
};
const times = n => TIMES[n] ?? n + ' alkalommal', marked = v => { const s = typeof v === 'number' ? fmt(v, 1) : String(v); return s + (s === '10' ? '-es' : { 3: '-as', 8: '-as', 6: '-os', 5: '-ös' }[s.at(-1)] ?? '-es'); };
/* minden, amiből következtetni lehet; a pillanatnyi állások a gólok sorrendjéből jönnek */
function dossier(m, old, a) {
  const x = sceneParts(m, a), { W, L, by } = x, all = [...by('home', p => p.goals), ...by('away', p => p.goals)], flow = goalFlow(m) || [], find = (s, n) => all.find(p => p.s === s && key(p.name) === key(n || '')), ps = (p, l) => p?.stats?.find(q => q.label === l)?.value ?? null;
  const at = t => flow.filter(f => f.t <= t).at(-1) || { home: 0, away: 0 }, most = (l, f = () => true) => all.filter(p => ps(p, l) != null && p.pos !== 'GK' && f(p)).sort((a, b) => ps(b, l) - ps(a, l))[0], st = (s, l) => stat(m, s, l);
  const subs = sorted(m.events).filter(e => e.type === 'sub' && e.player && e.off && e.minute).map(e => { const t = minute(e), b = at(t), d = f => f[e.side] - f[other(e.side)], end = { home: m.home.goals, away: m.away.goals }; return { e, t, s: e.side, M: e.minute, in: surname(e.player), off: surname(e.off), pin: find(e.side, e.player), poff: find(e.side, e.off), before: b, own: end[e.side] - b[e.side], got: end[other(e.side)] - b[other(e.side)], lead: d(b), goals: flow.filter(f => f.t >= t && f.e.side === e.side && !f.e.own_goal && key(f.e.player || '') === key(e.player)) }; });
  const led = { home: 0, away: 0 }; [...flow, { t: 90 }].reduce((p, f) => { const d = p.home - p.away; if (d) led[d > 0 ? 'home' : 'away'] += Math.max(0, Math.min(90, Math.floor(f.t)) - Math.min(90, Math.floor(p.t))); return f; }, { t: 0, home: 0, away: 0 });
  return { ...x, old, all, flow, full: !!goalFlow(m), first: flow.find(f => f.e.side === W)?.e.minute ?? null, find, ps, at, most, st, subs, led, w: nameOf(userOf(m, W)), l: nameOf(userOf(m, L)), T: s => the(m[s].team), U: s => nameOf(userOf(m, s)) };
}
const DECIDED = new Set('sub-why sub-none led wire potm good hold sieve saves savesw head long set corner press scorers unlucky lucky'.split(' ')); // döntetlennél ezeknek nincs értelme
/* következtetések: k = fajta (hogy ne ismétlődjön), v = mennyire érdekes, t = megfogalmazások */
function clues(x) {
  const out = [], { m, W, L, w, l, flow, ps, st, subs, all, led } = x, add = (k, v, ...t) => { if (!(x.draw && DECIDED.has(k))) out.push({ k, v, t }); }, S2 = (a, b) => `${a}–${b}`, U = x.U, n1 = v => fmt(v, 1);
  for (const c of x.full ? subs : []) {
    const from = out.length, g = c.goals.length, coach = U(c.s), swing = c.own - c.got;
    if (g) add('sub-gold', 9 + g, `${coach} a ${c.M}. percben küldte pályára ${c.in} nevű emberét ${c.off} helyett, aki ${g > 1 ? num(g) + ' góllal' : `a ${c.goals[0].e.minute}. percben szerzett góllal`} köszönte meg. Ezt a cserét keretbe kellene tenni.`, `Kellett-e a csere? ${c.in} a ${c.M}. percben állt be, és ${g > 1 ? num(g) + ' gólt lőtt' : 'be is talált'}. Kellett.`, `${c.off} lejött, ${c.in} bejött, a gól megjött. ${coach} ezt biztosan úgy adja majd elő, hogy előre látta.`);
    else if (swing >= 2) add('sub-turn', 7, `${c.in} a ${c.M}. percben érkezett ${c.off} helyére. Gólt nem szerzett, de onnantól ${S2(c.own, c.got)} volt a csapatának. Lehet véletlen. ${coach} szerint nem az.`, `A ${c.M}. percben ${c.off} helyett ${c.in} jött, és a folytatást ${S2(c.own, c.got)} arányban hozta ${x.T(c.s)}. A cserét utólag nehéz lenne kritizálni.`);
    else if (swing <= -2) add('sub-bad', 8, `Hogy kellett-e ${c.in} a ${c.M}. percben? A mérleg szerint nem: a beállása után ${S2(c.own, c.got)} lett a részeredmény. ${c.off} a kispadról nézte, és biztosan nem szólt semmit. Csak nézett.`, `${coach} a ${c.M}. percben ${c.off} helyére ${c.in} nevű játékosát küldte be. Onnantól ${S2(c.own, c.got)}. A cserét a boltban sem vennék vissza.`);
    if (c.poff?.goals >= 2) add('sub-hero', 8, `${coach} a ${c.M}. percben lehozta a ${num(c.poff.goals)}gólos ${c.off} nevű játékosát. Vagy kímélte, vagy megsajnálta az ellenfelet. ${c.got > c.own ? 'Utána meg is érezték a hiányát.' : 'Belefért.'}`);
    else if (c.poff?.rating != null && c.poff.rating < 6) add('sub-need', 6, `${c.off} ${marked(c.poff.rating)} osztályzatnál járt, amikor a ${c.M}. percben lejött. Ezen a cserén nem volt mit vitatni, legfeljebb azt, miért nem korábban.`, `A ${c.M}. percig várt ${coach}, hogy ${c.off} (${n1(c.poff.rating)}) végre leülhessen. Van, aki az ilyenre azt mondja: türelem. Van, aki azt: elaludt.`);
    else if (c.poff?.rating >= 8.3 && c.s === L) add('sub-why', 7, `Rejtély marad, miért kellett lejönnie ${c.off} nevű játékosnak a ${c.M}. percben. ${marked(c.poff.rating)} osztályzata volt, a csapata mégis nélküle kapott ki.`);
    if (c.t >= 86 && c.t < 91 && !extraTime(m) && !g) add('sub-late', 4, `${c.in} a ${c.M}. percben állt be. Annyi ideje volt, hogy megkösse a cipőjét, és megkérdezze, mennyi az állás.`);
    out.push(...out.splice(from).sort((a, b) => b.v - a.v).slice(0, 1)); // egy cseréről egy mondat
  }
  if (m.events.some(e => e.type === 'sub') && !subs.some(c => c.s === L) && x.gw - x.gl >= 2) add('sub-none', 7, `${l} oldaláról nincs csere a jegyzőkönyvben. ${x.gl}–${x.gw} mellett ez vagy hűség, vagy elfelejtette, melyik gomb az.`, `${l} végig ugyanazokban bízott. A kispad reggelig is ott ülhetett volna, talán ott is ül.`);
  for (const e of m.events.filter(e => x.full && e.type === 'injury' && e.player && e.minute)) { const b = x.at(minute(e)), a = m[e.side].goals - b[e.side], d = m[other(e.side)].goals - b[other(e.side)]; add('injury', 6, `${surname(e.player)} a ${e.minute}. percben megsérült, a hátralévő idő ${S2(a, d)} lett. ${d > a ? 'Hogy miatta-e, azt az orvosi jelentés nem tárgyalja.' : 'A csapat állva hagyta a gyászt, és ment tovább.'}`); }
  for (const e of m.events.filter(e => x.full && e.type === 'red' && e.player && e.minute && minute(e) < 85)) { const b = x.at(minute(e)), a = m[e.side].goals - b[e.side], d = m[other(e.side)].goals - b[other(e.side)]; add('red', 8, `${surname(e.player)} a ${e.minute}. percben ment el zuhanyozni, ${b.home}–${b.away} állásnál. Tíz emberrel ${S2(a, d)} volt a folytatás${d - a >= 2 ? ', ezt a számlát neki kellene küldeni' : a > d ? ', vagyis kiderült, hogy nem is kellett' : ''}.`); }
  for (let i = 2; i < flow.length; i++) { const [a, , c] = flow.slice(i - 2, i + 1), same = flow.slice(i - 2, i + 1).every(f => f.e.side === c.e.side), t = Math.floor(c.t) - Math.floor(a.t); if (same && t <= 12) { add('storm', 8, `A ${a.e.minute}. és a ${c.e.minute}. perc között három gól esett ${x.T(c.e.side)} javára. Ennyi idő alatt más egy tojást főz meg.`, `Az egész meccs ${t || 1} percen múlt: a ${a.e.minute}. és a ${c.e.minute}. perc között háromszor ment be ugyanoda. ${U(other(c.e.side))} ekkor nyúlhatott volna a szünet gombhoz.`); break; } }
  const quick = flow.find((f, i) => i && f.e.side !== flow[i - 1].e.side && Math.floor(f.t) - Math.floor(flow[i - 1].t) <= 2); if (quick) add('reply', 5, `A ${quick.e.minute}. percben ${surname(quick.e.player) || 'a válaszgól'} még az ünneplésbe talált bele. A másik oldalon a karok félúton megálltak.`, `Két percet sem élt az öröm: a ${quick.e.minute}. percben jött a válasz. Ezért nem szabad gól után a telefonhoz nyúlni.`);
  const doze = flow.find(f => f.t >= 46 && f.t < 50); if (doze) add('doze', 5, `A ${doze.e.minute}. perces gólt valószínűleg már a szünetben belőtték. ${U(other(doze.e.side))} védői még az öltözőben keresték a másik zoknit.`);
  const bell = flow.find(f => f.t >= 43 && f.t < 46); if (bell) add('bell', 4, `Szünet előtt gólt kapni a legrosszabb. A ${bell.e.minute}. percben ${U(other(bell.e.side))} meg is kapta, így a szünet sem esett jól.`);
  const lead = led[L]; if (lead >= 20) add('led', 7, `${l} csapata ${lead} percen át vezetett. Sajnos a meccs ennél tovább tartott.`, `Aki a meccs közben ${lead} percre bekapcsolódik, ${val(l)} ünnepel. Aki a végét is megvárja, nem.`);
  if (x.gw > 0 && led[W] >= 80 && x.gw - x.gl >= 2) add('wire', 4, `${w} csapata ${led[W]} percen át volt előnyben. Izgalmat legfeljebb a büfében lehetett találni.`);
  const out_ = p => p.pos !== 'GK', ghost = all.filter(p => out_(p) && p.ovr >= 85 && p.rating != null && p.rating < 6.5).sort((a, b) => a.rating - b.rating)[0];
  if (ghost) add('ghost', 7, `${surname(ghost.name)} (${ghost.ovr}) ${marked(ghost.rating)} osztályzattal zárt${ps(ghost, 'Lövések') != null ? `, lövéseinek száma ${ps(ghost, 'Lövések')}` : ''}. A szobor a stadion előtt többet mozgott.`, `Többen keresték ${surname(ghost.name)} nevét a csapatlapon. Ott volt. A pályán már nehezebben találták (${n1(ghost.rating)}).`);
  const loser = x.most('Labdavesztések'), LV = loser && ps(loser, 'Labdavesztések'); if (LV >= 9) add('giver', 6, `${surname(loser.name)} ${num(LV)} labdát adott el. Magánéletben ez nagylelkűség, meccsen inkább ${loser.s === W ? 'szerencse, hogy nem lett belőle baj' : 'magyarázat'}.`, `Aki labdát szeretett volna, annak elég volt ${surname(loser.name)} közelében állni: ${times(LV)} adta oda.`);
  const run = x.most('Megtett táv (km)'), KM = run && ps(run, 'Megtett táv (km)'); if (KM >= 16) add('runner', 4, `${surname(run.name)} ${n1(KM)} kilométert futott. Ebből ${run.goals ? `${num(run.goals)} gól is lett` : 'gól ugyan nem lett, de a cipője elkopott'}.`, `A legtöbbet ${surname(run.name)} futotta, ${n1(KM)} kilométert. Ennyiért a taxis már kedvezményt ad.`);
  const lazy = all.filter(p => out_(p) && ps(p, 'Játszott perc') >= 85 && ps(p, 'Megtett táv (km)') > 0).sort((a, b) => ps(a, 'Megtett táv (km)') - ps(b, 'Megtett táv (km)'))[0]; if (lazy && run && KM - ps(lazy, 'Megtett táv (km)') >= 4) add('lazy', 5, `A végigjátszók közül ${surname(lazy.name)} futott a legkevesebbet, ${n1(ps(lazy, 'Megtett táv (km)'))} kilométert, a legtöbbet ${surname(run.name)}, ${n1(KM)} kilométert. ${lazy.goals ? 'Gólt így is lőtt. Aki okos, nem rohan.' : 'A különbség egy séta a sarki boltig és vissza, kétszer.'}`);
  const off = x.most('Lesek'); if (off && ps(off, 'Lesek') >= 2) add('offside', 5, `${surname(off.name)} ${num(ps(off, 'Lesek'))} alkalommal futott lesre. A partjelző karja még holnap is fájni fog.`, `Lesen kapták ${surname(off.name)} nevű játékost, nem is egyszer. Aki ennyire siet, az inkább buszra szálljon.`);
  const waste = all.filter(p => !p.goals && ps(p, 'Lövések') >= 4).sort((a, b) => ps(b, 'Lövések') - ps(a, 'Lövések'))[0]; if (waste) add('waste', 7, `${surname(waste.name)} ${num(ps(waste, 'Lövések'))} lövésig jutott, gólig egyszer sem. A kapu mögötti sor kérte, hogy legközelebb sisakot osszanak.`, `${num(ps(waste, 'Lövések'))} lövés, nulla gól: ${surname(waste.name)} ma mindent eltalált, csak azt nem.`);
  const cold = all.filter(p => p.goals >= 2 && ps(p, 'Lövések') === p.goals).sort((a, b) => b.goals - a.goals)[0]; if (cold) add('cold', 7, `${surname(cold.name)} ${times(cold.goals)} lőtt, és ${num(cold.goals)} gólja lett. Ennél gazdaságosabban csak a nyugdíjasok közlekednek.`, `Minden lövése bement: ${surname(cold.name)} ${num(cold.goals)} próbálkozásból ${num(cold.goals)} gólig jutott.`);
  const back = all.find(p => p.goals && lineOf(p.pos || '') === 'def'); if (back) add('back', 5, `${surname(back.name)} hátvéd létére ${back.goals > 1 ? num(back.goals) + ' gólt' : 'gólt'} szerzett. A csatárok ezt külön megbeszélésen fogják feldolgozni.`, `A gólszerzők közt ott van ${surname(back.name)}, aki elvileg védő. Hogy mit keresett elöl, azt ő sem tudta megmondani.`);
  const sv = st(L, 'Védések'), sw = st(W, 'Védések'), on = st(W, 'Kaput eltaláló lövések'); if (on != null && on === x.gw && on >= 3) add('sieve', 8, `${cap(num(on))} lövés ment kapura ${x.T(W)} részéről, és mind be is ment. ${x.keeper ? surname(x.keeper.name) : 'A kapus'} kesztyűje új állapotban eladó.`);
  else if (sv >= 6) add('saves', 6, `${x.keeper ? surname(x.keeper.name) : 'A vesztesek kapusa'} ${num(sv)} védést mutatott be, és mégis ${num(x.gw)} gólt kapott. Neki külön öltöző és külön bocsánatkérés jár.`);
  if (sw >= 6) add('savesw', 6, `${w} csapatát ${num(sw)} védés tartotta életben. Aki a kapusnak nem fizet egy üdítőt, az hálátlan.`);
  const potm = all.find(p => p.potm); if (potm?.s === L) add('potm', 8, `A meccs embere a vesztesektől ${surname(potm.name)} lett. Ez az a díj, amit senki sem tesz ki a polcra.`);
  const good = all.filter(p => p.s === L && p.rating >= 8.5).sort((a, b) => b.rating - a.rating)[0]; if (good && good !== potm) add('good', 5, `${surname(good.name)} ${marked(good.rating)} meccset játszott a vesztes oldalon. A hátizsákja nehéz lehetett, tízen ültek benne.`);
  const po = st(L, 'Labdabirtoklás %'); if (po >= 55) add('hold', 6, `${nal(l)} ${fmt(po, 0)} százalékban volt a labda. Vigyázott rá, nem adta oda a kapunak sem.`, `${fmt(po, 0)} százalékos labdabirtoklás és vereség: ${l} csapata szépen körbevitte a labdát, mint a körmenetben.`);
  const hd = st(W, 'Fejesgólok'), lg = st(W, 'Gólok a 16-oson kívül'), sp = st(W, 'Pontrúgásgólok'); if (hd >= 2) add('head', 6, `${cap(num(hd))} gól fejjel született. ${l} védői a levegőt láthatóan nem tartják a pálya részének.`); if (lg >= 2) add('long', 6, `${cap(num(lg))} gól is a tizenhatoson kívülről ment be. Odáig valóban nem volt szabad kimenni, de szólni azért lehetett volna.`); if (sp >= 2) add('set', 5, `Pontrúgásból ${num(sp)} gól született. Ezt edzésen szokták gyakorolni. Az egyik csapat biztosan.`);
  const co = st(L, 'Szögletek'); if (co >= 6 && !st(L, 'Fejesgólok')) add('corner', 5, `${l} ${num(co)} szögletet rúgott, fejesgólja nem lett belőle. A szögletzászló viszont már név szerint ismeri.`);
  const dr = x.most('Cselek'), DR = dr && ps(dr, 'Cselek'); if (DR >= 13) add('dribble', 4, `${surname(dr.name)} ${DR} cselt mutatott be${dr.goals ? '' : ', gólt egyet sem'}. ${dr.s === W ? 'Megengedhette magának.' : 'A közönség hálás volt, az eredményjelző nem.'}`);
  const pm = x.most('Passzok', p => ps(p, 'Passzpontosság %') >= 95), PM = pm && ps(pm, 'Passzok'); if (PM >= 20) add('pass', 4, `${surname(pm.name)} ${PM} passzából alig egy-kettő ment félre (${fmt(ps(pm, 'Passzpontosság %'), 0)}%). Postásnak is felvennék.`);
  const fo = x.most('Szabálytalanságok'); if (fo && ps(fo, 'Szabálytalanságok') >= 3) add('fouls', 5, `${surname(fo.name)} ${num(ps(fo, 'Szabálytalanságok'))} szabálytalansággal zárt. Ő ezt úgy hívja: jelenlét.`);
  const ra_ = st(W, 'Labdavisszaszerzési idő (mp)'), rb = st(L, 'Labdavisszaszerzési idő (mp)'); if (ra_ && rb && rb - ra_ >= 5) add('press', 4, `${cap(x.T(W))} átlagosan ${fmt(ra_, 0)} másodperc alatt szerezte vissza a labdát, ${x.T(L)} ${fmt(rb, 0)} alatt. Udvariasságból jeles.`);
  const many_ = new Set(flow.filter(f => f.e.side === W && !f.e.own_goal).map(f => key(f.e.player || ''))).size; if (many_ >= 5) add('scorers', 6, `${cap(num(many_))} különböző ember lőtt gólt a győzteseknél. A végén már a szertáros is melegített.`);
  const prev = x.old.findLast(q => [q.home_user, q.away_user].sort().join() === [m.home_user, m.away_user].sort().join()); if (prev && !x.draw) { const pw = winner(prev), pg = sc(prev.home.goals, prev.away.goals); if (pw === userOf(m, L)) add('revenge', 7, `Az előző meccsüket még ${l} nyerte ${ra(pg)}. ${w} azóta nem felejtett.`); else if (pw === userOf(m, W)) add('again', 4, `A legutóbbi meccsük is ${w} sikerét hozta, ${pg} volt. ${nak(l)} ideje lenne új tervet szerezni, a régi megvolt.`); }
  const h = new Date(m.played_at).getHours(); if (h < 5) add('night', 6, `A lefújáskor hajnali ${new Date(m.played_at).toLocaleTimeString('hu-HU', { hour: 'numeric', minute: '2-digit' })} volt. Ilyenkor a reflexek már alszanak, a sértődés viszont ébren van.`, `Éjfél után a védelem is más műszakban dolgozik. Hajnali ${h === 0 ? 'fél egy tájban' : `${num(h)} óra körül`} minden labda gyorsabbnak tűnik.`);
  const rec = x.old.filter(q => SIDES.some(s => userOf(q, s) === userOf(m, W) && key(q[s].team) === key(m[W].team))), rw = rec.filter(q => winner(q) === userOf(m, W)).length; if (rec.length >= 3) add('fit', 5, `${w} és ${x.T(W)} ${rec.length + 1}. közös meccse volt ez, ${num(rw + (x.draw ? 0 : 1))} győzelemmel. ${rw / rec.length > .6 ? 'Ezt már házasságnak hívják.' : 'Bonyolult kapcsolat.'}`); else if (!rec.length) add('new', 5, `${w} most először ült ${x.T(W)} kispadján. ${x.draw ? 'Ismerkedésnek megteszi.' : 'Szerelem első látásra.'}`);
  const xw = st(W, 'Várható gól (xG)'), xl = st(L, 'Várható gól (xG)'); if (xl != null && xl - x.gl >= 1.8) add('unlucky', 7, `${l} helyzeteiből ${n1(xl)} gólnak kellett volna születnie, lett ${x.gl}. A különbözetet a szerencsejáték-felügyeletnél lehet reklamálni.`); if (xw != null && x.gw - xw >= 2.5) add('lucky', 7, `${n1(xw)} várható gólból ${num(x.gw)} gól: ${w} ma rossz számokkal is nyert volna a lottón.`);
  return out;
}
/* állandó rovatok: x = a meccs iratai, say = váltakozó fordulatok. Mindegyik [cím, bekezdések]; null, ha nincs hozzá anyag. */
const COLUMNS = {
  school: (x, say) => { const g = (v, l) => 1 + l.filter(q => v >= q).length, one = s => { const o = other(s), G = x.m[s].goals, K = x.m[o].goals, p = x.st(s, 'Passzpontosság %'), y = cardCount(x.m, s, 'yellow'), r = cardCount(x.m, s, 'red'); return `${x.U(s)}: támadásból ${g(G, [1, 2, 4, 6])}, védekezésből ${6 - g(K, [1, 2, 4, 6])}${p != null ? `, passzolásból ${g(p, [65, 73, 80, 86])}` : ''}, magaviseletből ${r ? 1 : Math.max(2, 5 - y)}. ${K >= 5 ? say('sc-bad', ['Szülői értekezletet kérünk.', 'A védekezés füzetét otthon hagyta.', 'Pótvizsga augusztusban.']) : G >= 4 ? say('sc-good', ['Az igazgatói dicséret kézbesítve.', 'Osztályelső, de ne bízza el magát.', 'Padtársának ne súgjon.']) : say('sc-ok', ['Többre is képes, ha figyel.', 'Az órán sokat néz ki az ablakon.', 'Szorgalma változó.'])}`; }; return ['Osztályozó értekezlet', SIDES.map(one)]; },
  recipe: (x, say) => x.gw < 3 || x.draw ? null : [`Receptrovat: ${x.m[x.L].team} ${say('re-t', ['kemencében sülve', 'saját levében', 'rántva', 'hidegen tálalva'])}`, [`Hozzávalók: ${[x.st(x.W, 'Lövések') && `${x.st(x.W, 'Lövések')} lövés`, x.st(x.L, 'Szabálytalanságok') && `${x.st(x.L, 'Szabálytalanságok')} szabálytalanság`, `${x.m[x.L].players.length ? 'négy' : 'néhány'} figyelmetlen védő`, 'egy csipet pofátlanság'].filter(Boolean).join(', ')}.`, `A védelmet ${x.flow[0] ? `a ${x.flow[0].e.minute}. percig` : 'negyedóráig'} puhítjuk, majd ${x.star[0]?.goals ? `hozzáadjuk ${nak(surname(x.star[0].name))} a labdát` : 'megforgatjuk'}. ${cap(num(x.gw))} részre vágjuk. ${say('re-e', ['Forrón tálaljuk, amíg a vesztes a helyén ül.', 'Köretnek csendet adunk.', 'Másnap felmelegítve is fáj.'])}`]],
  police: (x, say) => x.draw ? null : ['Rendőrségi hírek', [`${say('po-1', ['Garázdaság', 'Sorozatos betörés', 'Csoportos rongálás'])} ügyében indult eljárás, miután ismert tettesek ${num(x.gw)} alkalommal hatoltak be ${x.l} tizenhatosába${x.first ? `, először a ${x.first}. percben` : ''}. Zárat nem kellett feszíteniük.`, `${x.star[0]?.goals ? `A hangadó ${surname(x.star[0].name)}, aki ${num(x.star[0].goals)} esetben tettenérés mellett is továbbment. ` : ''}${say('po-2', [`Az őrszolgálat (${x.sad[0] ? surname(x.sad[0].name) : 'név nélkül'}) állítása szerint éppen másfelé nézett.`, 'A szemtanúk szerint a védelem segített kinyitni az ajtót.', `A sértett, ${x.l}, a kontrollert is lefoglalta bizonyítékként.`])}`]],
  weather: (x, say) => x.draw ? null : ['Időjárás', [`${cap(x.T(x.L))} tizenhatosa fölött ${say('we-1', ['heves gólzápor', 'tartós vihar', 'jégeső'])}, ${x.gw} milliméter csapadékkal. ${x.gl ? `A túloldalon ${num(x.gl)} futó zápor.` : 'A túloldalon végig száraz idő, a hálót ki sem kellett teregetni.'}`, `Holnap ${x.l} környékén ${say('we-2', ['borult hangulat, délutánra indulatos széllökések', 'reggeli köd, amelyben a hibák nem látszanak', 'fagyos csend, főleg ha valaki szóba hozza'])}. ${nal(x.w)} derült ég, magas önbizalom.`]],
  nature: (x, say) => { const s = x.star[0]; return !s?.goals ? null : ['Természetfilm', [`Figyeljük meg a vadászó ${say('na-1', ['csatárt', 'ragadozót', 'nagymacskát'])}. Neve ${surname(s.name)}, és türelmes. ${x.ps(s, 'Megtett táv (km)') ? `Egész este ${fmt(x.ps(s, 'Megtett táv (km)'))} kilométert mozog, a többit kivárja.` : 'Alig mozdul, kivár.'} ${s.goals > 1 ? `Aztán ${times(s.goals)} lecsap.` : 'Aztán egyszer lecsap.'}`, `A védő ${say('na-2', ['ilyenkor mozdulatlanná dermed, abban bízva, hogy nem veszik észre', 'a földre veti magát, és holtnak tetteti magát', 'karját emelve jelzi, hogy les volt; a természet ezt nem veszi figyelembe'])}. Így megy ez évmilliók óta, és ${nal(x.l)} minden este.`]]; },
  ball: (x, say) => ['A labda naplója', [`${say('ba-1', ['Kedves Naplóm! Ma megint engem rúgtak.', 'Kedves Naplóm! Hosszú este volt, kerek is vagyok bele.', 'Kedves Naplóm! Senki sem kérdezte, én mit szeretnék.'])} ${x.st(x.W, 'Lövések') ? `${x.st(x.W, 'Lövések') + (x.st(x.L, 'Lövések') || 0)} lövést számoltam össze, ` : ''}${num(x.gw + x.gl)} alkalommal a hálóban kötöttem ki. Ott legalább puha.`, `${(() => { const p = x.most('Labdavesztések'); return p && x.ps(p, 'Labdavesztések') >= 5 ? `A legkevésbé ${surname(p.name)} ragaszkodott hozzám, ${times(x.ps(p, 'Labdavesztések'))} hagyott el. ` : ''; })()}${say('ba-2', [`${x.l} az elején még kedves volt velem. A végén már nem köszönt.`, 'Kapufát ma nem szeretnék többet látni.', `Ha választhatnék, ${nal(x.w)} aludnék. Ott tudják, hová tegyenek.`])}`]],
  court: (x, say) => { const v = [...x.all].filter(p => p.s === x.L && p.rating != null).sort((a, b) => a.rating - b.rating)[0]; return !v || x.draw ? null : ['Tárgyalóterem', [`A vádlottak padján ${surname(v.name)} ült, ${marked(v.rating)} osztályzattal. A vád: ${v.pos === 'GK' ? `${num(x.gw)} rendbeli tétlen szemlélődés` : say('co-1', ['jogosulatlan sétálgatás munkaidőben', 'közveszélyes labdakezelés', 'cserbenhagyás a saját tizenhatoson belül'])}.`, `A védelem szerint ${say('co-2', ['a védelem ott sem volt, ezért nem is nyilatkozhat', 'a gomb ragadt be', 'az ügyfele a napba nézett, este tízkor'])}. Az ítélet: ${say('co-3', ['két meccs kispad, letöltendő', 'közmunka a szögletzászló mellett', 'felfüggesztett csere, próbaidőre'])}. ${x.l} fellebbez.`]]; },
  lost: (x, say) => x.gw < 3 || x.draw ? null : ['Talált és elveszett tárgyak', [`Elveszett: ${say('lo-1', ['egy teljes védelem, négy darabból áll, jó állapotban, keveset használt', 'egy középpálya, jelenlegi hollétéről semmit sem tudni', 'önbizalom, közepes méretű, enyhén kopott'])}. ${x.flow.length ? `Utoljára a ${x.flow[Math.min(1, x.flow.length - 1)].e.minute}. perc környékén látták.` : ''} Tulajdonosa ${x.l}, a megtalálót jutalmazza.`, `Talált: ${say('lo-2', [`${num(x.gw)} labda ${x.T(x.L)} hálójában. Igazolvánnyal átvehetők.`, 'egy zsák kifogás, köztük „lagolt” és „rámkapcsolt a játék”. Gazdája tudja, kicsoda.', 'egy pár kesztyű, gyakorlatilag érintetlen.'])}`]],
  receipt: (x, say) => x.draw ? null : ['Fizetés előtt kérjük, ellenőrizze', [`${x.m[x.W].team} Vendéglátó Kft. ${x.gw} × gól: ${x.gw * 990} Ft. ${x.st(x.W, 'Szögletek') != null ? `${x.st(x.W, 'Szögletek')} × szöglet: ${x.st(x.W, 'Szögletek') * 120} Ft. ` : ''}${x.st(x.L, 'Szabálytalanságok') != null ? `${x.st(x.L, 'Szabálytalanságok')} × rúgás bokára: ${x.st(x.L, 'Szabálytalanságok') * 350} Ft. ` : ''}Arcvesztés: díjtalan.`, `Fizette: ${x.l}. ${say('rc-1', ['Reklamációt csak a visszavágón fogadunk.', 'Borravalót a győztes nem kér, de a tekintetét állja.', 'Köszönjük, hogy nálunk kapott ki!'])}`]],
  bottle: (x, say) => { const c = x.subs[0]; return ['A kispadról jelenti a kulacs', [`${c ? `A ${c.M}. percig nyugodt este volt, akkor ${nak(x.U(c.s))} eszébe jutott, hogy cserélni is lehet. ${c.off} leült mellém, és nem szólt egy szót sem. ${c.poff?.rating != null ? c.poff.rating >= 7.5 ? 'Pedig jól játszott, szóltam is neki. Belőlem ivott, ennyi volt a válasz.' : 'Megértettem.' : ''}` : 'Senki sem jött le, senki sem ment be. Kilencven perc alatt egyetlen ember sem szólt hozzám. A törölköző sem.'}`, say('bo-1', [`A ${x.gw + x.gl}. gólnál már nem számoltuk, ki örül.`, `${x.l} a végén engem is felrúgott. Üresen, szerencsére.`, 'A masszőr szerint holnap esni fog. A szakmai stáb szerint ma esett.'])]]; },
  manual: (x, say) => x.draw ? null : [`Használati utasítás: így ne kapj ki ${ra(sc(x.gw, x.gl))}`, [`1. ${say('ma-1', ['Kapcsold be a kontrollert.', 'Helyezd magad kényelembe, de ne ennyire.', 'Olvasd el ezt a lapot a meccs előtt, ne utána.'])} 2. ${x.star[0]?.goals ? `Keresd meg a pályán a ${surname(x.star[0].name)} nevű játékost. Állíts mellé embert. Bárkit.` : 'Állíts védőt a saját kapud elé.'} 3. ${x.flow.some(f => f.t >= 80 && f.e.side === x.W) ? 'A 80. perc után is játssz tovább, a meccs még tart.' : 'Az első félidőben is számítanak a gólok.'}`, `Hibaelhárítás: ha a csapat nem reagál, ${say('ma-2', ['próbálj cserélni. Ha az sem segít, cserélj helyet a kanapén.', 'ellenőrizd, hogy valóban a te kontrollered van-e nálad.', 'várj tíz másodpercet, és hibáztasd a beállításokat.'])} A gyártó ${nak(x.l)} garanciát nem vállal.`]],
  horoscope: (x, say) => x.draw ? null : ['Kanapéhoroszkóp', [`${x.w}: ${say('ho-1', ['a csillagok jó helyen állnak, a csatárai is. Kerülje a nagyképűséget, úgysem sikerül.', 'szerencseszáma a ' + x.gw + '. Ma kölcsönkérhet, holnap már ne.', 'anyagi ügyekben óvatos, gólokban pazarló. Így is marad.'])}`, `${x.l}: ${say('ho-2', ['a Szaturnusz takarja a kaput. Döntéseit ne hozza meg a tizenhatosán belül.', `kerülje a ${marked(x.first ?? '10')} számot. Jót tenne egy kis levegő, például a védői között.`, 'régi ismerős tér vissza az életébe: a vereség. Kínálja hellyel, maradni fog.'])}`]],
  letter: (x, say) => { if (x.draw) return null; const k = say('le-k', ['bar', 'grass', 'net', 'flag']); return ['Olvasói levél', { bar: ['Tisztelt Szerkesztőség! Kapufaként írok. Az emberek azt hiszik, nem érzek semmit.', `Ma ${num((x.st('home', 'Lövések') || 0) + (x.st('away', 'Lövések') || 0)) || 'sok'} lövést néztem végig, és mellettem ${x.gw + x.gl} ment be. Kérem, ${x.l} legközelebb álljon ide valakit. Egyedül vagyok. Üdvözlettel: a bal kapufa`], grass: ['Tisztelt Szerkesztőség! Én vagyok a gyep. Rajtam mindenki csak átgázol.', `Ma ${(() => { const p = x.most('Megtett táv (km)'); return p ? `${surname(p.name)} egymaga ${fmt(x.ps(p, 'Megtett táv (km)'))} kilométert taposott rajtam` : 'huszonketten tapostak rajtam'; })()}. Az ötösön viszont, ${x.l} oldalán, senki sem járt. Ott szépen nő a fű. Üdvözlettel: a 16-os`], net: ['Tisztelt Szerkesztőség! Hálóként az a munkám, hogy ott legyek, ha már senki más nincs.', `Ma ${num(x.gw)} alkalommal voltam ott ${nal(x.l)}. Túlórapénzt kérek, és egy kapust. Üdvözlettel: a háló`], flag: ['Tisztelt Szerkesztőség! Szögletzászlóként a pálya szélén élek, és mindent látok.', `Láttam ${num((x.st('home', 'Szögletek') || 0) + (x.st('away', 'Szögletek') || 0)) || 'pár'} szögletet, és láttam ${x.l} arcát a végén. Az elsőt könnyebb volt nézni. Üdvözlettel: a szögletzászló`] }[k]]; },
  whatif: (x, say) => { const a = x.st('home', 'Várható gól (xG)'), b = x.st('away', 'Várható gól (xG)'); if (x.draw || a == null || b == null) return null; const h = Math.round(a), v = Math.round(b), same = (h > v) === (x.m.home.goals > x.m.away.goals) && h !== v; return ['Mi lett volna, ha', [`Ha a helyzetek annyit érnek, amennyit a nagykönyv ír, ${h}–${v} a vége. ${h === v ? 'Vagyis döntetlen, és mindketten elviselhetőbbek lennének.' : same ? 'A győztes ugyanaz, legfeljebb a hangulat más.' : `Vagyis ${x.l} nyer, és ez a cikk egészen másról szólna.`}`, say('wi-1', ['A nagykönyv azonban nem ült a kanapén.', 'A valóság megint nem olvasta el az előrejelzést.', 'Hogy ez kinek vigasz, azt mindenki döntse el magában.'])]]; },
  dictionary: (x, say) => { if (x.draw) return null; const c = x.full && x.subs.find(c => c.s === x.L); return ['Kanapészótár', [say('di-1', [`Előny (fn.): olyasmi, amit ${x.l} ${x.led[x.L] ? `${x.led[x.L]} percig` : x.full ? 'csak hírből' : 'ma nem sokáig'} ismert.`, `Védekezés (fn.): régies, ma már ritkán használt szó. Példa: „${nal(x.l)} ${num(x.gw)} gólig nem fordult elő.”`, `Fölény (fn.): amikor az egyik fél a gólokat, a másik a perceket számolja. Lásd még: ${x.w}.`]), c ? `Csere (fn.): cselekvés, amellyel az edző bizonyítja, hogy ébren van. Példa: a ${c.M}. percben ${c.off} helyett ${c.in}. Az állás ${c.before.home}–${c.before.away} volt, a vége ${x.score}.` : `Taktika (fn.): amit a meccs után találunk ki. ${x.w} szerint végig megvolt.`]]; },
  market: (x, say) => { const r = [...x.all].filter(p => p.rating != null).sort((a, b) => b.rating - a.rating), u = r[0], d = r.at(-1); return r.length < 6 ? null : ['Kanapétőzsde', [`Emelkedett: ${surname(u.name)} ${fmt(u.rating)} ponton zárt, ${say('st-1', ['a részvényeit már csak feláron adják', 'a kisbefektetők sorban állnak', 'az elemzők szerint buborék, de szép buborék'])}. Esett: ${surname(d.name)}, ${fmt(d.rating)} ponton. ${say('st-2', ['Aki még tart belőle, imádkozzon.', 'A kereskedését felfüggesztették.', 'Vételi jelzés, vagy csak nincs lejjebb.'])}`, `${x.l} papírja ${say('st-3', ['zuhanásban, a pánik érthető', 'történelmi mélyponton, de volt már ilyen', 'bedőlt, az állami segítség kizárt'])}. ${x.w} osztalékot fizet, szavakban.`]]; },
  interview: (x, say) => x.draw ? null : ['Villáminterjú a kontrollerrel', [`Hogy érzi magát? „${say('in-1', ['Ragadok. Ne kérdezze, mitől.', 'Az X gombomat napok óta nem éreztem ennyire.', 'Vibráltam. Nem örömömben.'])}” Hol dőlt el a meccs? „${x.first ? `A ${x.first}. percben, amikor ${x.l} olyan gombot nyomott, amit én nem is ismerek.` : 'A kezekben. Az egyik izzadt.'}”`, `Igaz, hogy ${x.l} magát hibáztatja? „Nem. Engem.” ${say('in-2', ['Itt a beszélgetés megszakadt, lemerült.', 'A kérdéseinkre ezután már csak villogott.', 'További nyilatkozatot töltés után ad.'])}`]],
};
/* a kiválasztás: ami rég szerepelt, az jön; a már megjelent cikkek a későbbi meccsektől nem változnak */
function extras(m, old, a, say, mem) {
  const x = dossier(m, old, a), i = mem.n = (mem.n ?? 0) + 1, ago = (g, k) => i - (mem[g + k] ?? -30), use = (g, k) => { mem[g + k] = i; };
  const found = new Map; for (const c of clues(x)) if (!found.has(c.k) || found.get(c.k).v < c.v) found.set(c.k, c);
  const rank = c => c.v - Math.max(0, 6 - ago('c', c.k)) * 1.5, picked = [...found.values()].sort((a, b) => rank(b) - rank(a)).slice(0, 6); picked.forEach(c => use('c', c.k));
  const line = c => smooth(say('c-' + c.k, c.t)), bench = picked.filter(c => /^(sub|injury)/.test(c.k)).slice(0, 3).map(line), rest = picked.filter(c => !/^(sub|injury)/.test(c.k)).map(line), half = Math.ceil(rest.length / 2), boxes = [];
  if (bench.length) boxes.push([say('t-b', ['Kellett ez a csere?', 'Kispadgondok', 'Az edzői döntések boncasztala', 'Ki jött, ki ment, minek']), [bench.join(' ')]]);
  if (rest.length) boxes.push([say('t-r', ['Amit a számok elárulnak', 'A jegyzőkönyv széljegyzetei', 'Nagyító alatt', 'Amit a kamera nem mutatott', 'Kiszivárgott részletek']), [rest.slice(0, half).join(' '), rest.slice(half).join(' ')].filter(Boolean)]);
  const cols = []; for (const k of Object.keys(COLUMNS).sort((a, b) => ago('r', b) - ago('r', a) || (m.id * 7 + a.length * 5) % 11 - (m.id * 7 + b.length * 5) % 11)) { if (cols.length === 3) break; const c = COLUMNS[k](x, say); if (c) { use('r', k); cols.push([c[0], c[1].filter(Boolean).map(smooth)]); } }
  return { boxes, cols };
}
function moreHtml(a) { // a bővebb cikk folytatása: elemzés, még két kép, rovatok
  const { m } = a, x = sceneParts(m), shot = i => { const k = scenesOf(m.id)[i]; return k ? `<figure>${photo(m, '', i)}<figcaption class="cap2">${esc(SCENES[k].cap(x))}. <span>Montázs: a kanapéról</span></figcaption></figure>` : ''; };
  return `<div class="deep">${shot(1)}<div>${a.boxes.map(boxHtml).join('')}</div></div>${a.cols.length ? `<div class="rovat">${a.cols.map(boxHtml).join('')}</div>` : ''}${shot(2)}`;
}
const boxHtml = ([t, ps]) => `<section><h3>${esc(t)}</h3>${ps.map(p => `<p>${esc(p)}</p>`).join('')}</section>`;

function newsroom() { // az összes cikk, időrendben. A fordulatok körbeforognak, így egymás utáni cikkekben nem ismétlődnek.
  return once('news', () => {
    const turn = {}, mem = {}, say = (k, list) => list[(turn[k] = (turn[k] ?? -1) + 1) % list.length], out = new Map, old = [], put = (ms, first) => {
      const base = first && teamOvrs(ms), night = new Map; evenings(first ? ms : D.all).forEach((e, i) => e.forEach((m, k) => night.set(m.id, { i, k, e })));
      let record = old.reduce((r, m) => Math.max(r, Math.abs(m.home.goals - m.away.goals)), 0);
      for (const m of ms) { const a = story(m, old, { say, ov: base || teamOvrs([...old, m]), night: night.get(m.id), record }); if (!first) Object.assign(a, extras(m, [...old], a, say, mem)); out.set(m.id, a); old.push(m); record = Math.max(record, Math.abs(m.home.goals - m.away.goals)); }
    };
    legacy = true; try { put(D.all.filter(archived), true); } finally { legacy = false; } put(D.all.filter(m => !archived(m)), false); // az archívumot a későbbi meccsek nem írhatják át
    return out;
  });
}
function story(m, old, { say, ov, night, record }) {
  const win = winner(m), W = win == null ? 'home' : winSide(m), L = other(W), w = nameOf(userOf(m, W)), l = nameOf(userOf(m, L)), wt = the(m[W].team), lt = the(m[L].team), WT = cap(wt), LT = cap(lt);
  const gw = m[W].goals, gl = m[L].goals, tot = gw + gl, diff = Math.abs(gw - gl), S = sc(gw, gl), flow = goalFlow(m), draw = win == null, pens = m.home.pens != null, T = s => the(m[s].team);
  const games = playerRows([m]).flatMap(p => p.games), of = s => games.filter(g => g.s === s), top = [...games].filter(g => g.goals).sort((a, b) => b.goals - a.goals || (b.rating ?? 0) - (a.rating ?? 0)), hero = top.find(g => g.s === W && g.goals >= 3), sad = top.find(g => g.s === L && g.goals >= 3);
  const low = flow ? flow.reduce((b, f) => f[L] - f[W] > b[L] - b[W] ? f : b, { [W]: 0, [L]: 0 }) : null, down = low ? low[L] - low[W] : 0, dec = !draw && flow?.find(f => f[W] === gl + 1 && f.e.side === W);
  const st = (s, x) => stat(m, s, x), both = x => st(W, x) != null && st(L, x) != null, XG = 'Várható gól (xG)', xw = both(XG) ? st(W, XG) : null, xl = both(XG) ? st(L, XG) : null;
  const run = (u, f) => { let n = 0; for (let i = old.length - 1; i >= 0; i--) { const x = old[i]; if (x.home_user !== u && x.away_user !== u) continue; if (!f(x)) break; n++; } return n; };
  const wu = userOf(m, W), lu = userOf(m, L), streak = draw ? 0 : 1 + run(wu, x => winner(x) === wu), was = draw ? 0 : run(lu, x => winner(x) === lu), skid = draw ? 0 : 1 + run(lu, x => winner(x) != null && winner(x) !== lu);
  const belt = belts(archived(m) ? D.all.filter(archived) : null).at.get(m.id), bname = belt && BELTS[belt.s % 12][0], cup = cupMatches().get(m.id), oa = ov.get(key(m[W].team))?.ovr, ob = ov.get(key(m[L].team))?.ovr, gap = oa && ob ? oa - ob : 0;
  const best = record && diff > record && diff >= 5, place = W === 'home' ? 'hazai pályán' : 'idegenben', H = hero && surname(hero.name), dm = dec && dec.e.minute, dp = dec && !dec.e.own_goal && surname(dec.e.player);
  const kind = draw ? 'draw' : cup?.final ? 'cupfinal' : pens ? 'pens' : best ? 'record' : dec && dec.t > 91 ? 'et' : dec && dec.t >= 83 && diff <= 2 ? 'late' : down >= 2 ? 'back2' : diff >= 7 ? 'rout' : hero?.goals >= 4 ? 'herobig' : gap <= -4 ? 'upset' : was >= 3 ? 'broke'
    : xw != null && xl - xw >= .5 ? 'rob' : tot >= 9 ? 'fest' : diff >= 5 ? 'rout' : down === 1 ? 'back1' : hero ? 'hat' : gl === 0 && diff >= 3 ? 'shut' : belt?.type === 'change' ? 'belt' : diff >= 3 ? 'big' : diff === 1 ? 'tight' : 'two';
  const back = low && ra(sc(low[L], low[W]));
  const heads = {
    cupfinal: [`${w} a kupagyőztes`, `${w} vitrinjébe kerül a serleg`, `Megvan a bajnok: ${w}`],
    pens: ['Lutri volt, és kihúzták', `${WT} bírta idegekkel`, 'Tizenegy méteren dőlt el'],
    record: ['Ilyen verés még nem volt', `Történelmi zakó: ${S}`, 'Átírták a rekordok könyvét'],
    et: ['Százhúsz percig tartott', `Ráadásban roppant össze ${lt}`, `A hosszabbítás ${nak(w)} állt`, 'Kilencven perc nem volt elég'],
    late: [`A ${dm}. percben szakadt rá a tető`, dp ? `${cap(dp)} mondta ki az utolsó szót` : 'A végén dőlt el', 'A hajrában csattant', `${l} már a hosszabbításra készült`, 'Elúszott a legvégén'],
    back2: low && [`${cap(rol(sc(low[L], low[W])))} fordítani? Lehet`, `Kettővel ment ${l}, mégis kikapott`, 'Temették, feltámadt', `Elherdálta az előnyét ${lt}`].filter(x => down === 2 || !x.startsWith('Kettővel')),
    rout: [`${cap(num(gw))} gólt kapott ${lt}`, `${cap(on(l))} átgázolt ${wt}`, 'Kiütés', `Nem volt kegyelem: ${S}`, 'Be kellett volna dobni a törölközőt', 'Ez fájni fog holnap is'],
    herobig: hero && [`${H} ${num(hero.goals)} gólig meg sem állt`, `${H} egyedül is elég volt`, `${H} megállíthatatlan volt`, `${cap(TIMES[hero.goals] ?? hero.goals + ' alkalommal')} ${H}`],
    upset: [`Papíron ${l}, pályán ${w}`, 'Borult a papírforma', `Megbotlott az esélyes ${m[L].team}`, 'Leckét kapott az esélyes'],
    broke: [`${cap(num(was))} győzelem után megállt ${l}`, `Vége ${l} sorozatának`, `${l} is verhető`],
    rob: [`Helyzetekben ${l}, gólokban ${w}`, `${l} támadott, ${w} nyert`, 'Futball ez, nem igazságszolgáltatás', 'Ezt nehéz lesz megemészteni'],
    fest: [`${cap(num(tot))} gól, védekezés sehol`, 'A védők szabadnapot vettek ki', `Gólzápor, ${S}`, 'Kapusnak lenni ma rossz üzlet volt', 'Aki pislogott, gólról maradt le'],
    back1: [`Korán örült ${lt}`, 'Hátrányból, de meglett', `Fordított ${wt}`, `${l} vezetett, ${w} nyert`],
    hat: hero && [`${H} vitte haza a labdát`, `${H} mesterhármasa döntött`, `Három gól, egy név: ${H}`, `${H} napja volt`],
    shut: [`Lehúzta a rolót ${wt}`, `${l} ma nem talált a kapuba`, 'Kapott gól nélkül, gond nélkül'],
    belt: [`${w} derekán az öv`, 'Gazdát cserélt az öv', `${l} öv nélkül távozott`],
    big: [`Simán hozta ${w}`, `${WT} nem hagyott kérdést`, 'Különbség volt', 'Nem volt ellenszer'],
    tight: ['Egy gól, de megvan', `Kicentizte ${w}`, `Megszenvedett érte ${wt}`, 'Hajszálon múlt'],
    two: [`Hozta a kötelezőt ${wt}`, `Nyert ${wt}`, `${w} letudta`, 'Munkagyőzelem'],
    draw: ['Nem bírtak egymással', 'Pontosztozkodás a kanapén', 'Senki sem ment haza boldogan'] }[kind], head = say('h-' + kind, archived(m) ? heads : [...heads, ...MORE['h-' + kind]?.({ w, l, W: wt, L: lt, S, H }) ?? []]);
  // bevezető
  const second = draw ? '' : kind === 'late' || kind === 'et' ? `A döntő gól a ${dm}. percben esett${dp ? `, ${dp} szerezte` : ''}.` : low && down >= 1 ? say('lost', [`Pedig volt, amikor még ${l} csapata vezetett ${back}.`, `A győztesnek ${rol(sc(low[L], low[W]))} kellett talpra állnia.`, `${l} csapata ${back} is vezetett, ebből sem maradt semmi.`]) : hero ? say('hero', [`${H} ${num(hero.goals)} gólt vállalt a győzelemből.`, `${H} ${num(hero.goals)} gólig jutott.`, `A nap embere ${H}, aki ${TIMES[hero.goals] ?? hero.goals + ' alkalommal'} is betalált.`, `${H} neve ${TIMES[hero.goals] ?? hero.goals + ' alkalommal'} került fel az eredményjelzőre.`]) : pens ? `A párbajt ${sc(m.home.pens, m.away.pens)} arányban ${wt} nyerte.` : best ? 'Ekkora különbséggel még senki sem nyert, mióta naplót vezetünk.' : '';
  const lead = [draw ? say('l-draw', [`${cap(T('home'))} és ${T('away')} ${S} arányú döntetlent játszott. Se ${nameOf(m.home_user)}, se ${nameOf(m.away_user)} nem tudott mit kezdeni a másikkal.`]) : pens ? `${WT} tizenegyesekkel verekedte át magát a párharcon ${lt} ellen, a rendes játékidőben ${S} volt.`
    : say('l', [`${w} ${wt} élén ${ra(S)} győzött, ${l} és ${lt} üres kézzel távozott.`, `${WT}, ${val(w)} a kispadon, ${ra(S)} nyert ${place} ${lt} ellen.`, `${cap(place)} nyert ${ra(S)} ${w} csapata, ${wt}. A túloldalon ${l} ült, ${lt} színeiben.`, `${S} lett a vége ${wt} és ${lt} meccsének, a három pont ${nal(w)} maradt.`]), second].filter(Boolean).join(' ');
  // a meccs menete
  const min = e => `${e.minute}.`, names = r => { const g = new Map; for (const f of r) { const n = surname(f.e.player); g.set(n, [...g.get(n) || [], min(f.e)]); } return listed([...g].map(([n, t]) => `${n} (${t.join(', ')})`)); };
  function half(part, start) {
    const runs = []; for (const f of part) { const r = runs.at(-1); if (r && r[0].e.side === f.e.side) r.push(f); else runs.push([f]); }
    let was = start; const text = [], tidy = () => { if (text[0]) text[0] = text[0].replace(/^Aztán (.)/, (_, x) => x.toLocaleUpperCase('hu')); };
    for (const r of runs) {
      const a = r[0].e.side, b = other(a), t = T(a), end = r.at(-1), s = sc(end.home, end.away), p0 = was[a] - was[b], p1 = end[a] - end[b], e = r[0].e, n = surname(e.player), odd = r.some(f => f.e.own_goal || !f.e.player), M = e.minute;
      const how = e.penalty ? ' tizenegyesből' : '', quick = was.t != null && r[0].t - was.t <= 5 && r[0].t > was.t, again = e.assist && surname(e.assist) !== n ? surname(e.assist) : '';
      if (r.length === 1) {
        if (e.own_goal) text.push(`A ${M}. percben ${n ? `${n} a saját kapujába továbbított` : 'öngól esett'}, ${s}.`);
        else if (!n) text.push(`A ${M}. percben ${p1 === 0 ? `egyenlített ${t}` : p0 === 0 ? `előnybe került ${t}` : p1 > 0 ? `növelte előnyét ${t}` : `szépített ${t}`} (${s}).`);
        else if (!was.home && !was.away) text.push(r[0].t <= 10 ? say('quick', [`Alig kezdődött el, a ${M}. percben${how} már be is talált ${n}.`, `Korán jött az első gól, ${n} a ${M}. percben${how} vette be a kaput.`, `${n} nem teketóriázott, a ${M}. percben${how} megszerezte a vezetést.`]) : say('open', [`A ${M}. percben ${n}${how} megszerezte a vezetést.`, `${n} törte meg a jeget a ${M}. percben${how}, ${t} vezetett.`, `Az első gólra a ${M}. percig kellett várni, akkor ${n}${how} volt eredményes.`]));
        else if (p1 === 0) text.push(quick ? say('eqq', [`A válasz nem késett: ${n} a ${M}. percben${how} egyenlített (${s}).`, `Nem sokáig örülhettek, a ${M}. percben ${n}${how} kiegyenlített (${s}).`]) : say('eq', [`A ${M}. percben ${n}${how} egyenlített, ${s}.`, `${n} a ${M}. percben${how} visszahozta a döntetlent (${s}).`, `Aztán ${n} a ${M}. percben${how} egálra módosított (${s}).`]));
        else if (p0 === 0) text.push(say('go', [`A ${M}. percben ${n}${how} előnyhöz juttatta a csapatát (${s}).`, `${n} góljával (${M}.) ${t} ment el, ${s}.`, `A ${M}. percben ${n}${how} talált be, és már ${t} vezetett ${ra(s)}.`]));
        else if (p1 > 0) text.push(again ? say('morea', [`${again} passzából ${n} növelte a különbséget a ${M}. percben (${s}).`, `A ${M}. percben ${again} tálalt, ${n} értékesített, ${s}.`]) : say('more', [`A ${M}. percben ${n}${how} növelte a különbséget (${s}).`, `${n} a ${M}. percben${how} rátett még egyet, ${s}.`, `A ${M}. percben${how} ${n} góljával tovább nőtt a különbség (${s}).`]));
        else text.push(say('less', [`A ${M}. percben ${n}${how} szépített (${s}).`, `${n} a ${M}. percben${how} visszahozott valamit a reményből, ${s}.`, `${n} góljával (${M}.) közelebb jött ${t}, ${s}.`]));
      } else if (odd) text.push(`${cap(t)} zsinórban ${num(r.length)} gólt szerzett a ${r[0].e.minute}. és a ${end.e.minute}. perc között, ${s} lett.`);
      else if (p0 < 0 && p1 > 0) text.push(say('turn', [`${cap(t)} megfordította a meccset, ${names(r)} góljaival már ${ra(s)} vezetett.`, `Innen jött a fordítás: ${names(r)} betalált, ${s}.`]));
      else if (p1 === 0) text.push(say('lev', [`${names(r)} góljaival egyenlített ${t} (${s}).`, `${cap(t)} visszakapaszkodott: ${names(r)}, és máris ${s} állt a táblán.`]));
      else if (p1 < 0) text.push(say('close', [`${names(r)} góljaival ${ra(s)} jött fel ${t}.`, `${cap(t)} nem adta fel, ${names(r)} révén ${ra(s)} zárkózott.`]));
      else if (p0 > 0) text.push(say('roll', [`${cap(t)} nem állt le: ${names(r)} góljaival már ${s} állt a táblán.`, `Jött a folytatás is, ${names(r)} találataival ${ra(s)} nőtt a különbség.`, `Innentől egy kapura ment a játék: ${names(r)}, ${s}.`]));
      else text.push(say('away', [`${names(r)} góljaival ${ra(s)} ellépett ${t}.`, `${cap(t)} rákapcsolt, ${names(r)} góljaival ${ra(s)} húzott el.`, `Aztán ${names(r)} góljaival meglógott ${t}, ${s}.`]));
      was = end;
    }
    tidy(); return { text: text.map(cap), was };
  }
  const paras = []; let ht = null;
  if (flow) {
    const zero = { home: 0, away: 0 }, first = flow.filter(f => f.t < 46), sec = flow.filter(f => f.t >= 46 && f.t < 91), ext = flow.filter(f => f.t >= 91), A = half(first, zero), B = half(sec, { ...A.was, t: null }), E = half(ext, { ...B.was, t: null }); ht = A.was;
    const hs = sc(ht.home, ht.away), hl = ht.home > ht.away ? 'home' : 'away';
    paras.push([...A.text, first.length ? ht.home === ht.away ? say('hte', [`${cap(hs)} volt a félidő.`, `Egál a szünetben (${hs}).`]) : say('ht', [`A szünetben ${hs} állt a táblán.`, `${cap(ra(hs))} vezetett ${T(hl)} a félidőben.`, `A pihenőre ${hs} után vonultak a csapatok.`]) : say('ht0', ['Az első félidőben nem esett gól.', 'Gól nélkül telt az első negyvenöt perc.', 'A szünetig senki sem talált be.'])].join(' '));
    if (sec.length) B.text[0] = say(first.length ? 'h2' : 'h2x', first.length ? ['Fordulás után sem ültek le a csapatok. ', 'A második félidő is gólt hozott. ', '', 'Szünet után folytatódott a gólgyártás. ', ''] : ['Szünet után megjöttek a gólok. ', 'A második félidő kárpótolt mindenkit. ']) + B.text[0];
    else B.text.push(say('h20', ['A második félidő már nem hozott gólt.', 'Fordulás után nem változott az eredmény.', 'A szünet után már egyik kapuba sem ment be.']));
    if (ext.length || extraTime(m) && B.was.home === B.was.away) B.text.push('Jöhetett a hosszabbítás.', ...(ext.length ? E.text : ['Ott már nem esett gól.']));
    paras.push(B.text.join(' '));
  } else if (tot) {
    const by = s => of(s).filter(g => g.goals).sort((a, b) => b.goals - a.goals).map(g => surname(g.name) + (g.goals > 1 ? ` ${TIMES[g.goals] ?? g.goals + ' alkalommal'}` : ''));
    paras.push(SIDES.filter(s => by(s).length).map((s, i) => `${cap(T(s))} oldalán ${listed(by(s))} ${i ? 'talált be' : 'volt eredményes'}.`).join(' '));
  }
  // számok
  const n = [], add = (k, l) => n.push(say(k, l)), POS = 'Labdabirtoklás %', SH = 'Lövések';
  if (xw != null) {
    if (!draw && xl - xw >= .3) add('xr', [`A helyzetek alapján ${l} csapatának kellett volna nyernie: ${fmt(xl, 2)} várható gól állt az oldalán, ${nal(w)} csak ${fmt(xw, 2)}.`, `Várható gólban ${l} jött ki jobban (${fmt(xl, 2)}, ${nal(w)} ${fmt(xw, 2)}), de azért nem jár pont.`]);
    else if (xw - xl >= .7) add('xw', [`Helyzetekben is ${wt} volt jobb, ${fmt(xw, 2)} várható gól jutott neki, az ellenfélnek ${fmt(xl, 2)}.`, `A statisztika sem mond mást: várható gólban ${fmt(xw, 2)}–${fmt(xl, 2)} ${w} javára.`, `Nem a szerencsén múlt: várható gólban ${wt} ${fmt(xw, 2)}, ${lt} ${fmt(xl, 2)}.`, `A papírforma a helyzeteknél is kijött: ${w} ${fmt(xw, 2)}, ${l} ${fmt(xl, 2)} várható gól.`]);
    if (gw - xw >= 1.8) add('fin', [`${WT} ${fmt(xw, 2)} várható gólból lőtt ${gw} gólt, ennél pontosabban aligha lehet.`, `A befejezésre nem lehetett panasz: ${fmt(xw, 2)} várható gólból ${gw} lett.`]);
  }
  if (!draw && both(POS) && st(L, POS) >= 53) add('pos', [`A labdát többet járatta ${lt} (${fmt(st(L, POS))}%), csak épp nem kezdett vele semmit.`, `Hiába volt ${nal(l)} többet a labda (${fmt(st(L, POS))}%).`]);
  if (n.length < 2 && !draw && both(SH) && st(L, SH) >= st(W, SH) + 3) add('sh', [`Lövésből ${lt} próbálkozott többet: ${st(L, SH)} áll a győztes ${st(W, SH)} kísérletével szemben.`]);
  else if (n.length < 2 && st(W, SH) && !draw) add('shw', [`${cap(num(st(W, SH)))} lövés, ${num(gw)} gól, így is lehet gazdálkodni.`, `${WT} ${st(W, SH)} lövésből szerzett ${gw} gólt.`, `A győzteseknek ${st(W, SH)} lövés kellett a ${gw} gólhoz.`]);
  if (!draw && st(L, 'Védések') >= 6) add('gk', [`${LT} kapusa ${num(st(L, 'Védések'))} védéssel még a kisebbik rossz volt.`, `${cap(num(st(L, 'Védések')))} védéssel ${lt} kapusán biztosan nem múlt.`, `${LT} kapusának ${num(st(L, 'Védések'))} védésért ital jár.`]);
  for (const e of m.events.filter(e => e.type === 'red')) { const p = surname(e.player) || 'Egy játékos', at = e.minute ? ` a ${e.minute}. percben` : ''; add('red', [`${p}${at} idő előtt az öltözőbe vonulhatott, piros lapot kapott.`, `Piros lapot is láttunk, ${p} hagyta magára${at} a csapatát.`, `${p}${at} a kiállítás sorsára jutott, ${T(e.side)} tíz emberrel fejezte be.`]); }
  const y = cardCount(m, 'home', 'yellow') + cardCount(m, 'away', 'yellow'); if (y >= 4) add('yel', [`A játékvezető ${num(y)} sárga lapot osztott ki.`, `Kemény meccs volt, ${num(y)} sárga lappal.`]);
  const flop = of(L).filter(g => g.ovr >= 84 && g.rating != null && g.rating < 6 && lineOf(g.pos || '') !== 'gk').sort((a, b) => a.rating - b.rating)[0]; if (flop && !draw) add('flop', [`${surname(flop.name)} ${fmt(flop.rating)} osztályzatot kapott, ettől a névtől többet várnak.`, `A vesztesek sztárja, ${surname(flop.name)} (${fmt(flop.rating)}) végig láthatatlan maradt.`]);
  if (sad && !draw) n.push(`${surname(sad.name)} ${num(sad.goals)} gólja ezúttal kevés volt.`);
  if (n.length) paras.push(n.slice(0, 4).join(' '));
  // mi következik ebből
  const c = [];
  if (cup) c.push(cup.final && !draw ? `Ezzel eldőlt ${the(cup.cup.name)}, a győztes ${nameOf(cup.state.champ)}.` : `A meccs ${the(cup.cup.name)} része volt (${cup.label.toLowerCase()}).`);
  if (belt?.type === 'change') c.push(say('bc', [`Az öv is gazdát cserélt: ${the(bname)} mostantól ${nal(w)} van.`, `${w} a győzelemmel elvette ${tol(l)} a hónap övét (${bname}).`]));
  else if (belt?.type === 'first') c.push(`${cap(MONTHS[belt.s % 12])} első győztese elvitte a hónap övét is, ${the(bname)} ${w} derekára került.`);
  else if (belt?.type === 'vacant') c.push(`A gazdátlanul maradt öv (${bname}) ${w} derekára került.`);
  else if (belt?.type === 'kept' && (belt.def === 1 || belt.def % 3 === 0)) c.push(say('bk', [`${nameOf(belt.u)} ezzel ${belt.def === 1 ? 'először' : belt.def + '. alkalommal'} védte meg az övet (${bname}).`, `Az öv maradt a helyén, ${nal(nameOf(belt.u))} ez ${belt.def === 1 ? 'az első' : `már a ${belt.def}.`} védés.`]));
  if (was >= 3) c.push(`${l} ${num(was)} győztes meccs után kapott ki.`); else if (streak >= 3) c.push(say('str', [`${w} sorozatban a ${streak}. meccsét nyerte.`, `${nak(w)} ez zsinórban a ${streak}. győzelme.`])); else if (skid >= 3) c.push(`${l} sorozatban ${skid}. alkalommal hagyta el vesztesen a kanapét.`);
  if (hero) { const g = [...old, m].reduce((n, x) => n + SIDES.reduce((k, s) => k + (key(x[s].team) === key(m[W].team) ? x[s].players.filter(p => key(p.name) === key(hero.name)).reduce((q, p) => q + (p.goals || 0), 0) : 0), 0), 0); if (g > hero.goals) c.push(`${H} már ${g} gólnál jár ${wt} színeiben.`); }
  if (!draw && night.k === night.e.length - 1 && night.k > 1) { const x = night.e.filter(q => winner(q) === wu).length, z = night.e.filter(q => winner(q) === lu).length; c.push(new Set(night.e.flatMap(q => [q.home_user, q.away_user])).size === 2 ? `Ez volt az este utolsó meccse, a mérleg ${x === z ? `${x}–${z}` : `${sc(x, z)} ${x > z ? w : l} javára`}.` : 'Ez volt az este utolsó meccse.'); }
  if (c.length) paras.push(c.slice(0, 3).join(' '));
  const h2h = [...old, m].filter(x => [wu, lu].includes(x.home_user) && [wu, lu].includes(x.away_user)), hw = u => h2h.filter(x => winner(x) === u).length;
  const kicker = cup ? `${cup.cup.name} · ${cup.label}` : belt?.type === 'change' ? 'Övcsere' : belt?.type === 'kept' || belt?.type === 'first' ? 'Övmeccs' : 'Kanapéfoci';
  return { m, kind, kicker, head: smooth(head), lead: smooth(lead), paras: paras.filter(Boolean).map(p => p.split(/(?<=[a-záéíóöőúüű)%][.]) (?=[a-z])/).map(cap).join(' ')).map(smooth), ht, hero: top[0], W, L, h2h: `${nameOf(wu)}–${nameOf(lu)} egymás ellen: ${hw(wu)}–${hw(lu)}`, value: WHAT[kind] + diff / 3 + tot / 6 + (cup ? 3 : 0) + (belt?.type === 'change' ? 2 : 0) + (sad ? 1 : 0) };
}
function protocol(a) { // a lapok jegyzőkönyve: fejléc, gólszerzők, lapok, osztályzatok
  const { m } = a, g = s => { const by = new Map; sorted(m.events).filter(e => e.type === 'goal' && e.side === s).forEach(e => { const n = (surname(e.player) || 'ismeretlen') + (e.own_goal ? ' öngól' : ''); by.set(n, [...by.get(n) || [], (e.minute || '?') + (e.penalty ? ', 11-esből' : '')]); }); return [...by].map(([n, t]) => `${n} (${t.map(x => x.includes(',') ? x.replace(',', '.,') : x + '.').join(', ')})`).join(', '); };
  const card = t => SIDES.map(s => m.events.filter(e => e.type === t && e.side === s).map(e => `${surname(e.player) || 'ismeretlen'}${e.minute ? ` (${e.minute}.)` : ''}`).join(', ')), pair = ([x, y]) => x && y ? `${x}, ill. ${y}` : x || y;
  const order = { gk: 0, def: 1, mid: 2, att: 3 }, marks = s => { const l = [[], [], [], [], []]; m[s].players.filter(p => p.rating != null).forEach(p => l[order[lineOf(p.pos)] ?? 4].push(`${surname(p.name)} ${fmt(p.rating)}`)); return l.filter(x => x.length).map(x => x.join(', ')).join(' – '); };
  const row = (t, v) => v ? `<p><b>${t}</b> ${esc(v)}</p>` : '', ht = a.ht ? ` (${a.ht.home}–${a.ht.away})` : '';
  return `<aside class="proto"><h3>${esc(m.home.team)}–${esc(m.away.team)} ${esc(scoreText(m))}${ht}</h3><p>${esc(cap(date(m.played_at)))}, kanapé, ${new Set([m.home_user, m.away_user]).size} néző. Vezette: a konzol.</p>
  <p>${esc(m.home.team)}: ${esc(nameOf(m.home_user))}. ${esc(m.away.team)}: ${esc(nameOf(m.away_user))}.</p>${row('Gólszerző:', pair(SIDES.map(g)))}${row('Sárga lap:', pair(card('yellow')))}${row('Kiállítva:', pair(card('red')))}
  ${SIDES.map(s => row(`${esc(m[s].team)}:`, marks(s))).join('')}<p>${esc(a.h2h)}</p></aside>`;
}

/* élő közvetítés: a legfrissebb bejegyzés van felül */
function live(a) {
  const { m } = a, evs = sorted(m.events), out = [{ min: '1’', t: 'Elkezdődött!', x: `${m.home.team} a hazai, ${m.away.team} a vendég. A kontrollernél ${nameOf(m.home_user)} és ${nameOf(m.away_user)}.`, c: '' }], flow = goalFlow(m), got = new Map, n = { home: 0, away: 0 }, id = m.id;
  const pick = (l, k) => l[(id + k) % l.length], score = () => `${n.home}–${n.away}`; let paused = false, k = 0, before = null;
  for (const e of evs) {
    const t = minute(e), p = surname(e.player), T = the(m[e.side].team), M = e.minute; k++;
    if (!paused && t >= 46) { out.push({ min: 'Szünet', t: 'Félidő.', x: flow ? `${score()} az állás.` : '', c: 'pause', s: score() }); paused = true; }
    if (e.type === 'goal') {
      const d0 = n[e.side] - n[other(e.side)]; n[e.side]++; const d = d0 + 1, c = e.own_goal ? 0 : (got.get(e.side + p) || 0) + 1; if (p && !e.own_goal) got.set(e.side + p, c);
      const first = n.home + n.away === 1, state = !flow ? '' : first ? `Vezet ${T}.` : d === 0 ? pick(['Egyenlő az állás!', 'Kezdődik elölről az egész!', 'Megvan az egyenlítés!'], k) : d === 1 ? pick([`Újra kell számolni, mert vezet ${T}!`, `Előnyben ${T}!`], k) : d < 0 ? pick(['Szépítés, van még remény.', 'Valami visszajött.', 'Egy lépéssel közelebb.'], k) : d >= 5 ? pick(['Ezt már nézni is rossz.', 'Valaki állítsa le.', 'Már csak a számlálót pörgetik.'], k) : pick(['Nő a különbség.', 'Hátradőlhet a kispad.', 'Nagyon megy a szekér.'], k);
      const more = [c === 2 && 'Duplázott!', c === 3 && 'Megvan a mesterhármasa!', c > 3 && smooth(`Ez már a ${c}. gólja!`), e.penalty && 'Tizenegyesből.', e.assist && `A gólpassz: ${surname(e.assist)}.`, before != null && t - before <= 2 && 'Percek alatt a második!'].filter(Boolean).join(' '); before = t;
      out.push({ min: M ? M + '’' : '', t: `${e.own_goal ? 'Öngól!' : pick(['GÓÓÓL!', 'GÓL!', 'Bent van!', 'GÓÓÓÓÓL!'], k)} ${p ? p + '!' : ''} ${score()}`, x: [state, more].filter(Boolean).join(' '), c: 'goal', s: score() });
    } else out.push({ min: M ? M + '’' : '', ...{ yellow: { t: `Sárga lap: ${p || T}`, x: pick(['Bekerült a noteszba.', 'Ezt nem lehetett megúszni.', 'Innentől óvatosabban.'], k), c: 'yellow' }, red: { t: `KIÁLLÍTÁS! ${p}`, x: `${cap(T)} emberhátrányban.`, c: 'red' }, sub: { t: `Csere, ${m[e.side].team}`, x: `${p} jön${e.off ? `, ${surname(e.off)} megy` : ''}.`, c: '' }, injury: { t: `Sérülés: ${p || T}`, x: 'Ápolni kell.', c: '' } }[e.type], s: score() });
  }
  if (m.home.pens != null) out.push({ min: '11-esek', t: `Tizenegyespárbaj: ${m.home.pens}–${m.away.pens}`, x: '', c: 'goal' });
  const w = winner(m); out.push({ min: 'Vége', t: `LEFÚJTÁK! ${scoreText(m)}`, x: w == null ? 'Döntetlen, senki sem elégedett.' : `${nameOf(w)} nyert.`, c: 'pause', s: `${m.home.goals}–${m.away.goals}` });
  return out;
}
const liveRow = (r, on = '') => `<li class="${r.c} ${on}"><span>${esc(r.min)}</span><div><b>${esc(r.t)}</b> ${esc(r.x)}</div></li>`;
let liveTimer = 0;
function playLive(id) { // a meccs újra, bejegyzésenként
  const a = newsroom().get(id), rows = live(a), list = $('#live'), head = $('#livehead'), b = $('[data-live]'); let i = 0;
  clearTimeout(liveTimer); if (b.dataset.on) return stop();
  function stop() { delete b.dataset.on; b.textContent = 'Lejátszás élőben'; head.classList.remove('on'); $('b', head).textContent = `${a.m.home.goals}–${a.m.away.goals}`; $('small', head).textContent = 'Vége'; list.innerHTML = [...rows].reverse().map(r => liveRow(r)).join(''); }
  b.dataset.on = 1; b.textContent = 'Ugrás a végére'; head.classList.add('on'); list.innerHTML = ''; $('b', head).textContent = '0–0';
  (function step() { if (!list.isConnected) return; const r = rows[i++]; if (!r) return stop(); list.insertAdjacentHTML('afterbegin', liveRow(r, 'in')); if (r.s) $('b', head).textContent = r.s; $('small', head).textContent = r.min; liveTimer = setTimeout(step, r.c === 'goal' ? 2200 : r.c === 'red' ? 1900 : 1100); })();
}

/* sajtófotó: rajzolt jelenet a játékosok valódi arcképével, a csapatok színeiben. A képernyőképek közt alig van használható kép. */
const photos = new Map, PW = 1190, PH = 669;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const teamCrest = async (t, from) => { for (let c, last; (c = crestSrc(t, from)) && c !== last; last = c) { const i = await artImg(c); if (i) return i; } return null; };
const hsl = (r, g, b) => { const x = Math.max(r, g, b) / 255, n = Math.min(r, g, b) / 255, d = x - n, l = (x + n) / 2; return [d ? 60 * (x === r / 255 ? ((g - b) / 255 / d + 6) % 6 : x === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4) : 0, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
// ahol a címer uralkodó színe félrevinne: árnyalat, telítettség, világosság
const KIT = [[/^(liverpool|ac milan|milano|bayern|fc bayern)/, 356, .8, .4], [/^(man utd|manchester united|nott|sunderland|southampton|arsenal|brentford)/, 356, .8, .45], [/^(spurs|tottenham|real madrid|germany|england|juventus)/, 225, .35, .3], [/^(newcastle)/, 210, .06, .16], [/^(coventry|manchester city|man city)/, 202, .7, .55], [/^(fulham)/, 210, .05, .22], [/^(aston villa|west ham)/, 338, .6, .32], [/^(crystal palace|fc barcelona|barcelona)/, 224, .75, .38], [/^(spain|morocco)/, 356, .75, .42], [/^(ferencv)/, 145, .7, .3]];
function teamHue(img, team) { // a címer uralkodó színe; ha nincs neki, szürke
  const kit = KIT.find(k => k[0].test(key(team))); if (kit) return kit.slice(1);
  if (!img) return [150, .35, .3];
  const [, g] = canvas(32, 32); g.drawImage(img, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data, bin = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { if ((x - 16) ** 2 + (y - 16) ** 2 > 190) continue; const q = (y * 32 + x) * 4, [h, s, l] = hsl(d[q], d[q + 1], d[q + 2]); if (s < .35 || l < .14 || l > .85) continue; const b = bin[Math.round(h / 30) % 12]; b[0] += s; b[1] += (h > 345 ? h - 360 : h) * s; b[2] += s * s; b[3] += l * s; }
  const b = bin.reduce((a, c) => c[0] > a[0] ? c : a); return b[0] < 12 ? [215, .1, .35] : [b[1] / b[0], Math.min(.85, b[2] / b[0]), Math.min(.5, Math.max(.32, b[3] / b[0]))];
}
const tone = ([h, s, l], dl = 0) => `hsl(${h} ${100 * s}% ${100 * Math.min(.95, Math.max(.05, l + dl))}%)`;
function cutHead(img) { // fej kivágása: a háttér soronként egyszínű, ezért a két széléről indulva kitölthető
  const w = 192, h = Math.round(w * img.naturalHeight / img.naturalWidth), [c, g] = canvas(w, h); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
  const im = g.getImageData(0, 0, w, h), d = im.data, out = new Uint8Array(w * h), ref = [], stack = [];
  for (let y = 0; y < h; y++) { const at = x => [0, 1, 2].map(k => d[(y * w + x) * 4 + k]), last = ref[y - 1], a = at(1), b = at(w - 2), far = p => last ? Math.hypot(...p.map((v, k) => v - last[k])) : 0, best = far(a) < far(b) ? a : b; ref.push(last && far(best) > 14 ? last : best); }
  const free = i => { const y = Math.floor(i / w), r = ref[y]; return !out[i] && Math.hypot(d[i * 4] - r[0], d[i * 4 + 1] - r[1], d[i * 4 + 2] - r[2]) < 26; }, push = i => { if (free(i)) { out[i] = 1; stack.push(i); } };
  for (let y = 0; y < h * .97; y++) { push(y * w); push(y * w + w - 1); } for (let x = 0; x < w; x++) push(x);
  while (stack.length) { const i = stack.pop(), x = i % w; if (x) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
  let n = 0; const skin = [0, 0, 0]; for (let i = 0; i < w * h; i++) if (out[i]) { d[i * 4 + 3] = 0; n++; }
  for (let y = Math.round(h * .6); y < h * .7; y++) for (let x = Math.round(w * .42); x < w * .58; x++) { for (let k = 0; k < 3; k++) skin[k] += d[(y * w + x) * 4 + k]; skin.n = (skin.n || 0) + 1; }
  g.putImageData(im, 0, 0); g.globalCompositeOperation = 'destination-in';
  let hole = 0; for (let y = Math.round(h * .3); y < h * .8; y++) for (let x = Math.round(w * .32); x < w * .68; x++) hole += out[y * w + x];
  const share = n / w / h; if (share < .15 || share > .62 || hole > 60) { g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; g.drawImage(img, 0, 0, w, h); g.globalCompositeOperation = 'destination-in'; g.beginPath(); g.ellipse(w / 2, h * .5, w * .37, h * .45, 0, 0, 7); g.fill(); } // nem vált el a háttér: sima ovális
  else { const [m, q] = canvas(w, h); q.filter = 'blur(1.2px)'; q.drawImage(c, 0, 0); g.drawImage(m, 0, 0); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h * .8); g.quadraticCurveTo(w * .72, h * .93, w / 2, h); g.quadraticCurveTo(w * .28, h * .93, 0, h * .8); g.fill(); }
  return { c, skin: `rgb(${skin.slice(0, 3).map(v => Math.round(v / skin.n))})` };
}
// ízületek a talppont fölött: [könyök, kéz] és [térd, láb], balról jobbra; y felfelé nő
const POSES = {
  arms: { a: [[-88, 292], [-118, 392], [88, 292], [118, 392]], l: [[-30, 72], [-46, 4], [30, 72], [46, 4]] },
  jump: { a: [[-92, 262], [-84, 178], [84, 300], [98, 404]], l: [[-52, 92], [-30, 24], [34, 66], [66, 14]], up: 46, tilt: -.07 },
  plane: { a: [[-96, 252], [-176, 270], [96, 246], [176, 236]], l: [[-34, 74], [-70, 18], [44, 84], [38, 6]], tilt: .13 },
  knees: { a: [[-98, 266], [-160, 334], [98, 266], [160, 334]], l: [[-52, 60], [-112, 66], [52, 60], [112, 66]], up: -58 },
  point: { a: [[-82, 296], [-92, 404], [82, 296], [92, 404]], l: [[-26, 70], [-24, 2], [40, 78], [60, 10]], tilt: .05 },
  sad: { a: [[-112, 300], [-76, 372], [112, 300], [76, 372]], l: [[-28, 70], [-36, 2], [28, 70], [36, 2]], tilt: .06, front: true },
  shrug: { a: [[-84, 178], [-140, 226], [84, 178], [140, 226]], l: [[-26, 72], [-32, 2], [26, 72], [32, 2]] },
};
function figure(pose, hue, head, crestImg, number, extra = {}) { // külön vászonra, hogy fehér vágott széle lehessen, mint egy montázsnak
  const P = POSES[pose], [c, g] = canvas(460, 600), X = 230, Y = 560, skin = head?.skin ?? '#c98f68', shirt = tone(hue), dark = tone(hue, -.13), light = hue[2] > .42 ? '#1b2026' : '#f3f3ef';
  g.translate(X, Y - (P.up || 0)); g.rotate(P.tilt || 0); g.lineCap = g.lineJoin = 'round';
  const line = (pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, -y) : g.moveTo(x, -y)); g.stroke(); };
  for (const s of [0, 1]) { const k = P.l[s * 2], f = P.l[s * 2 + 1], hip = [s ? 21 : -21, 138], sx = s ? 1 : -1, mid = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    line([hip, k, f], 27, skin); line([mid(k, f, .25), f], 29, shirt); line([mid(k, f, .25), mid(k, f, .34)], 30, light); line([f, [f[0] + sx * 17, f[1] - 2]], 21, '#16191d'); line([hip, mid(hip, k, .78)], 42, light); }
  const arms = () => { for (const s of [0, 1]) { const e = P.a[s * 2], h = P.a[s * 2 + 1], sh = [s ? 45 : -45, 240], cut = sh.map((v, i) => v + (e[i] - v) * .8); line([sh, e, h], 23, skin); line([sh, cut], 38, s ? dark : shirt); g.fillStyle = skin; g.beginPath(); g.arc(h[0], -h[1], 16, 0, 7); g.fill(); if (pose === 'point') line([h, [h[0], h[1] + 28]], 9, skin); } };
  if (extra.cape) { g.fillStyle = '#d8121c'; g.beginPath(); g.moveTo(-50, -256); g.lineTo(50, -256); g.quadraticCurveTo(90, -150, 128, -36); g.quadraticCurveTo(60, -70, 10, -30); g.quadraticCurveTo(-50, -66, -120, -30); g.quadraticCurveTo(-86, -150, -50, -256); g.fill(); }
  if (!P.front) arms();
  g.fillStyle = shirt; g.beginPath(); g.moveTo(-62, -254); g.quadraticCurveTo(0, -274, 62, -254); g.lineTo(50, -128); g.lineTo(-50, -128); g.closePath(); g.fill();
  g.save(); g.clip(); g.fillStyle = dark; g.fillRect(28, -280, 40, 160); g.restore();
  if (crestImg) { g.save(); g.beginPath(); g.arc(24, -208, 16, 0, 7); g.clip(); g.drawImage(crestImg, 8, -224, 32, 32); g.restore(); }
  g.fillStyle = light; g.font = '800 46px system-ui,"Segoe UI",sans-serif'; g.textAlign = 'center'; g.fillText(number, 0, -146);
  if (head) { const w = 172, h = w * head.c.height / head.c.width; g.drawImage(head.c, -w / 2, -236 - h, w, h); }
  else { g.fillStyle = skin; g.beginPath(); g.ellipse(0, -330, 58, 74, 0, 0, 7); g.fill(); g.fillStyle = '#2b1d14'; g.beginPath(); g.ellipse(0, -372, 60, 40, 0, Math.PI, 0); g.fill(); for (const x of [-20, 20]) { g.beginPath(); g.arc(x, -334, 6, 0, 7); g.fill(); } g.strokeStyle = '#2b1d14'; g.lineWidth = 5; g.beginPath(); pose === 'sad' ? g.arc(0, -284, 18, Math.PI * 1.15, Math.PI * 1.85) : g.arc(0, -312, 22, .2, Math.PI - .2); g.stroke(); }
  const top = -236 - 172 * (head ? head.c.height / head.c.width : 1.3), tall = -236 - top;
  if (extra.mask) { g.fillStyle = '#101317'; g.beginPath(); g.ellipse(0, top + tall * .46, 66, 25, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; for (const x of [-24, 24]) { g.beginPath(); g.ellipse(x, top + tall * .46, 15, 9, 0, 0, 7); g.fill(); } g.fillStyle = '#101317'; for (const x of [-20, 28]) { g.beginPath(); g.arc(x, top + tall * .46, 5, 0, 7); g.fill(); } }
  if (extra.police) { g.fillStyle = '#1c2c55'; g.beginPath(); g.moveTo(-68, top + tall * .27); g.lineTo(-84, top + tall * .02); g.quadraticCurveTo(0, top - 34, 84, top + tall * .02); g.lineTo(68, top + tall * .27); g.closePath(); g.fill(); g.fillStyle = '#0c1224'; g.beginPath(); g.ellipse(0, top + tall * .29, 72, 15, 0, 0, 7); g.fill(); g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(0, top + tall * .1, 13, 0, 7); g.fill(); }
  if (P.front) arms();
  const [o, q] = canvas(460, 600); for (let i = 0; i < 20; i++) q.drawImage(c, 7 * Math.cos(i * Math.PI / 10), 7 * Math.sin(i * Math.PI / 10));
  q.globalCompositeOperation = 'source-in'; q.fillStyle = '#fff'; q.fillRect(0, 0, 460, 600); q.globalCompositeOperation = 'source-over'; q.drawImage(c, 0, 0); return o;
}
/* A képek jelenetei. A meccs története dönti el, melyik illik rá, és mindig az kerül sorra, amelyik a legrégebben szerepelt. */
const FAT = '900 1px system-ui,"Segoe UI",sans-serif', fat = (g, s, col, align = 'center') => { g.font = FAT.replace('1px', s + 'px'); g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; };
const box = (g, x, y, w, h, r, col) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); if (col) { g.fillStyle = col; g.fill(); } };
const poly = (g, pts, col) => { g.beginPath(); pts.forEach(p => g.lineTo(...p)); g.closePath(); g.fillStyle = col; g.fill(); };
const ball = (g, x, y, r) => { g.save(); g.translate(x, y); g.rotate(x); g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = '#fff'; g.fill(); g.clip(); g.fillStyle = '#1a1d20'; for (let i = 0; i < 6; i++) { const t = i * Math.PI * .4, d = i === 5 ? 0 : r * .92; g.beginPath(); g.arc(d * Math.cos(t), d * Math.sin(t), r * .3, 0, 7); g.fill(); } g.restore(); g.strokeStyle = '#1a1d20'; g.lineWidth = Math.max(1.5, r * .08); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };
function sticker(img, x, y, w, turn = 0, g) { // fej fehér vágott széllel, az áll alja az y-on
  const h = w * img.height / img.width, [o, q] = canvas(w + 24, h + 24); for (let i = 0; i < 16; i++) q.drawImage(img, 12 + 6 * Math.cos(i * Math.PI / 8), 12 + 6 * Math.sin(i * Math.PI / 8), w, h);
  q.globalCompositeOperation = 'source-in'; q.fillStyle = '#fff'; q.fillRect(0, 0, w + 24, h + 24); q.globalCompositeOperation = 'source-over'; q.drawImage(img, 12, 12, w, h);
  g.save(); g.translate(x, y - h / 2); g.rotate(turn); g.shadowColor = '#0008'; g.shadowBlur = 12; g.shadowOffsetY = 5; g.drawImage(o, -w / 2 - 12, -h / 2 - 12); g.restore();
}
const plain = () => { const [c, g] = canvas(192, 250); g.fillStyle = '#c98f68'; g.beginPath(); g.ellipse(96, 128, 66, 92, 0, 0, 7); g.fill(); g.fillStyle = '#2b1d14'; g.beginPath(); g.ellipse(96, 82, 70, 52, 0, Math.PI, 0); g.fill(); for (const x of [72, 120]) { g.beginPath(); g.arc(x, 124, 7, 0, 7); g.fill(); } g.strokeStyle = '#2b1d14'; g.lineWidth = 6; g.beginPath(); g.arc(96, 160, 22, .2, Math.PI - .2); g.stroke(); return { c, skin: '#c98f68' }; };
function rays(x, hue, cx = PW * .47, cy = PH * .62) { const { g } = x; g.fillStyle = tone(hue, -.06); g.fillRect(0, 0, PW, PH); g.fillStyle = tone(hue, .07); for (let i = 0; i < 18; i++) { const t = i * Math.PI / 9 + .1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 1400 * Math.cos(t), cy + 1400 * Math.sin(t)); g.lineTo(cx + 1400 * Math.cos(t + .17), cy + 1400 * Math.sin(t + .17)); g.fill(); } }
function crowd({ g, rnd }, hue, top = 398) { for (let r = 0; r < 4; r++) for (let x = -20 + r * 17; x < PW + 30; x += 38) { const y = top + r * 36 + rnd() * 12, X = x + rnd() * 10; g.fillStyle = g.strokeStyle = tone(hue, -.2 - r * .035); g.beginPath(); g.arc(X, y, 13, 0, 7); g.fill(); g.fillRect(X - 17, y + 11, 34, 60); if (rnd() > .45) { g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(X - 13, y + 18); g.lineTo(X - 20, y - 24 - rnd() * 10); g.moveTo(X + 13, y + 18); g.lineTo(X + 20, y - 24 - rnd() * 10); g.stroke(); } } }
function pitch({ g }, top = 548) { g.fillStyle = '#2f8f46'; g.fillRect(0, top, PW, PH); for (let x = -200; x < PW + 200; x += 240) poly(g, [[x + 60, top], [x + 180, top], [x + 170, PH], [x - 10, PH]], '#37a052'); g.fillStyle = '#fff'; g.fillRect(0, top - 4, PW, 6); }
function confetti({ g, rnd }, hue, n = 90) { for (let i = 0; i < n; i++) { g.save(); g.translate(rnd() * PW, rnd() * 470); g.rotate(rnd() * 6); g.fillStyle = [tone(hue, .3), '#fff', '#ffd23f', tone(hue, .18)][i % 4]; g.fillRect(-7, -4, 8 + rnd() * 9, 7); g.restore(); } }
function burst({ g }, text, x = 1062, y = 98) { g.save(); g.translate(x, y); g.rotate(.12); g.scale(.86, .86); g.beginPath(); for (let i = 0; i < 32; i++) { const r = i % 2 ? 84 : 106, t = i * Math.PI / 16; g.lineTo(r * 1.15 * Math.cos(t), r * Math.sin(t)); } g.closePath(); g.fillStyle = '#ffd91a'; g.strokeStyle = '#b3131b'; g.lineWidth = 6; g.fill(); g.stroke(); fat(g, 52, '#b3131b'); g.fillText(text, 0, 3, 168); g.restore(); }
const put = ({ g }, f, x, ground, k, turn = 0) => { g.save(); g.shadowColor = '#0008'; g.shadowBlur = 16; g.shadowOffsetY = 6; g.translate(x, ground - 260 * k); g.rotate(turn); g.drawImage(f, -230 * k, -300 * k, 460 * k, 600 * k); g.restore(); };
const HAPPY = ['arms', 'jump', 'plane', 'point', 'knees'], goalsOn = p => p?.goals ? String(p.goals) : '';
// when: mikor illik a meccsre; rare: ha illik, előnyt kap; cap: képaláírás; draw: maga a kép
const SCENES = {
  trio: { when: x => !x.draw, cap: () => 'A mezeken a góljaik száma', async draw(x) {
    rays(x, x.H); crowd(x, x.H); pitch(x); confetti(x, x.H); const [p, q] = x.star, mate = q?.goals || x.src(q) ? q : null;
    put(x, figure('sad', x.hue[x.L], await x.head(x.sad[0]), x.mark[x.L], ''), 1000, 618, .84); if (mate) put(x, figure(HAPPY[(x.m.id + 2) % 4], x.H, await x.head(mate), x.mark[x.W], goalsOn(mate)), 200, 618, .92);
    put(x, figure(HAPPY[x.m.id % 5], x.H, await x.head(p), x.mark[x.W], goalsOn(p)), 590, 650, 1.24); burst(x, p?.goals >= 3 ? `${p.goals} GÓL` : x.score); } },
  shrug: { when: x => x.draw, cap: () => 'Mindketten a másikra mutogattak', async draw(x) {
    rays(x, x.hue.home); crowd(x, x.hue.away); pitch(x); for (const [s, X] of [['home', 360], ['away', 830]]) put(x, figure('shrug', x.hue[s], await x.head(x.by(s, p => p.goals)[0]), x.mark[s], ''), X, 640, 1.2); burst(x, x.score, 595, 120); } },
  podium: { when: x => !x.draw && x.star.filter(p => p.goals).length >= 3, cap: x => `Dobogós este: ${listed(x.star.slice(0, 3).map(p => surname(p.name)))}`, async draw(x) {
    const { g } = x; rays(x, x.H, PW / 2, 330); confetti(x, x.H, 150); g.fillStyle = tone(x.H, -.24); g.fillRect(0, 610, PW, 70);
    for (const [i, X, top, col] of [[1, 270, 500, '#c9ced4'], [2, 920, 535, '#c98a4b'], [0, 595, 440, '#f2c230']]) { put(x, figure(['arms', 'point', 'arms'][i], x.H, await x.head(x.star[i]), x.mark[x.W], goalsOn(x.star[i])), X, top + 8, i ? .78 : .84); box(g, X - 155, top, 310, 240, 8, col); g.fillStyle = '#ffffff55'; g.fillRect(X - 155, top, 310, 14); fat(g, 84, '#0006'); g.fillText(i + 1, X, Math.min(top + 82, 600)); } } },
  wanted: { when: x => x.star[0]?.goals >= 3 && x.src(x.star[0]), cap: () => 'Aki felismeri, haladéktalanul értesítse a védelmet', async draw(x) {
    const { g, rnd } = x, p = x.star[0], h = await x.head(p); g.fillStyle = '#6b4526'; g.fillRect(0, 0, PW, PH); for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#7a5130' : '#734b2b'; g.fillRect(i * 135, 0, 131, PH); g.strokeStyle = '#0002'; g.lineWidth = 3; for (let k = 0; k < 4; k++) { g.beginPath(); const X = i * 135 + 15 + rnd() * 100; g.moveTo(X, 0); g.bezierCurveTo(X + 20, 200, X - 20, 450, X + 8, PH); g.stroke(); } }
    g.save(); g.translate(PW / 2, PH / 2); g.rotate(-.025); g.shadowColor = '#000a'; g.shadowBlur = 24; g.shadowOffsetY = 10; g.fillStyle = '#ead9b0'; g.fillRect(-430, -312, 860, 624); g.shadowColor = 'transparent'; g.strokeStyle = '#3a2412'; g.lineWidth = 6; g.strokeRect(-408, -290, 816, 580); g.font = '900 92px Georgia,serif'; g.fillStyle = '#3a2412'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KÖRÖZÉS ALATT', 0, -226, 770);
    g.fillStyle = '#c9b27c'; g.fillRect(-380, -160, 310, 400); g.strokeRect(-380, -160, 310, 400); g.save(); g.beginPath(); g.rect(-377, -157, 304, 394); g.clip(); g.filter = 'sepia(.75) contrast(1.1)'; const w = 290; g.drawImage(h.c, -225 - w / 2, 245 - w * h.c.height / h.c.width, w, w * h.c.height / h.c.width); g.restore();
    const t = (s, y, z, b = 700) => { g.font = `${b} ${z}px Georgia,serif`; g.fillText(s, 170, y, 440); }; g.fillStyle = '#3a2412'; t(surname(p.name).toLocaleUpperCase('hu'), -118, 60, 900); t('Bűne:', -48, 30, 400); t(`${p.goals} rendbeli góllövés`, -4, 42); t(`Sértett: ${x.m[x.L].team}`, 46, 30, 400); t('Különös ismertetőjele:', 104, 30, 400); t('mindig szabadon hagyják', 142, 34); t('JUTALOM: EGY PIZZA', 212, 42, 900);
    for (const [X, Y] of [[-415, -298], [415, -298], [-415, 298], [415, 298]]) { g.beginPath(); g.arc(X, Y, 9, 0, 7); g.fillStyle = '#4a4f55'; g.fill(); } g.restore(); } },
  net: { when: x => x.gw >= 5 && x.keeper, rare: true, cap: x => `${surname(x.keeper.name)} mögött lassan elfogyott a hely`, async draw(x) {
    const { g, rnd } = x; g.fillStyle = '#17324a'; g.fillRect(0, 0, PW, PH); crowd(x, x.H, 250); pitch(x, 470); g.strokeStyle = '#ffffff66'; g.lineWidth = 2; for (let X = 150; X <= 1040; X += 34) { g.beginPath(); g.moveTo(X, 90); g.lineTo(X + (X - 595) * -.07, 520); g.stroke(); } for (let Y = 90; Y < 520; Y += 34) { g.beginPath(); g.moveTo(140, Y); g.lineTo(1050, Y); g.stroke(); }
    g.strokeStyle = '#fff'; g.lineWidth = 18; g.lineCap = 'round'; g.beginPath(); g.moveTo(140, 545); g.lineTo(140, 84); g.lineTo(1050, 84); g.lineTo(1050, 545); g.stroke(); for (let i = 0; i < x.gw; i++) { const side = i % 2 ? 1 : -1; ball(g, 595 + side * (185 + (i >> 1) % 4 * 72 + rnd() * 14), 505 - Math.floor((i >> 1) / 4) * 74 + rnd() * 22, 36); }
    put(x, figure('sad', [48, .9, .5], await x.head(x.keeper), x.mark[x.L], '1'), 595, 655, 1.12); burst(x, `${x.gw} GÓL`); } },
  bus: { when: x => !x.draw && x.gl <= 1 && x.gw - x.gl <= 3 && x.faces(x.W, 4).length >= 4, rare: true, cap: x => `${cap(the(x.m[x.W].team))} leparkolt a tizenhatosnál`, async draw(x) {
    const { g } = x; rays(x, x.H, PW / 2, 300); crowd(x, x.H, 330); pitch(x, 500); g.strokeStyle = '#fff'; g.lineWidth = 14; g.strokeRect(110, 130, 970, 420); g.save(); g.shadowColor = '#0009'; g.shadowBlur = 20; box(g, 140, 170, 910, 390, 36, tone(x.H)); g.restore(); g.fillStyle = tone(x.H, -.14); g.fillRect(140, 440, 910, 70); g.fillStyle = '#ffffff30'; g.fillRect(170, 186, 850, 12);
    const f = x.faces(x.W, 5); for (let i = 0; i < 5; i++) { const X = 172 + i * 168; box(g, X, 215, 154, 200, 14, '#a9d3ea'); if (f[i]) { g.save(); box(g, X, 215, 154, 200, 14); g.clip(); const h = (await x.head(f[i])).c, w = 142; g.drawImage(h, X + 6, 418 - w * h.height / h.width, w, w * h.height / h.width); g.restore(); } g.strokeStyle = '#1b2026'; g.lineWidth = 7; box(g, X, 215, 154, 200, 14); g.stroke(); }
    fat(g, 46, '#fff'); g.fillText('ITT NINCS ÁTJÁRÁS', 595, 477, 700); for (const X of [310, 880]) { g.fillStyle = '#16191d'; g.beginPath(); g.arc(X, 562, 58, 0, 7); g.fill(); g.fillStyle = '#aeb6bd'; g.beginPath(); g.arc(X, 562, 27, 0, 7); g.fill(); } g.fillStyle = '#ffe27a'; g.beginPath(); g.arc(1030, 520, 16, 0, 7); g.fill(); burst(x, x.score, 1070, 100); } },
  ship: { when: x => !x.draw && (x.a.kind.startsWith('back') || x.gw - x.gl >= 5) && x.faces(x.L, 3).length >= 3, rare: true, cap: x => x.a.kind.startsWith('back') ? 'Volt még hely a mentőcsónakban, de senki sem kereste' : `${cap(the(x.m[x.L].team))} a kapitánnyal együtt süllyedt`, async draw(x) {
    const { g, rnd } = x, f = x.faces(x.L, 4), sky = g.createLinearGradient(0, 0, 0, 480); sky.addColorStop(0, '#0b1730'); sky.addColorStop(1, '#2c4c74'); g.fillStyle = sky; g.fillRect(0, 0, PW, PH); g.fillStyle = '#fff'; for (let i = 0; i < 90; i++) g.fillRect(rnd() * PW, rnd() * 300, 2.5, 2.5); g.beginPath(); g.arc(150, 110, 46, 0, 7); g.fillStyle = '#f5eecb'; g.fill();
    poly(g, [[930, 470], [985, 300], [1035, 345], [1090, 230], [1190, 380], [1190, 520], [930, 520]], '#dcecf5'); poly(g, [[1090, 230], [1190, 380], [1190, 520], [1070, 520]], '#b4d0e2');
    g.save(); g.translate(560, 420); g.rotate(-.2); for (const [i, X] of [[0, -150], [1, 0], [2, 150]]) { g.fillStyle = tone(x.hue[x.L]); g.fillRect(X - 28, -330, 56, 130); g.fillStyle = '#16191d'; g.fillRect(X - 28, -330, 56, 26); } box(g, -270, -215, 540, 120, 10, '#f3efe4'); poly(g, [[-420, -110], [420, -110], [330, 130], [-330, 130]], '#20262d'); g.fillStyle = tone(x.hue[x.L]); g.fillRect(-415, -110, 830, 16); fat(g, 44, '#fff'); g.fillText(x.m[x.L].team.toLocaleUpperCase('hu'), 0, -50, 640); if (x.mark[x.L]) { g.save(); g.beginPath(); g.arc(-335, -45, 34, 0, 7); g.clip(); g.drawImage(x.mark[x.L], -369, -79, 68, 68); g.restore(); }
    for (let i = 0; i < f.length; i++) sticker((await x.head(f[i])).c, -215 + i * 145, -92, 118, [.1, -.08, .06, -.1][i], g); g.restore();
    for (const [Y, c] of [[470, '#1d4f7a'], [530, '#184468'], [595, '#123754']]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, PH); g.lineTo(0, Y); for (let X = 0; X <= PW + 60; X += 60) g.quadraticCurveTo(X + 30, Y - 28, X + 60, Y); g.lineTo(PW, PH); g.fill(); } ball(g, 880, 585, 30); burst(x, x.score, 1062, 110); } },
  lottery: { when: x => x.a.kind === 'pens', rare: true, cap: () => 'Az e heti nyerőszámokat a tizenegyespontról húzták', async draw(x) {
    const { g, rnd } = x, f = [...x.faces('home', 5), ...x.faces('away', 5)].sort((a, b) => a.name < b.name ? -1 : 1); rays(x, [275, .6, .35], PW / 2, 320); confetti(x, [48, .9, .55], 120); box(g, 420, 520, 350, 120, 18, '#b3131b'); fat(g, 46, '#fff'); g.fillText(`${Math.max(x.m.home.pens, x.m.away.pens)}–${Math.min(x.m.home.pens, x.m.away.pens)}`, 595, 582); g.beginPath(); g.arc(595, 290, 262, 0, 7); g.fillStyle = '#ffffff30'; g.fill(); g.strokeStyle = '#ffffffcc'; g.lineWidth = 12; g.stroke();
    for (const [i, [X, Y]] of [[595, 290], [440, 230], [750, 235], [510, 420], [680, 425], [560, 130], [410, 360], [782, 360], [680, 128]].entries()) { const p = f[i]; g.beginPath(); g.arc(X, Y, 68, 0, 7); g.fillStyle = ['#ffd23f', '#ff6b5e', '#7de08a', '#7dc8ff'][i % 4]; g.fill(); if (p) { const h = (await x.head(p)).c, w = 96; g.save(); g.clip(); g.translate(X, Y); g.rotate(rnd() - .5); g.drawImage(h, -w / 2, 62 - w * h.height / h.width, w, w * h.height / h.width); g.restore(); } }
    for (const [s, X] of [['home', 160], ['away', 1030]]) put(x, figure(s === x.W ? 'arms' : 'sad', x.hue[s], await x.head(x.by(s, p => p.rating ?? 0)[0]), x.mark[s], ''), X, 640, .95); } },
  heist: { when: x => !x.draw && (x.a.kind === 'rob' || x.gw - x.gl === 1), rare: true, cap: () => 'Az elkövető a három ponttal ismeretlen irányba távozott', async draw(x) {
    const { g, rnd } = x; g.fillStyle = '#0f1830'; g.fillRect(0, 0, PW, PH); g.fillStyle = '#f5eecb'; g.beginPath(); g.arc(90, 95, 56, 0, 7); g.fill(); for (let X = 0; X < PW; X += 120) { const h = 170 + rnd() * 220; g.fillStyle = '#1a2747'; g.fillRect(X, 540 - h, 112, h); g.fillStyle = '#ffd76a'; for (let q = 0; q < 8; q++) if (rnd() > .45) g.fillRect(X + 18 + (q % 2) * 46, 560 - h + (q >> 1) * 44, 24, 24); } g.fillStyle = '#2a2f38'; g.fillRect(0, 540, PW, 140); g.fillStyle = '#ffffffb0'; for (let X = 20; X < PW; X += 160) g.fillRect(X, 600, 90, 9); poly(g, [[0, 420], [560, 560], [0, 660]], '#ffe98a33');
    g.save(); g.shadowColor = '#0008'; g.shadowBlur = 14; g.fillStyle = '#b99a62'; g.beginPath(); g.ellipse(1010, 285, 135, 145, .2, 0, 7); g.fill(); g.restore(); fat(g, 62, '#4a3512'); g.fillText('3', 1035, 250); fat(g, 50, '#4a3512'); g.fillText('PONT', 1040, 310, 180);
    put(x, figure('plane', x.H, await x.head(x.star[0]), x.mark[x.W], '', { mask: true }), 720, 645, 1.12, .06); put(x, figure('arms', [222, .55, .3], await x.head(x.sad[0]), null, '', { police: true }), 255, 640, 1); burst(x, x.score, 560, 105); } },
  goliath: { when: x => !x.draw && ['upset', 'broke', 'rob'].includes(x.a.kind) && x.src(x.sad[0]), rare: true, cap: x => `${surname(x.sad[0].name)} még mindig keresi, honnan jött`, async draw(x) {
    const { g } = x; rays(x, [30, .5, .5], 250, 480); g.fillStyle = '#c79a5b'; g.fillRect(0, 560, PW, 120); g.fillStyle = '#b1854a'; for (let i = 0; i < 40; i++) g.fillRect(i * 31 % PW, 575 + i * 47 % 80, 26, 5); put(x, figure('sad', x.hue[x.L], await x.head(x.sad[0]), x.mark[x.L], ''), 830, 780, 1.55, .1); put(x, figure('point', x.H, await x.head(x.star[0]), x.mark[x.W], ''), 215, 645, .72);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.setLineDash([16, 14]); g.beginPath(); g.moveTo(290, 380); g.quadraticCurveTo(480, 70, 690, 190); g.stroke(); g.setLineDash([]); ball(g, 700, 200, 36); burst(x, x.score, 470, 480); } },
  flight: { when: x => x.star[0]?.goals >= 2 && ['herobig', 'late', 'et', 'hat', 'back2', 'back1'].includes(x.a.kind), rare: true, cap: x => `Nem madár, nem repülő: ${surname(x.star[0].name)}`, async draw(x) {
    const { g, rnd } = x, sky = g.createLinearGradient(0, 0, 0, PH); sky.addColorStop(0, '#2b79c9'); sky.addColorStop(1, '#bfe3f7'); g.fillStyle = sky; g.fillRect(0, 0, PW, PH); g.fillStyle = '#ffffffd0'; for (const [X, Y, k] of [[170, 130, 1], [960, 170, 1.2], [620, 70, .7], [1080, 420, .8]]) for (const [a, b, q] of [[0, 0, 40], [44, 8, 32], [-44, 10, 30], [14, -22, 34]]) { g.beginPath(); g.arc(X + a * k, Y + b * k, q * k, 0, 7); g.fill(); }
    for (let X = -10; X < PW; X += 92) { const h = 70 + rnd() * 160; g.fillStyle = tone(x.H, -.12 + rnd() * .08); g.fillRect(X, PH - h, 86, h); g.fillStyle = '#ffffff55'; for (let Y = PH - h + 14; Y < PH - 16; Y += 30) for (const q of [14, 48]) g.fillRect(X + q, Y, 18, 14); }
    g.strokeStyle = '#ffffffa0'; g.lineWidth = 7; g.lineCap = 'round'; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(40 + i * 28, 420 + i * 24); g.lineTo(240 + i * 22, 340 + i * 26); g.stroke(); } put(x, figure('point', x.H, await x.head(x.star[0]), x.mark[x.W], goalsOn(x.star[0]), { cape: true }), 640, 610, 1.16, .62); burst(x, `${x.star[0].goals} GÓL`); } },
  red: { when: x => x.sent && x.src(x.sent), rare: true, cap: x => `${surname(x.sent.name)} szerint hozzá sem ért`, async draw(x) {
    const { g } = x, s = x.sent.s; rays(x, [356, .75, .4], 330, 260); crowd(x, x.hue[s]); pitch(x); put(x, figure('shrug', x.hue[s], await x.head(x.sent), x.mark[s], ''), 760, 655, 1.28); g.save(); g.translate(300, 330); g.rotate(-.13); g.strokeStyle = '#16191d'; g.lineCap = 'round'; g.lineWidth = 96; g.beginPath(); g.moveTo(-30, 460); g.lineTo(0, 130); g.stroke(); g.strokeStyle = '#e0b08a'; g.lineWidth = 74; g.beginPath(); g.moveTo(0, 130); g.lineTo(4, 62); g.stroke(); box(g, -95, -250, 190, 270, 16, '#fff'); box(g, -86, -241, 172, 252, 12, '#d8121c'); g.lineWidth = 27; for (const X of [-46, -14, 18, 50]) { g.beginPath(); g.moveTo(X, 58); g.lineTo(X, 8); g.stroke(); } g.restore(); burst(x, 'KI!'); } },
  versus: { when: x => (x.draw || x.gw - x.gl <= 2) && x.src(x.by('home', p => p.goals)[0]) && x.src(x.by('away', p => p.goals)[0]), cap: x => `${nameOf(x.m.home_user)} és ${nameOf(x.m.away_user)} ismét szorítóba lépett`, async draw(x) {
    const { g, rnd } = x; for (const [s, k] of [['home', 0], ['away', 1]]) { g.save(); g.beginPath(); (k ? [[655, 0], [PW, 0], [PW, PH], [535, PH]] : [[0, 0], [655, 0], [535, PH], [0, PH]]).forEach(p => g.lineTo(...p)); g.clip(); g.fillStyle = tone(x.hue[s], -.08); g.fillRect(0, 0, PW, PH); g.fillStyle = tone(x.hue[s], .06); for (let i = 0; i < 14; i++) poly(g, [[i * 100, 0], [i * 100 + 45, 0], [i * 100 - 75, PH], [i * 100 - 120, PH]], g.fillStyle);
      const p = x.by(s, q => q.goals)[0]; if (x.mark[s]) { g.globalAlpha = .25; g.beginPath(); g.arc(k ? 1010 : 180, 200, 150, 0, 7); g.clip(); g.drawImage(x.mark[s], k ? 860 : 30, 50, 300, 300); } g.restore(); sticker((await x.head(p)).c, k ? 890 : 300, 560, 370, k ? .05 : -.05, g); }
    poly(g, [[650, -10], [560, 300], [610, 300], [530, PH + 10], [680, 260], [622, 260], [710, -10]], '#ffd91a'); g.fillStyle = '#101317e8'; g.fillRect(0, 565, PW, 104); fat(g, 62, '#fff'); g.fillText(nameOf(x.m.home_user).toLocaleUpperCase('hu'), 270, 620, 430); g.fillText(nameOf(x.m.away_user).toLocaleUpperCase('hu'), 920, 620, 430); fat(g, 70, '#ffd91a'); g.fillText(x.score, 595, 620, 190); } },
  album: { when: x => !x.draw && x.faces(x.W, 5).length >= 5, cap: () => 'Aki cserélne, jelentkezzen a szerkesztőségben', async draw(x) {
    const { g } = x, f = x.faces(x.W, 5); g.fillStyle = tone(x.H, -.1); g.fillRect(0, 0, PW, PH); g.fillStyle = tone(x.H, -.02); for (let i = 0; i < 12; i++) poly(g, [[i * 140 - 200, 0], [i * 140 - 130, 0], [i * 140 + 90, PH], [i * 140 + 20, PH]], g.fillStyle); g.fillStyle = '#fff'; g.fillRect(0, 26, PW, 84); fat(g, 52, tone(x.H, -.12)); g.fillText(x.m[x.W].team.toLocaleUpperCase('hu') + ' MATRICAALBUM', 595, 70, 1080);
    for (let i = 0; i < 6; i++) { const X = 215 + (i % 3) * 380, Y = 262 + (i > 2 ? 268 : 0), p = f[i]; g.save(); g.translate(X, Y); g.rotate([-.04, .03, -.02, .035, -.03, .05][i]); if (!p) { g.strokeStyle = '#fff'; g.lineWidth = 4; g.setLineDash([14, 10]); g.strokeRect(-150, -122, 300, 244); fat(g, 34, '#fff'); g.fillText('HIÁNYZIK:', 0, -18); g.fillText(`${x.m[x.L].team} védelme`, 0, 28, 270); g.restore(); continue; }
      g.shadowColor = '#0008'; g.shadowBlur = 14; g.fillStyle = '#fff'; g.fillRect(-150, -122, 300, 244); g.shadowColor = 'transparent'; g.fillStyle = tone(x.H, .12); g.fillRect(-140, -112, 280, 178); g.save(); g.beginPath(); g.rect(-140, -112, 280, 178); g.clip(); const h = (await x.head(p)).c, w = 142; g.drawImage(h, -w / 2, 72 - w * h.height / h.width, w, w * h.height / h.width); g.restore(); fat(g, 30, '#16191d'); g.fillText(surname(p.name), 0, 94, 200); if (p.rating != null) { box(g, 84, -106, 50, 40, 6, '#ffd91a'); fat(g, 24, '#16191d'); g.fillText(fmt(p.rating), 109, -85, 46); } if (p.goals) for (let k = 0; k < Math.min(p.goals, 4); k++) ball(g, -122, -90 + k * 34, 14); g.restore(); } } },
};
/* újabb jelenetek: csak a bővebb cikkek használják */
const serif = (g, s, col, w = 900, align = 'center') => { g.font = `${w} ${s}px Georgia,serif`; g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; };
const bust = async (x, p, X, Y, w) => { const h = (await x.head(p)).c; x.g.drawImage(h, X - w / 2, Y - w * h.height / h.width, w, w * h.height / h.width); }; // az áll alja az Y-on
const planks = (g, a, b, n = 9) => { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * PW / n, 0, PW / n + 1, PH); } };
const firstSub = x => sorted(x.m.events).map(e => e.type === 'sub' && e.player && e.off && e.minute ? { e, i: x.all.find(p => p.s === e.side && key(p.name) === key(e.player)), o: x.all.find(p => p.s === e.side && key(p.name) === key(e.off)) } : null).filter(c => c && x.src(c.i) && x.src(c.o)).sort((a, b) => (b.i.goals || 0) - (a.i.goals || 0))[0];
const hurt = x => { const e = x.m.events.find(e => e.type === 'injury' && e.player); return e && x.all.find(p => p.s === e.side && key(p.name) === key(e.player)); };
const lostStar = x => x.all.filter(p => p.pos !== 'GK' && p.ovr >= 82 && p.rating != null && p.rating < 6.6 && !p.goals && x.src(p)).sort((a, b) => a.rating - b.rating)[0];
Object.assign(SCENES, {
  swap: { extra: true, when: x => firstSub(x), rare: true, cap: x => { const c = firstSub(x); return `${surname(c.o.name)} ki, ${surname(c.i.name)} be. A tábla nem hazudik`; }, async draw(x) {
    const { g } = x, c = firstSub(x), s = c.e.side; rays(x, x.hue[s], PW / 2, 330); crowd(x, x.hue[s]); pitch(x); put(x, figure('sad', x.hue[s], await x.head(c.o), x.mark[s], ''), 200, 645, 1.05); put(x, figure('jump', x.hue[s], await x.head(c.i), x.mark[s], goalsOn(c.i)), 990, 655, 1.05);
    g.fillStyle = '#16191d'; g.fillRect(575, 380, 40, 290); g.save(); g.shadowColor = '#000a'; g.shadowBlur = 22; box(g, 370, 110, 450, 300, 30, '#16191d'); g.restore(); box(g, 390, 130, 200, 220, 14, '#2a0c0e'); box(g, 600, 130, 200, 220, 14, '#0b2a16'); fat(g, 120, '#ff4438'); g.fillText('KI', 490, 225, 180); fat(g, 120, '#3dff7c'); g.fillText('BE', 700, 225, 180); fat(g, 28, '#ff8d85'); g.fillText(surname(c.o.name), 490, 320, 180); fat(g, 28, '#93ffb7'); g.fillText(surname(c.i.name), 700, 320, 180); fat(g, 34, '#ffd91a'); g.fillText(`${c.e.minute}. PERC`, 595, 381); } },
  milk: { extra: true, when: x => lostStar(x), rare: true, cap: x => `Utoljára a kezdőkörben látták: ${surname(lostStar(x).name)}`, async draw(x) {
    const { g } = x, p = lostStar(x); g.fillStyle = '#9ed0e6'; g.fillRect(0, 0, PW, PH); g.fillStyle = '#8bc3dc'; for (let X = 0; X < PW; X += 90) g.fillRect(X, 0, 4, 500); for (let Y = 30; Y < 500; Y += 90) g.fillRect(0, Y, PW, 4); g.fillStyle = '#c58a52'; g.fillRect(0, 500, PW, 170); g.fillStyle = '#a9713e'; g.fillRect(0, 500, PW, 12);
    g.save(); g.shadowColor = '#0007'; g.shadowBlur = 26; poly(g, [[380, 150], [450, 40], [740, 40], [810, 150], [810, 640], [380, 640]], '#fff'); g.restore(); g.fillStyle = '#e3e9ee'; g.fillRect(380, 150, 430, 6); g.fillRect(450, 40, 290, 34); fat(g, 44, '#1e5fa8'); g.fillText('KANAPÉ TEJ', 595, 116, 330); g.fillStyle = '#1e5fa8'; g.fillRect(380, 172, 430, 66); fat(g, 54, '#fff'); g.fillText('ELTŰNT', 595, 207);
    box(g, 475, 256, 240, 236, 6, '#dfe5ea'); g.save(); box(g, 475, 256, 240, 236, 6); g.clip(); g.filter = 'grayscale(1)'; await bust(x, p, 595, 494, 180); g.restore(); fat(g, 36, '#16191d'); g.fillText(surname(p.name), 595, 520, 400); fat(g, 23, '#444'); g.fillText(`Értéke: ${p.ovr}, osztályzata: ${fmt(p.rating)}`, 595, 560, 400); g.fillText('Ha látta, passzoljon neki.', 595, 594, 400);
    g.fillStyle = '#ffffffd0'; poly(g, [[930, 400], [1070, 400], [1050, 610], [950, 610]], '#ffffff90'); poly(g, [[937, 455], [1063, 455], [1048, 606], [952, 606]], '#fff'); g.fillStyle = '#d9a35a'; for (const [X, Y] of [[190, 590], [260, 560], [130, 548]]) { g.beginPath(); g.arc(X, Y, 44, 0, 7); g.fill(); g.fillStyle = '#5b3416'; for (const [a, b] of [[-14, -10], [12, 6], [-4, 18], [18, -16]]) { g.beginPath(); g.arc(X + a, Y + b, 6, 0, 7); g.fill(); } g.fillStyle = '#d9a35a'; } } },
  hospital: { extra: true, when: x => hurt(x) && x.src(hurt(x)), rare: true, cap: x => `${surname(hurt(x).name)} jól van, a zselét kérte repetának`, async draw(x) {
    const { g } = x, p = hurt(x); g.fillStyle = '#cfe6df'; g.fillRect(0, 0, PW, PH); g.fillStyle = '#b7d6cc'; g.fillRect(0, 330, PW, 14); g.fillStyle = '#8fa9a2'; g.fillRect(0, 580, PW, 90); box(g, 90, 60, 250, 190, 10, '#fff'); fat(g, 30, '#c0392b'); g.fillText('LÁZLAP', 215, 95); g.strokeStyle = '#c0392b'; g.lineWidth = 6; g.lineJoin = 'round'; g.beginPath(); [[115, 210], [150, 190], [185, 200], [220, 140], [255, 170], [310, 120]].forEach(q => g.lineTo(...q)); g.stroke();
    g.strokeStyle = '#7f8b91'; g.lineWidth = 10; g.beginPath(); g.moveTo(960, 580); g.lineTo(960, 70); g.lineTo(890, 70); g.stroke(); box(g, 860, 80, 62, 110, 14, '#ffffffd0'); box(g, 860, 130, 62, 60, 14, tone(x.hue[p.s])); g.strokeStyle = '#9fb0b6'; g.lineWidth = 4; g.beginPath(); g.moveTo(891, 190); g.bezierCurveTo(880, 330, 760, 300, 700, 430); g.stroke();
    g.fillStyle = '#59656b'; g.fillRect(250, 270, 22, 330); g.fillRect(900, 400, 22, 200); g.save(); g.shadowColor = '#0006'; g.shadowBlur = 18; box(g, 262, 440, 650, 90, 20, '#fff'); box(g, 285, 330, 230, 130, 40, '#f4f8fa'); g.restore(); sticker((await x.head(p)).c, 410, 445, 190, -.22, g); g.save(); g.translate(400, 262); g.rotate(-.22); box(g, -84, -30, 168, 40, 14, '#fff'); g.fillStyle = '#d8121c'; g.fillRect(-8, -24, 16, 28); g.fillRect(-14, -18, 28, 16); g.restore();
    g.fillStyle = tone(x.hue[p.s]); g.beginPath(); g.moveTo(480, 540); g.lineTo(480, 440); g.quadraticCurveTo(640, 370, 912, 440); g.lineTo(912, 540); g.fill(); g.save(); g.translate(800, 400); g.rotate(-.35); box(g, -100, -36, 200, 72, 34, '#fff'); fat(g, 24, '#1e5fa8'); g.fillText('Jobbulást!', 0, 2); g.restore(); burst(x, 'JAJ!', 1070, 330); } },
  sofa: { extra: true, when: x => !x.draw && x.faces(x.L, 4).length >= 3, cap: x => `${cap(the(x.m[x.L].team))} a lefújás után. Senki sem kérte a távirányítót`, async draw(x) {
    const { g } = x, f = x.faces(x.L, 4), H = x.hue[x.L]; g.fillStyle = '#4b3b52'; g.fillRect(0, 0, PW, PH); g.fillStyle = '#54435c'; for (let X = 0; X < PW; X += 80) g.fillRect(X, 0, 38, 520); g.fillStyle = '#3a2a22'; g.fillRect(0, 520, PW, 150); box(g, 440, 40, 310, 120, 8, '#d9b46a'); box(g, 454, 54, 282, 92, 4, '#f4efe3'); serif(g, 34, '#3a2412'); g.fillText('Majd legközelebb', 595, 100, 260);
    g.save(); g.shadowColor = '#000a'; g.shadowBlur = 26; box(g, 110, 250, 970, 330, 50, tone(H, -.04)); g.restore(); for (let i = 0; i < f.length; i++) { const X = 595 + (i - (f.length - 1) / 2) * 215; box(g, X - 75, 400, 150, 160, 44, tone(H, .16)); sticker((await x.head(f[i])).c, X, 425, 158, [.1, -.07, .12, -.1][i], g); } box(g, 150, 490, 890, 110, 30, tone(H, .03)); box(g, 60, 360, 120, 250, 44, tone(H, -.1)); box(g, 1010, 360, 120, 250, 44, tone(H, -.1));
    poly(g, [[540, 470], [650, 470], [635, 575], [555, 575]], '#fff'); for (let i = 0; i < 3; i++) { g.fillStyle = '#d8121c'; g.fillRect(552 + i * 36, 470, 15, 104); } g.fillStyle = '#ffe9a8'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(547 + i * 12, 466 - i % 3 * 10, 13, 0, 7); g.fill(); } burst(x, x.score, 1070, 110); } },
  board: { extra: true, when: x => x.faces(x.L, 3).length >= 3 && x.faces(x.W, 3).length >= 3, cap: x => `${nameOf(userOf(x.m, x.L))} taktikája, utólag rekonstruálva`, async draw(x) {
    const { g } = x; g.fillStyle = '#8a5a33'; g.fillRect(0, 0, PW, PH); g.fillStyle = '#23503d'; g.fillRect(26, 26, PW - 52, PH - 52); g.strokeStyle = '#ffffffb0'; g.lineWidth = 5; g.strokeRect(60, 60, 1070, 550); g.beginPath(); g.moveTo(595, 60); g.lineTo(595, 610); g.stroke(); g.beginPath(); g.arc(595, 335, 90, 0, 7); g.stroke(); g.strokeRect(60, 185, 150, 300); g.strokeRect(980, 185, 150, 300);
    const A = x.faces(x.W, 3), B = x.faces(x.L, 3), P = [[330, 170], [390, 350], [320, 530]], Q = [[800, 200], [890, 360], [780, 540]]; g.strokeStyle = '#ffd91a'; g.lineWidth = 9; g.lineCap = 'round'; for (const [i, [X, Y]] of P.entries()) { g.beginPath(); g.moveTo(X + 60, Y - 10); g.bezierCurveTo(620, Y + (i - 1) * -90, 760, 335 + (i - 1) * 110, 1040, 335 + (i - 1) * 40); g.stroke(); poly(g, [[1072, 335 + (i - 1) * 40], [1036, 315 + (i - 1) * 40], [1036, 355 + (i - 1) * 40]], '#ffd91a'); }
    for (const [L, C, s] of [[A, P, x.W], [B, Q, x.L]]) for (const [i, [X, Y]] of C.entries()) { g.save(); g.shadowColor = '#0008'; g.shadowBlur = 12; g.beginPath(); g.arc(X, Y, 62, 0, 7); g.fillStyle = tone(x.hue[s], .08); g.fill(); g.restore(); g.save(); g.beginPath(); g.arc(X, Y, 56, 0, 7); g.clip(); await bust(x, L[i], X, Y + 60, 96); g.restore(); } g.save(); g.translate(905, 120); g.rotate(-.06); fat(g, 38, '#fff'); g.fillText('??? itt állj ???', 0, 0, 330); g.restore(); g.save(); g.translate(430, 92); fat(g, 30, '#ffffffc0'); g.fillText('ők csak jönnek', 0, 0); g.restore(); } },
  tv: { extra: true, when: x => !x.draw && x.src(x.star[0]), cap: () => 'Minden csatorna megszakította az adását, a miénk biztosan', async draw(x) {
    const { g } = x, p = x.star[0]; g.fillStyle = '#122544'; g.fillRect(0, 0, PW, PH); g.fillStyle = '#1a3560'; for (let i = 0; i < 9; i++) for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(60 + i * 135, 60 + k * 110, 5 + (i + k) % 3 * 9, 0, 7); g.fill(); } g.save(); box(g, 640, 70, 480, 340, 12, tone(x.H)); g.clip(); g.fillStyle = tone(x.H, .1); for (let i = 0; i < 6; i++) poly(g, [[640 + i * 110, 70], [690 + i * 110, 70], [600 + i * 110, 410], [550 + i * 110, 410]], tone(x.H, .08)); g.restore();
    if (x.mark[x.W]) { g.save(); g.beginPath(); g.arc(880, 240, 120, 0, 7); g.clip(); g.drawImage(x.mark[x.W], 760, 120, 240, 240); g.restore(); } put(x, figure('shrug', [220, .35, .25], await x.head(p), null, ''), 330, 660, 1.2); g.fillStyle = '#0c1830'; g.fillRect(0, 440, PW, 230); g.fillStyle = '#d8121c'; g.fillRect(0, 455, 430, 62); fat(g, 38, '#fff', 'left'); g.fillText('RENDKÍVÜLI HÍR', 34, 488, 370); g.fillStyle = '#fff'; g.fillRect(0, 517, PW, 90); fat(g, 48, '#16191d', 'left'); g.fillText(x.a.head, 34, 564, 1120);
    g.fillStyle = '#ffd91a'; g.fillRect(0, 607, PW, 62); fat(g, 28, '#16191d', 'left'); g.fillText(`${x.m.home.team}–${x.m.away.team} ${x.score}  ·  ${nameOf(userOf(x.m, x.L))} nem kommentálta  ·  a kanapé sértetlen`, 34, 640, 1120); box(g, 1010, 24, 150, 44, 8, '#d8121c'); fat(g, 28, '#fff'); g.fillText('ÉLŐ', 1085, 47); } },
  tomb: { extra: true, when: x => x.gw >= 3 && !x.draw, cap: x => `${cap(the(x.m[x.L].team))} védelmétől szűk családi körben búcsúztak`, async draw(x) {
    const { g, rnd } = x, sky = g.createLinearGradient(0, 0, 0, 520); sky.addColorStop(0, '#1b1f3b'); sky.addColorStop(1, '#5d5a7e'); g.fillStyle = sky; g.fillRect(0, 0, PW, PH); g.fillStyle = '#f5eecb'; g.beginPath(); g.arc(1040, 110, 60, 0, 7); g.fill(); g.fillStyle = '#23263f'; for (const [X, k] of [[90, 1], [1110, .8]]) { g.fillRect(X - 9, 250, 18, 300); for (let i = 0; i < 6; i++) { g.save(); g.translate(X, 270 + i * 34); g.rotate((i % 2 ? 1 : -1) * .9); g.fillRect(0, -5, 110 * k, 9); g.restore(); } } g.fillStyle = '#26402c'; g.beginPath(); g.moveTo(0, PH); g.lineTo(0, 540); g.quadraticCurveTo(595, 470, PW, 545); g.lineTo(PW, PH); g.fill();
    const f = x.by(x.L, p => (x.src(p) ? 20 : 0) + (lineOf(p.pos || '') === 'def' ? 9 : 0))[0]; g.save(); g.shadowColor = '#000b'; g.shadowBlur = 30; g.beginPath(); g.moveTo(365, 610); g.lineTo(365, 240); g.quadraticCurveTo(365, 50, 595, 50); g.quadraticCurveTo(825, 50, 825, 240); g.lineTo(825, 610); g.closePath(); g.fillStyle = '#a5a9ad'; g.fill(); g.restore(); serif(g, 36, '#33383d'); g.fillText('ITT NYUGSZIK', 595, 130); if (x.mark[x.L]) { g.save(); g.globalAlpha = .8; g.beginPath(); g.arc(595, 215, 56, 0, 7); g.clip(); g.drawImage(x.mark[x.L], 539, 159, 112, 112); g.restore(); }
    serif(g, 42, '#33383d'); g.fillText(x.m[x.L].team, 595, 312, 410); g.fillText('védelme', 595, 360); serif(g, 30, '#4a5056', 400); const t = sorted(x.m.events).find(e => e.type === 'goal' && e.side === x.W && e.minute)?.minute; g.fillText(t ? `Élt ${t} percet` : 'Rövid életű volt', 595, 418); g.fillText(`Gyászolja: ${nameOf(userOf(x.m, x.L))}`, 595, 460, 400); g.fillText('és egy magányos kapus', 595, 500); for (let i = 0; i < 26; i++) { const X = 330 + rnd() * 530, Y = 592 + rnd() * 40; g.fillStyle = ['#ff6b8a', '#ffd23f', '#fff', '#c58cff'][i % 4]; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(X + 7 * Math.cos(k * 1.26), Y + 7 * Math.sin(k * 1.26), 5, 0, 7); g.fill(); } } put(x, figure('sad', x.hue[x.L], await x.head(f), x.mark[x.L], ''), 185, 650, .95); burst(x, x.score, 1010, 330); } },
  movie: { extra: true, when: x => x.star[0]?.goals >= 2 && x.src(x.star[0]), cap: x => `Bemutató ma este minden jobb kanapén. Főszerepben: ${surname(x.star[0].name)}`, async draw(x) {
    const { g, rnd } = x, p = x.star[0], bad = x.faces(x.L, 2), sky = g.createLinearGradient(0, 0, 0, PH); sky.addColorStop(0, '#190a12'); sky.addColorStop(.6, '#a8321a'); sky.addColorStop(1, '#ffb02e'); g.fillStyle = sky; g.fillRect(0, 0, PW, PH); for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,${120 + rnd() * 120},40,${.3 + rnd() * .6})`; g.beginPath(); g.arc(rnd() * PW, rnd() * PH, 2 + rnd() * 6, 0, 7); g.fill(); } g.fillStyle = '#12080c'; for (let X = 0; X < PW; X += 66) { const h = 60 + rnd() * 130; g.fillRect(X, 560 - h, 62, h + 120); }
    for (const [i, q] of bad.entries()) { g.save(); g.globalAlpha = .75; await bust(x, q, i ? 1040 : 150, 430, 210); g.restore(); } sticker((await x.head(p)).c, 595, 455, 330, 0, g); g.fillStyle = '#0b0508d8'; g.fillRect(0, 455, PW, 215); serif(g, 84, '#ffd23f'); g.fillText({ 2: 'KÉTSZER LŐ', 3: 'HÁROM GÓL NEVE', 4: 'NÉGYEN TÚL' }[p.goals] ?? 'A MEGÁLLÍTHATATLAN', 595, 515, 1100); serif(g, 32, '#fff', 400); g.fillText(`${surname(p.name)}  ·  rendezte: ${nameOf(userOf(x.m, x.W))}  ·  áldozat: ${nameOf(userOf(x.m, x.L))}`, 595, 584, 1100); serif(g, 25, '#ffffffb0', 400); g.fillText('A forgatás során minden védő megsérült. Lelkileg.', 595, 632, 1100); fat(g, 30, '#fff'); g.fillText('★ ★ ★ ★ ★', 595, 50); } },
  clock: { extra: true, when: x => ['late', 'et'].includes(x.a.kind), rare: true, cap: () => 'Az óra jól járt, csak a védelem nem', async draw(x) {
    const { g } = x, e = sorted(x.m.events).filter(e => e.type === 'goal' && e.side === x.W && e.minute).at(-1); rays(x, [42, .8, .5], 595, 330); g.save(); g.shadowColor = '#0009'; g.shadowBlur = 26; for (const X of [440, 750]) { g.beginPath(); g.arc(X, 112, 74, 0, 7); g.fillStyle = '#b3131b'; g.fill(); } g.strokeStyle = '#16191d'; g.lineWidth = 34; g.lineCap = 'round'; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(595 + k * 150, 540); g.lineTo(595 + k * 205, 630); g.stroke(); } g.beginPath(); g.arc(595, 340, 262, 0, 7); g.fillStyle = '#b3131b'; g.fill(); g.restore(); g.beginPath(); g.arc(595, 340, 222, 0, 7); g.fillStyle = '#fffdf4'; g.fill();
    for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6; g.save(); g.translate(595 + 190 * Math.sin(t), 340 - 190 * Math.cos(t)); g.rotate(t); g.fillStyle = '#16191d'; g.fillRect(-5, -14, 10, 28); g.restore(); } await bust(x, x.star[0], 595, 425, 140); g.strokeStyle = '#16191d'; g.lineCap = 'round'; for (const [t, l, w] of [[-.12, 165, 11], [-.75, 115, 17]]) { g.lineWidth = w; g.beginPath(); g.moveTo(595, 340); g.lineTo(595 + l * Math.sin(t), 340 - l * Math.cos(t)); g.stroke(); } fat(g, 44, '#b3131b'); g.fillText(`${e?.minute ?? 90}. perc`, 595, 482, 200);
    put(x, figure('arms', x.H, await x.head(x.star[1] ?? x.star[0]), x.mark[x.W], ''), 165, 640, .95); put(x, figure('sad', x.hue[x.L], await x.head(x.sad[0]), x.mark[x.L], ''), 1030, 640, .95); for (const [X, Y, r] of [[300, 90, -.5], [890, 90, .5]]) { g.save(); g.translate(X, Y); g.rotate(r); fat(g, 46, '#16191d'); g.fillText('CSRRR', 0, 0); g.restore(); } } },
  note: { extra: true, when: x => !x.draw && x.star[0]?.goals && x.src(x.star[0]), cap: x => `Az új címlet. Fedezete ${surname(x.star[0].name)} jobb lába`, async draw(x) {
    const { g } = x, p = x.star[0], H = x.H; planks(g, '#5b3b22', '#65432a'); for (const [r, k] of [[-.12, 1], [.05, 0]]) { g.save(); g.translate(595, 335); g.rotate(r); g.shadowColor = '#000a'; g.shadowBlur = 24; g.fillStyle = tone([H[0], Math.min(H[1], .35), .8]); g.fillRect(-500, -235, 1000, 470); g.shadowColor = 'transparent'; if (!k) { const ink = tone([H[0], Math.min(.6, H[1] + .1), .24]); g.strokeStyle = ink; g.lineWidth = 6; g.strokeRect(-480, -215, 960, 430); g.lineWidth = 1.5; for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(-180, 0, 40 + i * 9, 190 - i * 5, i * .24, 0, 7); g.globalAlpha = .4; g.stroke(); } g.globalAlpha = 1;
      g.save(); g.beginPath(); g.ellipse(250, 0, 160, 195, 0, 0, 7); g.fillStyle = tone([H[0], .25, .7]); g.fill(); g.clip(); g.filter = 'grayscale(.7) contrast(1.1)'; await bust(x, p, 250, 190, 270); g.restore(); g.lineWidth = 6; g.beginPath(); g.ellipse(250, 0, 160, 195, 0, 0, 7); g.stroke(); serif(g, 36, ink); g.fillText('KANAPÉ NEMZETI BANK', -190, -170, 520); serif(g, 170, ink); g.fillText(`${p.goals}000`, -200, -20, 500); serif(g, 48, ink); g.fillText('GÓLFORINT', -200, 95); serif(g, 28, ink, 400); g.fillText(`${surname(p.name)}, ${x.m[x.W].team}`, -200, 150, 500); g.fillText('A hamisítás gólörömmel büntetendő', -200, 186, 520); } g.restore(); } } },
  chat: { extra: true, when: x => !x.draw && x.faces(x.L, 3).length >= 3, cap: x => `Kiszivárgott: ${the(x.m[x.L].team)} öltözőjének csoportja`, async draw(x) {
    const { g } = x, f = x.faces(x.L, 3), H = x.hue[x.L]; rays(x, H, 595, 330); g.save(); g.shadowColor = '#000b'; g.shadowBlur = 30; box(g, 245, 14, 700, 700, 50, '#101317'); g.restore(); box(g, 262, 30, 666, 700, 38, '#e8e3da'); g.save(); box(g, 262, 30, 666, 700, 38); g.clip(); g.fillStyle = tone(H, -.12); g.fillRect(262, 30, 666, 84); fat(g, 32, '#fff', 'left'); g.fillText(`${x.m[x.L].team} (csak a csapat)`, 350, 62, 540); fat(g, 20, '#ffffffc0', 'left'); g.fillText('a kapus kilépett a csoportból', 350, 94); if (x.mark[x.L]) { g.save(); g.beginPath(); g.arc(308, 72, 30, 0, 7); g.clip(); g.drawImage(x.mark[x.L], 278, 42, 60, 60); g.restore(); } g.restore();
    const say = [[0, ['Ki fogta a csatárt?', 'Srácok, ki volt emberen?', 'Valaki elmagyarázza?'][x.m.id % 3]], [1, ['Azt hittem, te', 'Én azt hittem, les', 'Milyen csatárt?'][(x.m.id >> 1) % 3]], [2, `${x.score}. Holnap edzés?`], [0, ['Holnap beteg vagyok', 'Nekem fogorvos', 'Új telefon, ki vagy?'][(x.m.id >> 2) % 3]]]; for (const [i, [k, t]] of say.entries()) { const Y = 140 + i * 130; g.save(); g.beginPath(); g.arc(325, Y + 52, 46, 0, 7); g.fillStyle = tone(H, .12); g.fill(); g.clip(); await bust(x, f[k], 325, Y + 100, 78); g.restore(); box(g, 390, Y, 500, 104, 22, '#fff'); fat(g, 24, tone(H, -.08), 'left'); g.fillText(surname(f[k].name), 414, Y + 28, 440); fat(g, 32, '#16191d', 'left'); g.fillText(t, 414, Y + 70, 455); } burst(x, x.score, 1070, 130); } },
});
function sceneParts(m, a = newsroom().get(m.id)) { // amiből a jelenetek válogatnak
  const { W, L } = a, games = playerRows([m]).flatMap(p => p.games), src = p => p && faceOf(p.name, m[p.s].team, archived(m) ? archiveArt[0] : faces).src;
  const by = (s, f) => games.filter(p => p.s === s).sort((x, y) => f(y) - f(x) || !!src(y) - !!src(x) || (y.rating ?? 0) - (x.rating ?? 0)), out = m.events.find(e => e.type === 'red' && e.player);
  return { m, a, W, L, src, by, all: games, draw: winner(m) == null, gw: m[W].goals, gl: m[L].goals, score: `${m.home.goals}–${m.away.goals}`, place: m.home.team, star: by(W, p => p.goals), sad: by(L, p => (src(p) ? 100 : 0) + (p.ovr ?? 0)).filter(p => p.pos !== 'GK'),
    keeper: games.find(p => p.s === L && p.pos === 'GK'), sent: out && games.find(p => p.s === out.side && key(p.name) === key(out.player)), faces: (s, n) => by(s, p => p.goals * 2 + (p.assists || 0)).filter(src).slice(0, n) };
}
const scenesOf = id => once('scenes', () => { // egy cikk képei, elöl a főkép; az archívumé rögzített, az újaké időrendben dől el, így később sem változik
  const last = {}, out = new Map; let i = 0; ARCHIVE_SCENES.forEach((k, n) => { out.set(n + 1, [k]); last[k] = n - ARCHIVE; });
  for (const m of D.all.filter(m => !archived(m))) {
    const x = sceneParts(m), ago = k => i - (last[k] ?? -99), rank = k => ago(k) + (SCENES[k].rare && ago(k) > 4 ? 100 : 0) + (SCENES[k].extra ? 3 : 0), pick = Object.keys(SCENES).filter(k => SCENES[k].when(x)).sort((a, b) => rank(b) - rank(a)).slice(0, 3);
    pick.forEach(k => { last[k] = i; }); i++; out.set(m.id, pick);
  } return out;
}).get(id) || ['trio'], sceneOf = id => scenesOf(id)[0];
async function drawPhoto(m, name = sceneOf(m.id)) {
  const [c, g] = canvas(PW, PH), x = sceneParts(m); let seed = m.id * 7919 + 13; g.lineJoin = 'round';
  const from = archived(m) ? archiveArt[1] : crests, mark = { home: await teamCrest(m.home.team, from), away: await teamCrest(m.away.team, from) }, hue = { home: teamHue(mark.home, m.home.team), away: teamHue(mark.away, m.away.team) };
  await SCENES[name].draw({ ...x, g, mark, hue, H: hue[x.W], rnd: () => (seed = seed * 16807 % 2147483647) / 2147483647, head: async p => { const i = x.src(p) && await artImg(x.src(p)); return i ? cutHead(i) : plain(); } });
  return c;
}
function pressPhoto(m, i = 0) { if (!photos.has(m)) photos.set(m, []); return photos.get(m)[i] ??= drawPhoto(m, scenesOf(m.id)[i]); } // újratöltéskor új meccsobjektum jön, így a javítás is látszik
async function hangPhotos() {
  for (const f of $$('[data-photo]')) {
    const m = D.all.find(x => x.id === +f.dataset.photo), p = m && await pressPhoto(m, +f.dataset.scene || 0).catch(e => console.warn('Fotó:', e)); if (!f.isConnected) return; if (!p) continue;
    const i = new Image; i.alt = `Montázs a meccsről: ${m.home.team}–${m.away.team}`; i.src = p.toDataURL('image/jpeg', .9); f.replaceChildren(i);
  }
}
const photo = (m, cls = '', i = 0) => `<div class="ph ${cls}" data-photo="${m.id}"${i ? ` data-scene="${i}"` : ''}><div class="nophoto">${crest(m.home.team, 'lg')}<b>${m.home.goals}–${m.away.goals}</b>${crest(m.away.team, 'lg')}</div></div>`;
const mast = (sub, small) => `<div class="mast${small ? ' small' : ''}"><a href="#ujsag">${PAPER}</a><span>${sub}</span></div>`;
const scoreLine = m => `${esc(m.home.team)}–${esc(m.away.team)} ${esc(scoreText(m))}`;
const ADS = ['Elcserélném jobb hátvédemet bármire. Jelige: Lassú.', 'Kontrollert vennék, a régi nekiment a falnak. Magától.', 'Kapuskesztyű eladó, alig használt. Sajnos.', 'Védekezést tanítok kezdőknek. Referencia nincs.', 'Elveszett a középpályám valahol a 60. perc körül. A megtalálót megdicsérem.', 'Buszvezetőt keresek a tizenhatosom elé, akár azonnali kezdéssel.', 'Visszavágót kérek! Naponta, bármikor. Ajtó nyitva.', 'Taktikai tábla ingyen elvihető, úgysem nézte senki.', 'Kanapé bal oldala kiadó. A jobb oldal szerencsés, az marad.', 'Megunt kifogásokat veszek nagy tételben. „Beragadt a gomb” már van.', 'Keresem azt, aki szerint ez csak játék. Beszédem van vele.', 'Csapatkapitányi karszalag eladó, a gazdája lemondott a 70. percben.'];
function eveningTeam(ms) { // az este tizenegye, 4-3-3
  const used = new Set, pick = (line, n) => playerRows(ms).flatMap(p => p.games.map(g => ({ g, u: p.user }))).filter(x => x.g.rating != null && lineOf(x.g.pos || '') === line).sort((a, b) => b.g.rating - a.g.rating || b.g.goals - a.g.goals).filter(x => { const k = fkey(x.g.name, x.g.m[x.g.s].team); return !used.has(k) && used.add(k); }).slice(0, n);
  return [['gk', 1], ['def', 4], ['mid', 3], ['att', 3]].map(([l, n]) => pick(l, n));
}
function article(id) {
  const a = newsroom().get(+id); if (!a) return '<section class="card"><h1>Nincs ilyen cikk</h1><a href="#ujsag">Vissza a címlapra</a></section>';
  const { m } = a, list = D.all, i = list.indexOf(m), nav = (x, t) => x ? `<a href="#ujsag/${x.id}">${t}</a>` : '<span></span>', rows = live(a);
  return `<article class="paper">${mast(esc(day(m)), true)}<p class="kicker">${esc(a.kicker)}</p><h1>${esc(a.head)}</h1><p class="lead">${esc(a.lead)}</p>
  <div class="artgrid"><div>${photo(m)}<p class="cap2">${a.hero ? `${esc(a.hero.name)} (${esc(a.hero.m[a.hero.s].team)}) ${num(a.hero.goals)} góllal zárt. ` : ''}${esc(SCENES[sceneOf(m.id)].cap(sceneParts(m)))}. <span>Montázs: a kanapéról</span></p><div class="cols">${a.paras.map(p => `<p>${esc(p)}</p>`).join('')}</div>${a.boxes ? moreHtml(a) : ''}${protocol(a)}</div>
  <aside><div class="livebox"><div id="livehead"><i>ÉLŐ</i>${crest(m.home.team, 'sm')}<b>${m.home.goals}–${m.away.goals}</b>${crest(m.away.team, 'sm')}<small>Vége</small></div><button type="button" data-live="${m.id}">Lejátszás élőben</button><h3>Percről percre</h3><ol id="live">${rows.reverse().map(r => liveRow(r)).join('')}</ol></div></aside></div>
  <div class="row artnav">${nav(list[i - 1], 'Előző meccs')}<a href="#meccs/${m.id}">Statisztikák</a><button type="button" data-poster="${m.id}">Letöltés képként</button>${nav(list[i + 1], 'Következő meccs')}</div></article>`;
}
/* az egész lapszám egyben: címlap, utána minden cikk külön oldalon; a böngésző nyomtatója menti PDF-be */
function printPage(i) {
  const ms = evenings(D.all)[i], news = newsroom(), hash = location.hash; if (!ms) return empty();
  const list = ms.map(m => news.get(m.id)).sort((a, b) => b.value - a.value || b.m.id - a.m.id);
  setTimeout(async () => {
    await hangPhotos(); await Promise.all($$('img', main).map(x => x.decode?.().catch(() => 0))); await artQueue;
    const b = $('#printnow'); if (!b || location.hash !== hash) return; b.disabled = false; b.textContent = 'Mentés PDF-be'; printIssue(i);
  });
  return `<div class="row between printbar"><span class="muted">A megnyíló ablakban célként a „Mentés PDF-ként” lehetőséget válaszd. iPaden a nyomtatási képen koppints a megosztás ikonra.</span><div class="row"><a class="btn" href="#ujsag/e${i}">Vissza</a><button type="button" class="primary" id="printnow" data-print="${i}" disabled>Készülnek a képek…</button></div></div><div class="issue">${frontPage(i)}${list.map(a => article(a.m.id)).join('')}</div>`;
}
function printIssue(i) { const old = document.title; document.title = `Nemzeti Kanapé, ${i + 1}. szám`; addEventListener('afterprint', () => { document.title = old; }, { once: true }); print(); }
function newsPage(id) {
  const ev = evenings(D.all); if (!ev.length) return empty(); const pdf = location.hash.match(/^#ujsag\/e(\d+)\/pdf$/);
  if (pdf) return printPage(+pdf[1]); setTimeout(hangPhotos);
  if (id && !/^e\d+$/.test(id)) return article(id);
  const i = id && ev[+id.slice(1)] ? +id.slice(1) : ev.length - 1, best = ev[i].map(m => newsroom().get(m.id)).sort((a, b) => b.value - a.value || b.m.id - a.m.id)[0];
  return `<div class="row between"><span class="muted">Minden este új lapszám.</span><div class="row filters"><select data-issue aria-label="Lapszám">${ev.map((e, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${k + 1}. szám, ${esc(day(e[0]))}</option>`).reverse().join('')}</select><button type="button" data-poster="${best.m.id}">Címlap képként</button>${publishBtn()}<a class="btn primary" href="#ujsag/e${i}/pdf">Egész lapszám PDF-ben</a></div></div>${frontPage(i)}`;
}
function frontPage(i) {
  const ev = evenings(D.all), ms = ev[i], news = newsroom(), all = ms.map(m => news.get(m.id)).sort((a, b) => b.value - a.value || b.m.id - a.m.id), [first, ...rest] = all, link = (a, t) => `<a href="#ujsag/${a.m.id}">${t}</a>`;
  const people = D.players.filter(p => ms.some(m => m.home_user === p.id || m.away_user === p.id)).map(p => { const x = ms.filter(m => m.home_user === p.id || m.away_user === p.id), g = f => x.reduce((n, m) => n + m[f(sideOf(m, p.id))].goals, 0); return { p, n: x.length, w: x.filter(m => winner(m) === p.id).length, d: x.filter(m => winner(m) == null).length, f: g(s => s), a: g(other) }; }).sort((a, b) => b.w - a.w || b.f - b.a - a.f + a.a);
  const ids = new Set(ms.map(m => m.id)), won = people.flatMap(({ p }) => trophies(p.id).filter(t => ids.has(t.when?.id) && t.cat !== 'Szégyenfal').map(t => ({ p, t }))), shame = people.flatMap(({ p }) => trophies(p.id).filter(t => ids.has(t.when?.id) && t.cat === 'Szégyenfal').map(t => ({ p, t })));
  const b = belts().seasons.find(x => x.s === seasonAt(time(ms.at(-1)))), lastBelt = b?.reigns.findLast(r => time(r.from) <= time(ms.at(-1))), xi = eveningTeam(ms), bench = (k, n) => [...Array(Math.min(n, ADS.length))].map((_, j) => ADS[(k * n + j) % ADS.length]);
  const by = l => people.map(({ p }) => { const x = l.filter(z => z.p === p).map(z => z.t.name); return x.length ? `<p><b>${esc(p.name)}:</b> ${esc(x.slice(0, 4).join(', '))}${x.length > 4 ? ` és még ${x.length - 4}` : ''}.</p>` : ''; }).join('');
  return `<article class="paper">${mast(`${esc(day(ms[0]))} · ${i + 1}. szám · Ára: egy vesztes meccs`)}
  <div class="front"><div class="top"><p class="kicker">${esc(first.kicker)}</p><h1>${link(first, esc(first.head))}</h1>${photo(first.m)}<p class="lead">${esc(first.lead)}</p><div class="cols">${first.paras.map(p => `<p>${esc(p)}</p>`).join('')}</div><p>${link(first, 'A teljes cikk, percről percre')}</p>${xi.every(l => l.length) ? `<section class="xi"><h3>Az este tizenegye</h3>${xi.map(l => `<div>${l.map(({ g, u }) => `<span>${face(g.name, g.m[g.s].team)}<b>${esc(surname(g.name))}</b><small>${fmt(g.rating)} · ${esc(nameOf(u))}</small></span>`).join('')}</div>`).join('')}</section>` : ''}</div>
  <aside><section><h3>Az este állása</h3><table><tr><th>Név</th><th>M</th><th>Gy</th><th>D</th><th>Gólok</th></tr>${people.map(x => `<tr><td>${esc(x.p.name)}</td><td>${x.n}</td><td>${x.w}</td><td>${x.d}</td><td>${x.f}–${x.a}</td></tr>`).join('')}</table></section>
  ${lastBelt ? `<section><h3>Kinél az öv?</h3><a href="#ov/${b.s}">${beltArt(b.s % 12)}</a><p><b>${esc(BELTS[b.s % 12][0])}:</b> lapzártakor ${esc(nal(nameOf(lastBelt.u)))}.</p></section>` : ''}
  ${won.length ? `<section><h3>Kitüntetések</h3>${by(won)}</section>` : ''}${shame.length ? `<section><h3>Szégyenfal</h3>${by(shame)}</section>` : ''}
  <section><h3>Apróhirdetés</h3>${bench(i, 4).map(x => `<p class="ad">${x}</p>`).join('')}</section></aside></div>
  ${rest.length ? `<div class="second">${rest.slice(0, 3).map(a => `<section>${photo(a.m)}<p class="kicker">${esc(a.kicker)}</p><h2>${link(a, esc(a.head))}</h2><p>${esc(a.lead)}</p></section>`).join('')}</div>` : ''}
  ${rest.length > 3 ? `<div class="briefs">${rest.slice(3).map(a => `<section><h3>${link(a, esc(a.head))}</h3><p><b>${scoreLine(a.m)}.</b> ${esc(a.lead.split(/(?<=\.) (?=[A-ZÁÉÍÓÖŐÚÜŰ])/).at(-1))}</p></section>`).join('')}</div>` : ''}</article>`;
}
async function poster(id) { // álló kép a csoportchatbe
  const a = newsroom().get(id), { m } = a, WD = 1080, H = 1350, c = document.createElement('canvas'), g = c.getContext('2d'), X = 56, IN = WD - 2 * X; c.width = WD; c.height = H;
  const serif = 'Georgia,"Times New Roman",serif', font = (s, w = 400, f = serif) => g.font = `${w} ${s}px ${f}`;
  const wrap = (t, width) => { const out = []; let l = ''; for (const x of t.split(' ')) { const n = l ? l + ' ' + x : x; if (g.measureText(n).width > width && l) { out.push(l); l = x; } else l = n; } return [...out, l]; };
  const p = await pressPhoto(m).catch(() => null), img = p, marks = []; for (const s of SIDES) { const k = crestSrc(m[s].team); marks.push(k ? await artImg(k) : null); }
  g.fillStyle = '#f4efe3'; g.fillRect(0, 0, WD, H); g.fillStyle = '#b3131b'; g.fillRect(0, 0, WD, 132); g.fillStyle = '#fff'; g.textAlign = 'left'; font(76, 'italic 900'); g.fillText(PAPER, X, 92); g.textAlign = 'right'; font(24); g.fillText(day(m), WD - X, 84);
  g.textAlign = 'left'; g.fillStyle = '#b3131b'; font(26, 700, 'system-ui,"Segoe UI",sans-serif'); g.fillText(a.kicker.toLocaleUpperCase('hu'), X, 186, IN);
  let s = 92, lines; do { font(s, 700); lines = wrap(a.head, IN); s -= 4; } while (lines.length > 2 && s > 52); s += 4; g.fillStyle = '#16130f'; let y = 186; for (const l of lines) g.fillText(l, X, y += s * 1.04, IN); y += 34;
  const ph = 540; if (img) { const ch = PW * ph / IN; g.drawImage(img, 0, Math.max(0, PH - ch) / 2, PW, Math.min(PH, ch), X, y, IN, ph); } else { g.fillStyle = '#1d2a22'; g.fillRect(X, y, IN, ph); }
  y += ph; g.fillStyle = '#16130f'; g.fillRect(X, y, IN, 104); marks.forEach((i, k) => i && (g.save(), g.beginPath(), g.arc(k ? WD - X - 60 : X + 60, y + 52, 40, 0, 7), g.clip(), g.drawImage(i, (k ? WD - X - 60 : X + 60) - 40, y + 12, 80, 80), g.restore()));
  g.fillStyle = '#fff'; g.textAlign = 'center'; font(64, 700); g.fillText(`${m.home.goals}–${m.away.goals}`, WD / 2, y + 74); font(32, 700); g.textAlign = 'left'; g.fillText(m.home.team, X + 116, y + 63, 270); g.textAlign = 'right'; g.fillText(m.away.team, WD - X - 116, y + 63, 270);
  y += 104; g.textAlign = 'left'; g.fillStyle = '#16130f'; font(32, 700); y += 14; for (const l of wrap(a.lead, IN)) g.fillText(l, X, y += 42); y += 16; font(27); const room = Math.floor((H - 60 - y) / 37), body = wrap(a.paras[0] || '', IN); body.slice(0, room).forEach((l, i) => g.fillText(i === room - 1 && body.length > room ? l.replace(/\S+$/, '…') : l, X, y += 37));
  c.toBlob(b => { const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = `nemzeti-kanape-${m.id}.png`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 1e4); });
}

/* ---------- oldalak ---------- */
const empty = () => D.all.length ? '<section class="card"><h1>Itt még nincs meccs</h1><p class="muted">Fent válassz másik párost, vagy vegyétek fel az elsőt.</p><a class="btn primary" href="#uj">Új meccs</a></section>' : `<section class="card"><h1>Még nincs meccs</h1><p class="muted">A meccs végén készíts képernyőképet az eredményről, az eseményekről, a statisztikákról és a játékosértékelésekről, aztán töltsd fel őket.</p><a class="btn primary" href="#uj">Első meccs felvétele</a></section>`;
function filtered() {
  let ms = D.matches;
  if (filter.team) ms = ms.filter(m => SIDES.some(s => key(m[s].team) === filter.team));
  if (filter.n === 'last') { // az utolsó meccstől visszafelé, amíg nincs 6 óránál nagyobb szünet
    let i = ms.length - 1; while (i > 0 && new Date(ms[i].played_at) - new Date(ms[i - 1].played_at) < 216e5) i--;
    return ms.slice(Math.max(i, 0));
  }
  return +filter.n ? ms.slice(-filter.n) : ms;
}
// Csapatra szűrve csak a saját játékosai kellenek, az ellenfélé nem.
const teamRows = ms => playerRows(ms).filter(p => !filter.team || key(p.team) === filter.team);
function filterRow() {
  const teams = new Map(D.matches.flatMap(m => SIDES.map(s => [key(m[s].team), m[s].team])));
  return `<div class="row filters"><select data-filter="n" aria-label="Időszak">${[['0', 'Összes meccs'], ['last', 'Legutóbbi alkalom'], ['5', 'Utolsó 5'], ['10', 'Utolsó 10'], ['25', 'Utolsó 25']].map(([v, l]) => `<option value="${v}" ${filter.n === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <select data-filter="team" aria-label="Csapat"><option value="">Minden csapat</option>${[...teams].sort((a, b) => a[1].localeCompare(b[1], 'hu')).map(([k, t]) => `<option value="${esc(k)}" ${filter.team === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
}
function stars(ms) { // játékkártyák: a legtöbb meccs embere díj, utána átlagértékelés
  const rows = teamRows(ms), need = [0, 1].every(u => rows.filter(p => p.user === u && p.rated > 1).length >= 4) ? 2 : 1, best = u => rows.filter(p => p.user === u && p.rated >= need).sort((a, b) => b.avg - a.avg || b.goals - a.goals).slice(0, 4);
  const cards = [0, 1].map(u => `<div><h3><i class="dot" style="background:var(--u${u})"></i>${esc(D.names[u])}</h3><div class="stars">${best(u).map(p => `<div class="star u${u}"><span class="ovr">${p.ovr ?? ''}</span>${ring(p.avg)}${face(p.name, p.team, 'xl')}<b>${esc(p.name)}</b><small>${crest(p.team, 'xs')} ${esc(p.team)}</small><small>${p.n} meccs · ${p.goals} gól</small></div>`).join('') || '<p class="muted">Még nincs elég értékelt meccs.</p>'}</div></div>`);
  return `<section class="card"><h2>A legjobbjaitok${need > 1 ? ' (legalább 2 meccs)' : ''}</h2><div class="grid2">${cards.join('')}</div></section>`;
}
function ranking(ms) {
  const t = D.names.map((n, u) => ({ u, n: 0, w: 0, d: 0, l: 0, f: 0, a: 0 }));
  for (const m of ms) for (const s of SIDES) { const r = t[userOf(m, s)], x = winner(m); r.n++; x == null ? r.d++ : x === r.u ? r.w++ : r.l++; r.f += m[s].goals; r.a += m[other(s)].goals; }
  const { now } = eloAll(), pts = r => r.n ? now.get(D.players[r.u].id) : -1;
  t.sort((a, b) => pts(b) - pts(a));
  return `<section class="card"><h2>Ranglista</h2><div class="scroll"><table><tr><th class="n">#</th><th>Játékos</th><th class="n">Élő</th><th class="n">Meccs</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">GK</th><th class="n">Győzelmi arány</th></tr>${t.map((r, i) => `<tr class="click" tabindex="0" data-who="${D.players[r.u].id}"><td class="n muted">${i + 1}</td><td><i class="dot" style="background:var(--u${r.u})"></i>${esc(D.names[r.u])}</td><td class="n score">${r.n ? fmt(pts(r), 0) : '–'}</td><td class="n">${r.n}</td><td class="n">${r.w}</td><td class="n">${r.d}</td><td class="n">${r.l}</td><td class="n">${r.f}–${r.a}</td><td class="n">${signed(r.f - r.a)}</td><td class="n">${r.n ? fmt(100 * r.w / r.n, 0) + '%' : '–'}</td></tr>`).join('')}</table></div><p class="muted small" style="margin-bottom:0">Az Élő-pontszám szerint, amely mindig az összes meccsből számol. Egy névre kattintva az ő meccsei látszanak.</p></section>`;
}
function everyone() {
  const ms = filtered(), goals = ms.reduce((n, m) => n + m.home.goals + m.away.goals, 0);
  return `<div class="row between"><h1>Áttekintés</h1>${filterRow()}</div>${beltStrip()}${ranking(ms)}
  <section class="card"><div class="tiles" style="margin-top:0"><div class="tile"><span class="muted small">Meccsek</span><b>${ms.length}</b></div><div class="tile"><span class="muted small">Összes gól</span><b>${goals}</b></div><div class="tile"><span class="muted small">Gól meccsenként</span><b>${fmt(ms.length ? goals / ms.length : null, 2)}</b></div></div></section>
  <section class="card"><h2>Legutóbbi meccsek</h2>${matchTable(ms.slice(-8))}</section>
  ${ms.length ? `<section class="card wide"><h2>Érdekességek</h2>${factList(facts(ms))}</section><div class="grid2">${D.names.map((n, u) => `<section class="card"><h2><i class="dot" style="background:var(--u${u})"></i>${esc(n)} érdekességei</h2>${personFacts(u, ms)}</section>`).join('')}</div>` : ''}`;
}
function overview() {
  if (!D.matches.length) return empty();
  if (D.everyone) return everyone();
  const ms = filtered(), head = `<div class="row between"><h1>Áttekintés</h1><div class="row"><a class="btn" href="#este">Esti összefoglaló</a>${filterRow()}</div></div>`;
  const w = [0, 0]; let dr = 0; ms.forEach(m => { const x = winner(m); x == null ? dr++ : w[x]++; });
  const gf = u => ms.map(m => m[sideOf(m, u)].goals), sum = a => a.reduce((x, y) => x + y, 0);
  const cards = (u, t) => ms.reduce((n, m) => n + cardCount(m, sideOf(m, u), t), 0);
  const cs = u => ms.filter(m => m[sideOf(m, 1 - u)].goals === 0).length;
  const N = D.names.map(esc);
  const comp = [['Gól meccsenként', ...[0, 1].map(u => fmt(avg(gf(u)), 2))], ['Kapott gól nélküli meccs', cs(0), cs(1)],
    ['Sárga lap', cards(0, 'yellow'), cards(1, 'yellow')], ['Piros lap', cards(0, 'red'), cards(1, 'red')]];
  const st = new Map;
  for (const m of ms) for (const s of m.stats) { if (/^(Sárga|Piros) lapok$/.test(s.label)) continue; if (!st.has(s.label)) st.set(s.label, [[], []]); for (const side of SIDES) if (s[side] != null) st.get(s.label)[userOf(m, side)].push(s[side]); }
  const order = l => { const i = D.teamStats.indexOf(l); return i < 0 ? 99 : i; };
  const stRow = (([l, v]) => `<tr><td>${esc(l)}</td><td class="n">${fmt(avg(v[0]))}</td><td class="n">${fmt(avg(v[1]))}</td><td class="n muted">${Math.max(v[0].length, v[1].length)}</td></tr>`);
  const stAll = [...st].sort((a, b) => order(a[0]) - order(b[0])), stRows = stAll.filter(x => order(x[0]) < 99).map(stRow).join(''), stMore = stAll.filter(x => order(x[0]) === 99).map(stRow).join('');
  const tm = new Map;
  for (const m of ms) for (const s of SIDES) { const u = userOf(m, s), k = u + key(m[s].team), x = winner(m); if (!tm.has(k)) tm.set(k, { t: m[s].team, u, n: 0, w: 0, d: 0, l: 0, f: 0, a: 0 }); const r = tm.get(k); r.n++; x == null ? r.d++ : x === u ? r.w++ : r.l++; r.f += m[s].goals; r.a += m[other(s)].goals; }
  const tmRows = [...tm.values()].sort((a, b) => b.n - a.n || b.w - a.w).map(r => `<tr><td>${crest(r.t, 'sm')}${esc(r.t)}</td><td><i class="dot" style="background:var(--u${r.u})"></i>${N[r.u]}</td><td class="n">${r.n}</td><td class="n">${r.w}</td><td class="n">${r.d}</td><td class="n">${r.l}</td><td class="n">${r.f}–${r.a}</td><td class="n">${fmt(100 * r.w / r.n, 0)}%</td></tr>`).join('');
  const seg = [[w[0], 'var(--u0)'], [dr, 'var(--draw)'], [w[1], 'var(--u1)']].filter(x => x[0]).map(([v, c]) => `<i style="flex:${v};background:${c}"></i>`).join('');
  return `${head}${beltStrip()}
  <section class="card"><div class="h2h"><div><i class="dot" style="background:var(--u0)"></i>${N[0]}<div class="big">${w[0]}</div><span class="muted small">győzelem</span></div>
  <div class="muted" style="text-align:center">${dr} döntetlen<br><span class="small">${ms.length} meccs</span></div><div><i class="dot" style="background:var(--u1)"></i>${N[1]}<div class="big">${w[1]}</div><span class="muted small">győzelem</span></div></div>
  <div class="seg" aria-hidden="true">${seg}</div>
  <div class="tiles"><div class="tile"><span class="muted small">Összes gól</span><b>${sum(gf(0))}–${sum(gf(1))}</b></div><div class="tile"><span class="muted small">Gól meccsenként</span><b>${fmt((sum(gf(0)) + sum(gf(1))) / ms.length, 2)}</b></div>
  <div class="tile"><span class="muted small">Sárga lapok</span><b>${cards(0, 'yellow')}–${cards(1, 'yellow')}</b></div><div class="tile"><span class="muted small">Piros lapok</span><b>${cards(0, 'red')}–${cards(1, 'red')}</b></div></div></section>
  <section class="card"><h2>Legutóbbi meccsek</h2>${matchTable(ms.slice(-6))}</section>
  ${stars(ms)}
  <div class="grid2"><section class="card"><h2>Gólkülönbség meccsenként</h2>${legend()}${diffChart(ms)}</section>
  <section class="card"><h2>Mikor esnek a gólok (perc)</h2>${legend()}${minuteChart(ms)}</section></div>
  <div class="grid2"><section class="card"><h2>Érdekességek</h2>${factList(facts(ms))}</section>
  <section class="card"><h2>Átlagok összehasonlítása</h2><div class="scroll"><table><tr><th></th><th class="n">${N[0]}</th><th class="n">${N[1]}</th><th class="n">Meccs</th></tr>${comp.map(r => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td><td class="n">${r[2]}</td><td class="n muted">${ms.length}</td></tr>`).join('')}${stRows}</table></div>${stMore ? `<details><summary>Lövéstípusok, passzok, védekezés</summary><div class="scroll"><table>${stMore}</table></div></details>` : ''}</section></div>
  <section class="card"><h2>Csapatok mérlege</h2><div class="scroll"><table><tr><th>Csapat</th><th>Ki játszott vele</th><th class="n">Meccs</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">Győzelmi arány</th></tr>${tmRows}</table></div></section>`;
}

const PCOLS = [['name', 'Játékos'], ['team', 'Csapat'], ['user', 'Kinél'], ['n', 'Meccs'], ['goals', 'Gól'], ['assists', 'Gólpassz'], ['yellow', 'Sárga'], ['red', 'Piros'], ['potm', 'Meccs embere'], ['ovr', 'OVR'], ['avg', 'Átlag ért.'], ['best', 'Legjobb']];
function playerTable() {
  const k = pf.sort;
  const all = teamRows(filtered()), q = key(pf.q), exact = all.some(p => key(p.name) === q); // pontos névre csak az a játékos
  const rows = all.filter(p => (exact ? key(p.name) === q : key(p.name + ' ' + p.team).includes(q)) && (pf.user === '' || p.user === +pf.user) && (!pf.line || p.line === pf.line) && p.n >= +pf.min)
    .sort((a, b) => { const x = a[k], y = b[k]; if (x == null || y == null) return (x == null) - (y == null); return pf.dir * (typeof x === 'string' ? x.localeCompare(y, 'hu') : x - y) || b.goals - a.goals || a.name.localeCompare(b.name, 'hu'); });
  return `<table><thead><tr>${PCOLS.map(([c, l], i) => `<th class="${i > 2 ? 'n' : ''}" ${c === k ? `aria-sort="${pf.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-sort="${c}" class="${c === k ? 'on' : ''}">${l}${c === k ? (pf.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>${rows.map(p => `<tr class="click" tabindex="0" data-player="${esc(p.id)}"><td>${face(p.name, p.team, 'sm')}<span class="nm">${esc(p.name)}${p.line ? `<small>${LINES[p.line]}</small>` : ''}</span></td><td>${crest(p.team, 'sm')}${esc(p.team)}</td><td><i class="dot" style="background:var(--u${p.user})"></i>${esc(D.names[p.user])}</td><td class="n">${p.n}</td><td class="n">${p.goals}</td><td class="n">${p.assists}</td><td class="n">${p.yellow}</td><td class="n">${p.red}</td><td class="n">${p.potm || ''}</td><td class="n">${p.ovr ?? '–'}</td><td class="n"><span class="rate ${grade(p.avg)}">${fmt(p.avg, 2)}</span></td><td class="n"><span class="rate ${grade(p.best)}">${fmt(p.best)}</span></td></tr>`).join('') || '<tr><td colspan="12" class="muted">Nincs találat.</td></tr>'}</tbody></table>`;
}
function players() {
  if (!D.matches.length) return empty();
  return `<div class="row between"><h1>Játékosok</h1>${filterRow()}</div><section class="card"><div class="row filters" style="margin-bottom:12px"><input type="search" data-pf="q" list="pnames" placeholder="Játékos vagy csapat" aria-label="Keresés" value="${esc(pf.q)}"><datalist id="pnames">${[...new Set(teamRows(filtered()).map(p => p.name))].sort((a, b) => a.localeCompare(b, 'hu')).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
  <select data-pf="user" aria-label="Kinél"><option value="">Bárkinél</option>${D.names.map((n, u) => `<option value="${u}" ${pf.user === '' + u ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
  <select data-pf="line" aria-label="Poszt"><option value="">Minden poszt</option>${Object.entries(LINES).map(([k, l]) => `<option value="${k}" ${pf.line === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <select data-pf="min" aria-label="Minimum meccsszám">${[1, 3, 5, 10].map(n => `<option value="${n}" ${pf.min === '' + n ? 'selected' : ''}>Legalább ${n} meccs</option>`).join('')}</select><span class="muted small">Sorra kattintva látszanak a meccsei.</span></div><div class="scroll" id="ptable">${playerTable()}</div></section>`;
}
function togglePlayer(tr) {
  if (tr.nextElementSibling?.dataset.detail) return tr.nextElementSibling.remove();
  const p = playerRows(filtered()).find(x => x.id === tr.dataset.player);
  const row = document.createElement('tr'); row.dataset.detail = 1;
  const f = faceOf(p.name, p.team), hot = [...p.games].reverse().filter(g => g.heat && g.card).slice(0, 4);
  row.innerHTML = `<td colspan="12"><div class="pdetail"><div class="phead">${face(p.name, p.team, 'xl')}<div><b>${esc(f.full || p.name)}</b><small>${esc(p.team)}${f.ovr ? ' · OVR ' + f.ovr : ''}</small></div></div><div class="heats">${hot.map(g => `<figure>${cut(g.card, HEAT, 'Hőtérkép')}<figcaption>${esc(date(g.m.played_at))}</figcaption></figure>`).join('')}</div></div><table>${[...p.games].reverse().map(g => `<tr><td><a href="#meccs/${g.m.id}">${esc(date(g.m.played_at))}</a></td><td>${esc(g.m.home.team)} ${scoreText(g.m)} ${esc(g.m.away.team)}</td><td class="n">${g.goals} gól, ${g.assists} gólpassz</td><td class="n">${g.yellow ? '<i class="yc"></i> ' + g.yellow : ''} ${g.red ? '<i class="rc"></i> ' + g.red : ''}</td><td class="n">${g.potm ? '<span class="potm">Meccs embere</span> ' : ''}<span class="rate ${grade(g.rating)}">${fmt(g.rating)}</span></td></tr>`).join('')}</table></td>`;
  tr.after(row);
}

const matches = () => D.matches.length ? `<div class="row between"><h1>Meccsek</h1>${filterRow()}</div><section class="card">${matchTable(filtered())}</section>` : empty();
function matchTable(ms) {
  return `<div class="scroll"><table><tr><th>Időpont</th><th class="n">Hazai</th><th></th><th>Vendég</th><th>Győztes</th><th class="n">Élő</th><th class="n">Lapok</th></tr>${[...ms].reverse().map(m => {
    const w = winner(m), c = t => cardCount(m, 'home', t) + cardCount(m, 'away', t);
    const who = s => `<i class="dot" style="background:var(--u${userOf(m, s)});margin:0 6px" title="${esc(m.who[s])}"></i>${many() ? `<small>${esc(m.who[s])}</small> ` : ''}`;
    return `<tr class="click" data-go="#meccs/${m.id}"><td><a href="#meccs/${m.id}">${esc(date(m.played_at))}</a></td><td class="n">${esc(m.home.team)}${crest(m.home.team, 'sm r')}${who('home')}</td><td class="score">${scoreText(m)}${extraTime(m) ? ' <small class="muted">h.u.</small>' : ''}</td><td>${who('away')}${crest(m.away.team, 'sm')}${esc(m.away.team)}</td><td>${w == null ? 'Döntetlen' : esc(m.who[winSide(m)])}</td><td class="n">${eloCell(m.id)}</td><td class="n"><i class="yc"></i> ${c('yellow')} <i class="rc"></i> ${c('red')}</td></tr>`;
  }).join('')}</table></div>`;
}
const ICON = { goal: '<i class="ball">⚽</i>', yellow: '<i class="yc" title="Sárga lap"></i>', red: '<i class="rc" title="Piros lap"></i>', sub: '<i class="swap" title="Csere">⇄</i>', injury: '<i title="Sérülés">✚</i>' };
function match(id) {
  const m = D.matches.find(x => x.id === +id);
  if (!m) return '<section class="card"><h1>Nincs ilyen meccs</h1><a href="#meccsek">Vissza a meccsekhez</a></section>';
  const evs = sorted(m.events), plRound = D.everyone ? null : league().where.get(m.id);
  const ev = evs.map(e => {
    const team = m[e.side].team, note = [e.own_goal && 'öngól', e.penalty && '11-es', e.assist && 'gólpassz: ' + e.assist, e.off && 'le: ' + e.off, e.type === 'injury' && 'sérülés'].filter(Boolean).join(' · ');
    // öngólnál a játékos a másik csapaté
    const t = `<span class="who">${esc(e.player || 'Ismeretlen')}${note ? `<small>${esc(note)}</small>` : ''}</span>${face(e.player, e.own_goal ? m[other(e.side)].team : team)}${ICON[e.type]}`;
    return `<div class="ev ${e.type}"><div>${e.side === 'home' ? t : ''}</div><div class="m">${e.minute ? esc(e.minute) + '’' : '–'}</div><div>${e.side === 'away' ? t : ''}</div></div>`;
  }).join('');
  const bar = s => { const h = s.home ?? 0, a = s.away ?? 0, z = h + a; return `<div class="duel"><b class="${h > a ? 'win' : ''}">${fmt(s.home, 2)}</b><span>${esc(s.label)}</span><b class="${a > h ? 'win' : ''}">${fmt(s.away, 2)}</b><div class="bars" aria-hidden="true">${[['home', h], ['away', a]].map(([k, v]) => `<i style="width:${z ? 100 * v / z : 0}%;background:var(--u${userOf(m, k)})"></i>`).join('')}</div></div>`; };
  const base = m.stats.filter(s => D.teamStats.includes(s.label)), more = m.stats.filter(s => !D.teamStats.includes(s.label) && (s.home || s.away));
  const pl = s => { const ps = [...m[s].players].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1)); return `<section class="card panel"><h2>${crest(m[s].team, 'sm')}${esc(m[s].team)}</h2>${ps.map(p => {
    const row = `<span class="pos">${esc(p.pos)}</span>${face(p.name, m[s].team)}<span class="who">${esc(p.name)}${p.potm ? ' <span class="potm">Meccs embere</span>' : ''}<small>${[p.ovr && 'OVR ' + p.ovr, p.goals && p.goals + ' gól', p.assists && p.assists + ' gólpassz'].filter(Boolean).join(' · ')}</small></span>${ring(p.rating, 'sm')}`;
    return p.stats.length || p.heat ? `<details class="pl"><summary>${row}</summary><div class="pbody">${p.heat && p.card ? cut(p.card, HEAT, 'Hőtérkép: ' + p.name) : ''}<dl>${p.stats.map(x => `<dt>${esc(x.label)}</dt><dd>${fmt(x.value)}</dd>`).join('')}</dl></div></details>` : `<div class="pl">${row}</div>`;
  }).join('') || '<p class="muted">Nincs játékosadat.</p>'}</section>`; };
  const scorers = s => { const g = new Map; evs.filter(e => e.type === 'goal' && e.side === s).forEach(e => { const n = (e.player || 'Ismeretlen') + (e.own_goal ? ' (öngól)' : ''); g.set(n, [...g.get(n) || [], (e.minute ? e.minute + '’' : 'perc nélkül') + (e.penalty ? ' (11-es)' : '')]); }); return [...g].map(([n, t]) => `<div>${esc(n)} <span class="muted">${esc(t.join(', '))}</span></div>`).join(''); };
  const shots = m.art?.shots, y = why(m);
  return `<div class="bg" aria-hidden="true" ${m.images[0] ? `style="background-image:url(/images/${m.art?.header || m.images[0]})"` : ''}></div>
  <div class="row between"><span class="muted">${esc(date(m.played_at))}</span><div class="row"><a class="btn" href="#ujsag/${m.id}">Újságcikk</a>${m.images.length ? `<button data-reread="${m.id}">Képek újraolvasása</button>` : ''}<a class="btn" href="#szerkeszt/${m.id}">Szerkesztés</a><button class="danger" data-del="${m.id}">Törlés</button></div></div>
  <section class="card hero"><div class="scoreline">${SIDES.map(s => `<div class="side">${crest(m[s].team, 'lg')}<div>${esc(m[s].team)}<div class="small muted"><i class="dot" style="background:var(--u${userOf(m, s)})"></i>${esc(m.who[s])}</div></div></div>`).join(`<div class="big">${m.home.goals} : ${m.away.goals}</div>`)}</div>${plRound == null ? '' : `<p class="small" style="text-align:center;margin:10px 0 0"><a href="#liga/${plRound + 1}" style="color:inherit">Premier League, ${plRound + 1}. forduló</a></p>`}
  <div class="scorers"><div>${scorers('home')}</div><div class="muted small">${m.home.pens != null ? `Tizenegyesekkel ${m.home.pens}–${m.away.pens}` : extraTime(m) ? 'Hosszabbítás után' : ''}</div><div>${scorers('away')}</div></div><p style="text-align:center;margin:14px 0 0"><span class="muted small">Élő-pont:</span> ${eloCell(m.id)}</p></section>
  ${y ? `<section class="card"><h2>Miért kapott ki ${esc(y.l)}?</h2><ul class="why">${y.t.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
  <div class="grid2"><section class="card"><h2>Események</h2><div class="evs">${ev || '<p class="muted">Nincs rögzített esemény.</p>'}</div></section>
  <section class="card"><h2>Statisztika</h2>${m.stats.length ? base.map(bar).join('') + (more.length ? `<details><summary>Lövéstípusok, passzok, védekezés</summary>${more.map(bar).join('')}</details>` : '') : '<p class="muted">Nincs rögzített statisztika.</p>'}</section></div>
  ${shots ? `<section class="card"><h2>Lövéstérkép</h2><div class="grid2">${SIDES.map(s => `<figure>${cut(shots, SHOTS[s], 'Lövések: ' + m[s].team)}<figcaption>${crest(m[s].team, 'xs')} ${esc(m[s].team)}</figcaption></figure>`).join('')}</div></section>` : ''}
  <div class="grid2">${pl('home')}${pl('away')}</div>${m.notes ? `<section class="card"><h2>Megjegyzés</h2><div style="white-space:pre-wrap">${esc(m.notes)}</div></section>` : ''}
  ${m.images.length ? `<section class="card"><details><summary>Képernyőképek (${m.images.length})</summary>${thumbs(m.images)}</details></section>` : ''}`;
}
const thumbs = im => `<div class="thumbs">${im.map(i => `<a href="/images/${i}" target="_blank"><img class="art" loading="lazy" src="/art/${i}-thumb" alt="Képernyőkép a meccsről"></a>`).join('')}</div>`;
/* nyilvános oldal */
const siteNews = () => { const p = D.site, n = D.all.length - (p.matches ?? 0); return !p.at ? 'Még nem volt közzétéve.' : `Utoljára: ${date(p.at * 1000)}.${n > 0 ? ` Azóta ${n} új meccs van, ez még nincs kint.` : ''}`; };
const publishBtn = () => D.site ? `<button type="button" data-publish title="${esc(siteNews())}">Közzététel a neten</button>` : '';
const siteCard = () => D.site ? `<section class="card"><h2>Nyilvános oldal</h2><p class="muted">Cikkek, Élő-ranglista és öv, bárhonnan elérhető. Csak akkor változik, amikor közzéteszed, és akkor is megy, ha ez a gép ki van kapcsolva. Bárki megnézheti, akinél megvan a cím.</p><p><a href="${esc(D.site.url)}" target="_blank" rel="noopener">${esc(D.site.url)}</a></p><div class="row">${publishBtn()}<span class="muted small">${esc(siteNews())}</span></div></section>` : '';
async function publish(b) {
  const t = b.textContent; b.disabled = true; b.textContent = 'Feltöltés…';
  try { D.site = await api('POST', '/api/publish', {}); render(); toast('Kint van. Egy-két perc, és a nyilvános oldalon is látszik.'); }
  catch (e) { b.disabled = false; b.textContent = t; toast(e.message); }
}
const settings = () => `<h1>Beállítások</h1><section class="card"><h2>Játékosok</h2><p class="muted">Akik nálatok játszanak. Kettőnél több embernél az oldalak tetején választható ki, kinek a meccsei látszanak.</p><div class="people">${D.players.map(p => { const n = D.all.filter(m => m.home_user === p.id || m.away_user === p.id).length; return `<form class="row" data-person="${p.id}"><input name="name" maxlength="30" required aria-label="Név" value="${esc(p.name)}"><button class="primary">Átnevezés</button>${n || !many() ? `<span class="muted small">${n} meccs</span>` : `<button type="button" class="danger" data-unperson="${p.id}">Törlés</button>`}</form>`; }).join('')}<form class="row" data-person=""><input name="name" maxlength="30" required aria-label="Új játékos neve" placeholder="Új játékos neve"><button class="primary">Hozzáadás</button></form></div></section>
  ${D.lan ? `<section class="card"><h2>Megnyitás iPadről vagy telefonról</h2><p class="muted">Ugyanazon a Wi-Fin írd be ezt a címet a böngészőbe. Elég egyszer, az eszköz megjegyzi. Akinek odaadod, szerkeszteni is tud.</p><p style="font-size:1.2em;overflow-wrap:anywhere;user-select:all"><strong>${esc(D.lan)}</strong></p></section>` : ''}
  ${D.auto == null ? '' : `<section class="card"><h2>Automatikus kiolvasás</h2><label><input type="checkbox" id="auto" ${D.auto ? 'checked' : ''}> Az elkapott meccseket magától olvassa ki</label><p class="muted" style="margin-bottom:0">Öt perccel az utolsó elkapott kép után indul, meccsenként egyszer. A Claude-keretedet fogyasztja, és a képeket elküldi az Anthropicnak. Menteni továbbra is te mented.</p></section>`}
  ${siteCard()}<section class="card"><h2>Biztonsági mentés</h2><p class="muted">Naponta magától készül egy másolat az adatbázisról a <code>data/backup</code> mappába. Itt az összes meccs adata egy JSON-fájlban, képek nélkül.</p><a class="btn" href="/api/export">Letöltés</a></section>
  <section class="card"><h2>Leállítás</h2><p class="muted">Leállítja a szervert, és fél-egy percen belül a figyelő is kilép.</p><button id="quit">FC Napló leállítása</button></section>`;

/* ---------- tippek ---------- */
// Az esélyeket ez az oldal számolja, a szerver a nyitáskori oddsokat, a tippeket és a pontokat őrzi. A telefonok a külön /tipp oldalt kapják.
const QR_SPEC = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]]; // 1–6. változat, M hibajavítás: adat, javító, blokk
function qrCode(text) {
  const bytes = [...new TextEncoder().encode(text)], v = QR_SPEC.findIndex(s => s[0] >= bytes.length + 2) + 1; if (!v) throw Error('Túl hosszú cím');
  const [cap, ec, blocks] = QR_SPEC[v - 1], n = 17 + 4 * v, bits = [], put = (x, l) => { for (let i = l - 1; i >= 0; i--) bits.push(x >> i & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8)); put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 17 : 236);
  const exp = [], log = []; for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 285; } const mul = (a, b) => a && b ? exp[(log[a] + log[b]) % 255] : 0;
  let gen = [1]; for (let i = 0; i < ec; i++) { const g = [...gen, 0]; gen.forEach((c, j) => g[j + 1] ^= mul(c, exp[i])); gen = g; }
  const B = [...Array(blocks)].map((_, i) => data.slice(i * cap / blocks, (i + 1) * cap / blocks)), E = B.map(b => { const r = [...b, ...Array(ec).fill(0)]; for (let i = 0; i < b.length; i++) { const f = r[i]; gen.forEach((c, j) => r[i + j] ^= mul(c, f)); } return r.slice(b.length); });
  const all = []; for (let i = 0; i < cap / blocks; i++) B.forEach(b => all.push(b[i])); for (let i = 0; i < ec; i++) E.forEach(b => all.push(b[i]));
  const m = Array.from({ length: n }, () => Array(n).fill(null)), set = (x, y, d) => { if (x >= 0 && y >= 0 && x < n && y < n) m[y][x] = d; };
  for (const [X, Y] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const r = Math.max(Math.abs(x), Math.abs(y)); set(X + x, Y + y, r !== 2 && r !== 4); }
  if (v > 1) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(n - 7 + x, n - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < n - 8; i++) { m[6][i] = i % 2 === 0; m[i][6] = i % 2 === 0; }
  const fmtBits = 0x5412, F = i => !!(fmtBits >> i & 1); // M szint, 0. maszk
  for (let i = 0; i < 6; i++) set(8, i, F(i)); set(8, 7, F(6)); set(8, 8, F(7)); set(7, 8, F(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, F(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, F(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, F(i)); set(8, n - 8, true);
  let k = 0; for (let R = n - 1; R > 0; R -= 2) { if (R === 6) R = 5; for (let i = 0; i < n; i++) for (const x of [R, R - 1]) { const y = (R + 1 & 2) ? i : n - 1 - i; if (m[y][x] != null) continue; m[y][x] = !!(all[k >> 3] >> 7 - (k & 7) & 1) !== ((x + y) % 2 === 0); k++; } }
  return m;
}
const qrSvg = t => { const m = qrCode(t), n = m.length + 8; return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="QR-kód a tippeléshez" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${m.flatMap((r, y) => r.map((d, x) => d ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')}" fill="#000"/></svg>`; };

let T = null, tipSeen = '', tipAt = 0;
const tipForm = { a: null, b: null, ta: '', tb: '' }, odd = n => n.toLocaleString('hu-HU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const optionOf = (r, k) => r.options.find(o => o.key === k), slipText = (r, t) => t.picks.map(k => tipText(optionOf(r, k))).join(' + '), TOP3 = ['home', 'draw', 'away'];
const knownTeam = t => { for (const m of [...D.all].reverse()) for (const s of SIDES) if (key(m[s].team) === key(t)) return m[s].team; return t.trim(); };
async function pollTips() {
  if (!location.hash.startsWith('#tipp') || document.hidden) return;
  let n; try { n = await api('GET', '/api/tipp'); } catch (x) { if (!T && $('#tipps')) $('#tipps').innerHTML = `<section class="card"><p style="margin:0">${x.message === 'Nincs ilyen oldal' ? 'A tippeléshez indítsd újra a programot: Beállítások, FC Napló leállítása, majd az asztali ikon.' : esc(x.message)}</p></section>`; return; }
  if (!n.combo_max) { $('#tipps').innerHTML = '<section class="card"><p style="margin:0">Frissült a tippelés. Indítsd újra a programot: Beállítások, FC Napló leállítása, majd az asztali ikon.</p></section>'; return; }
  T = n; tipAt = Date.now(); const seen = JSON.stringify({ ...n, rounds: n.rounds.map(r => ({ ...r, left: r.open })) });
  if (seen !== tipSeen || !$('#tipps')?.firstElementChild) { const played = new Set(n.rounds.filter(r => r.played).map(r => r.played.id)); if ([...played].some(id => !D.all.some(m => m.id === id))) await load().catch(() => 0); tipSeen = seen; drawTips(); }
  tickTips();
}
function tickTips() { const r = T?.rounds[0], e = $('#tipleft'); if (!e || !r?.open) return; const s = Math.max(0, Math.round(r.left - (Date.now() - tipAt) / 1000)); e.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (!s) pollTips(); }
if (!SITE) { setInterval(pollTips, 3000); setInterval(tickTips, 1000); }
function oddsPreview() {
  const { a, b, ta, tb } = tipForm; if (!ta.trim() || !tb.trim()) return '<p class="muted" style="margin:0">Írd be mindkét csapatot, és itt lesznek az oddsok.</p>';
  const o = outlook(a, b, knownTeam(ta), knownTeam(tb)), known = teamOvrs(), miss = [ta, tb].filter(t => !known.has(key(t)));
  return `<div class="odds">${[nameOf(a), 'Döntetlen', nameOf(b)].map((n, i) => `<div><small>${esc(n)}</small><b>${odd(o.odds[TOP3[i]])}</b></div>`).join('')}</div>${miss.length ? `<p class="muted small">Ennek a csapatnak még nem ismert az ereje: ${esc(miss.join(', '))}. Az oddsban ezért nem számít.</p>` : ''}${whyOdds(o.why)}<p class="muted small" style="margin-bottom:0">Gólokra, lapokra és más eseményekre is lehet majd tippelni.</p>`;
}
const oddsBoxes = r => `<div class="odds">${TOP3.map(p => { const o = optionOf(r, p); return `<div class="${o.won ? 'won' : ''}"><small>${esc(o.label)}</small><b>${odd(o.odds)}</b></div>`; }).join('')}</div>${sideBoxes(r)}`;
const sideBoxes = r => { const g = new Map; r.options.filter(o => !TOP3.includes(o.key)).forEach(o => g.set(o.group, [...g.get(o.group) || [], o])); return g.size ? `<details class="small sidebets"><summary>Gólok, lapok és a többi tipp</summary>${[...g].map(([t, l]) => `<h3>${esc(t)}</h3><div>${l.map(o => `<span class="${o.won ? 'won' : ''}">${esc(o.label)} <b>${odd(o.odds)}</b></span>`).join('')}</div>`).join('')}</details>` : ''; };
const whyOdds = why => why.length ? `<details class="small"><summary>Miből jöttek ki az oddsok?</summary><ul class="why" style="margin-top:8px">${why.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '';
function tipTable() {
  const t = T.table; if (!t.length) return '<p class="muted" style="margin:0">Még senki sem lépett be tippelni.</p>';
  return `<div class="scroll"><table><tr><th class="n">#</th><th>Tippelő</th><th class="n">Pont</th><th class="n">Talált</th><th class="n">Arány</th><th class="n">Legjobb találat</th><th class="n">Sorozat</th>${T.url ? '<th></th>' : ''}</tr>${t.map((x, i) => `<tr><td class="n muted">${i + 1}</td><td>${esc(x.name)}</td><td class="n score">${odd(x.points)}</td><td class="n">${x.hits} / ${x.tips}</td><td class="n">${x.tips ? fmt(100 * x.hits / x.tips, 0) + '%' : '–'}</td><td class="n">${x.best ? odd(x.best) : '–'}</td><td class="n">${x.streak || '–'}</td>${T.url ? `<td class="n"><button type="button" data-tipfree="${x.id}">Új telefon</button> <button type="button" class="danger" data-tipdel="${x.id}">Törlés</button></td>` : ''}</tr>`).join('')}</table></div>`;
}
const tipList = r => r.tips.length ? `<ul class="tiplist">${r.tips.map(t => `<li class="${t.picks && r.result && t.won != null ? t.won ? 'hit' : 'miss' : ''}">${esc(t.name)}${t.picks ? `<small>${esc(slipText(r, t))}${r.result ? t.won ? ` · +${odd(t.gain)}` : t.won == null ? ' · nem derült ki, nem számít' : '' : ` · ${odd(t.odds)}`}</small>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Még nincs tipp.</p>';
const tipText = o => o.key.startsWith('goals') ? o.label + ' gól' : o.key.startsWith('yellow') ? o.label + ' sárga lap' : o.label;
const tipSide = (r, s) => `<div class="side">${crest(r[s + '_team'], 'lg')}<div>${esc(r[s + '_name'])}<div class="small muted">${esc(r[s + '_team'])}</div></div></div>`;
const tipScore = r => { const p = r.played; return `${p.flip ? p.away : p.home} : ${p.flip ? p.home : p.away}`; };
function tipMatch(r) { // melyik mentett meccs dönti el
  const ms = D.all.filter(m => [m.home_user, m.away_user].every(u => u === r.home_user || u === r.away_user)).slice(-15).reverse();
  return `<label class="f">Melyik meccs dönti el?<select data-tipmatch="${r.id}"><option value="">${r.match == null && r.played ? 'Magától találta: ' + esc(date(D.all.find(m => m.id === r.played.id)?.played_at ?? Date.now())) : 'Magától: a következő közös meccsük'}</option>${ms.map(m => `<option value="${m.id}" ${r.match === m.id ? 'selected' : ''}>${esc(date(m.played_at))}, ${esc(m.home.team)} ${esc(scoreText(m))} ${esc(m.away.team)}</option>`).join('')}</select></label>`;
}
function drawTips() {
  const box = $('#tipps'); if (!box || !T) return;
  if (box.contains(document.activeElement) && document.activeElement.matches('input,select') && box.firstElementChild) { tipSeen = ''; return; } // gépelés közben nem rajzoljuk újra
  const shown = T.rounds.filter(r => !r.void), now = shown[0]?.open || shown[0] && !shown[0].result ? shown[0] : null, past = shown.filter(r => r !== now);
  box.innerHTML = `${now ? `<section class="card tipnow"><div><div class="row between"><h2 style="margin:0">${now.open ? 'Most lehet tippelni' : 'Tippek lezárva, megy a meccs'}</h2>${now.open ? '<b class="big" id="tipleft"></b>' : ''}</div>
    <div class="scoreline" style="margin:18px 0">${tipSide(now, 'home')}<div class="big">–</div>${tipSide(now, 'away')}</div>${oddsBoxes(now)}${whyOdds(now.why)}
    <h3>${now.tips.length ? `${now.tips.length} tipp érkezett` : 'Tippek'}${now.open && now.tips.length ? ', lezárás után látszik, ki mire tett' : ''}</h3>${tipList(now)}
    <div class="row">${now.open ? `<button type="button" class="primary" data-tipset="close" data-id="${now.id}">Kezdődik a meccs, lezárás</button><button type="button" data-tipset="extend" data-id="${now.id}">Még 5 perc</button>` : ''}<button type="button" class="danger" data-tipset="void" data-id="${now.id}">Érvénytelen</button></div>${now.open ? '' : `<p class="muted small">A meccs mentése után magától kiosztja a pontokat.</p>${tipMatch(now)}`}</div>${qrBox()}</section>` : ''}
  ${now?.open ? '' : `<section class="card"><h2>${now ? 'Következő meccs' : 'Kik játszanak?'}</h2><form id="tipnew"><div class="grid2">${[['a', 'ta', 'Hazai'], ['b', 'tb', 'Vendég']].map(([u, t, l]) => `<div class="row tipside"><label class="f">${l}<select data-tip-f="${u}">${opts(D.players.map(p => [p.id, p.name]), tipForm[u])}</select></label><label class="f">Csapat<input data-tip-f="${t}" list="dl-teams" maxlength="60" required placeholder="Csapat neve" value="${esc(tipForm[t])}"></label></div>`).join('')}</div><div id="oddsbox">${oddsPreview()}</div><button class="primary" style="margin-top:14px">Tippelés indítása</button></form></section>`}
  ${now ? '' : `<section class="card tipnow"><div><h2>Így megy</h2><ul class="why"><li>Állítsd be, kik és milyen csapattal játszanak, aztán indítsd el a tippelést.</li><li>A többiek beolvassák a QR-kódot, kiválasztják magukat a játékosok közül, és tippelnek. Ugyanazon a Wi-Fin kell lenniük.</li><li>Aki nincs a listában, azt a Beállításokban veheted fel.</li><li>Tippelni lehet a győztesre, a gólok vagy a lapok számára, vagy arra, hogy mi történik. Meccsenként mindenkinek egy tippje van, és nem módosítható.</li><li>Egy tippbe több dolog is összeköthető, ha nem zárják ki egymást. Az oddsok összeszorzódnak, de mindnek be kell jönnie. Ami gyakran együtt jár, az kevesebbet ér. Egy kötés legfeljebb ${T.combo_max} pontot adhat.</li><li>Találatért annyi pont jár, amennyi az odds. Mellément tippért nulla.</li><li>Aki játszik, a saját meccsén csak a saját győzelmére tippelhet.</li></ul></div>${qrBox()}</section>`}
  <section class="card"><h2>Tippelők ranglistája</h2>${tipTable()}${T.url ? '<p class="muted small" style="margin-bottom:0">Az Új telefon gomb leválasztja a régit, utána ugyanazzal a profillal máshonnan is be lehet lépni.</p>' : ''}</section>
  ${past.length ? `<section class="card"><h2>Korábbi tippek</h2>${past.map(r => `<details class="tipold"><summary>${esc(r.home_name)} <b class="score">${r.played ? tipScore(r) : '–'}</b> ${esc(r.away_name)} <small>${esc(r.home_team)} – ${esc(r.away_team)} · ${r.result ? `${r.tips.filter(t => t.won).length} / ${r.tips.length} talált` : 'eredményre vár'}</small></summary>${oddsBoxes(r)}${tipList(r)}<div class="row">${tipMatch(r)}<button type="button" class="danger" data-tipset="void" data-id="${r.id}">Érvénytelen</button></div></details>`).join('')}</section>` : ''}`;
  tickTips();
}
const qrBox = () => T.url ? `<div class="qrbox">${qrSvg(T.url)}<b>Olvasd be, és tippelj!</b><small>${esc(T.url)}</small></div>` : '';
function tipPage() {
  if (!D.players.some(p => p.id === tipForm.a) || !D.players.some(p => p.id === tipForm.b)) { const l = lastUsers(); tipForm.a = l.home_user; tipForm.b = l.away_user; }
  tipSeen = ''; setTimeout(T ? () => { drawTips(); pollTips(); } : pollTips);
  return '<div class="row between"><h1>Tippek</h1><a class="btn" href="/tipp">Tippelek ezen az eszközön</a></div><div id="tipps"></div>';
}
function tipInput(t) { // a két név nem lehet ugyanaz: helyet cserélnek
  const k = t.dataset.tipF; if (k === 'a' || k === 'b') { const o = k === 'a' ? 'b' : 'a'; if (tipForm[o] === +t.value) { tipForm[o] = tipForm[k]; $(`[data-tip-f="${o}"]`).value = tipForm[o]; } tipForm[k] = +t.value; } else tipForm[k] = t.value;
  $('#oddsbox').innerHTML = oddsPreview();
}
async function tipStart() {
  const { a, b } = tipForm, ta = knownTeam(tipForm.ta), tb = knownTeam(tipForm.tb), o = outlook(a, b, ta, tb);
  await api('POST', '/api/rounds', { home_user: a, away_user: b, home_team: ta, away_team: tb, home_crest: crestSrc(ta) ?? null, away_crest: crestSrc(tb) ?? null, odds: o.odds, lifts: pairLifts(), why: o.why });
  tipForm.ta = tipForm.tb = ''; document.activeElement?.blur(); await pollTips(); scrollTo(0, 0);
}
async function tipClick(d) {
  if (!d.tipset && !d.tipfree && !d.tipdel) return false;
  if (d.tipset === 'void' && !confirm('Érvényteleníted? Erre a meccsre senki sem kap pontot.')) return true;
  if (d.tipdel && !confirm('Törlöd a tippelőt az összes tippjével és pontjával együtt?')) return true;
  try {
    if (d.tipset) await api('PUT', '/api/rounds/' + d.id, { [d.tipset]: true });
    else await api(d.tipfree ? 'PUT' : 'DELETE', '/api/tipsters/' + (d.tipfree || d.tipdel), d.tipfree ? {} : undefined);
    if (d.tipfree) toast('Leválasztva. Most már új telefonról is beléphet.');
    await pollTips();
  } catch (x) { toast(x.message); }
  return true;
}

/* ---------- figyelő ---------- */
let W = { state: 'off', groups: [] };
const WSTATE = { off: 'A figyelő nem fut. Az asztali FC Naplo ikonnal indul.', idle: 'A figyelő fut, az FC 27-re vár.', watching: 'A figyelő fut, látja a játékot.',
  black: 'A figyelő csak fekete képet kap. A játék beállításaiban válts keret nélküli ablakra (Borderless).', error: 'A figyelő hibát jelzett, nem tud képet menteni. Indítsd újra az asztali ikonnal.' };
const capButtons = (g, i) => { const d = g.draft, again = l => `<button type="button" class="${d?.status === 'done' ? '' : 'primary'}" data-cap="${i}">${l}</button>`;
  return !d ? again('Kiolvasás') : d.status === 'running' ? '<span class="muted">Kiolvasás folyamatban…</span>' : d.status === 'done' ? `<b>${esc(d.title)}</b><button type="button" class="primary" data-draft="${i}">Átnézés és mentés</button>${again('Újraolvasás')}` : `<span class="muted">Nem sikerült: ${esc(d.error)}</span>${again('Újra')}`; };
const inbox = () => `<h2>Elkapott meccsek</h2><p class="muted" style="margin:0">${WSTATE[W.state]}</p>${W.groups.length ? '' : '<ol class="muted steps"><li>A lefújás után várd meg a Match Results képernyőt.</li><li>Nyisd meg a <b>Match Facts</b> menüt, és lapozz a Summary, Shooting és Events fülre.</li><li>Nyisd meg a <b>Performance</b> menüt, és válts a két csapat között. Állj rá minden játékosra egy pillanatra: így lesz arcképe, OVR-je és hőtérképe.</li></ol><p class="muted small" style="margin:0">Mindegyiken maradj 2-3 másodpercig. Az elkapott képek itt jelennek meg.</p>'}${W.groups.map((g, i) => `<h3>${esc(date(g.at * 1000))}, ${g.images.length} kép</h3>
  <div class="thumbs">${g.images.map(n => `<div class="cap"><a href="/images/${n}" target="_blank"><img class="art" loading="lazy" src="/art/${n}-thumb" alt="Elkapott képernyő"></a><button type="button" class="x" data-capdel="${n}" aria-label="Kép törlése">✕</button></div>`).join('')}</div>
  <div class="row" style="margin-top:10px">${capButtons(g, i)}<button type="button" class="danger" data-capdel="${g.images.join(' ')}">Elvetés</button></div>`).join('')}`;
async function pollWatch() {
  try {
    const n = await api('GET', '/api/watch');
    if (JSON.stringify(n) === JSON.stringify(W)) return;
    W = n; $('#newbtn').textContent = 'Új meccs' + (W.groups.length ? ` (${W.groups.length})` : '');
    if ($('#inbox')) $('#inbox').innerHTML = inbox();
  } catch { /* a szerver épp nem elérhető, a következő kör újrapróbálja */ }
}
if (!SITE) { setInterval(pollWatch, 5000); pollWatch(); }

/* ---------- űrlap ---------- */
function lastUsers() { // a kiválasztott páros, különben akik legutóbb játszottak
  const { a, b } = view, last = D.all.at(-1), p = a != null && b != null ? [a, b] : last ? [last.home_user, last.away_user] : [D.players[0]?.id, D.players[1]?.id];
  const prev = D.all.findLast(m => p.includes(m.home_user) && p.includes(m.away_user));
  return prev ? { home_user: prev.home_user, away_user: prev.away_user } : { home_user: p[0], away_user: p[1] };
}
function fixUsers(d) { if (d.home_user === d.away_user) d.away_user = D.players.find(p => p.id !== d.home_user).id; } // ha a képekből csak az egyik derült ki
const blank = () => ({ played_at: localNow(), ...lastUsers(), notes: '', images: [], events: [], stats: [], warnings: [], home: { team: '', goals: '', pens: '', players: [] }, away: { team: '', goals: '', pens: '', players: [] } });
const inp = (path, v, o = '') => `<input data-p="${path}" value="${esc(v)}" ${o}>`;
const chk = (path, v, l) => `<label class="small"><input type="checkbox" data-p="${path}" ${v ? 'checked' : ''}> ${l}</label>`;
const opts = (list, v) => list.map(([a, b]) => `<option value="${a}" ${String(v) === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('');
const del = path => `<button type="button" class="x" data-rm="${path}" aria-label="Sor törlése">✕</button>`;
function checks() {
  const d = draft, out = [...(d.warnings || [])];
  for (const s of SIDES) { const n = d.events.filter(e => e.type === 'goal' && e.side === s).length, pg = d[s].players.reduce((x, p) => x + (+p.goals || 0), 0); if (pg > +d[s].goals) out.push(`${d[s].team}: a játékosoknál ${pg} gól van, az eredményben ${d[s].goals}.`); if (d[s].goals !== '' && d[s].goals != null && +d[s].goals !== n) out.push(`${d[s].team || (s === 'home' ? 'Hazai' : 'Vendég')}: ${d[s].goals} gól az eredményben, ${n} az események között.`); }
  return out.length ? `<div class="warn"><strong>Ellenőrizd:</strong><ul>${out.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
}
function form() {
  const d = draft, sn = s => d[s].team || (s === 'home' ? 'Hazai' : 'Vendég');
  const ev = d.events.map((e, i) => { const p = `events.${i}.`, g = e.type === 'goal'; return `<div class="evf"><select data-p="${p}type" data-re aria-label="Típus">${opts([['goal', 'Gól'], ['yellow', 'Sárga lap'], ['red', 'Piros lap'], ['sub', 'Csere'], ['injury', 'Sérülés']], e.type)}</select><select data-p="${p}side" data-re aria-label="Csapat">${opts(SIDES.map(s => [s, sn(s)]), e.side)}</select>${inp(p + 'minute', e.minute, 'placeholder="Perc" aria-label="Perc"')}${inp(p + 'player', e.player, 'placeholder="Játékos" aria-label="Játékos" list="dl-names"')}${g ? inp(p + 'assist', e.assist, 'placeholder="Gólpassz" aria-label="Gólpassz" list="dl-names"') + chk(p + 'penalty', e.penalty, '11-es') + chk(p + 'own_goal', e.own_goal, 'Öngól') : (e.type === 'sub' ? inp(p + 'off', e.off, 'placeholder="Lejött" aria-label="Lejött" list="dl-names"') : '<span></span>') + '<span></span><span></span>'}${del('events.' + i)}</div>`; }).join('');
  const pl = s => `<section class="card"><h2>${esc(sn(s))} játékosai</h2>${d[s].players.map((p, i) => { const b = `${s}.players.${i}`; return `<div class="plf">${inp(b + '.name', p.name, 'placeholder="Név" aria-label="Név" list="dl-names"')}${inp(b + '.pos', p.pos, 'placeholder="Poszt" aria-label="Poszt"')}${inp(b + '.rating', p.rating, 'placeholder="Ért." aria-label="Értékelés" inputmode="decimal"')}${inp(b + '.goals', p.goals, 'placeholder="G" aria-label="Gól" title="Gól" inputmode="numeric"')}${inp(b + '.assists', p.assists, 'placeholder="GP" aria-label="Gólpassz" title="Gólpassz" inputmode="numeric"')}<button type="button" class="x" data-add="${b}.stats" title="Statisztika hozzáadása">+ stat</button>${del(b)}</div>${p.stats.map((x, j) => `<div class="pst">${inp(`${b}.stats.${j}.label`, x.label, 'placeholder="Statisztika" aria-label="Statisztika" list="dl-pstats"')}${inp(`${b}.stats.${j}.value`, x.value, 'aria-label="Érték" inputmode="decimal"')}${del(`${b}.stats.${j}`)}</div>`).join('')}`; }).join('')}<div class="row"><button type="button" data-add="${s}.players">Játékos hozzáadása</button><button type="button" data-lineup="${s}">Legutóbbi keret betöltése</button></div></section>`;
  return `<h1>${d.id ? 'Meccs szerkesztése' : 'Új meccs'}</h1>
  ${d.id || busy || d.images.length ? '' : `<section class="card" id="inbox">${inbox()}</section>`}
  ${d.id || (d.images.length && !busy) ? '' : `<section class="card"><div class="drop" id="drop">${busy ? '<strong>Képek kiolvasása…</strong><p class="muted">Ez akár egy-két percig is eltarthat. Maradj ezen az oldalon.</p>' : `<strong>Húzd ide egy meccs képernyőképeit, vagy illeszd be: Ctrl+V</strong><p class="muted">Eredmény, események, statisztikák, játékosértékelések, legfeljebb 60 kép. A képeket a Claude olvassa ki, ehhez elküldi őket az Anthropicnak.</p><input type="file" id="files" accept="image/*" multiple hidden><button type="button" id="pick">Képek kiválasztása</button>`}</div></section>`}
  ${busy ? '' : `<form id="mf" style="display:grid;gap:20px;grid-template-columns:minmax(0,1fr)" autocomplete="off">
  ${d.images.length ? `<section class="card"><h2>Képernyőképek</h2>${thumbs(d.images)}</section>` : ''}<div id="checks">${checks()}</div>
  <section class="card"><div class="grid2">${SIDES.map(s => `<div class="teamf"><label class="f">${s === 'home' ? 'Hazai' : 'Vendég'} csapat${inp(s + '.team', d[s].team, 'required list="dl-teams"')}</label><label class="f">Gól${inp(s + '.goals', d[s].goals, 'required type="number" min="0" max="99"')}</label><label class="f">Tiz.párbaj${inp(s + '.pens', d[s].pens, 'type="number" min="0" max="50"')}</label></div>`).join('')}
  <label class="f">Hazai játékos${d.home.gamer ? ` (a képen: ${esc(d.home.gamer)})` : ''}<select data-p="home_user" data-re>${opts(D.players.map(p => [p.id, p.name]), d.home_user)}</select></label><label class="f">Vendég játékos${d.away.gamer ? ` (a képen: ${esc(d.away.gamer)})` : ''}<select data-p="away_user" data-re>${opts(D.players.map(p => [p.id, p.name]), d.away_user)}</select></label><label class="f">Időpont${inp('played_at', d.played_at, 'type="datetime-local" required')}</label></div></section>
  <section class="card"><h2>Gólok és lapok</h2>${ev}<div class="row"><button type="button" data-ev="goal">Gól hozzáadása</button><button type="button" data-ev="yellow">Sárga lap</button><button type="button" data-ev="red">Piros lap</button><button type="button" data-ev="sub">Csere</button></div></section>
  <div class="grid2">${pl('home')}${pl('away')}</div>
  <section class="card"><h2>Csapatstatisztika</h2>${d.stats.map((x, i) => `<div class="stf">${inp(`stats.${i}.label`, x.label, 'placeholder="Statisztika" aria-label="Statisztika" list="dl-tstats"')}${inp(`stats.${i}.home`, x.home, 'placeholder="Hazai" aria-label="Hazai" inputmode="decimal"')}${inp(`stats.${i}.away`, x.away, 'placeholder="Vendég" aria-label="Vendég" inputmode="decimal"')}${del('stats.' + i)}</div>`).join('')}<div class="row"><button type="button" data-add="stats">Statisztika hozzáadása</button><button type="button" id="allstats">Alap statisztikák</button></div></section>
  <section class="card"><label class="f">Megjegyzés<textarea data-p="notes" rows="2">${esc(d.notes)}</textarea></label></section>
  <div class="save row"><button class="primary">Meccs mentése</button><button type="button" id="cancel">Mégse</button></div></form>`}`;
}
const at = path => path.split('.').reduce((o, k) => o[k], draft);
function setPath(path, v) { const a = path.split('.'), k = a.pop(); (a.length ? at(a.join('.')) : draft)[k] = v; dirty = true; }
function redraw() { const y = scrollY; main.innerHTML = form(); scrollTo(0, y); }
const newRow = path => path.endsWith('players') ? { name: '', pos: '', rating: '', goals: '', assists: '', stats: [] } : path === 'stats' ? { label: '', home: '', away: '' } : { label: '', value: '' };

async function toJpeg(file) { // kisebb kép: gyorsabb kiolvasás, belefér a méretkorlátba
  const b = await createImageBitmap(file), k = Math.min(1, 1920 / Math.max(b.width, b.height));
  const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
  return c.toDataURL('image/jpeg', .92).split(',')[1];
}
async function upload(list) {
  const files = [...list].filter(f => f.type.startsWith('image/'));
  if (!files.length || busy || !draft || draft.id) return;
  if (files.length > 60) return toast('Egyszerre legfeljebb 60 képet tölthetsz fel.');
  run(async () => {
    let images;
    try { images = await Promise.all(files.map(toJpeg)); } catch { throw Error('Az egyik kép nem olvasható. PNG vagy JPG kell.'); }
    return { images };
  }, localNow(Math.min(...files.map(f => f.lastModified || Date.now()))));
}
async function wait(job) {
  let r; do { await new Promise(f => setTimeout(f, 1500)); r = await api('GET', '/api/jobs/' + job); } while (r.status === 'running');
  if (r.status === 'error') throw Error(r.error);
  return r.match;
}
async function run(makeBody, playedAt) {
  if (dirty && !confirm('A képekből kiolvasott adatok felülírják, amit eddig beírtál. Folytatod?')) return;
  const target = draft; busy = true; redraw();
  try {
    const { job, images: names } = await api('POST', '/api/extract', await makeBody());
    target.images = names; target.played_at = playedAt;
    Object.assign(target, await wait(job)); fixUsers(target); dirty = true;
    toast('Kész. Nézd át az adatokat, aztán mentsd el.');
  } catch (e) { target.warnings = [e.message]; toast(e.message); }
  busy = false;
  if (draft === target && location.hash === '#uj') redraw();
}

/* ---------- események ---------- */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.p) {
    const user = /^(home|away)_user$/.test(t.dataset.p);
    if (user) { const o = t.dataset.p === 'home_user' ? 'away_user' : 'home_user'; if (draft[o] === +t.value) draft[o] = draft[t.dataset.p]; } // ugyanaz nem lehet mindkettő: helyet cserélnek
    setPath(t.dataset.p, t.type === 'checkbox' ? t.checked : user ? +t.value : t.value);
    if ('re' in t.dataset) { const p = t.dataset.p; redraw(); $(`[data-p="${p}"]`)?.focus(); } else $('#checks').innerHTML = checks();
  }
  else if (t.dataset.tipF) tipInput(t);
  else if (t.dataset.tipmatch) { const v = t.value; t.blur(); api('PUT', '/api/rounds/' + t.dataset.tipmatch, { match: v ? +v : null }).then(pollTips, x => toast(x.message)); }
  else if (t.dataset.view) {
    const v = t.value === '' ? null : +t.value;
    if (t.dataset.view === 'b') setView(view.a, v); else setView(v, v === view.b ? view.a : view.b);
    render(); $(`[data-view="${t.dataset.view}"]`)?.focus();
  }
  else if (t.dataset.cup) { const k = t.dataset.cup; cupForm[k] = ['best', 'legs'].includes(k) ? +t.value : t.value; if (k !== 'name') { const y = scrollY; render(); scrollTo(0, y); $(`[data-cup="${k}"]`)?.focus(); } }
  else if (t.dataset.filter) { filter[t.dataset.filter] = t.value; const y = scrollY; render(); scrollTo(0, y); }
  else if (t.dataset.pf) { pf[t.dataset.pf] = t.value; $('#ptable').innerHTML = playerTable(); }
  else if (t.id === 'files') upload(t.files);
  else if ('round' in t.dataset) location.hash = '#liga/' + t.value;
  else if ('issue' in t.dataset) location.hash = '#ujsag/e' + t.value;
  else if ('evening' in t.dataset) location.hash = '#este/' + t.value;
  else if (t.id === 'auto') api('PUT', '/api/auto', { on: t.checked }).then(() => { D.auto = t.checked; toast('Elmentve.'); }, x => { t.checked = !t.checked; toast(x.message); });
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button,tr.click,a'); if (!t || t.tagName === 'A') return;
  const d = t.dataset;
  if (d.elo) return eloWhy(+d.elo);
  if (arenaClick(d)) return;
  if (await tipClick(d) || await cupClick(t, d)) return;
  if (d.sort) { if (pf.sort === d.sort) pf.dir *= -1; else { pf.sort = d.sort; pf.dir = ['name', 'team', 'user'].includes(d.sort) ? 1 : -1; } $('#ptable').innerHTML = playerTable(); $(`[data-sort="${d.sort}"]`).focus(); }
  else if ('trophy' in d) { trophyPick(d.trophy === '' ? null : +d.trophy); const y = scrollY; render(); scrollTo(0, y); $(`[data-trophy="${d.trophy}"]`)?.focus(); }
  else if ('sound' in d) { sound = !sound; t.textContent = sound ? 'Hang ki' : 'Hang be'; try { localStorage.setItem('fc-sound', sound ? '1' : '0'); } catch { /* csak eddig a betöltésig él */ } if (sound) jingle(1); }
  else if (d.print) printIssue(+d.print);
  else if (d.live) playLive(+d.live);
  else if (d.publish != null) publish(t);
  else if (d.poster) { t.disabled = true; poster(+d.poster).catch(x => toast('Nem sikerült a kép: ' + x.message)).finally(() => t.disabled = false); }
  else if (d.player) togglePlayer(t);
  else if (d.who) { setView(+d.who, null); render(); scrollTo(0, 0); }
  else if (d.unperson) { if (confirm(`Törlöd ${nameOf(+d.unperson)} nevét a listából?`)) try { await api('DELETE', '/api/players/' + d.unperson); await load(); render(); toast('Törölve.'); } catch (x) { toast(x.message); } }
  else if (d.go) location.hash = d.go;
  else if (d.del) { if (confirm('Biztosan törlöd ezt a meccset a képeivel együtt? Nem vonható vissza.')) try { await api('DELETE', '/api/matches/' + d.del); await load(); location.hash = '#meccsek'; toast('Meccs törölve.'); } catch (x) { toast(x.message); } }
  else if (d.reread) {
    if (!confirm('A Claude újra végignézi a meccs képeit (kb. egy perc, a Claude-keretedből megy), és pótolja a hiányzó adatokat. Az eredmény, a gólok és a lapok nem változnak. Mehet?')) return;
    t.disabled = true; t.textContent = 'Olvasás…';
    try { await wait((await api('POST', `/api/matches/${d.reread}/reread`, {})).job); await load(); if (location.hash === '#meccs/' + d.reread) render(); toast('Kész, a meccs kiegészült.'); }
    catch (x) { toast(x.message); t.disabled = false; t.textContent = 'Képek újraolvasása'; }
  }
  else if (d.draft) {
    const g = W.groups[d.draft]; if (!g || dirty && !confirm('A kiolvasott adatok felülírják, amit eddig beírtál. Folytatod?')) return;
    try { Object.assign(draft, await api('GET', '/api/drafts/' + g.draft.id), { images: g.images, played_at: localNow(g.at * 1000) }); fixUsers(draft); dirty = true; redraw(); scrollTo(0, 0); } catch (x) { toast(x.message); }
  }
  else if (t.id === 'plnew') {
    if (dirty && !confirm('Van egy be nem mentett meccsed. Elveted, és újat kezdesz?')) return;
    const L = league(); draft = blank(); dirty = false;
    SIDES.forEach((s, i) => { draft[s].team = L.names[L.next[i]]; }); location.hash = '#uj';
  }
  else if (t.id === 'draw') { withPair(arenaIds(), drawTeams); redrawArena('#draw'); }
  else if (t.id === 'evsave') $('#evening').toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'fc-este.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); });
  else if (d.cap) { const g = W.groups[d.cap]; if (g && !busy) run(async () => ({ captures: g.images }), localNow(g.at * 1000)); }
  else if (d.capdel) {
    const names = d.capdel.split(' ');
    if (names.length > 1 && !confirm('Eldobod ennek a meccsnek az elkapott képeit?')) return;
    try { await api('DELETE', '/api/captures', { names }); await pollWatch(); } catch (x) { toast(x.message); }
  }
  else if (t.id === 'quit') { try { await api('POST', '/api/shutdown', {}); main.innerHTML = '<section class="card"><h1>Az FC Napló leállt</h1><p class="muted">Az asztali ikonnal indíthatod újra. Ezt a lapot bezárhatod.</p></section>'; } catch (x) { toast(x.message); } }
  else if (t.id === 'cancel') {
    if (dirty && !confirm('Elveted a be nem mentett adatokat?')) return;
    const id = draft.id; draft = null; dirty = false;
    if (id) location.hash = '#meccs/' + id; else { render(); scrollTo(0, 0); }   // az elkapott képek megmaradnak, újra kiolvashatók
  }
  else if (t.id === 'pick') $('#files').click();
  else if (d.rm) { const a = d.rm.split('.'), i = a.pop(); at(a.join('.')).splice(i, 1); dirty = true; redraw(); }
  else if (d.add) { const l = at(d.add); l.push(newRow(d.add)); dirty = true; redraw(); $(`[data-p^="${d.add}.${l.length - 1}."]`).focus(); }
  else if (d.ev) { draft.events.push({ type: d.ev, side: 'home', minute: '', player: '', assist: '', off: '', own_goal: false, penalty: false }); dirty = true; redraw(); $(`[data-p="events.${draft.events.length - 1}.side"]`).focus(); }
  else if (d.lineup) {
    const team = key(draft[d.lineup].team || ''); let found;
    for (const m of D.all) for (const s of SIDES) if (team && key(m[s].team) === team && m[s].players.length && m.id !== draft.id) found = m[s].players;
    if (!found) return toast('Ehhez a csapathoz még nincs mentett keret. Írd be előbb a csapat nevét.');
    const have = new Set(draft[d.lineup].players.map(p => key(p.name)));
    draft[d.lineup].players.push(...found.filter(p => !have.has(key(p.name))).map(p => ({ name: p.name, pos: p.pos, rating: '', goals: '', assists: '', stats: [] }))); dirty = true; redraw();
  }
  else if (t.id === 'allstats') { const have = new Set(draft.stats.map(s => s.label)); D.teamStats.slice(0, 13).forEach(l => have.has(l) || draft.stats.push({ label: l, home: '', away: '' })); dirty = true; redraw(); }
});
document.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.matches('tr[data-player]')) togglePlayer(e.target); else if (e.target.matches('tr[data-who]')) e.target.click(); });
document.addEventListener('submit', async e => {
  if (e.target.matches('.party form')) return; // a párbeszédablak magát zárja
  e.preventDefault(); const b = $('button.primary', e.target); b.disabled = true;
  try {
    const who = e.target.dataset.person;
    if (e.target.id === 'tipnew') await tipStart();
    else if (who != null) { await api(who ? 'PUT' : 'POST', '/api/players' + (who && '/' + who), { name: e.target.elements.name.value }); await load(); render(); toast(who ? 'Név elmentve.' : 'Játékos hozzáadva.'); }
    else { const r = await api(draft.id ? 'PUT' : 'POST', '/api/matches' + (draft.id ? '/' + draft.id : ''), draft), fresh = !draft.id; draft = null; dirty = false; await load(); pollWatch(); location.hash = '#meccs/' + r.id; toast('Meccs elmentve.'); if (fresh) celebrate(r.id); }
  } catch (x) { toast(x.message); }
  b.disabled = false;
});
document.addEventListener('paste', e => { if (location.hash === '#uj' && e.clipboardData.files.length) { e.preventDefault(); upload(e.clipboardData.files); } });
for (const n of ['dragover', 'dragleave', 'drop']) document.addEventListener(n, e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); $('#drop')?.classList.toggle('over', n === 'dragover'); if (n === 'drop' && location.hash === '#uj') upload(e.dataTransfer.files); });
document.addEventListener('pointermove', e => { const h = e.target.closest?.('[data-tip]'), t = $('#tip'); t.hidden = !h; if (!h) return; t.textContent = h.dataset.tip; t.style.left = Math.min(e.clientX + 14, innerWidth - t.offsetWidth - 8) + 'px'; t.style.top = Math.max(8, e.clientY - t.offsetHeight - 10) + 'px'; });
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

function render() {
  const [page, id] = (location.hash.slice(1) || 'attekintes').split('/');
  $$('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + page));
  $('#tip').hidden = true;
  if ((page === 'meccs') && !D.matches.some(m => m.id === +id)) { const m = D.all.find(m => m.id === +id); if (m) setView(m.home_user, m.away_user); } // másik páros meccse: átváltunk rájuk
  if (page === 'uj') { if (!draft || draft.id) { draft = blank(); dirty = false; } main.innerHTML = form(); }
  else if (page === 'szerkeszt') {
    const m = D.all.find(x => x.id === +id);
    if (!m) main.innerHTML = match(id); else { if (draft?.id !== m.id) { draft = structuredClone(m); dirty = false; } main.innerHTML = form(); }
  } else {
    if (draft?.id) { draft = null; dirty = false; } // félbehagyott szerkesztés eldobása; az új meccs vázlata megmarad
    const pair = (title, f) => () => D.everyone ? pairOnly(title) : f(), bar = ['meccs', 'beallitasok', 'trofeak', 'ov', 'kupa', 'ujsag', 'tipp', 'parbaj'].includes(page) ? '' : viewBar(page in { liga: 1, este: 1, jatekosok: 1, meccsek: 1 } ? page : 'attekintes');
    main.innerHTML = bar + ({ liga: pair('Bajnokság', () => leaguePage(id)), parbaj: arenaPage, trofeak: trophyPage, ov: () => beltPage(id), kupa: () => cupPage(id), ujsag: () => newsPage(id), tipp: tipPage, este: pair('Esti összefoglaló', () => eveningPage(id)), jatekosok: players, meccsek: matches, meccs: () => match(id), beallitasok: settings }[page] || overview)();
    drawArena();
  }
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
if (!SITE) load().then(render).catch(e => { main.innerHTML = `<section class="card"><h1>Nem sikerült betölteni</h1><p>${esc(e.message)}</p></section>`; });
