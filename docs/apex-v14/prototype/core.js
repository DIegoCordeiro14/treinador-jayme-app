/* Coach EDN — APEX V14 · núcleo do protótipo. Tudo aqui é simulação local: nenhum dado sai do navegador. */
'use strict';
const P = {
  home:'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  dumbbell:'M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11',
  bot:'M12 8V4H8M4 12a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM9 13v1M15 13v1M2 14h2M20 14h2',
  trend:'M22 7 13.5 15.5 8.5 10.5 2 17M16 7h6v6',
  menu:'M4 6h16M4 12h16M4 18h16',
  cal:'M3 9h18M7 3v4M17 3v4M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  run:'M13 4a1.5 1.5 0 1 0 0-.1M7 21l3-6 3 2v4M10 15l1-5-3 1-2 3M11 10l3 2 3-1',
  apple:'M12 7c-1-2-4-2.5-5.5-.5S5 12 7 16s3.5 5 5 4 3.5 1 5-4 1-7.5-.5-9.5S13 5 12 7zM12 7c0-2 1-3.5 3-4',
  heart:'M20.8 8.6a5 5 0 0 0-8.8-3.2A5 5 0 0 0 3.2 8.6C3.2 14 12 20 12 20s8.8-6 8.8-11.4z',
  shield:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  db:'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  watch:'M9 4h6l1 3H8zM9 20h6l1-3H8zM7 7h10v10H7zM12 10v2l1.5 1',
  users:'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  trophy:'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3',
  user:'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  check:'M20 6 9 17l-5-5', x:'M18 6 6 18M6 6l12 12', plus:'M12 5v14M5 12h14', minus:'M5 12h14',
  alert:'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  info:'M12 16v-4M12 8h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  cloudoff:'M2 2l20 20M5.8 5.8A7 7 0 0 0 7 19h10a5 5 0 0 0 2.9-.9M21.6 15.2A5 5 0 0 0 17 9h-.7A7 7 0 0 0 10 5',
  refresh:'M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5',
  camera:'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  image:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
  mic:'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
  type:'M4 7V4h16v3M9 20h6M12 4v16',
  search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  play:'M6 4l14 8-14 8z', pause:'M7 4h3v16H7zM14 4h3v16h-3z', expand:'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  chevron:'M9 18l6-6-6-6', back:'M15 18l-6-6 6-6', more:'M12 6h.01M12 12h.01M12 18h.01',
  flame:'M12 22c4 0 7-2.7 7-7 0-3-2-5.5-3.5-7-.5 2-1.5 3-3 3.5C13 8 12 4.5 9 2c0 4-4 6.5-4 13 0 4.3 3 7 7 7z',
  zap:'M13 2 3 14h9l-1 8 10-12h-9z', clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  scale:'M16 16l3-8 3 8c-.9.7-1.9 1-3 1s-2.1-.3-3-1zM2 16l3-8 3 8c-.9.7-1.9 1-3 1s-2.1-.3-3-1zM7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2',
  moon:'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z', bell:'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', map:'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  gps:'M12 2v3M12 19v3M2 12h3M19 12h3M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  download:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3', upload:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  trash:'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', edit:'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  swap:'M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16', undo:'M3 7v6h6M3 13a9 9 0 1 0 3-7.7L3 8',
  layers:'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5', target:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  bone:'M17 10c.7.7 1.7.9 2.6.6a2.5 2.5 0 1 0-3.2-3.2c.3.9.1 1.9-.6 2.6L10 15.8c-.7-.7-1.7-.9-2.6-.6a2.5 2.5 0 1 0 3.2 3.2c-.3-.9-.1-1.9.6-2.6z',
  phone:'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  bug:'M8 2l1.9 1.9M16 2l-1.9 1.9M9 7.1V6a3 3 0 0 1 6 0v1.1M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6zM12 20v-9M6 13H2M22 13h-4M3 21l3.3-2.4M21 21l-3.3-2.4M3 5l3.3 2.4M21 5l-3.3 2.4',
  sparkle:'M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z', grid:'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  history:'M3 3v5h5M3.05 13A9 9 0 1 0 6 5.3L3 8M12 7v5l4 2', link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  eye:'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', star:'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  msg:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', logout:'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
};
const I = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.info}"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = (v, d = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ── registro de jornadas ── */
const J = [];
const GROUPS = [
  ['hoje', 'Hoje', 'home'], ['treino', 'Treino', 'dumbbell'], ['endurance', 'Endurance', 'run'], ['nutricao', 'Nutrição', 'apple'],
  ['corpo', 'Corpo e evolução', 'trend'], ['saude', 'Saúde e restrições', 'shield'], ['coach', 'Coach e dados', 'bot'],
  ['comunidade', 'Comunidade', 'users'], ['conta', 'Conta e acesso', 'user'], ['sistema', 'Sistema e Android', 'phone'], ['proposta', 'Sobre a proposta', 'sparkle'],
];
function journey(def) { J.push({ states: ['padrão'], status: 'real', ...def }); }

