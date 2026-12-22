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
  const fill = (id, v) => $(id).innerHTML = [...v].sort((a, b) => a.localeCompare(b, 'hu')).map(x => `<option value="${esc(x)}">`).join('');
  fill('#dl-names', names); fill('#dl-teams', teams); fill('#dl-tstats', D.teamStats); fill('#dl-pstats', D.playerStats);
}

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
    m[s].players.forEach(p => { const r = get(p.name); r.rating = p.rating; r.pos = p.pos; });
    for (const e of m.events) {
      if (e.type === 'goal') {
        if (e.side !== s) continue;
        if (e.player && !e.own_goal) get(e.player).goals++;
        if (e.assist) get(e.assist).assists++;
      } else if (e.side === s && e.player) get(e.player)[e.type]++;
    }
    // Az értékelési lista gól- és gólpasszszáma teljesebb, mint az események: ahol megvan, az számít.
    m[s].players.forEach(p => { const r = get(p.name); r.goals = p.goals ?? r.goals; r.assists = p.assists ?? r.assists; });
    const u = userOf(m, s);
    for (const [k, r] of inMatch) {
      const id = u + '|' + k + '|' + key(m[s].team);
      if (!map.has(id)) map.set(id, { id, name: r.name, team: m[s].team, user: u, games: [], goals: 0, assists: 0, yellow: 0, red: 0 });
      const p = map.get(id); p.games.push(r);
      for (const f of ['goals', 'assists', 'yellow', 'red']) p[f] += r[f];
    }
  }
  for (const p of map.values()) {
    const rs = p.games.map(g => g.rating).filter(r => r != null);
    p.n = p.games.length; p.rated = rs.length; p.avg = avg(rs); p.best = rs.length ? Math.max(...rs) : null;
  }
  return [...map.values()];
}

