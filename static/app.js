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
let D = { matches: [], names: ['', ''] }, draft = null, busy = false, dirty = false;
const filter = { n: '0', team: '' }, pf = { q: '', user: '', min: '1', sort: 'goals', dir: -1 };

async function api(method, url, body) {
  let r;
  try { r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
  catch { throw Error('A szerver nem elérhető. Fut a server.py?'); }
  const j = await r.json();
  if (!r.ok) throw Error(j.error || 'Hiba történt');
  return j;
}
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 4000); }
async function load() {
  D = await api('GET', '/api/data');
  const names = new Set, teams = new Set;
  for (const m of D.matches) for (const s of SIDES) { teams.add(m[s].team); m[s].players.forEach(p => names.add(p.name)); }
  indexArt();
  const fill = (id, v) => $(id).innerHTML = [...v].sort((a, b) => a.localeCompare(b, 'hu')).map(x => `<option value="${esc(x)}">`).join('');
  fill('#dl-names', names); fill('#dl-teams', teams); fill('#dl-tstats', [...D.teamStats, ...D.extraStats]); fill('#dl-pstats', D.playerStats);
}

/* ---------- képek a képernyőképekből ---------- */
// Kivágási helyek 1920x1080-as képen. Az Events fül négy sorhelye (h1-h4, a1-a4) fix, ha épp nem görög.
const CUT = { face: [162, 188, 96, 126], home: [786, 40, 76, 76], away: [1058, 40, 76, 76], thumb: [0, 0, 1920, 1080] };
[0, 1, 2, 3].forEach(i => { CUT['h' + (i + 1)] = [778, 350 + i * 150, 68, 75]; CUT['a' + (i + 1)] = [1073, 350 + i * 150, 68, 75]; });
const HEAT = [740, 297, 458, 612], SHOTS = { home: [131, 530, 436, 293], away: [1351, 530, 436, 293] };
let faces = new Map, crests = new Map;
const fkey = (name, team) => key(name) + '|' + key(team);
function indexArt() { // a legfrissebb meccs képe számít; a kártya szebb, mint az Events fül kis képe
  faces = new Map; crests = new Map;
  for (const m of D.matches) for (const s of SIDES) {
    if (m.art?.header) crests.set(key(m[s].team), m.art.header + '-' + s);
    for (const p of m[s].players) {
      const k = fkey(p.name, m[s].team), old = faces.get(k) || {};
      faces.set(k, { src: p.face && (p.card || !old.card) ? p.face : old.src, card: p.card || old.card, ovr: p.ovr ?? old.ovr, full: p.full || old.full });
    }
  }
}
const faceOf = (name, team) => faces.get(fkey(name || '', team || '')) || {};
const initials = n => (n || '?').split(/[\s.]+/).filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const face = (name, team, cls = '') => { const f = faceOf(name, team); return `<span class="face ${cls}" title="${esc(f.full || name)}"><b>${esc(initials(name))}</b>${f.src ? `<img class="art" src="/art/${f.src}" alt="">` : ''}</span>`; };
const crest = (team, cls = '') => { const c = crests.get(key(team)); return `<span class="crest ${cls}">${c ? `<img class="art" src="/art/${c}" alt="">` : ''}</span>`; };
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
  if (kind === 'thumb') g.drawImage(i, 0, 0, c.width, c.height); else g.drawImage(i, x * k, y * k, w * k, h * k, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', .9);
  await api('PUT', path, { image: url.split(',')[1] });
  return url;
}
const made = new Map;
document.addEventListener('error', e => {
  const t = e.target; if (!t.matches?.('img.art') || t.dataset.tried) return;
  const path = new URL(t.src).pathname; t.dataset.tried = 1; t.style.visibility = 'hidden';
  if (!made.has(path)) { const job = artQueue.then(() => makeArt(path)); made.set(path, job); artQueue = job.catch(() => 0); }
  made.get(path).then(url => { t.src = url; t.style.visibility = ''; }, () => t.remove());
}, true);

