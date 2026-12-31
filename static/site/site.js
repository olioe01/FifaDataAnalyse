'use strict';
/* A nyilvános, csak olvasható oldal. A számítás, a cikkek és a képek az app.js-ből jönnek, itt csak a saját lapjai vannak. */
const COLORS = ['#b3131b', '#1f5fa8', '#2b7a3d', '#c46a00', '#7a3f9d', '#0b7f86', '#8a5a2b', '#5a6470'];
const played = id => D.all.filter(m => m.home_user === id || m.away_user === id);
function standings() {
  const { log } = eloAll(), last = new Set(evenings(D.all).at(-1)?.map(m => m.id)), first = log.findIndex(x => last.has(x.m.id)), base = first > 0 ? log[first - 1].e : null;
  return D.players.map((p, i) => {
    const ms = played(p.id), all = [1000, ...log.map(x => x.e.get(p.id))], pts = all.at(-1), res = ms.map(m => winner(m) == null ? 'd' : winner(m) === p.id ? 'w' : 'l');
    return { p, i, n: ms.length, pts, peak: Math.max(...all), delta: pts - (base?.get(p.id) ?? 1000), w: res.filter(r => r === 'w').length, d: res.filter(r => r === 'd').length, l: res.filter(r => r === 'l').length, form: res.slice(-5),
      f: ms.reduce((n, m) => n + m[sideOf(m, p.id)].goals, 0), a: ms.reduce((n, m) => n + m[other(sideOf(m, p.id))].goals, 0) };
  }).filter(r => r.n).sort((a, b) => b.pts - a.pts);
}
const FORM = { w: 'Gy', d: 'D', l: 'V' }, move = v => Math.round(v) ? `<span class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '▲' : '▼'} ${fmt(Math.abs(v), 0)}</span>` : '<span class="muted">–</span>';
function eloSite() {
  const rows = standings(), ids = rows.map(r => r.p.id), beat = (a, b) => D.all.filter(m => [m.home_user, m.away_user].includes(a) && [m.home_user, m.away_user].includes(b) && winner(m) === a).length, met = (a, b) => D.all.some(m => [m.home_user, m.away_user].includes(a) && [m.home_user, m.away_user].includes(b));
  return `<h1>Élő-ranglista</h1><section class="card"><div class="scroll"><table class="stand"><tr><th class="n">#</th><th>Játékos</th><th class="n">Pont</th><th class="n">Utolsó este</th><th>Forma</th><th class="n">M</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">Csúcs</th></tr>${rows.map((r, k) => `<tr><td class="n muted">${k + 1}</td><td><b>${person(r.p.id)}</b></td><td class="n pts">${fmt(r.pts, 0)}</td><td class="n">${move(r.delta)}</td><td><span class="fm">${r.form.map(x => `<i class="${x}">${FORM[x]}</i>`).join('')}</span></td><td class="n">${r.n}</td><td class="n">${r.w}</td><td class="n">${r.d}</td><td class="n">${r.l}</td><td class="n">${r.f}–${r.a}</td><td class="n">${fmt(r.peak, 0)}</td></tr>`).join('')}</table></div></section>
  <section class="card"><h2>Így alakult</h2><div class="scroll chart">${eloChart()}</div>${eloNote}</section>
  <section class="card"><h2>Legutóbbi pontcserék</h2><p class="muted small">Koppints a pontra, és kiírja, miért annyi.</p><div class="swaps">${D.all.slice(-12).reverse().map(m => `<div><a href="#ujsag/${m.id}"><small>${esc(nameOf(m.home_user))} – ${esc(nameOf(m.away_user))}</small><b>${scoreLine(m)}</b></a>${eloCell(m.id)}</div>`).join('')}</div></section>
  <section class="card"><h2>Ki kit vert meg?</h2><div class="scroll"><table class="cross"><tr><th></th>${ids.map(id => `<th class="n">${esc(nameOf(id))} ellen</th>`).join('')}</tr>${ids.map(a => `<tr><td>${person(a)}</td>${ids.map(b => `<td class="n">${a === b || !met(a, b) ? '<span class="muted">–</span>' : `<a href="#archivum/${a}-${b}">${beat(a, b)}</a>`}</td>`).join('')}</tr>`).join('')}</table></div><p class="muted small">A sorban álló játékos győzelmei az oszlopban álló ellen.</p></section>
  ${D.tips?.length ? `<section class="card"><h2>Tippverseny</h2><table><tr><th class="n">#</th><th>Tippelő</th><th class="n">Pont</th><th class="n">Talált</th></tr>${D.tips.map((t, k) => `<tr><td class="n muted">${k + 1}</td><td>${esc(t.name)}</td><td class="n pts">${fmt(t.points, 2)}</td><td class="n">${t.hits} / ${t.tips}</td></tr>`).join('')}</table></section>` : ''}`;
}
const person = id => `<a class="person" href="#jatekos/${id}">${who(id)}</a>`;
/* egy meccs sora; u: akinek a szemével nézzük (G, D, V és az ő pontcseréje), különben semleges */
function matchRow(m, u = null) {
  const a = newsroom().get(m.id), w = winner(m), step = u == null ? 0 : (m.home_user === u ? 1 : -1) * eloOf(m.id).step, res = w == null ? 'd' : w === u ? 'w' : 'l';
  return `<li><a href="#ujsag/${m.id}">${u == null ? '' : `<span class="fm"><i class="${res}">${FORM[res]}</i></span>`}<span class="mr"><b>${scoreLine(m)}</b><small>${esc(nameOf(m.home_user))} – ${esc(nameOf(m.away_user))} · ${esc(a.head)}</small></span>${u == null ? '' : `<span class="n">${move(step)}</span>`}</a></li>`;
}
const byEvening = (ms, u) => { const ev = evenings(D.all); return ev.map((e, i) => ({ i, e, l: ms.filter(m => e.includes(m)) })).filter(x => x.l.length).reverse().map(({ i, e, l }) => `<section class="issuebox"><h3><a href="#ujsag/e${i}">${i + 1}. szám</a> <small>${esc(day(e[0]))}, ${l.length} meccs</small></h3><ul>${[...l].reverse().map(m => matchRow(m, u)).join('')}</ul></section>`).join(''); };
const find = { q: '', res: '' };
const isIn = (m, id) => m.home_user === id || m.away_user === id;
function archiveList(a, b) {
  const q = key(find.q), ms = D.all.filter(m => (a == null || isIn(m, a)) && (b == null || isIn(m, b)) && (!q || SIDES.some(s => key(m[s].team).includes(q) || m[s].players.some(p => p.goals && key(p.name).includes(q)))) && (!find.res || a == null || find.res === (winner(m) == null ? 'd' : winner(m) === a ? 'w' : 'l')));
  if (!ms.length) return '<p>Nincs ilyen meccs. Vegyél ki egy szűrőt.</p>';
  const n = x => ms.filter(m => winner(m) === x).length, d = ms.filter(m => winner(m) == null).length, g = f => ms.reduce((k, m) => k + m[f(sideOf(m, a))].goals, 0);
  return `<p class="sum">${a == null ? `<b>${ms.length}</b> meccs, <b>${ms.reduce((k, m) => k + m.home.goals + m.away.goals, 0)}</b> gól` : `<b>${esc(nameOf(a))}</b>: ${ms.length} meccs, ${n(a)} győzelem, ${d} döntetlen, ${ms.length - n(a) - d} vereség, gólok ${g(x => x)}–${g(other)}`}</p>${byEvening(ms, a)}`;
}
function archiveSite(id) { // #archivum/1-5: az 1-es meccsei az 5-ös ellen; így a szűrt lista is elküldhető
  const [a, b] = (id || '').split('-').map(x => /^\d+$/.test(x) && D.players.some(p => p.id === +x) ? +x : null), list = D.players.filter(p => played(p.id).length).map(p => [p.id, p.name]);
  setTimeout(() => { const l = $('#found'); if (l) l.innerHTML = archiveList(a ?? null, b ?? null); });
  return `<h1>Archívum</h1><div class="row finder"><label>Játékos<select data-find="a">${opts([['', 'Mindenki'], ...list], a ?? '')}</select></label>${a == null ? '' : `<label>Ellenfél<select data-find="b">${opts([['', 'Bárki'], ...list.filter(p => p[0] !== a)], b ?? '')}</select></label><label>Eredmény<select data-find="res">${opts([['', 'Mind'], ['w', 'Győzelem'], ['d', 'Döntetlen'], ['l', 'Vereség']], find.res)}</select></label>`}<label>Csapat vagy gólszerző<input type="search" data-find="q" value="${esc(find.q)}" placeholder="pl. Liverpool"></label></div><div id="found"></div>`;
}
const pairOf = () => (location.hash.split('/')[1] || '').split('-');
document.addEventListener('input', e => {
  const k = e.target.dataset?.find; if (!k) return; const [a, b] = pairOf();
  if (k === 'q' || k === 'res') { find[k] = e.target.value; $('#found').innerHTML = archiveList(a ? +a : null, b ? +b : null); }
  else { if (k === 'a') find.res = ''; location.hash = '#archivum' + (k === 'a' ? e.target.value && '/' + e.target.value + (b && b !== e.target.value ? '-' + b : '') : '/' + a + (e.target.value && '-' + e.target.value)); }
});
/* egy ember lapja */
function personSite(id) {
  const u = +id, r = standings().find(x => x.p.id === u); if (!r) return '<h1>Nincs ilyen játékos</h1><p><a href="#elo">Vissza a ranglistához</a></p>';
  const ms = played(u), rank = standings().findIndex(x => x.p.id === u) + 1, foes = D.players.map(p => ({ p, l: ms.filter(m => p.id !== u && isIn(m, p.id)) })).filter(x => x.l.length).sort((a, b) => b.l.length - a.l.length);
  const teams = new Map, men = new Map; for (const m of ms) { const s = sideOf(m, u), t = m[s], k = key(t.team), x = teams.get(k) || { name: t.team, n: 0, w: 0, f: 0, a: 0 }; x.n++; x.w += winner(m) === u; x.f += t.goals; x.a += m[other(s)].goals; teams.set(k, x); for (const p of t.players) if (p.goals) { const q = fkey(p.name, t.team), y = men.get(q) || { name: p.name, team: t.team, g: 0 }; y.g += p.goals; men.set(q, y); } }
  const diff = m => m[sideOf(m, u)].goals - m[other(sideOf(m, u))].goals, best = [...ms].sort((a, b) => diff(b) - diff(a))[0], worst = [...ms].sort((a, b) => diff(a) - diff(b))[0]; let run = 0, top = 0; for (const m of ms) { run = winner(m) === u ? run + 1 : 0; top = Math.max(top, run); }
  const won = trophies(u).filter(t => t.when).sort((a, b) => time(b.when) - time(a.when)), good = won.filter(t => t.cat !== 'Szégyenfal'), bad = won.filter(t => t.cat === 'Szégyenfal'), cups = l => `<ul class="medals">${l.map(t => `<li><a href="#ujsag/${t.when.id}" title="${esc(t.desc)}">${pixel(t.name, true)}<span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span></a></li>`).join('')}</ul>`;
  const fact = (t, v, m) => `<div><small>${t}</small><b>${v}</b>${m ? `<a href="#ujsag/${m.id}">${scoreLine(m)}</a>` : ''}</div>`, pc = (w, n) => fmt(100 * w / n, 0) + '%';
  return `<div><small class="muted">${rank}. a ranglistán</small><h1>${who(u)}</h1></div><section class="card facts4">${fact('Élő-pont', `${fmt(r.pts, 0)} ${move(r.delta)}`)}${fact('Mérleg (Gy–D–V)', `${r.w}–${r.d}–${r.l}`)}${fact('Gólok', `${r.f}–${r.a}`)}${fact('Leghosszabb győzelmi sorozat', top)}${r.w ? fact('Legnagyobb siker', signed(diff(best)), best) : ''}${r.l ? fact('Legnagyobb zakó', signed(diff(worst)), worst) : ''}</section>
  <div class="two"><section class="card"><h2>Ki ellen hogy áll?</h2><div class="scroll"><table><tr><th>Ellenfél</th><th class="n">M</th><th class="n">Gy</th><th class="n">V</th><th class="n">Gólok</th><th></th></tr>${foes.map(({ p, l }) => `<tr><td>${person(p.id)}</td><td class="n">${l.length}</td><td class="n">${l.filter(m => winner(m) === u).length}</td><td class="n">${l.filter(m => winner(m) === p.id).length}</td><td class="n">${l.reduce((n, m) => n + m[sideOf(m, u)].goals, 0)}–${l.reduce((n, m) => n + m[sideOf(m, p.id)].goals, 0)}</td><td class="n"><a href="#archivum/${u}-${p.id}">Meccsek</a></td></tr>`).join('')}</table></div></section>
  <section class="card"><h2>Kedvenc csapatai</h2><div class="scroll"><table><tr><th>Csapat</th><th class="n">M</th><th class="n">Győzelem</th><th class="n">Gólok</th></tr>${[...teams.values()].sort((a, b) => b.n - a.n || b.w - a.w).slice(0, 6).map(t => `<tr><td>${crest(t.name, 'xs')} ${esc(t.name)}</td><td class="n">${t.n}</td><td class="n">${pc(t.w, t.n)}</td><td class="n">${t.f}–${t.a}</td></tr>`).join('')}</table></div></section></div>
  ${men.size ? `<section class="card"><h2>Házi góllövőlista</h2><div class="scorers5">${[...men.values()].sort((a, b) => b.g - a.g).slice(0, 5).map(p => `<div>${face(p.name, p.team)}<span><b>${esc(surname(p.name))}</b><small>${esc(p.team)}</small></span><strong>${p.g}</strong></div>`).join('')}</div></section>` : ''}
  ${won.length ? `<section class="card"><h2>Trófeák <small class="muted">(${good.length})</small></h2>${cups(good.slice(0, 6))}${good.length > 6 ? `<details><summary>Mind a ${good.length} trófea</summary>${cups(good.slice(6))}</details>` : ''}${bad.length ? `<h3>Szégyenfal</h3>${cups(bad)}` : ''}</section>` : ''}
  <section class="card"><div class="row between"><h2>Előző meccsei</h2><a href="#archivum/${u}">Szűrés az archívumban</a></div>${byEvening(ms.slice(-10), u)}</section>`;
}
function issueSite(id) {
  const ev = evenings(D.all), i = /^e\d+$/.test(id || '') && ev[+id.slice(1)] ? +id.slice(1) : ev.length - 1, top = standings().slice(0, 6);
  setTimeout(hangPhotos);
  return `<div class="dateline"><span>${esc(day(ev[i][0]))} · ${i + 1}. szám · Ára: egy vesztes meccs</span><span class="row">${i ? `<a href="#ujsag/e${i - 1}">Előző szám</a>` : ''}${i < ev.length - 1 ? `<a href="#ujsag/e${i + 1}">Következő szám</a>` : ''}<a href="#ujsag/e${i}/pdf">Letöltés PDF-ben</a></span></div>
  ${i === ev.length - 1 ? `<div class="toplist" aria-label="Élő-ranglista">${top.map((r, k) => `<a href="#jatekos/${r.p.id}"><small>${k + 1}.</small> <b>${esc(r.p.name)}</b> ${fmt(r.pts, 0)} ${Math.round(r.delta) ? move(r.delta) : ''}</a>`).join('')}</div>` : ''}${frontPage(i)}`;
}
render = function () { // a naplóé helyett
  const [page, id, mode] = (location.hash.slice(1) || 'cimlap').split('/'), tab = page === 'jatekos' ? 'elo' : page === 'ujsag' ? /^e/.test(id || '') && +id.slice(1) === evenings(D.all).length - 1 ? 'cimlap' : 'archivum' : page;
  $$('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + tab)); $('#tip').hidden = true;
  if (!D.all.length) { main.innerHTML = '<p>Az első szám hamarosan megjelenik.</p>'; return; }
  document.body.classList.toggle('printing', mode === 'pdf');
  if (page === 'ujsag' && id && !/^e\d+$/.test(id)) setTimeout(hangPhotos);
  main.innerHTML = page === 'elo' ? eloSite() : page === 'archivum' ? archiveSite(id) : page === 'jatekos' ? personSite(id) : page === 'ov' ? beltPage(id).replaceAll('#meccs/', '#ujsag/') : page === 'ujsag' && mode === 'pdf' ? printPage(+id.slice(1)) : page === 'ujsag' && id && !/^e\d+$/.test(id) ? article(id) : issueSite(id);
};
load().then(() => {
  setView(null, null); D.players.forEach((_, i) => document.documentElement.style.setProperty('--u' + i, COLORS[i] || `hsl(${i * 137.5 % 360} 60% 35%)`));
  $('#strip').innerHTML = D.all.slice(-10).reverse().map(m => `<a href="#ujsag/${m.id}"><small>${esc(nameOf(m.home_user))} – ${esc(nameOf(m.away_user))}</small><span>${crest(m.home.team, 'xs')}<b>${m.home.goals}–${m.away.goals}</b>${crest(m.away.team, 'xs')}</span></a>`).join('');
  $('#foot').textContent = `Frissítve: ${new Date(D.at * 1000).toLocaleString('hu-HU', { dateStyle: 'long', timeStyle: 'short' })}. A cikkek a mentett meccsadatokból készülnek, a poénokért senki sem vállal felelősséget.`;
  render();
}).catch(e => { main.innerHTML = `<h1>Elakadt a nyomda</h1><p>${esc(e.message)}</p>`; });