function facts(ms) {
  const out = [], N = D.names, add = (t, d) => out.push([t, d]);
  const title = m => `${m.home.team} ${scoreText(m)} ${m.away.team}, ${date(m.played_at)}`;
  const top = (a, f) => a.reduce((b, x) => f(x) > (b ? f(b) : -Infinity) ? x : b, null);
  const ps = playerRows(ms);
  const sc = top(ps, p => p.goals); if (sc?.goals) add(`${sc.name} a gólkirály: ${sc.goals} gól`, `${N[sc.user]}, ${sc.team}, ${sc.n} meccs`);
  const need = Math.min(3, ms.length);
  const br = top(ps.filter(p => p.rated >= need), p => p.avg); if (br) add(`${br.name} a legjobb átlagértékelésű: ${fmt(br.avg, 2)}`, `${N[br.user]}, legalább ${need} értékelt meccsből`);
  const bg = top(ps.flatMap(p => p.games), g => g.rating ?? -1); if (bg?.rating != null) add(`A legjobb egyéni meccs: ${bg.name}, ${fmt(bg.rating)}`, title(bg.m));
  const hat = ps.map(p => [p, p.games.filter(g => g.goals >= 3).length]).filter(x => x[1]); const ht = top(hat, x => x[1]); if (ht) add(`Mesterhármasok: ${hat.reduce((n, x) => n + x[1], 0)}, a legtöbb ${ht[0].name} neve mellett (${ht[1]})`, `${N[ht[0].user]}, ${ht[0].team}`);
  const xm = ms.filter(m => SIDES.every(s => stat(m, s, 'Várható gól (xG)') != null));
  if (xm.length) { const d = [0, 1].map(u => xm.reduce((n, m) => n + m[sideOf(m, u)].goals - stat(m, sideOf(m, u), 'Várható gól (xG)'), 0)), b = d[0] >= d[1] ? 0 : 1, sg = x => (x > 0 ? '+' : '') + fmt(x); add(`${N[b]} használja ki jobban a helyzeteit: ${sg(d[b])} gól a várhatóhoz képest`, `${N[1 - b]}: ${sg(d[1 - b])} (${xm.length} meccs xG-adata alapján)`); }
  const cd = top(ps, p => p.yellow + 3 * p.red); if (cd && cd.yellow + cd.red) add(`${cd.name} a legdurvább: ${cd.yellow} sárga, ${cd.red} piros`, `${N[cd.user]}, ${cd.team}`);
  const bw = top(ms, m => Math.abs(m.home.goals - m.away.goals)); if (bw && bw.home.goals !== bw.away.goals) add(`Legnagyobb győzelem: ${N[winner(bw)]}`, title(bw));
  let run = 0, last = null, best = 0, who = null;
  for (const m of ms) { const w = winner(m); run = w != null && w === last ? run + 1 : 1; last = w; if (w != null && run > best) { best = run; who = w; } }
  if (best > 1) add(`Leghosszabb győzelmi sorozat: ${best} meccs`, N[who]);
  // Csak ott számolható, ahol minden gólnak megvan a perce.
  const full = ms.filter(m => { const g = m.events.filter(e => e.type === 'goal'); return g.length === m.home.goals + m.away.goals && g.length && g.every(e => minute(e) != null); });
  const back = [0, 0];
  for (const m of full) { const w = winner(m); if (w == null) continue; const ws = sideOf(m, w); let d = 0, behind = false; for (const e of sorted(m.events)) if (e.type === 'goal') { d += e.side === ws ? 1 : -1; if (d < 0) behind = true; } if (behind) back[w]++; }
  if (back[0] + back[1]) add(`Fordítások: ${N[0]} ${back[0]}, ${N[1]} ${back[1]}`, `Hátrányból megnyert meccsek (${full.length} meccsnél ismert minden gól perce)`);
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
  const stRows = [...st].sort((a, b) => order(a[0]) - order(b[0])).map(([l, v]) => `<tr><td>${esc(l)}</td><td class="n">${fmt(avg(v[0]))}</td><td class="n">${fmt(avg(v[1]))}</td><td class="n muted">${Math.max(v[0].length, v[1].length)}</td></tr>`).join('');
  const tm = new Map;
  for (const m of ms) for (const s of SIDES) { const u = userOf(m, s), k = u + key(m[s].team), x = winner(m); if (!tm.has(k)) tm.set(k, { t: m[s].team, u, n: 0, w: 0, d: 0, l: 0, f: 0, a: 0 }); const r = tm.get(k); r.n++; x == null ? r.d++ : x === u ? r.w++ : r.l++; r.f += m[s].goals; r.a += m[other(s)].goals; }
  const tmRows = [...tm.values()].sort((a, b) => b.n - a.n || b.w - a.w).map(r => `<tr><td>${esc(r.t)}</td><td><i class="dot" style="background:var(--u${r.u})"></i>${N[r.u]}</td><td class="n">${r.n}</td><td class="n">${r.w}</td><td class="n">${r.d}</td><td class="n">${r.l}</td><td class="n">${r.f}–${r.a}</td><td class="n">${fmt(100 * r.w / r.n, 0)}%</td></tr>`).join('');
  const seg = [[w[0], 'var(--u0)'], [dr, 'var(--draw)'], [w[1], 'var(--u1)']].filter(x => x[0]).map(([v, c]) => `<i style="flex:${v};background:${c}"></i>`).join('');
  return `${head}
  <section class="card"><div class="h2h"><div><i class="dot" style="background:var(--u0)"></i>${N[0]}<div class="big">${w[0]}</div><span class="muted small">győzelem</span></div>
  <div class="muted" style="text-align:center">${dr} döntetlen<br><span class="small">${ms.length} meccs</span></div><div><i class="dot" style="background:var(--u1)"></i>${N[1]}<div class="big">${w[1]}</div><span class="muted small">győzelem</span></div></div>
  <div class="seg" aria-hidden="true">${seg}</div>
  <div class="tiles"><div class="tile"><span class="muted small">Összes gól</span><b>${sum(gf(0))}–${sum(gf(1))}</b></div><div class="tile"><span class="muted small">Gól meccsenként</span><b>${fmt((sum(gf(0)) + sum(gf(1))) / ms.length, 2)}</b></div>
  <div class="tile"><span class="muted small">Sárga lapok</span><b>${cards(0, 'yellow')}–${cards(1, 'yellow')}</b></div><div class="tile"><span class="muted small">Piros lapok</span><b>${cards(0, 'red')}–${cards(1, 'red')}</b></div></div></section>
  <div class="grid2"><section class="card"><h2>Gólkülönbség meccsenként</h2>${legend()}${diffChart(ms)}</section>
  <section class="card"><h2>Mikor esnek a gólok (perc)</h2>${legend()}${minuteChart(ms)}</section></div>
  <div class="grid2"><section class="card"><h2>Érdekességek</h2><ul class="facts">${facts(ms).map(([a, b]) => `<li>${esc(a)}<span>${esc(b)}</span></li>`).join('') || '<li class="muted">Rögzíts gólokat és értékeléseket, és itt megjelennek.</li>'}</ul></section>
  <section class="card"><h2>Átlagok összehasonlítása</h2><div class="scroll"><table><tr><th></th><th class="n">${N[0]}</th><th class="n">${N[1]}</th><th class="n">Meccs</th></tr>${comp.map(r => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td><td class="n">${r[2]}</td><td class="n muted">${ms.length}</td></tr>`).join('')}${stRows}</table></div></section></div>
  <section class="card"><h2>Csapatok mérlege</h2><div class="scroll"><table><tr><th>Csapat</th><th>Ki játszott vele</th><th class="n">Meccs</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">Győzelmi arány</th></tr>${tmRows}</table></div></section>`;
}