/* ── estado global ── */
const S = { j: null, state: 'padrão', theme: 'ember' };
function params() {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams((location.hash.split('?')[1]) || '');
  const hid = (location.hash.match(/^#\/([\w-]+)/) || [])[1];
  return { j: h.get('j') || hid || q.get('j'), state: h.get('state') || q.get('state'), theme: q.get('theme') || h.get('theme') };
}
function go(id, state) { location.hash = `#/${id}${state && state !== 'padrão' ? '?state=' + encodeURIComponent(state) : ''}`; }

/* ── ui helpers ── */
function toast(msg, kind = 'ok') {
  const t = $('#toast'); t.innerHTML = `${I(kind === 'ok' ? 'check' : kind === 'warn' ? 'alert' : 'info')}<span>${esc(msg)}</span>`; t.setAttribute('open', '');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.removeAttribute('open'), 2600);
}
function sheet(html, { label = 'Detalhes' } = {}) {
  const w = $('#sheet'); w.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="grab"></div>${html}</div>`;
  w.setAttribute('open', ''); history.pushState({ sheet: 1 }, '');
  const f = w.querySelector('button,input,select,textarea,[tabindex]'); f && f.focus();
}
function closeSheet(fromPop) { const w = $('#sheet'); if (!w.hasAttribute('open')) return false; w.removeAttribute('open'); w.innerHTML = ''; if (!fromPop) history.back(); return true; }
window.addEventListener('popstate', () => closeSheet(true)); // botão voltar do Android fecha a folha antes de sair da tela
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
document.addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); const c = e.target.closest('[data-close]'); if (c) closeSheet(); const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go, g.dataset.state); } const t = e.target.closest('[data-toast]'); if (t) toast(t.dataset.toast, t.dataset.kind || 'ok'); });

const sim = (txt = 'Simulação') => `<span class="tag-sim">${I('info')} ${esc(txt)}</span>`;
const newTag = (txt = 'Nova funcionalidade proposta') => `<span class="tag-sim tag-new">${I('sparkle')} ${esc(txt)}</span>`;
const chip = (t, k = '', ic) => `<span class="chip ${k}">${ic ? I(ic) : ''}${esc(t)}</span>`;
const prov = (src, when, conf = 'alta') => `<span class="prov"><span class="dot" style="background:${conf === 'alta' ? 'var(--success)' : conf === 'média' ? 'var(--warning)' : 'var(--danger)'}"></span>${esc(src)} · ${esc(when)} · confiança ${esc(conf)}</span>`;
const metric = (v, unit, label, extra = '') => `<div class="metric"><span class="l">${esc(label)}</span><span class="v">${v}${unit ? `<small>${esc(unit)}</small>` : ''}</span>${extra}</div>`;
const bar = (pct, k = '') => `<div class="bar ${k}" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100, pct)}%"></i></div>`;
const li = (icon, t, s, right = '', k = '', attrs = '') => `<div class="li" ${attrs}><span class="ico ${k}">${I(icon)}</span><div class="grow"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>${right}</div>`;
const skel = (h = 16, w = '100%') => `<div class="skel" style="height:${h}px;width:${w}"></div>`;
const emptyState = (icon, title, text, cta = '') => `<div class="empty"><span class="ico brand">${I(icon)}</span><b>${esc(title)}</b><p class="muted small" style="margin:0;max-width:420px">${esc(text)}</p>${cta}</div>`;
const callout = (k, icon, title, text, extra = '') => `<div class="callout ${k}" role="${k === 'bad' ? 'alert' : 'status'}">${I(icon)}<div><b>${esc(title)}</b><span class="small muted">${text}</span>${extra}</div></div>`;
const ring = (p, inner, c = 'var(--brand)', sz = 92) => `<div class="ring" style="--p:${p};--c:${c};--sz:${sz}px"><div>${inner}</div></div>`;