/* ---------- számítások ---------- */
const sideOf = (m, u) => m.home_user === u ? 'home' : 'away';
const userOf = (m, s) => s === 'home' ? m.home_user : 1 - m.home_user;
function winner(m) { // 0 / 1 = játékos, null = döntetlen
  const h = m.home, a = m.away, d = h.goals - a.goals || (h.pens ?? 0) - (a.pens ?? 0);
  return d ? userOf(m, d > 0 ? 'home' : 'away') : null;
}
const minute = e => { const [b, x] = (e.minute || '').split('+'); return b ? +b + (+x || 0) / 100 : null; };
const sorted = ev => [...ev].sort((a, b) => (minute(a) ?? 999) - (minute(b) ?? 999));
const stat = (m, s, label) => m.stats.find(x => x.label === label)?.[s] ?? null;
const cardCount = (m, s, type) => Math.max(m.events.filter(e => e.type === type && e.side === s).length, stat(m, s, type === 'red' ? 'Piros lapok' : 'Sárga lapok') ?? 0);
const extraTime = m => m.clock >= 105 || m.events.some(e => parseInt(e.minute) > 90);
const scoreText = m => `${m.home.goals}–${m.away.goals}` + (m.home.pens != null ? ` (${m.home.pens}–${m.away.pens} tiz.)` : '');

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
      else if (e.type === 'injury') { if (e.player) get(e.player).injury = 1; }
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
    p.n = p.games.length; p.rated = rs.length; p.avg = avg(rs); p.best = rs.length ? Math.max(...rs) : null; p.ovr = faceOf(p.name, p.team).ovr ?? null;
  }
  return [...map.values()];
}