const PCOLS = [['name', 'Játékos'], ['team', 'Csapat'], ['user', 'Kinél'], ['n', 'Meccs'], ['goals', 'Gól'], ['assists', 'Gólpassz'], ['yellow', 'Sárga'], ['red', 'Piros'], ['avg', 'Átlag ért.'], ['best', 'Legjobb']];
function playerTable() {
  const k = pf.sort;
  const rows = playerRows(filtered()).filter(p => key(p.name + ' ' + p.team).includes(key(pf.q)) && (pf.user === '' || p.user === +pf.user) && p.n >= +pf.min)
    .sort((a, b) => { const x = a[k], y = b[k]; if (x == null || y == null) return (x == null) - (y == null); return pf.dir * (typeof x === 'string' ? x.localeCompare(y, 'hu') : x - y) || b.goals - a.goals || a.name.localeCompare(b.name, 'hu'); });
  return `<table><thead><tr>${PCOLS.map(([c, l], i) => `<th class="${i > 2 ? 'n' : ''}" ${c === k ? `aria-sort="${pf.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-sort="${c}" class="${c === k ? 'on' : ''}">${l}${c === k ? (pf.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>${rows.map(p => `<tr class="click" tabindex="0" data-player="${esc(p.id)}"><td>${esc(p.name)}</td><td>${esc(p.team)}</td><td><i class="dot" style="background:var(--u${p.user})"></i>${esc(D.names[p.user])}</td><td class="n">${p.n}</td><td class="n">${p.goals}</td><td class="n">${p.assists}</td><td class="n">${p.yellow}</td><td class="n">${p.red}</td><td class="n">${fmt(p.avg, 2)}</td><td class="n">${fmt(p.best)}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">Nincs találat.</td></tr>'}</tbody></table>`;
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
  row.innerHTML = `<td colspan="10"><table>${[...p.games].reverse().map(g => `<tr><td><a href="#meccs/${g.m.id}">${esc(date(g.m.played_at))}</a></td><td>${esc(g.m.home.team)} ${scoreText(g.m)} ${esc(g.m.away.team)}</td><td class="n">${g.goals} gól, ${g.assists} gólpassz</td><td class="n">${g.yellow ? '<i class="yc"></i> ' + g.yellow : ''} ${g.red ? '<i class="rc"></i> ' + g.red : ''}</td><td class="n">Értékelés: ${fmt(g.rating)}</td></tr>`).join('')}</table></td>`;
  tr.after(row);
}

function matches() {
  if (!D.matches.length) return empty();
  return `<div class="row between"><h1>Meccsek</h1>${filterRow()}</div><section class="card scroll"><table><tr><th>Időpont</th><th class="n">Hazai</th><th></th><th>Vendég</th><th>Győztes</th><th class="n">Lapok</th></tr>${[...filtered()].reverse().map(m => {
    const w = winner(m), c = t => cardCount(m, 'home', t) + cardCount(m, 'away', t);
    const who = s => `<i class="dot" style="background:var(--u${userOf(m, s)});margin:0 6px" title="${esc(D.names[userOf(m, s)])}"></i>`;
    return `<tr class="click" data-go="#meccs/${m.id}"><td><a href="#meccs/${m.id}">${esc(date(m.played_at))}</a></td><td class="n">${esc(m.home.team)}${who('home')}</td><td class="score">${scoreText(m)}</td><td>${who('away')}${esc(m.away.team)}</td><td>${w == null ? 'Döntetlen' : esc(D.names[w])}</td><td class="n"><i class="yc"></i> ${c('yellow')} <i class="rc"></i> ${c('red')}</td></tr>`;
  }).join('')}</table></section>`;
}
function match(id) {
  const m = D.matches.find(x => x.id === +id);
  if (!m) return '<section class="card"><h1>Nincs ilyen meccs</h1><a href="#meccsek">Vissza a meccsekhez</a></section>';
  const ev = sorted(m.events).map(e => {
    const t = e.type === 'goal' ? `⚽ ${esc(e.player || 'Ismeretlen')}${e.own_goal ? ' (öngól)' : ''}${e.penalty ? ' (11-es)' : ''}${e.assist ? ` <span class="muted small">gólpassz: ${esc(e.assist)}</span>` : ''}` : `<i class="${e.type === 'red' ? 'rc' : 'yc'}" title="${e.type === 'red' ? 'Piros lap' : 'Sárga lap'}"></i> ${esc(e.player || 'Ismeretlen')}`;
    return `<div class="ev"><div>${e.side === 'home' ? t : ''}</div><div class="m">${e.minute ? esc(e.minute) + '’' : '–'}</div><div>${e.side === 'away' ? t : ''}</div></div>`;
  }).join('');
  const pl = s => { const ps = [...m[s].players].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1)); return `<section class="card"><h2>${esc(m[s].team)}</h2>${ps.length ? `<div class="scroll"><table>${ps.map(p => `<tr><td class="muted">${esc(p.pos)}</td><td style="white-space:normal">${esc(p.name)}${p.stats.length ? `<div class="muted small">${p.stats.map(x => `${esc(x.label)}: ${fmt(x.value)}`).join(' · ')}</div>` : ''}</td><td class="n">${[p.goals && p.goals + ' gól', p.assists && p.assists + ' gólpassz'].filter(Boolean).join(', ')}</td><td class="n score">${p.rating == null ? '–' : p.rating.toLocaleString('hu-HU', { minimumFractionDigits: 1 })}</td></tr>`).join('')}</table></div>` : '<p class="muted">Nincs játékosadat.</p>'}</section>`; };
  return `<div class="row between"><span class="muted">${esc(date(m.played_at))}</span><div class="row"><a class="btn" href="#szerkeszt/${m.id}">Szerkesztés</a><button class="danger" data-del="${m.id}">Törlés</button></div></div>
  <section class="card"><div class="scoreline">${SIDES.map(s => `<div>${esc(m[s].team)}<div class="small muted"><i class="dot" style="background:var(--u${userOf(m, s)})"></i>${esc(D.names[userOf(m, s)])}</div></div>`).join(`<div class="big">${m.home.goals}–${m.away.goals}</div>`)}</div>${m.home.pens != null ? `<p class="muted" style="text-align:center">Tizenegyesekkel: ${m.home.pens}–${m.away.pens}</p>` : ''}</section>
  <div class="grid2"><section class="card"><h2>Események</h2>${ev || '<p class="muted">Nincs rögzített esemény.</p>'}</section>
  <section class="card"><h2>Statisztika</h2>${m.stats.length ? `<table>${m.stats.map(s => `<tr><td class="n score">${fmt(s.home, 2)}</td><td style="text-align:center;white-space:normal">${esc(s.label)}</td><td class="score">${fmt(s.away, 2)}</td></tr>`).join('')}</table>` : '<p class="muted">Nincs rögzített statisztika.</p>'}</section></div>
  <div class="grid2">${pl('home')}${pl('away')}</div>${m.notes ? `<section class="card"><h2>Megjegyzés</h2><div style="white-space:pre-wrap">${esc(m.notes)}</div></section>` : ''}
  ${m.images.length ? `<section class="card"><h2>Képernyőképek</h2>${thumbs(m.images)}</section>` : ''}`;
}
const thumbs = im => `<div class="thumbs">${im.map(i => `<a href="/images/${i}" target="_blank"><img src="/images/${i}" alt="Képernyőkép a meccsről"></a>`).join('')}</div>`;
const settings = () => `<h1>Beállítások</h1><section class="card"><h2>Nevek</h2><form id="names" class="row" style="align-items:end">${[0, 1].map(u => `<label class="f">${u ? 'Barátod' : 'Te'}<input name="n${u}" maxlength="30" required value="${esc(D.names[u])}"></label>`).join('')}<button class="primary">Mentés</button></form></section>
  ${D.lan ? `<section class="card"><h2>Megnyitás iPadről vagy telefonról</h2><p class="muted">Ugyanazon a Wi-Fin írd be ezt a címet a böngészőbe. Elég egyszer, az eszköz megjegyzi. Akinek odaadod, szerkeszteni is tud.</p><p style="font-size:1.2em;overflow-wrap:anywhere;user-select:all"><strong>${esc(D.lan)}</strong></p></section>` : ''}
  <section class="card"><h2>Biztonsági mentés</h2><p class="muted">Az összes meccs adata egy JSON-fájlban, képek nélkül.</p><a class="btn" href="/api/export">Letöltés</a></section>
  <section class="card"><h2>Leállítás</h2><p class="muted">Leállítja a szervert, és fél-egy percen belül a figyelő is kilép.</p><button id="quit">FC Napló leállítása</button></section>`;