/* gráfico de linha simples (dados sintéticos) */
function lineChart(series, { h = 160, labels = [], band = null, colors = ['var(--brand)', 'var(--cardio)'], label = 'Gráfico' } = {}) {
  const W = 600, all = series.flat(), mn = Math.min(...all), mx = Math.max(...all), pad = (mx - mn) * 0.15 || 1;
  const y = (v) => h - 20 - ((v - (mn - pad)) / ((mx + pad) - (mn - pad))) * (h - 34), x = (i, n) => 8 + (i * (W - 16)) / (n - 1);
  const grid = [0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${W}" y1="${f * (h - 20)}" y2="${f * (h - 20)}" stroke="var(--line)" stroke-dasharray="3 5"/>`).join('');
  const bandPath = band ? `<path d="M${band[0].map((v, i) => `${x(i, band[0].length)} ${y(v)}`).join(' L')} L${band[1].map((v, i) => `${x(band[1].length - 1 - i, band[1].length)} ${y(band[1][band[1].length - 1 - i])}`).join(' L')}Z" fill="var(--brand)" opacity=".10"/>` : '';
  const paths = series.map((s, k) => `<path d="M${s.map((v, i) => `${x(i, s.length)} ${y(v)}`).join(' L')}" fill="none" stroke="${colors[k]}" stroke-width="2.5" stroke-linejoin="round"/>` + s.map((v, i) => i === s.length - 1 ? `<circle cx="${x(i, s.length)}" cy="${y(v)}" r="4" fill="${colors[k]}"/>` : '').join('')).join('');
  const lab = labels.map((l, i) => `<text x="${x(i, labels.length)}" y="${h - 4}" fill="var(--text-3)" font-size="11" text-anchor="middle">${esc(l)}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(label)}">${grid}${bandPath}${paths}${lab}</svg>`;
}
function bars(vals, { h = 120, labels = [], color = 'var(--brand)', goal = null, label = 'Gráfico de barras' } = {}) {
  const W = 600, mx = Math.max(...vals, goal || 0) * 1.15, bw = (W - 20) / vals.length;
  const g = goal ? `<line x1="0" x2="${W}" y1="${h - 20 - (goal / mx) * (h - 30)}" y2="${h - 20 - (goal / mx) * (h - 30)}" stroke="var(--text-3)" stroke-dasharray="5 5"/>` : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(label)}">${g}${vals.map((v, i) => `<rect x="${10 + i * bw + bw * 0.18}" y="${h - 20 - (v / mx) * (h - 30)}" width="${bw * 0.64}" height="${(v / mx) * (h - 30)}" rx="5" fill="${v ? color : 'var(--surface-3)'}" opacity="${v ? 1 : .6}"/><text x="${10 + i * bw + bw / 2}" y="${h - 4}" font-size="11" fill="var(--text-3)" text-anchor="middle">${esc(labels[i] ?? '')}</text>`).join('')}</svg>`;
}

/* ── shell ── */
const BOTTOM = [['J04', 'Início', 'home', ['hoje']], ['J07', 'Treinos', 'dumbbell', ['treino']], ['J37', 'Coach', 'bot', ['coach']], ['J28', 'Evolução', 'trend', ['corpo']], ['MAIS', 'Mais', 'menu', ['endurance', 'nutricao', 'saude', 'comunidade', 'conta', 'sistema', 'proposta']]];
function renderShell() {
  const cur = J.find((x) => x.id === S.j) || J[0];
  $('#side').innerHTML = `<div class="logo">${logoLockup(32, 'APEX V14 · protótipo')}</div>` +
    GROUPS.map(([g, name]) => { const items = J.filter((x) => x.dom === g && !x.hidden); if (!items.length) return ''; return `<div class="navgrp"><p>${esc(name)}</p>${items.map((x) => `<button class="navlink" data-go="${x.id}" ${x.id === cur.id ? 'aria-current="page"' : ''}>${I(x.icon || GROUPS.find((q) => q[0] === g)[2])}<span>${esc(x.name)}</span><span class="count">${x.id}</span></button>`).join('')}</div>`; }).join('');
  const tab = cur.id === 'MAIS' ? 'MAIS' : (BOTTOM.find((b) => b[3].includes(cur.dom)) || BOTTOM[4])[0];
  $('#bottomnav').innerHTML = BOTTOM.map(([id, n, ic]) => `<button data-go="${id}" ${id === tab ? 'aria-current="page"' : ''}><span class="pill">${I(ic)}</span>${n}</button>`).join('');
  $('#crumb').innerHTML = `${esc((GROUPS.find((g) => g[0] === cur.dom) || [, ''])[1])} / <b>${esc(cur.name)}</b> <span class="faint">· ${cur.id}${cur.route ? ' · ' + esc(cur.route) : ''}</span>`;
  $('#mtitle').textContent = cur.mtitle || cur.name;
  $('#mback').hidden = !cur.back; $('#mback').dataset.go = cur.back || '';
  document.body.classList.toggle('immersive', !!cur.immersive);
}
function stateBar(j) {
  if (!j.states || j.states.length < 2) return '';
  return `<div class="state-bar" role="group" aria-label="Estados da jornada"><span class="lbl">Estado:</span>${j.states.map((s) => `<button aria-pressed="${s === S.state}" data-go="${j.id}" data-state="${s}">${esc(s)}</button>`).join('')}<span class="faint xs" style="margin-left:auto">${j.status === 'nova' ? 'Funcionalidade nova (proposta)' : j.status === 'parcial' ? 'Existe em parte no app' : 'Existe no app'}</span></div>`;
}
function render() {
  const p = params();
  S.j = p.j && J.find((x) => x.id === p.j) ? p.j : 'J04';
  const j = J.find((x) => x.id === S.j);
  S.state = p.state && j.states.includes(p.state) ? p.state : j.states[0];
  renderShell();
  const root = $('#view');
  root.innerHTML = stateBar(j) + j.render(S.state);
  j.mount && j.mount(root, S.state);
  document.title = `${j.name} · Coach EDN APEX V14`;
  window.scrollTo(0, 0);
  $('#view').focus({ preventScroll: true });
}
function setTheme(t) { S.theme = t; document.documentElement.dataset.theme = t === 'volt' ? 'volt' : ''; $$('.theme-btn').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === t)); try { localStorage.setItem('apex14-theme', t); } catch { /* */ } }
window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', () => {
  const p = params(); let t = p.theme; if (!t) { try { t = localStorage.getItem('apex14-theme'); } catch { /* */ } }
  setTheme(t === 'volt' ? 'volt' : 'ember');
  document.addEventListener('click', (e) => { const b = e.target.closest('.theme-btn'); if (b) setTheme(b.dataset.theme); });
  window.addEventListener('online', () => { $('#net').hidden = true; });
  window.addEventListener('offline', () => { $('#net').hidden = false; });
  if (new URLSearchParams(location.search).has('capture')) document.body.classList.add('capture');
  render();
});
