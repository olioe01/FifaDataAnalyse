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
  return `<h1>Élő-ranglista</h1><section class="card"><div class="scroll"><table class="stand"><tr><th class="n">#</th><th>Játékos</th><th class="n">Pont</th><th class="n">Utolsó este</th><th>Forma</th><th class="n">M</th><th class="n">Gy</th><th class="n">D</th><th class="n">V</th><th class="n">Gólok</th><th class="n">Csúcs</th></tr>${rows.map((r, k) => `<tr><td class="n muted">${k + 1}</td><td><b>${who(r.p.id)}</b></td><td class="n pts">${fmt(r.pts, 0)}</td><td class="n">${move(r.delta)}</td><td><span class="fm">${r.form.map(x => `<i class="${x}">${FORM[x]}</i>`).join('')}</span></td><td class="n">${r.n}</td><td class="n">${r.w}</td><td class="n">${r.d}</td><td class="n">${r.l}</td><td class="n">${r.f}–${r.a}</td><td class="n">${fmt(r.peak, 0)}</td></tr>`).join('')}</table></div></section>
  <section class="card"><h2>Így alakult</h2><div class="scroll chart">${eloChart()}</div>${eloNote}</section>
  <section class="card"><h2>Legutóbbi pontcserék</h2><p class="muted small">Koppints a pontra, és kiírja, miért annyi.</p><div class="swaps">${D.all.slice(-12).reverse().map(m => `<div><a href="#ujsag/${m.id}"><small>${esc(nameOf(m.home_user))} – ${esc(nameOf(m.away_user))}</small><b>${scoreLine(m)}</b></a>${eloCell(m.id)}</div>`).join('')}</div></section>
  <section class="card"><h2>Ki kit vert meg?</h2><div class="scroll"><table class="cross"><tr><th></th>${ids.map(id => `<th class="n">${esc(nameOf(id))} ellen</th>`).join('')}</tr>${ids.map(a => `<tr><td>${who(a)}</td>${ids.map(b => `<td class="n">${a === b || !met(a, b) ? '<span class="muted">–</span>' : beat(a, b)}</td>`).join('')}</tr>`).join('')}</table></div><p class="muted small">A sorban álló játékos győzelmei az oszlopban álló ellen.</p></section>
  ${D.tips?.length ? `<section class="card"><h2>Tippverseny</h2><table><tr><th class="n">#</th><th>Tippelő</th><th class="n">Pont</th><th class="n">Talált</th></tr>${D.tips.map((t, k) => `<tr><td class="n muted">${k + 1}</td><td>${esc(t.name)}</td><td class="n pts">${fmt(t.points, 2)}</td><td class="n">${t.hits} / ${t.tips}</td></tr>`).join('')}</table></section>` : ''}`;
}
function archiveSite() {
  const ev = evenings(D.all), news = newsroom();
  return `<h1>Archívum</h1>${ev.map((ms, i) => `<section class="card issuebox"><div class="row between"><h2><a href="#ujsag/e${i}">${i + 1}. szám</a> <small>${esc(day(ms[0]))}</small></h2><a href="#ujsag/e${i}">Megnyitás</a></div><ul>${ms.map(m => news.get(m.id)).sort((a, b) => b.value - a.value).map(a => `<li><a href="#ujsag/${a.m.id}"><b>${esc(a.head)}</b><small>${scoreLine(a.m)}, ${esc(nameOf(a.m.home_user))} – ${esc(nameOf(a.m.away_user))}</small></a></li>`).join('')}</ul></section>`).reverse().join('')}`;
}
function issueSite(id) {
  const ev = evenings(D.all), i = /^e\d+$/.test(id || '') && ev[+id.slice(1)] ? +id.slice(1) : ev.length - 1, top = standings().slice(0, 6);
  setTimeout(hangPhotos);
  return `<div class="dateline"><span>${esc(day(ev[i][0]))} · ${i + 1}. szám · Ára: egy vesztes meccs</span><span class="row">${i ? `<a href="#ujsag/e${i - 1}">Előző szám</a>` : ''}${i < ev.length - 1 ? `<a href="#ujsag/e${i + 1}">Következő szám</a>` : ''}<a href="#ujsag/e${i}/pdf">Letöltés PDF-ben</a></span></div>
  ${i === ev.length - 1 ? `<a class="toplist" href="#elo" aria-label="Élő-ranglista">${top.map((r, k) => `<span><small>${k + 1}.</small> <b>${esc(r.p.name)}</b> ${fmt(r.pts, 0)} ${Math.round(r.delta) ? move(r.delta) : ''}</span>`).join('')}</a>` : ''}${frontPage(i)}`;
}
render = function () { // a naplóé helyett
  const [page, id, mode] = (location.hash.slice(1) || 'cimlap').split('/'), tab = page === 'ujsag' ? /^e/.test(id || '') && +id.slice(1) === evenings(D.all).length - 1 ? 'cimlap' : 'archivum' : page;
  $$('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + tab)); $('#tip').hidden = true;
  if (!D.all.length) { main.innerHTML = '<p>Az első szám hamarosan megjelenik.</p>'; return; }
  document.body.classList.toggle('printing', mode === 'pdf');
  if (page === 'ujsag' && id && !/^e\d+$/.test(id)) setTimeout(hangPhotos);
  main.innerHTML = page === 'elo' ? eloSite() : page === 'archivum' ? archiveSite() : page === 'ov' ? beltPage(id).replaceAll('#meccs/', '#ujsag/') : page === 'ujsag' && mode === 'pdf' ? printPage(+id.slice(1)) : page === 'ujsag' && id && !/^e\d+$/.test(id) ? article(id) : issueSite(id);
};
load().then(() => {
  setView(null, null); D.players.forEach((_, i) => document.documentElement.style.setProperty('--u' + i, COLORS[i] || `hsl(${i * 137.5 % 360} 60% 35%)`));
  $('#strip').innerHTML = D.all.slice(-10).reverse().map(m => `<a href="#ujsag/${m.id}"><small>${esc(nameOf(m.home_user))} – ${esc(nameOf(m.away_user))}</small><span>${crest(m.home.team, 'xs')}<b>${m.home.goals}–${m.away.goals}</b>${crest(m.away.team, 'xs')}</span></a>`).join('');
  $('#foot').textContent = `Frissítve: ${new Date(D.at * 1000).toLocaleString('hu-HU', { dateStyle: 'long', timeStyle: 'short' })}. A cikkek a mentett meccsadatokból készülnek, a poénokért senki sem vállal felelősséget.`;
  render();
}).catch(e => { main.innerHTML = `<h1>Elakadt a nyomda</h1><p>${esc(e.message)}</p>`; });