function facts(ms) {
  const out = [], N = D.names, add = (t, d, pic = '') => out.push([t, d, pic]);
  const pic = p => face(p.name, p.team), gp = g => face(g.name, g.m[g.s].team), ps1 = (g, l) => g.stats?.find(x => x.label === l)?.value ?? null;
  const title = m => `${m.home.team} ${scoreText(m)} ${m.away.team}, ${date(m.played_at)}`;
  const top = (a, f) => a.reduce((b, x) => f(x) > (b ? f(b) : -Infinity) ? x : b, null);
  const ps = playerRows(ms);
  const sc = top(ps, p => p.goals); if (sc?.goals) add(`${sc.name} a gólkirály: ${sc.goals} gól`, `${N[sc.user]}, ${sc.team}, ${sc.n} meccs`, pic(sc));
  const need = Math.min(3, ms.length);
  const br = top(ps.filter(p => p.rated >= need), p => p.avg); if (br) add(`${br.name} a legjobb átlagértékelésű: ${fmt(br.avg, 2)}`, `${N[br.user]}, legalább ${need} értékelt meccsből`, pic(br));
  const bg = top(ps.flatMap(p => p.games), g => g.rating ?? -1); if (bg?.rating != null) add(`A legjobb egyéni meccs: ${bg.name}, ${fmt(bg.rating)}`, title(bg.m), gp(bg));
  const hat = ps.map(p => [p, p.games.filter(g => g.goals >= 3).length]).filter(x => x[1]); const ht = top(hat, x => x[1]); if (ht) add(`Mesterhármasok: ${hat.reduce((n, x) => n + x[1], 0)}, a legtöbb ${ht[0].name} neve mellett (${ht[1]})`, `${N[ht[0].user]}, ${ht[0].team}`, pic(ht[0]));
  const xm = ms.filter(m => SIDES.every(s => stat(m, s, 'Várható gól (xG)') != null));
  if (xm.length) { const d = [0, 1].map(u => xm.reduce((n, m) => n + m[sideOf(m, u)].goals - stat(m, sideOf(m, u), 'Várható gól (xG)'), 0)), b = d[0] >= d[1] ? 0 : 1, sg = x => (x > 0 ? '+' : '') + fmt(x); add(`${N[b]} használja ki jobban a helyzeteit: ${sg(d[b])} gól a várhatóhoz képest`, `${N[1 - b]}: ${sg(d[1 - b])} (${xm.length} meccs xG-adata alapján)`); }
  const cd = top(ps, p => p.yellow + 3 * p.red); if (cd && cd.yellow + cd.red) add(`${cd.name} a legdurvább: ${cd.yellow} sárga, ${cd.red} piros`, `${N[cd.user]}, ${cd.team}`, pic(cd));
  const bw = top(ms, m => Math.abs(m.home.goals - m.away.goals)); if (bw && bw.home.goals !== bw.away.goals) add(`Legnagyobb győzelem: ${N[winner(bw)]}`, title(bw), crest(bw[sideOf(bw, winner(bw))].team));
  let run = 0, last = null, best = 0, who = null;
  for (const m of ms) { const w = winner(m); run = w != null && w === last ? run + 1 : 1; last = w; if (w != null && run > best) { best = run; who = w; } }
  if (best > 1) add(`Leghosszabb győzelmi sorozat: ${best} meccs`, N[who]);
  // Csak ott számolható, ahol minden gólnak megvan a perce.
  const full = ms.filter(m => { const g = m.events.filter(e => e.type === 'goal'); return g.length === m.home.goals + m.away.goals && g.length && g.every(e => minute(e) != null); });
  const back = [0, 0];
  for (const m of full) { const w = winner(m); if (w == null) continue; const ws = sideOf(m, w); let d = 0, behind = false; for (const e of sorted(m.events)) if (e.type === 'goal') { d += e.side === ws ? 1 : -1; if (d < 0) behind = true; } if (behind) back[w]++; }
  if (back[0] + back[1]) add(`Fordítások: ${N[0]} ${back[0]}, ${N[1]} ${back[1]}`, `Hátrányból megnyert meccsek (${full.length} meccsnél ismert minden gól perce)`);
  const games = ps.flatMap(p => p.games), when = g => title(g.m);
  const pm = [0, 1].map(u => ps.filter(p => p.user === u).reduce((n, p) => n + p.potm, 0)); if (pm[0] + pm[1]) add(`Meccs embere díjak: ${N[0]} ${pm[0]}, ${N[1]} ${pm[1]}`, 'Hányszor volt nálatok a meccs legjobbja');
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
  const late = [0, 1].map(u => goals.filter(g => g.t >= 85 && userOf(g.m, g.e.side) === u).length); if (late[0] + late[1]) add(`Gólok a 85. perc után: ${N[0]} ${late[0]}, ${N[1]} ${late[1]}`, 'Hosszabbítással együtt');
  const shots = l => [0, 1].map(u => ms.reduce((n, m) => n + (stat(m, sideOf(m, u), l) ?? 0), 0));
  const fin = shots('Csavart lövésből gól'), box = shots('Gólok a 16-oson kívül');
  if (fin[0] + fin[1]) add(`Csavart gólok: ${N[0]} ${fin[0]}, ${N[1]} ${fin[1]}`, `16-oson kívülről: ${N[0]} ${box[0]}, ${N[1]} ${box[1]}`);
  const rob = top(ms.filter(m => winner(m) != null && SIDES.every(s => stat(m, s, 'Várható gól (xG)') != null)), m => { const w = sideOf(m, winner(m)); return stat(m, other(w), 'Várható gól (xG)') - stat(m, w, 'Várható gól (xG)'); });
  if (rob) { const w = sideOf(rob, winner(rob)), a = stat(rob, w, 'Várható gól (xG)'), b = stat(rob, other(w), 'Várható gól (xG)'); if (b > a) add(`Legnagyobb rablás: ${N[winner(rob)]} nyert ${fmt(a, 2)} xG-vel ${fmt(b, 2)} ellen`, title(rob), crest(rob[w].team)); }
  const et = ms.filter(extraTime).length; if (et) add(`Hosszabbítás: ${et} meccs`, `${ms.length} meccsből`);
  const inj = games.filter(g => g.injury).length; if (inj) add(`Sérülések: ${inj}`, 'Az Events fül alapján');
  return out;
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
    s += `<rect class="hit" x="${x}" y="${T}" width="${band}" height="${H - T - B}" data-tip="${esc(`${m.home.team} ${scoreText(m)} ${m.away.team}\nHazai: ${D.names[m.home_user]}\n${date(m.played_at)}`)}"/>`;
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

/* ---------- oldalak ---------- */
const empty = () => `<section class="card"><h1>Még nincs meccs</h1><p class="muted">A meccs végén készíts képernyőképet az eredményről, az eseményekről, a statisztikákról és a játékosértékelésekről, aztán töltsd fel őket.</p><a class="btn primary" href="#uj">Első meccs felvétele</a></section>`;
function filtered() {
  let ms = D.matches;
  if (filter.team) ms = ms.filter(m => SIDES.some(s => key(m[s].team) === filter.team));
  if (filter.n === 'last') { // az utolsó meccstől visszafelé, amíg nincs 6 óránál nagyobb szünet
    let i = ms.length - 1; while (i > 0 && new Date(ms[i].played_at) - new Date(ms[i - 1].played_at) < 216e5) i--;
    return ms.slice(Math.max(i, 0));
  }
  return +filter.n ? ms.slice(-filter.n) : ms;
}
function filterRow() {
  const teams = new Map(D.matches.flatMap(m => SIDES.map(s => [key(m[s].team), m[s].team])));
  return `<div class="row filters"><select data-filter="n" aria-label="Időszak">${[['0', 'Összes meccs'], ['last', 'Legutóbbi alkalom'], ['5', 'Utolsó 5'], ['10', 'Utolsó 10'], ['25', 'Utolsó 25']].map(([v, l]) => `<option value="${v}" ${filter.n === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <select data-filter="team" aria-label="Csapat"><option value="">Minden csapat</option>${[...teams].sort((a, b) => a[1].localeCompare(b[1], 'hu')).map(([k, t]) => `<option value="${esc(k)}" ${filter.team === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
}
function stars(ms) { // játékkártyák: a legtöbb meccs embere díj, utána átlagértékelés
  const rows = playerRows(ms), need = [0, 1].every(u => rows.filter(p => p.user === u && p.rated > 1).length >= 4) ? 2 : 1, best = u => rows.filter(p => p.user === u && p.rated >= need).sort((a, b) => b.avg - a.avg || b.goals - a.goals).slice(0, 4);
  const cards = [0, 1].map(u => `<div><h3><i class="dot" style="background:var(--u${u})"></i>${esc(D.names[u])}</h3><div class="stars">${best(u).map(p => `<div class="star u${u}"><span class="ovr">${p.ovr ?? ''}</span>${ring(p.avg)}${face(p.name, p.team, 'xl')}<b>${esc(p.name)}</b><small>${crest(p.team, 'xs')} ${esc(p.team)}</small><small>${p.n} meccs · ${p.goals} gól</small></div>`).join('') || '<p class="muted">Még nincs elég értékelt meccs.</p>'}</div></div>`);
  return `<section class="card"><h2>A legjobbjaitok${need > 1 ? ' (legalább 2 meccs)' : ''}</h2><div class="grid2">${cards.join('')}</div></section>`;
}
function overview() {
  if (!D.matches.length) return empty();
  const ms = filtered(), head = `<div class="row between"><h1>Áttekintés</h1>${filterRow()}</div>`;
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
  return `${head}
  <section class="card"><div class="h2h"><div><i class="dot" style="background:var(--u0)"></i>${N[0]}<div class="big">${w[0]}</div><span class="muted small">győzelem</span></div>
  <div class="muted" style="text-align:center">${dr} döntetlen<br><span class="small">${ms.length} meccs</span></div><div><i class="dot" style="background:var(--u1)"></i>${N[1]}<div class="big">${w[1]}</div><span class="muted small">győzelem</span></div></div>
  <div class="seg" aria-hidden="true">${seg}</div>
  <div class="tiles"><div class="tile"><span class="muted small">Összes gól</span><b>${sum(gf(0))}–${sum(gf(1))}</b></div><div class="tile"><span class="muted small">Gól meccsenként</span><b>${fmt((sum(gf(0)) + sum(gf(1))) / ms.length, 2)}</b></div>
  <div class="tile"><span class="muted small">Sárga lapok</span><b>${cards(0, 'yellow')}–${cards(1, 'yellow')}</b></div><div class="tile"><span class="muted small">Piros lapok</span><b>${cards(0, 'red')}–${cards(1, 'red')}</b></div></div></section>
  ${stars(ms)}
  <div class="grid2"><section class="card"><h2>Gólkülönbség meccsenként</h2>${legend()}${diffChart(ms)}</section>
  <section class="card"><h2>Mikor esnek a gólok (perc)</h2>${legend()}${minuteChart(ms)}</section></div>
  <div class="grid2"><section class="card"><h2>Érdekességek</h2><ul class="facts">${facts(ms).map(([a, b, c]) => `<li>${c || '<span class="face none"></span>'}<div>${esc(a)}<small>${esc(b)}</small></div></li>`).join('') || '<li class="muted">Rögzíts gólokat és értékeléseket, és itt megjelennek.</li>'}</ul></section>
  <section class="card"><h2>Átlagok összehasonlítása</h2><div class="scroll"><table><tr><th></th><th class="n">${N[0]}</th><th class="n">${N[1]}</th><th class="n">Meccs</th></tr>${comp.map(r => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td><td class="n">${r[2]}</td><td class="n muted">${ms.length}</td></tr>`).join('')}${stRows}</table></div>${stMore ? `<details><summary>Lövéstípusok, passzok, védekezés</summary><div class="scroll"><table>${stMore}</table></div></details>` : ''}</section></div>
  <section class="card"><h2>Csapatok mérlege</h2><div class="scroll"><table><tr><th>Csapat</th><th>Ki játszott vele</th><th class="n">Meccs</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">Győzelmi arány</th></tr>${tmRows}</table></div></section>`;
}

const PCOLS = [['name', 'Játékos'], ['team', 'Csapat'], ['user', 'Kinél'], ['n', 'Meccs'], ['goals', 'Gól'], ['assists', 'Gólpassz'], ['yellow', 'Sárga'], ['red', 'Piros'], ['potm', 'Meccs embere'], ['ovr', 'OVR'], ['avg', 'Átlag ért.'], ['best', 'Legjobb']];
function playerTable() {
  const k = pf.sort;
  const rows = playerRows(filtered()).filter(p => key(p.name + ' ' + p.team).includes(key(pf.q)) && (pf.user === '' || p.user === +pf.user) && p.n >= +pf.min)
    .sort((a, b) => { const x = a[k], y = b[k]; if (x == null || y == null) return (x == null) - (y == null); return pf.dir * (typeof x === 'string' ? x.localeCompare(y, 'hu') : x - y) || b.goals - a.goals || a.name.localeCompare(b.name, 'hu'); });
  return `<table><thead><tr>${PCOLS.map(([c, l], i) => `<th class="${i > 2 ? 'n' : ''}" ${c === k ? `aria-sort="${pf.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-sort="${c}" class="${c === k ? 'on' : ''}">${l}${c === k ? (pf.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>${rows.map(p => `<tr class="click" tabindex="0" data-player="${esc(p.id)}"><td>${face(p.name, p.team, 'sm')}${esc(p.name)}</td><td>${crest(p.team, 'sm')}${esc(p.team)}</td><td><i class="dot" style="background:var(--u${p.user})"></i>${esc(D.names[p.user])}</td><td class="n">${p.n}</td><td class="n">${p.goals}</td><td class="n">${p.assists}</td><td class="n">${p.yellow}</td><td class="n">${p.red}</td><td class="n">${p.potm || ''}</td><td class="n">${p.ovr ?? '–'}</td><td class="n"><span class="rate ${grade(p.avg)}">${fmt(p.avg, 2)}</span></td><td class="n"><span class="rate ${grade(p.best)}">${fmt(p.best)}</span></td></tr>`).join('') || '<tr><td colspan="12" class="muted">Nincs találat.</td></tr>'}</tbody></table>`;
}
function players() {
  if (!D.matches.length) return empty();
  return `<div class="row between"><h1>Játékosok</h1>${filterRow()}</div><section class="card"><div class="row filters" style="margin-bottom:12px"><input type="search" data-pf="q" placeholder="Játékos vagy csapat" aria-label="Keresés" value="${esc(pf.q)}">
  <select data-pf="user" aria-label="Kinél"><option value="">Mindkettőnk</option>${[0, 1].map(u => `<option value="${u}" ${pf.user === '' + u ? 'selected' : ''}>${esc(D.names[u])}</option>`).join('')}</select>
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

function matches() {
  if (!D.matches.length) return empty();
  return `<div class="row between"><h1>Meccsek</h1>${filterRow()}</div><section class="card scroll"><table><tr><th>Időpont</th><th class="n">Hazai</th><th></th><th>Vendég</th><th>Győztes</th><th class="n">Lapok</th></tr>${[...filtered()].reverse().map(m => {
    const w = winner(m), c = t => cardCount(m, 'home', t) + cardCount(m, 'away', t);
    const who = s => `<i class="dot" style="background:var(--u${userOf(m, s)});margin:0 6px" title="${esc(D.names[userOf(m, s)])}"></i>`;
    return `<tr class="click" data-go="#meccs/${m.id}"><td><a href="#meccs/${m.id}">${esc(date(m.played_at))}</a></td><td class="n">${esc(m.home.team)}${crest(m.home.team, 'sm r')}${who('home')}</td><td class="score">${scoreText(m)}${extraTime(m) ? ' <small class="muted">h.u.</small>' : ''}</td><td>${who('away')}${crest(m.away.team, 'sm')}${esc(m.away.team)}</td><td>${w == null ? 'Döntetlen' : esc(D.names[w])}</td><td class="n"><i class="yc"></i> ${c('yellow')} <i class="rc"></i> ${c('red')}</td></tr>`;
  }).join('')}</table></section>`;
}
const ICON = { goal: '<i class="ball">⚽</i>', yellow: '<i class="yc" title="Sárga lap"></i>', red: '<i class="rc" title="Piros lap"></i>', sub: '<i class="swap" title="Csere">⇄</i>', injury: '<i title="Sérülés">✚</i>' };
function match(id) {
  const m = D.matches.find(x => x.id === +id);
  if (!m) return '<section class="card"><h1>Nincs ilyen meccs</h1><a href="#meccsek">Vissza a meccsekhez</a></section>';
  const evs = sorted(m.events);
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
  const scorers = s => { const g = new Map; evs.filter(e => e.type === 'goal' && e.side === s).forEach(e => { const n = (e.player || 'Ismeretlen') + (e.own_goal ? ' (öngól)' : ''); g.set(n, [...g.get(n) || [], e.minute + '’' + (e.penalty ? ' (11-es)' : '')]); }); return [...g].map(([n, t]) => `<div>${esc(n)} <span class="muted">${esc(t.join(', '))}</span></div>`).join(''); };
  const shots = m.art?.shots;
  return `<div class="bg" aria-hidden="true" ${m.images[0] ? `style="background-image:url(/images/${m.art?.header || m.images[0]})"` : ''}></div>
  <div class="row between"><span class="muted">${esc(date(m.played_at))}</span><div class="row">${m.images.length ? `<button data-reread="${m.id}">Képek újraolvasása</button>` : ''}<a class="btn" href="#szerkeszt/${m.id}">Szerkesztés</a><button class="danger" data-del="${m.id}">Törlés</button></div></div>
  <section class="card hero"><div class="scoreline">${SIDES.map(s => `<div class="side">${crest(m[s].team, 'lg')}<div>${esc(m[s].team)}<div class="small muted"><i class="dot" style="background:var(--u${userOf(m, s)})"></i>${esc(D.names[userOf(m, s)])}</div></div></div>`).join(`<div class="big">${m.home.goals} : ${m.away.goals}</div>`)}</div>
  <div class="scorers"><div>${scorers('home')}</div><div class="muted small">${m.home.pens != null ? `Tizenegyesekkel ${m.home.pens}–${m.away.pens}` : extraTime(m) ? 'Hosszabbítás után' : ''}</div><div>${scorers('away')}</div></div></section>
  <div class="grid2"><section class="card"><h2>Események</h2><div class="evs">${ev || '<p class="muted">Nincs rögzített esemény.</p>'}</div></section>
  <section class="card"><h2>Statisztika</h2>${m.stats.length ? base.map(bar).join('') + (more.length ? `<details><summary>Lövéstípusok, passzok, védekezés</summary>${more.map(bar).join('')}</details>` : '') : '<p class="muted">Nincs rögzített statisztika.</p>'}</section></div>
  ${shots ? `<section class="card"><h2>Lövéstérkép</h2><div class="grid2">${SIDES.map(s => `<figure>${cut(shots, SHOTS[s], 'Lövések: ' + m[s].team)}<figcaption>${crest(m[s].team, 'xs')} ${esc(m[s].team)}</figcaption></figure>`).join('')}</div></section>` : ''}
  <div class="grid2">${pl('home')}${pl('away')}</div>${m.notes ? `<section class="card"><h2>Megjegyzés</h2><div style="white-space:pre-wrap">${esc(m.notes)}</div></section>` : ''}
  ${m.images.length ? `<section class="card"><details><summary>Képernyőképek (${m.images.length})</summary>${thumbs(m.images)}</details></section>` : ''}`;
}
const thumbs = im => `<div class="thumbs">${im.map(i => `<a href="/images/${i}" target="_blank"><img class="art" loading="lazy" src="/art/${i}-thumb" alt="Képernyőkép a meccsről"></a>`).join('')}</div>`;
const settings = () => `<h1>Beállítások</h1><section class="card"><h2>Nevek</h2><form id="names" class="row" style="align-items:end">${[0, 1].map(u => `<label class="f">${u ? 'Barátod' : 'Te'}<input name="n${u}" maxlength="30" required value="${esc(D.names[u])}"></label>`).join('')}<button class="primary">Mentés</button></form></section>
  ${D.lan ? `<section class="card"><h2>Megnyitás iPadről vagy telefonról</h2><p class="muted">Ugyanazon a Wi-Fin írd be ezt a címet a böngészőbe. Elég egyszer, az eszköz megjegyzi. Akinek odaadod, szerkeszteni is tud.</p><p style="font-size:1.2em;overflow-wrap:anywhere;user-select:all"><strong>${esc(D.lan)}</strong></p></section>` : ''}
  <section class="card"><h2>Biztonsági mentés</h2><p class="muted">Az összes meccs adata egy JSON-fájlban, képek nélkül.</p><a class="btn" href="/api/export">Letöltés</a></section>
  <section class="card"><h2>Leállítás</h2><p class="muted">Leállítja a szervert, és fél-egy percen belül a figyelő is kilép.</p><button id="quit">FC Napló leállítása</button></section>`;

/* ---------- figyelő ---------- */
let W = { state: 'off', groups: [] };
const WSTATE = { off: 'A figyelő nem fut. Az asztali FC Naplo ikonnal indul.', idle: 'A figyelő fut, az FC 27-re vár.', watching: 'A figyelő fut, látja a játékot.',
  black: 'A figyelő csak fekete képet kap. A játék beállításaiban válts keret nélküli ablakra (Borderless).', error: 'A figyelő hibát jelzett, nem tud képet menteni. Indítsd újra az asztali ikonnal.' };
const inbox = () => `<h2>Elkapott meccsek</h2><p class="muted" style="margin:0">${WSTATE[W.state]}</p>${W.groups.length ? '' : '<ol class="muted steps"><li>A lefújás után várd meg a Match Results képernyőt.</li><li>Nyisd meg a <b>Match Facts</b> menüt, és lapozz a Summary, Shooting és Events fülre.</li><li>Nyisd meg a <b>Performance</b> menüt, és válts a két csapat között. Állj rá minden játékosra egy pillanatra: így lesz arcképe, OVR-je és hőtérképe.</li></ol><p class="muted small" style="margin:0">Mindegyiken maradj 2-3 másodpercig. Az elkapott képek itt jelennek meg.</p>'}${W.groups.map((g, i) => `<h3>${esc(date(g.at * 1000))}, ${g.images.length} kép</h3>
  <div class="thumbs">${g.images.map(n => `<div class="cap"><a href="/images/${n}" target="_blank"><img class="art" loading="lazy" src="/art/${n}-thumb" alt="Elkapott képernyő"></a><button type="button" class="x" data-capdel="${n}" aria-label="Kép törlése">✕</button></div>`).join('')}</div>
  <div class="row" style="margin-top:10px"><button type="button" class="primary" data-cap="${i}">Kiolvasás</button><button type="button" class="danger" data-capdel="${g.images.join(' ')}">Elvetés</button></div>`).join('')}`;
async function pollWatch() {
  try {
    const n = await api('GET', '/api/watch');
    if (JSON.stringify(n) === JSON.stringify(W)) return;
    W = n; $('#newbtn').textContent = 'Új meccs' + (W.groups.length ? ` (${W.groups.length})` : '');
    if ($('#inbox')) $('#inbox').innerHTML = inbox();
  } catch { /* a szerver épp nem elérhető, a következő kör újrapróbálja */ }
}
setInterval(pollWatch, 5000); pollWatch();

/* ---------- űrlap ---------- */
const blank = () => ({ played_at: localNow(), home_user: 0, notes: '', images: [], events: [], stats: [], warnings: [], home: { team: '', goals: '', pens: '', players: [] }, away: { team: '', goals: '', pens: '', players: [] } });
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
  <label class="f">Ki volt a hazai?${d.home.gamer || d.away.gamer ? ` A képen: ${esc(d.home.gamer || '?')} – ${esc(d.away.gamer || '?')}` : ''}<select data-p="home_user" data-re>${opts([[0, D.names[0]], [1, D.names[1]]], d.home_user)}</select></label><label class="f">Időpont${inp('played_at', d.played_at, 'type="datetime-local" required')}</label></div></section>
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
    Object.assign(target, await wait(job)); dirty = true;
    toast('Kész. Nézd át az adatokat, aztán mentsd el.');
  } catch (e) { target.warnings = [e.message]; toast(e.message); }
  busy = false;
  if (draft === target && location.hash === '#uj') redraw();
}

/* ---------- események ---------- */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.p) {
    setPath(t.dataset.p, t.type === 'checkbox' ? t.checked : t.dataset.p === 'home_user' ? +t.value : t.value);
    if ('re' in t.dataset) { const p = t.dataset.p; redraw(); $(`[data-p="${p}"]`)?.focus(); } else $('#checks').innerHTML = checks();
  }
  else if (t.dataset.filter) { filter[t.dataset.filter] = t.value; const y = scrollY; render(); scrollTo(0, y); }
  else if (t.dataset.pf) { pf[t.dataset.pf] = t.value; $('#ptable').innerHTML = playerTable(); }
  else if (t.id === 'files') upload(t.files);
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button,tr.click,a'); if (!t || t.tagName === 'A') return;
  const d = t.dataset;
  if (d.sort) { if (pf.sort === d.sort) pf.dir *= -1; else { pf.sort = d.sort; pf.dir = ['name', 'team', 'user'].includes(d.sort) ? 1 : -1; } $('#ptable').innerHTML = playerTable(); $(`[data-sort="${d.sort}"]`).focus(); }
  else if (d.player) togglePlayer(t);
  else if (d.go) location.hash = d.go;
  else if (d.del) { if (confirm('Biztosan törlöd ezt a meccset a képeivel együtt? Nem vonható vissza.')) try { await api('DELETE', '/api/matches/' + d.del); await load(); location.hash = '#meccsek'; toast('Meccs törölve.'); } catch (x) { toast(x.message); } }
  else if (d.reread) {
    if (!confirm('A Claude újra végignézi a meccs képeit (kb. egy perc, a Claude-keretedből megy), és pótolja a hiányzó adatokat. Az eredmény, a gólok és a lapok nem változnak. Mehet?')) return;
    t.disabled = true; t.textContent = 'Olvasás…';
    try { await wait((await api('POST', `/api/matches/${d.reread}/reread`, {})).job); await load(); if (location.hash === '#meccs/' + d.reread) render(); toast('Kész, a meccs kiegészült.'); }
    catch (x) { toast(x.message); t.disabled = false; t.textContent = 'Képek újraolvasása'; }
  }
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
    for (const m of D.matches) for (const s of SIDES) if (team && key(m[s].team) === team && m[s].players.length && m.id !== draft.id) found = m[s].players;
    if (!found) return toast('Ehhez a csapathoz még nincs mentett keret. Írd be előbb a csapat nevét.');
    const have = new Set(draft[d.lineup].players.map(p => key(p.name)));
    draft[d.lineup].players.push(...found.filter(p => !have.has(key(p.name))).map(p => ({ name: p.name, pos: p.pos, rating: '', goals: '', assists: '', stats: [] }))); dirty = true; redraw();
  }
  else if (t.id === 'allstats') { const have = new Set(draft.stats.map(s => s.label)); D.teamStats.slice(0, 13).forEach(l => have.has(l) || draft.stats.push({ label: l, home: '', away: '' })); dirty = true; redraw(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr[data-player]')) togglePlayer(e.target); });
document.addEventListener('submit', async e => {
  e.preventDefault(); const b = $('button.primary', e.target); b.disabled = true;
  try {
    if (e.target.id === 'names') { await api('PUT', '/api/names', { names: [e.target.n0.value, e.target.n1.value] }); await load(); toast('Nevek elmentve.'); }
    else { const r = await api(draft.id ? 'PUT' : 'POST', '/api/matches' + (draft.id ? '/' + draft.id : ''), draft); draft = null; dirty = false; await load(); pollWatch(); location.hash = '#meccs/' + r.id; toast('Meccs elmentve.'); }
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
  if (page === 'uj') { if (!draft || draft.id) { draft = blank(); dirty = false; } main.innerHTML = form(); }
  else if (page === 'szerkeszt') {
    const m = D.matches.find(x => x.id === +id);
    if (!m) main.innerHTML = match(id); else { if (draft?.id !== m.id) { draft = structuredClone(m); dirty = false; } main.innerHTML = form(); }
  } else {
    if (draft?.id) { draft = null; dirty = false; } // félbehagyott szerkesztés eldobása; az új meccs vázlata megmarad
    main.innerHTML = ({ jatekosok: players, meccsek: matches, meccs: () => match(id), beallitasok: settings }[page] || overview)();
  }
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
load().then(render).catch(e => { main.innerHTML = `<section class="card"><h1>Nem sikerült betölteni</h1><p>${esc(e.message)}</p></section>`; });