/* ---------- figyelő ---------- */
let W = { state: 'off', groups: [] };
const WSTATE = { off: 'A figyelő nem fut. Az asztali FC Naplo ikonnal indul.', idle: 'A figyelő fut, az FC 27-re vár.', watching: 'A figyelő fut, látja a játékot.',
  black: 'A figyelő csak fekete képet kap. A játék beállításaiban válts keret nélküli ablakra (Borderless).', error: 'A figyelő hibát jelzett, nem tud képet menteni. Indítsd újra az asztali ikonnal.' };
const inbox = () => `<h2>Elkapott meccsek</h2><p class="muted" style="margin:0">${WSTATE[W.state]}</p>${W.groups.length ? '' : '<ol class="muted steps"><li>A lefújás után várd meg a Match Results képernyőt.</li><li>Nyisd meg a <b>Match Facts</b> menüt, és lapozz a Summary, Shooting és Events fülre.</li><li>Nyisd meg a <b>Performance</b> menüt, és válts a két csapat között. A cserékhez görgess le.</li></ol><p class="muted small" style="margin:0">Mindegyiken maradj 2-3 másodpercig. Az elkapott képek itt jelennek meg.</p>'}${W.groups.map((g, i) => `<h3>${esc(date(g.at * 1000))}, ${g.images.length} kép</h3>
  <div class="thumbs">${g.images.map(n => `<div class="cap"><a href="/images/${n}" target="_blank"><img src="/images/${n}" alt="Elkapott képernyő"></a><button type="button" class="x" data-capdel="${n}" aria-label="Kép törlése">✕</button></div>`).join('')}</div>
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
  const ev = d.events.map((e, i) => { const p = `events.${i}.`, g = e.type === 'goal'; return `<div class="evf"><select data-p="${p}type" data-re aria-label="Típus">${opts([['goal', 'Gól'], ['yellow', 'Sárga lap'], ['red', 'Piros lap']], e.type)}</select><select data-p="${p}side" data-re aria-label="Csapat">${opts(SIDES.map(s => [s, sn(s)]), e.side)}</select>${inp(p + 'minute', e.minute, 'placeholder="Perc" aria-label="Perc"')}${inp(p + 'player', e.player, 'placeholder="Játékos" aria-label="Játékos" list="dl-names"')}${g ? inp(p + 'assist', e.assist, 'placeholder="Gólpassz" aria-label="Gólpassz" list="dl-names"') + chk(p + 'penalty', e.penalty, '11-es') + chk(p + 'own_goal', e.own_goal, 'Öngól') : '<span></span><span></span><span></span>'}${del('events.' + i)}</div>`; }).join('');
  const pl = s => `<section class="card"><h2>${esc(sn(s))} játékosai</h2>${d[s].players.map((p, i) => { const b = `${s}.players.${i}`; return `<div class="plf">${inp(b + '.name', p.name, 'placeholder="Név" aria-label="Név" list="dl-names"')}${inp(b + '.pos', p.pos, 'placeholder="Poszt" aria-label="Poszt"')}${inp(b + '.rating', p.rating, 'placeholder="Ért." aria-label="Értékelés" inputmode="decimal"')}${inp(b + '.goals', p.goals, 'placeholder="G" aria-label="Gól" title="Gól" inputmode="numeric"')}${inp(b + '.assists', p.assists, 'placeholder="GP" aria-label="Gólpassz" title="Gólpassz" inputmode="numeric"')}<button type="button" class="x" data-add="${b}.stats" title="Statisztika hozzáadása">+ stat</button>${del(b)}</div>${p.stats.map((x, j) => `<div class="pst">${inp(`${b}.stats.${j}.label`, x.label, 'placeholder="Statisztika" aria-label="Statisztika" list="dl-pstats"')}${inp(`${b}.stats.${j}.value`, x.value, 'aria-label="Érték" inputmode="decimal"')}${del(`${b}.stats.${j}`)}</div>`).join('')}`; }).join('')}<div class="row"><button type="button" data-add="${s}.players">Játékos hozzáadása</button><button type="button" data-lineup="${s}">Legutóbbi keret betöltése</button></div></section>`;
  return `<h1>${d.id ? 'Meccs szerkesztése' : 'Új meccs'}</h1>
  ${d.id || busy || d.images.length ? '' : `<section class="card" id="inbox">${inbox()}</section>`}
  ${d.id || (d.images.length && !busy) ? '' : `<section class="card"><div class="drop" id="drop">${busy ? '<strong>Képek kiolvasása…</strong><p class="muted">Ez akár egy-két percig is eltarthat. Maradj ezen az oldalon.</p>' : `<strong>Húzd ide egy meccs képernyőképeit, vagy illeszd be: Ctrl+V</strong><p class="muted">Eredmény, események, statisztikák, játékosértékelések, legfeljebb 45 kép. A képeket a Claude olvassa ki, ehhez elküldi őket az Anthropicnak.</p><input type="file" id="files" accept="image/*" multiple hidden><button type="button" id="pick">Képek kiválasztása</button>`}</div></section>`}
  ${busy ? '' : `<form id="mf" style="display:grid;gap:20px;grid-template-columns:minmax(0,1fr)" autocomplete="off">
  ${d.images.length ? `<section class="card"><h2>Képernyőképek</h2>${thumbs(d.images)}</section>` : ''}<div id="checks">${checks()}</div>
  <section class="card"><div class="grid2">${SIDES.map(s => `<div class="teamf"><label class="f">${s === 'home' ? 'Hazai' : 'Vendég'} csapat${inp(s + '.team', d[s].team, 'required list="dl-teams"')}</label><label class="f">Gól${inp(s + '.goals', d[s].goals, 'required type="number" min="0" max="99"')}</label><label class="f">Tiz.párbaj${inp(s + '.pens', d[s].pens, 'type="number" min="0" max="50"')}</label></div>`).join('')}
  <label class="f">Ki volt a hazai?${d.home.gamer || d.away.gamer ? ` A képen: ${esc(d.home.gamer || '?')} – ${esc(d.away.gamer || '?')}` : ''}<select data-p="home_user" data-re>${opts([[0, D.names[0]], [1, D.names[1]]], d.home_user)}</select></label><label class="f">Időpont${inp('played_at', d.played_at, 'type="datetime-local" required')}</label></div></section>
  <section class="card"><h2>Gólok és lapok</h2>${ev}<div class="row"><button type="button" data-ev="goal">Gól hozzáadása</button><button type="button" data-ev="yellow">Sárga lap</button><button type="button" data-ev="red">Piros lap</button></div></section>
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
  if (files.length > 45) return toast('Egyszerre legfeljebb 45 képet tölthetsz fel.');
  run(async () => {
    let images;
    try { images = await Promise.all(files.map(toJpeg)); } catch { throw Error('Az egyik kép nem olvasható. PNG vagy JPG kell.'); }
    return { images };
  }, localNow(Math.min(...files.map(f => f.lastModified || Date.now()))));
}
async function run(makeBody, playedAt) {
  if (dirty && !confirm('A képekből kiolvasott adatok felülírják, amit eddig beírtál. Folytatod?')) return;
  const target = draft; busy = true; redraw();
  try {
    const { job, images: names } = await api('POST', '/api/extract', await makeBody());
    target.images = names; target.played_at = playedAt;
    let r; do { await new Promise(f => setTimeout(f, 1500)); r = await api('GET', '/api/jobs/' + job); } while (r.status === 'running');
    if (r.status === 'error') throw Error(r.error);
    Object.assign(target, r.match); dirty = true;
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
  else if (d.ev) { draft.events.push({ type: d.ev, side: 'home', minute: '', player: '', assist: '', own_goal: false, penalty: false }); dirty = true; redraw(); $(`[data-p="events.${draft.events.length - 1}.side"]`).focus(); }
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
