/* Coach EDN · Multisport — protótipo navegável (dados sintéticos). Sem framework. */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { frame: localStorage.getItem('ms-frame') || 'web' };

// ── helpers APEX ─────────────────────────────────────────────────────────────
const prov = (src, when, conf = 'alta') => `<span class="prov"><span class="dot" style="background:${conf === 'alta' ? 'var(--success)' : conf === 'média' ? 'var(--warning)' : 'var(--danger)'}"></span>${esc(src)} · ${esc(when)} · confiança ${esc(conf)}</span>`;
const metric = (v, unit, label, extra = '') => `<div class="metric"><span class="l">${esc(label)}</span><span class="v">${v}${unit ? `<small>${esc(unit)}</small>` : ''}</span>${extra}</div>`;
const chip = (t, k = '', fam = '') => `<span class="chip ${k} fam ${fam}">${fam ? '<span class="dot" style="background:var(--c)"></span>' : ''}${esc(t)}</span>`;
const callout = (k, title, text, extra = '') => `<div class="callout ${k}" role="${k === 'bad' ? 'alert' : 'status'}"><div><b>${esc(title)}</b><span class="small muted">${text}</span>${extra}</div></div>`;
const bar = (pct, c = 'var(--brand)') => `<div class="bar" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100, pct)}%;background:${c}"></i></div>`;
const FAM = { strength: 'Força', cardio: 'Cardio', swim: 'Aquático', combat: 'Luta', functional: 'Funcional', team: 'Coletivo/raquete', mobility: 'Mobilidade', unknown: 'Não identificada' };
const famColor = (f) => `var(--f-${f})`;
const evt = (fam, t, s, opts = {}) => `<div class="evt fam ${fam} ${opts.planned ? 'planned' : ''} ${opts.pending ? 'pending' : ''}" data-go="${opts.go || ''}"><div class="t">${t}</div><div class="s">${s}</div></div>`;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2200); }
function sheet(html, label = 'Detalhes') { const w = $('#sheet'); w.setAttribute('aria-label', label); w.innerHTML = `<div class="handle"></div>${html}`; w.setAttribute('open', ''); history.pushState({ sheet: 1 }, ''); }
function closeSheet(fromPop) { const w = $('#sheet'); if (!w.hasAttribute('open')) return false; w.removeAttribute('open'); w.innerHTML = ''; if (!fromPop) history.back(); return true; }
window.addEventListener('popstate', () => { if (!closeSheet(true)) render(); });
const actionCard = (title, diffs, onApply = 'Aplicar') => `<div class="action-card"><b>${esc(title)}</b><div class="diff">${diffs.map((d) => `• ${d}`).join('<br>')}</div><div class="row"><button class="btn primary" data-toast="Aplicado após sua confirmação">${esc(onApply)}</button><button class="btn ghost" data-toast="Proposta descartada — nada mudou">Agora não</button></div><p class="tiny">Nada muda sem este toque. A proposta fica registrada em coach_proposals (idempotente).</p></div>`;

// ── dados sintéticos ─────────────────────────────────────────────────────────
const ACT = {
  bjj: { fam: 'combat', name: 'Jiu-Jitsu', when: 'seg 01/12 · 19:05', dur: 62, rpe: 8, hr: 148, src: 'Zepp (Amazfit GTR 4) via Health Connect', raw: 'EXERCISE_TYPE_MARTIAL_ARTS (44) · título "Jiu Jitsu"', load: { au: 212, cv: 71, met: 44, nm: 68, sys: 55, imp: 12, lower: 38, upper: 61, core: 70, grip: 90 }, sessionType: 'rola (sparring)', rounds: '6 × 5 min · 1 min', method: 'TRIMP Edwards · FC cobre 92 % da sessão' },
  swim: { fam: 'swim', name: 'Natação em piscina', when: 'qua 26/11 · 06:40', dur: 48, rpe: null, hr: 141, src: 'Samsung Health (Galaxy Watch6) via Health Connect', raw: 'EXERCISE_TYPE_SWIMMING_POOL (74)', load: { au: 158, cv: 66, met: 48, nm: 24, sys: 42, imp: 0, lower: 18, upper: 64, core: 40, grip: 20 }, method: 'TRIMP Banister · FC média + máx' },
  func: { fam: 'functional', name: 'Funcional', when: 'qui 27/11 · 19:03', dur: 54, rpe: 7, hr: null, src: 'Mi Fitness via Health Connect', raw: 'EXERCISE_TYPE_OTHER_WORKOUT (0) · título "Treino funcional"', load: { au: 378, cv: 40, met: 52, nm: 58, sys: 50, imp: 38, lower: 55, upper: 48, core: 52, grip: 30 }, method: 'sRPE (7 × 54 min) · não calibrado (n = 2)' },
  box: { fam: 'combat', name: 'Boxe', when: 'ter 25/11 · 20:10', dur: 60, rpe: 9, hr: 162, src: 'registro manual', raw: '—', load: { au: 265, cv: 78, met: 60, nm: 55, sys: 70, imp: 32, lower: 35, upper: 80, core: 66, grip: 36 }, sessionType: 'sparring', rounds: '8 × 3 min · 1 min', method: 'sRPE confirmado pela FC informada' },
  soccer: { fam: 'team', name: 'Futebol', when: 'sáb 29/11 · 09:00', dur: 85, rpe: 7, hr: 152, src: 'Samsung Health via Health Connect', raw: 'EXERCISE_TYPE_SOCCER (64)', load: { au: 240, cv: 72, met: 58, nm: 46, sys: 60, imp: 66, lower: 82, upper: 14, core: 38, grip: 0 }, method: 'TRIMP Edwards' },
};
const WEEK = [
  { d: 'Seg 01', items: [['combat', 'Jiu-Jitsu · 19:05', '62 min · RPE 8 · 212 au · reconciliada', { go: 'atividade?state=luta' }], ['strength', 'Musculação A · 07:10', '58 min · 14 séries efetivas']] },
  { d: 'Ter 02', items: [['strength', 'Musculação B · 07:00', 'planejada', { planned: true }], ['functional', 'Funcional · 19:00', 'recorrente · fixa · 60 min', { planned: true }]] },
  { d: 'Qua 03', items: [['swim', 'Natação · 06:40', 'planejada 45 min', { planned: true }]] },
  { d: 'Qui 04', items: [['functional', 'Funcional · 19:00', 'recorrente · fixa · 60 min', { planned: true }], ['strength', 'Perna · 07:00', 'planejada · ⚠ conflito <12 h', { planned: true }]] },
  { d: 'Sex 05', items: [['cardio', 'Corrida Z2 · 06:30', 'recomendada 30 min', { planned: true }]] },
  { d: 'Sáb 06', items: [['team', 'Futebol · 09:00', 'recorrente · recreativa', { planned: true }]] },
  { d: 'Dom 07', items: [['mobility', 'Descanso / mobilidade', '—', { planned: true }]] },
];

// ── telas ────────────────────────────────────────────────────────────────────
const J = [];
function journey(def) { J.push({ states: ['padrão'], group: 'Calendário', ...def }); }

journey({ id: 'calendario', title: 'Calendário multiesportivo', states: ['padrão', 'semana', 'dia', 'sem plano', 'offline'], render(st) {
  const head = `<h1>Calendário</h1><p class="muted small">Planejado, realizado, importado e recorrente — uma grade só.</p>
  <div class="row"><button class="btn primary" data-go="registrar">+ Registrar realizada</button><button class="btn" data-go="agendar">Agendar</button>${st === 'offline' ? '<span class="offline-pill right">● offline · 1 registro na fila</span>' : ''}</div>`;
  const load = `<div class="card flat"><div class="row"><b>Carga esportiva da semana</b><span class="right small muted">1.240 au · ACWR 1,1</span></div>
  <div class="stack" aria-label="carga por família"><i style="width:44%;background:var(--f-combat)"></i><i style="width:30%;background:var(--f-strength)"></i><i style="width:14%;background:var(--f-functional)"></i><i style="width:12%;background:var(--f-cardio)"></i></div>
  <div class="legend"><span><span class="dot" style="background:var(--f-combat)"></span>Luta 540</span><span><span class="dot" style="background:var(--f-strength)"></span>Força 370</span><span><span class="dot" style="background:var(--f-functional)"></span>Funcional 180</span><span><span class="dot" style="background:var(--f-cardio)"></span>Cardio 150</span></div>${prov('Multisport Load Engine msl-1', 'calculado agora', 'média')}</div>`;
  if (st === 'sem plano') return head + `<div class="empty"><b>Sem plano de musculação ainda</b>Suas atividades importadas e agendadas continuam aparecendo aqui. Gere um plano quando quiser que o Coach organize a semana em volta delas.<br><br><button class="btn primary" data-go="planejamento">Montar semana em volta das minhas atividades</button></div>`;
  if (st === 'semana') return head + load + `<h2>Semana 01–07 dez</h2><div class="week">${WEEK.map((c) => `<div class="col"><h5>${c.d}</h5>${c.items.map(([f, t, s, o]) => evt(f, t, s, o)).join('')}</div>`).join('')}</div>
  ${callout('warn', 'Conflito possível: qui 19h Funcional (fixa) × sex 07h Perna pesada', 'Menos de 12 h entre uma demanda de membros inferiores 55/100 e agachamento pesado. <a href="#/interferencia">Ver análise e proposta</a>')}`;
  if (st === 'dia') return head + `<h2>Seg 01 dez</h2>${evt('strength', 'Musculação A · 07:10 → 08:08', 'realizada · 14 séries efetivas · RIR médio 2,1')}
  <div class="card"><div class="row"><b class="fam combat" style="color:var(--c)">Jiu-Jitsu · 19:05</b><span class="right">${chip('reconciliada', 'ok')}</span></div>
  <div class="grid3" style="margin-top:8px">${metric('60', 'min', 'Previsto')}${metric('62', 'min', 'Feito')}${metric('8', '/10', 'RPE')}</div>
  <p class="tiny">Planejado "BJJ seg 19h" (recorrente) ↔ importado Zepp 19:05 · correspondência 0,91 · automática</p><button class="btn" data-go="atividade?state=luta">Abrir atividade</button></div>
  <div class="fab"><button class="btn primary" data-go="registrar">Registrar realizada</button></div>`;
  // mês
  const days = Array.from({ length: 35 }, (_, i) => i - 0);
  const marks = { 1: ['combat', 'strength'], 2: ['strength', 'functional:p'], 3: ['swim:p'], 4: ['functional:p', 'strength:p'], 5: ['cardio:p'], 6: ['team:p'], 25: ['combat'], 26: ['swim', 'strength'], 27: ['functional', 'strength'], 29: ['team'], 28: ['strength'] };
  return head + load + `<h2>Dezembro 2026</h2><div class="cal" role="grid">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((w) => `<div class="tiny" style="text-align:center">${w}</div>`).join('')}${days.map((i) => { const n = i - 0 + 1; const dn = n <= 30 ? n : ''; const ms = marks[n] || []; return `<div class="d ${n === 2 ? 'today' : ''}" data-go="calendario?state=dia"><span class="n">${dn}</span><div class="dots">${ms.map((m) => { const [f, p] = m.split(':'); return `<i class="fam ${f} ${p ? 'p' : ''}"></i>`; }).join('')}</div></div>`; }).join('')}</div>
  <div class="legend"><span>● realizada</span><span>◌ planejada/recorrente</span><span style="color:var(--warning)">⚠ a confirmar</span></div>`;
} });

journey({ id: 'registrar', title: 'Registrar atividade realizada', states: ['modalidade', 'dados', 'offline'], render(st) {
  if (st === 'modalidade') return `<h1>O que você fez?</h1><p class="muted small">Pode ser de hoje ou de dias anteriores. Só modalidade e duração são obrigatórias.</p>
  <h2>Recentes</h2><div class="row">${chip('Jiu-Jitsu', 'on', 'combat')}${chip('Funcional', '', 'functional')}${chip('Natação', '', 'swim')}${chip('Futebol', '', 'team')}</div>
  <h2>Por família</h2>${Object.entries(FAM).filter(([k]) => k !== 'unknown').map(([k, v]) => `<div class="card flat fam ${k}"><div class="row"><span class="dot" style="width:12px;height:12px;border-radius:50%;background:var(--c);display:inline-block"></span><b>${v}</b></div><div class="row" style="margin-top:6px">${({ strength: ['Musculação', 'Calistenia', 'Powerlifting'], cardio: ['Corrida', 'Ciclismo', 'Esteira', 'Pular corda', 'Escada'], swim: ['Piscina', 'Águas abertas', 'Hidro'], combat: ['Boxe', 'Muay Thai', 'Jiu-Jitsu', 'Judô', 'Karatê', 'MMA'], functional: ['Funcional', 'CrossFit', 'HIIT', 'Circuito'], team: ['Futebol', 'Futsal', 'Vôlei', 'Tênis', 'Padel', 'Beach tennis'], mobility: ['Yoga', 'Pilates', 'Alongamento', 'Recuperação ativa'] })[k].map((m) => chip(m)).join('')}</div></div>`).join('')}
  <div class="card flat"><b>Outra atividade</b><p class="small muted">Dê um nome e escolha a família mais parecida — o perfil é herdado dela e a atividade fica marcada como personalizada.</p></div>
  <div class="fab"><button class="btn primary" data-go="registrar?state=dados">Continuar</button></div>`;
  return `<h1>Jiu-Jitsu</h1><p class="muted small">Campos da família luta. Deixe em branco o que não souber — nada é inventado.</p>
  <div class="grid2"><div class="field"><label>Data</label><input class="input" value="01/12/2026" /></div><div class="field"><label>Início</label><input class="input" value="19:00" /></div></div>
  <div class="field"><label>Duração</label><div class="stepper"><button aria-label="menos 5 min">−</button><span>60 min</span><button aria-label="mais 5 min">+</button></div></div>
  <div class="field"><label>Tipo de sessão</label><div class="row">${chip('Técnica')}${chip('Drilling')}${chip('Posicional')}${chip('Rola / sparring', 'on')}${chip('Competição')}</div></div>
  <div class="grid3"><div class="field"><label>Rounds</label><input class="input" value="6" /></div><div class="field"><label>Round (min)</label><input class="input" value="5" /></div><div class="field"><label>Descanso (min)</label><input class="input" value="1" /></div></div>
  <div class="field"><label>Esforço da sessão (RPE)</label><div class="rpe">${[1,2,3,4,5,6,7,8,9,10].map((n) => `<button class="${n === 8 ? 'on' : ''}" aria-pressed="${n === 8}">${n}</button>`).join('')}</div><span class="tiny">1 muito leve · 4 moderado · 7 difícil · 10 máximo. Opcional — sem ele a carga sai por duração, com confiança baixa.</span></div>
  <div class="grid2"><div class="field"><label>FC média (se souber)</label><input class="input" placeholder="—" /></div><div class="field"><label>Calorias (se o relógio mostrou)</label><input class="input" placeholder="—" /></div></div>
  <div class="field"><label>Desconforto</label><div class="row">${chip('nenhum', 'on')}${chip('dedos / pegada')}${chip('joelho')}${chip('ombro')}${chip('pescoço')}</div></div>
  <div class="field"><label>Observações</label><textarea class="input" rows="2" placeholder="Opcional"></textarea></div>
  ${st === 'offline' ? callout('warn', 'Sem conexão', 'Vai ser salva no aparelho e enviada ao reconectar. Se o relógio sincronizar a mesma sessão depois, as duas são unidas — não duplicam.') : ''}
  <div class="fab"><button class="btn primary" data-toast="Jiu-Jitsu registrado · fadiga de pegada e superiores recalculada">Salvar atividade</button></div>`;
} });

journey({ id: 'agendar', title: 'Agendar atividade', states: ['avulsa', 'recorrente'], render(st) {
  return `<h1>Agendar atividade</h1><p class="muted small">Agendada não conta como feita. Entra na previsão de demanda e na detecção de conflitos.</p>
  <div class="field"><label>Modalidade</label><div class="row">${chip('Funcional', 'on', 'functional')}${chip('Natação', '', 'swim')}${chip('Jiu-Jitsu', '', 'combat')}${chip('Outra…')}</div></div>
  <div class="field"><label>Nome (opcional)</label><input class="input" value="Funcional — Box Norte" /></div>
  <div class="grid3"><div class="field"><label>Data</label><input class="input" value="02/12/2026" /></div><div class="field"><label>Horário</label><input class="input" value="19:00" /></div><div class="field"><label>Duração prevista</label><input class="input" value="60 min" /></div></div>
  <div class="field"><label>Intensidade prevista</label><div class="row">${chip('leve')}${chip('moderada', 'on')}${chip('alta')}</div></div>
  <div class="field"><label>Prioridade</label><div class="row">${chip('Obrigatória')}${chip('Prioritária', 'on')}${chip('Flexível')}${chip('Opcional')}${chip('Competitiva')}${chip('Recreativa')}</div><span class="tiny">Prioritária + horário fixo = âncora: musculação e cardio são organizados em volta dela, nunca o contrário.</span></div>
  <div class="field"><label>Flexibilidade</label><div class="row">${chip('Horário fixo', 'on')}${chip('Pode mover no dia')}${chip('Pode mover na semana')}</div></div>
  <div class="grid2"><div class="field"><label>Local (opcional)</label><input class="input" placeholder="—" /></div><div class="field"><label>Objetivo (opcional)</label><input class="input" placeholder="condicionamento" /></div></div>
  <div class="card flat"><div class="row"><b>Repetir</b><span class="right">${st === 'recorrente' ? chip('toda ter e qui', 'on') : chip('não repete')}</span></div>${st === 'recorrente' ? '<p class="small muted">Próximas: ter 02, qui 04, ter 09, qui 11, ter 16, qui 18 · sem término</p>' : ''}<button class="btn" data-go="recorrencia">Configurar recorrência</button></div>
  <div class="fab"><button class="btn primary" data-toast="Agendada · entrou na previsão da semana">Agendar</button></div>`;
} });

journey({ id: 'recorrencia', title: 'Recorrência', states: ['semanal', 'personalizada', 'com término', 'editar'], render(st) {
  if (st === 'editar') return `<h1>Funcional · qui 18/12 · 19:00</h1><p class="muted small">Faz parte da série "toda ter e qui".</p>
  <div class="card"><b>O que você quer alterar?</b>
  <button class="btn" style="display:block;width:100%;margin:8px 0;text-align:left" data-toast="Só esta ocorrência alterada · série intacta"><b>Só esta ocorrência</b><br><span class="small muted">Cancela ou move apenas 18/12. As outras quintas continuam.</span></button>
  <button class="btn" style="display:block;width:100%;margin:8px 0;text-align:left" data-toast="Série dividida em 18/12 · ocorrências anteriores preservadas"><b>Esta e as próximas</b><br><span class="small muted">A série atual termina em 11/12 e uma nova começa em 18/12 com a mudança. O que já foi feito não muda.</span></button>
  <button class="btn" style="display:block;width:100%;margin:8px 0;text-align:left" data-toast="Toda a série atualizada · realizadas preservadas"><b>Toda a série</b><br><span class="small muted">Muda todas as ocorrências futuras. Sessões já realizadas e reconciliadas permanecem como estão.</span></button>
  <button class="btn danger" style="width:100%">Cancelar só esta</button></div>`;
  const rule = st === 'personalizada' ? 'FREQ=DAILY;INTERVAL=3' : st === 'com término' ? 'FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270228' : 'FREQ=WEEKLY;BYDAY=TU,TH';
  return `<h1>Repetir</h1>
  <div class="field"><label>Frequência</label><div class="row">${chip('Diária', st === 'personalizada' ? 'on' : '')}${chip('Semanal', st !== 'personalizada' ? 'on' : '')}${chip('Quinzenal')}${chip('Mensal')}${chip('Personalizada')}</div></div>
  ${st === 'personalizada' ? `<div class="field"><label>A cada</label><div class="stepper"><button>−</button><span>3 dias</span><button>+</button></div></div>` : `<div class="field"><label>Dias da semana</label><div class="row">${['S','T','Q','Q','S','S','D'].map((d, i) => chip(d, i === 1 || i === 3 ? 'on' : '')).join('')}</div></div>`}
  <div class="grid2"><div class="field"><label>Começa em</label><input class="input" value="02/12/2026" /></div><div class="field"><label>Horário</label><input class="input" value="19:00 · America/Sao_Paulo" /></div></div>
  <div class="field"><label>Termina</label><div class="row">${chip('Nunca', st === 'com término' ? '' : 'on')}${chip('Em uma data', st === 'com término' ? 'on' : '')}${chip('Após N vezes')}</div>${st === 'com término' ? '<input class="input" value="28/02/2027" />' : ''}</div>
  <div class="field"><label>Pausa temporária (opcional)</label><div class="row"><input class="input" placeholder="de" /><input class="input" placeholder="até" /></div><span class="tiny">Ocorrências na pausa não aparecem; a série continua depois.</span></div>
  <div class="card flat"><b>Prévia</b><p class="small muted">${st === 'personalizada' ? 'ter 02 · sex 05 · seg 08 · qui 11 · dom 14 · qua 17' : 'ter 02 · qui 04 · ter 09 · qui 11 · ter 16 · qui 18'}${st === 'com término' ? ' … até 26/02/2027' : ''}</p><span class="tiny">Regra: <code>${rule}</code> · nenhuma ocorrência é criada em massa — são calculadas quando você olha o calendário.</span></div>
  <div class="fab"><button class="btn primary" data-toast="Recorrência salva">Salvar</button></div>`;
} });

journey({ id: 'atividade', title: 'Detalhe da atividade', group: 'Atividades', states: ['importada', 'a confirmar', 'dados insuficientes', 'luta', 'natacao', 'funcional', 'coletivo'], render(st) {
  const key = st === 'natacao' ? 'swim' : st === 'funcional' ? 'func' : st === 'coletivo' ? 'soccer' : st === 'luta' ? 'bjj' : 'bjj';
  const a = ACT[key];
  const dims = (l) => `<h2>Carga desta sessão <span class="tiny">${esc(a.method)}</span></h2><div class="grid3">${metric(l.au, 'au', 'Carga interna')}${metric(l.cv, '', 'Cardiovascular')}${metric(l.nm, '', 'Neuromuscular')}</div>
  <div class="card flat"><b class="small">Demanda muscular</b>${[['Pegada', l.grip], ['Superiores', l.upper], ['Core', l.core], ['Inferiores', l.lower], ['Impacto articular', l.imp]].map(([n, v]) => `<div class="row small" style="margin-top:6px"><span style="width:120px">${n}</span><div class="grow">${bar(v, 'var(--c)')}</div><span style="width:28px;text-align:right">${v}</span></div>`).join('')}${prov('perfil sp-1 × sessão', 'agora', a.rpe || a.hr ? 'média' : 'baixa')}</div>`;
  const head = (badge) => `<h1 class="fam ${a.fam}" style="color:var(--c)">${esc(a.name)}</h1><p class="muted small">${esc(a.when)} · ${a.dur} min · ${badge}</p>
  <div class="card flat small"><b>Origem</b><br>${esc(a.src)}<br><span class="tiny">Tipo original: ${esc(a.raw)} — preservado</span></div>`;
  if (st === 'a confirmar') return head(chip('modalidade a confirmar', 'warn')) + callout('warn', 'Veio como "Artes marciais"', 'O relógio não diz qual. Escolha para o Coach aplicar o perfil certo — até lá a carga usa o perfil genérico de luta.', `<div class="row" style="margin-top:8px">${chip('Jiu-Jitsu', 'on')}${chip('Judô')}${chip('Muay Thai')}${chip('Karatê')}${chip('Taekwondo')}${chip('MMA')}${chip('Outra')}</div><label class="row small" style="margin-top:8px"><input type="checkbox" checked /> Lembrar para este relógio (Zepp · MARTIAL_ARTS → Jiu-Jitsu)</label><button class="btn primary" data-toast="Classificada como Jiu-Jitsu · preferência salva">Confirmar</button>`) + dims(a.load);
  if (st === 'dados insuficientes') return `<h1 class="fam unknown" style="color:var(--c)">Atividade não identificada</h1><p class="muted small">qua 26/11 · 40 min · ${chip('só duração', 'warn')}</p><div class="card flat small"><b>Origem</b><br>Mi Fitness via Health Connect<br><span class="tiny">Tipo original: EXERCISE_TYPE_OTHER_WORKOUT (0) · sem título · sem FC · sem distância</span></div>
  ${callout('info', 'O que dá para saber', 'Só a duração. Entra na carga como "40 min de atividade não identificada", confiança baixa, sem fadiga por região e sem estimativa de calorias.')}
  <div class="grid3">${metric('40', 'min', 'Duração')}${metric('—', '', 'FC')}${metric('—', '', 'Calorias')}</div>
  <button class="btn primary" data-go="classificar">Dizer o que foi</button>`;
  if (st === 'natacao') return head(chip('importada', 'info')) + `<div class="grid3">${metric('1.500', 'm', 'Distância')}${metric('60', '', 'Voltas · piscina 25 m')}${metric('1:52', '/100 m', 'Ritmo')}</div>
  <div class="grid3">${metric('141', 'bpm', 'FC média')}${metric('—', '', 'SWOLF', '<span class="tiny">sem braçadas do relógio</span>')}${metric('—', '', 'Estilo', '<span class="tiny">não informado</span>')}</div>
  <p class="tiny">Zonas: Z2 61 % · Z3 32 % · Z4 7 % · sem pace/km nem GPS — métricas de corrida não se aplicam.</p>` + dims(a.load) + `<button class="btn" data-toast="Campos de natação abertos">Completar (estilo, intervalos)</button>`;
  if (st === 'funcional') return head(chip('importada', 'info')) + `<div class="grid3">${metric('AMRAP', '', 'Formato')}${metric('5', '', 'Rounds')}${metric('7', '/10', 'RPE · você')}</div>
  <div class="card flat small"><b>Exercícios informados</b><br>burpee 15 · thruster 20 kg 12 · remada no TRX 15 · box jump 10<br><span class="tiny">Músculos envolvidos: pernas, ombros, core → fadiga por região abaixo. Nada vira "série efetiva" de hipertrofia.</span></div>` + dims(a.load);
  if (st === 'coletivo') return head(chip('importada', 'info')) + `<div class="grid3">${metric('85', 'min', 'Duração')}${metric('152', 'bpm', 'FC média')}${metric('6,8', 'km', 'Distância (GPS)')}</div>
  ${callout('warn', 'Impacto articular 66/100 + condição ativa no joelho esquerdo', 'O treino de perna de amanhã recebeu RIR +1 e sem salto. Não é diagnóstico — é precaução com base na sua condição registrada.')}` + dims(a.load);
  // luta / importada padrão
  return head(chip(st === 'importada' ? 'importada · reconciliada' : 'reconciliada', 'ok')) + `<div class="grid3">${metric('6 × 5', 'min', 'Rounds')}${metric('1', 'min', 'Descanso')}${metric('8', '/10', 'RPE · você')}</div>
  <div class="field"><label>Tipo de sessão</label><div class="row">${chip('Técnica')}${chip('Drilling')}${chip('Posicional')}${chip('Rola / sparring', 'on')}</div></div>
  <div class="grid3">${metric('148', 'bpm', 'FC média')}${metric('176', 'bpm', 'FC máx')}${metric('92', '%', 'Cobertura da FC')}</div>
  ${callout('ok', 'FC compatível com "rola"', 'Média a 79 % da FCmáx. Se estivesse marcada como técnica, eu avisaria a divergência.')}` + dims(a.load) + `<div class="card flat small"><b>Planejado × realizado</b><br>Previsto: BJJ seg 19:00 · 60 min · intensidade alta · Feito: 19:05 · 62 min · RPE 8 — <span style="color:var(--success)">dentro do previsto</span></div>
  <div class="row"><button class="btn" data-go="reconciliar">Associação</button><button class="btn ghost" data-toast="Excluída só do Coach EDN — o relógio não muda">Excluir do Coach</button></div>`;
} });

journey({ id: 'reconciliar', title: 'Associação planejado × realizado', group: 'Atividades', states: ['auto', 'sugerida', 'ambígua'], render(st) {
  const pair = (p, r, score, note) => `<div class="card"><div class="pair"><div class="evt fam functional planned"><div class="t">${p}</div><div class="s">planejada · recorrente ter/qui · fixa</div></div><div class="arrow">⇄</div><div class="evt fam functional"><div class="t">${r}</div><div class="s">${note}</div></div></div><p class="small muted" style="margin:8px 0 0">Correspondência <b>${score}</b> — mesma família (+0,30) · início a 5 min (+0,30) · duração 90 % (+0,15) · título "funcional" (+0,10)</p></div>`;
  if (st === 'auto') return `<h1>Associação automática</h1><p class="muted small">Acima de 0,80 o Coach associa sozinho e mostra uma só atividade no calendário.</p>${pair('Funcional · qui 19:00 · 60 min', 'Mi Fitness · qui 19:05 · 54 min', '0,85', 'importada · "Treino funcional"')}${callout('ok', 'Uma atividade lógica', 'Conta uma vez na carga, na nutrição e na recuperação. Previsto 60 · feito 54 → realizada (não parcial: ≥ 60 %).')}<button class="btn ghost" data-toast="Separadas · a planejada volta a 'não realizada'">Não é a mesma — separar</button>`;
  if (st === 'ambígua') return `<h1>Qual delas?</h1><p class="muted small">Duas atividades planejadas podem ser esta importada. Nunca escolho sozinho.</p>
  <div class="evt fam combat"><div class="t">Zepp · ter 19:10 · 58 min · MARTIAL_ARTS</div><div class="s">importada · FC 146</div></div>
  <div class="card"><b>Candidatas</b>${evt('combat', 'Jiu-Jitsu · ter 19:00 (recorrente)', 'score 0,72', { planned: true })}${evt('functional', 'Funcional · ter 19:00 (recorrente)', 'score 0,58', { planned: true })}<div class="row"><button class="btn primary" data-toast="Associada ao Jiu-Jitsu · Funcional marcado como não realizado">É o Jiu-Jitsu</button><button class="btn" data-toast="Associada ao Funcional">É o Funcional</button><button class="btn ghost" data-toast="Nova atividade avulsa">Nenhuma</button></div></div>`;
  return `<h1>Essas duas são a mesma atividade?</h1><p class="muted small">Entre 0,55 e 0,80 eu sugiro e espero você.</p>${pair('Funcional · ter 19:00 · 60 min', 'Mi Fitness · ter 19:34 · 41 min', '0,66', 'importada · "Treino funcional" · início 34 min depois')}<div class="row"><button class="btn primary" data-toast="Associadas · uma só atividade">São a mesma</button><button class="btn" data-toast="Mantidas separadas · planejada 'não realizada'">São diferentes</button></div>${callout('info', 'Enquanto você não responde', 'A importada já conta na carga (foi feita). A planejada fica "aguardando confirmação" — não conta como feita nem como perdida.')}`;
} });

journey({ id: 'duplicidades', title: 'Revisão de duplicidades', group: 'Atividades', states: ['sugerida', 'resolvida'], render(st) {
  if (st === 'resolvida') return `<h1>Duplicidades</h1><div class="empty"><b>Nada pendente</b>Quando a mesma sessão chegar por dois caminhos (relógio, Strava, registro manual) e eu não tiver certeza, ela aparece aqui.</div>`;
  return `<h1>Mesma sessão por dois caminhos?</h1><p class="muted small">Mesclar não apaga nada: cada campo guarda de onde veio.</p>
  <div class="card"><div class="pair"><div class="evt fam combat"><div class="t">Boxe · ter 20:10 · 60 min</div><div class="s">registro manual · RPE 9 · 8 rounds</div></div><div class="arrow">⇄</div><div class="evt fam combat"><div class="t">BOXING · ter 20:08 · 63 min</div><div class="s">Galaxy Watch via Health Connect · FC 162 · 520 kcal ativas</div></div></div>
  <table class="table" style="margin-top:10px"><tr><th>Campo</th><th>Fica</th><th>De onde</th></tr><tr><td>FC média/máx</td><td>162 / 184</td><td>relógio</td></tr><tr><td>Calorias</td><td>520 (ativas)</td><td>relógio</td></tr><tr><td>Duração</td><td>63 min</td><td>relógio</td></tr><tr><td>RPE, rounds, tipo de sessão</td><td>9 · 8×3 · sparring</td><td>você</td></tr></table>
  <p class="tiny">Correspondência 0,74 (família igual, início a 2 min, duração 95 %). Não mesclei sozinho porque uma veio de você e outra do relógio.</p>
  <div class="row"><button class="btn primary" data-toast="Mescladas · um gasto, uma carga">Mesclar</button><button class="btn" data-toast="Mantidas separadas">São treinos diferentes</button></div></div>`;
} });

journey({ id: 'classificar', title: 'Classificação de modalidade', group: 'Atividades', states: ['categoria genérica', 'preferência lembrada'], render(st) {
  return `<h1>O que foi esta atividade?</h1><p class="muted small">O relógio enviou só a categoria. O tipo original fica guardado seja qual for a sua escolha.</p>
  <div class="card flat small"><b>Como chegou</b><br>Zepp (Amazfit GTR 4) · EXERCISE_TYPE_MARTIAL_ARTS (44) · título "Jiu Jitsu" · seg 01/12 19:05 · 62 min · FC 148</div>
  ${st === 'preferência lembrada' ? callout('ok', 'Lembrei da última vez', 'Para este relógio, "Artes marciais" você classificou como Jiu-Jitsu. Pré-selecionei; troque se não for.') : callout('info', 'Pista no título', 'O título "Jiu Jitsu" sugere Jiu-Jitsu — mas é você quem confirma.')}
  <div class="field"><label>Luta</label><div class="row">${chip('Jiu-Jitsu', 'on', 'combat')}${chip('Judô', '', 'combat')}${chip('Muay Thai', '', 'combat')}${chip('Karatê', '', 'combat')}${chip('Taekwondo', '', 'combat')}${chip('MMA', '', 'combat')}${chip('Capoeira', '', 'combat')}${chip('Outra arte marcial', '', 'combat')}</div></div>
  <div class="field"><label>Não era luta?</label><div class="row">${chip('Funcional', '', 'functional')}${chip('Outra…')}</div></div>
  <label class="row small"><input type="checkbox" checked /> Lembrar para este relógio</label>
  <div class="fab"><button class="btn primary" data-toast="Classificada · carga e fadiga recalculadas com o perfil de Jiu-Jitsu">Confirmar</button></div>`;
} });

journey({ id: 'carga', title: 'Carga esportiva semanal', group: 'Planejamento', states: ['padrão', 'dados insuficientes'], render(st) {
  if (st === 'dados insuficientes') return `<h1>Carga esportiva</h1>${callout('warn', 'Pouca informação para medir', '3 de 5 atividades da semana vieram só com duração. A carga delas é estimada (confiança baixa). Informe o RPE ou use o relógio com FC para eu medir de verdade.')}<div class="grid3">${metric('—', 'au', 'ACWR', '<span class="tiny">sem 4 semanas de base</span>')}${metric('5', '', 'Atividades')}${metric('2', '', 'com FC ou RPE')}</div>`;
  const rows = [['Luta', 540, 'combat'], ['Força', 370, 'strength'], ['Funcional', 180, 'functional'], ['Cardio', 150, 'cardio']];
  return `<h1>Carga esportiva</h1><p class="muted small">Semana 24–30 nov · todas as modalidades, uma unidade.</p>
  <div class="grid3">${metric('1.240', 'au', 'Carga interna')}${metric('1,1', '', 'ACWR (au)', '<span class="tiny">agudo/crônico · faixa 0,8–1,3</span>')}${metric('86', '%', 'Planejado × feito')}</div>
  <div class="card flat"><b>Por família</b>${rows.map(([n, v, f]) => `<div class="row small" style="margin-top:6px"><span style="width:90px">${n}</span><div class="grow">${bar(v / 6, famColor(f))}</div><span style="width:46px;text-align:right">${v}</span></div>`).join('')}</div>
  <div class="card flat"><b>Por dimensão (acumulado com decaimento · hoje)</b>${[['Cardiovascular', 58], ['Neuromuscular', 52], ['Sistêmica', 48], ['Pegada', 61], ['Superiores', 44], ['Inferiores', 36], ['Impacto articular', 22]].map(([n, v]) => `<div class="row small" style="margin-top:6px"><span style="width:120px">${n}</span><div class="grow">${bar(v)}</div><span style="width:28px;text-align:right">${v}</span></div>`).join('')}${prov('fatigue-state sp-1 · meia-vida por modalidade', 'agora', 'média')}</div>
  <table class="table"><tr><th>Sessão</th><th>Método</th><th>au</th><th>Conf.</th></tr><tr><td>Jiu-Jitsu seg</td><td>TRIMP Edwards</td><td>212</td><td>alta</td></tr><tr><td>Funcional qui</td><td>sRPE (n/calib.)</td><td>378</td><td>média</td></tr><tr><td>Natação qua</td><td>TRIMP Banister</td><td>158</td><td>média</td></tr><tr><td>Futebol sáb</td><td>TRIMP Edwards</td><td>240</td><td>alta</td></tr><tr><td>Não identificada</td><td>duração</td><td>40</td><td>baixa</td></tr></table>
  <p class="tiny">Métodos não se somam: cada sessão usa um; os outros servem para calibrar o sRPE deste atleta (razão atual 1,0 — pendente, n = 2).</p>`;
} });

journey({ id: 'interferencia', title: 'Interferência entre atividades', group: 'Planejamento', states: ['sem conflito', 'moderado', 'alto'], render(st) {
  if (st === 'sem conflito') return `<h1>Interferência</h1>${callout('ok', 'Semana distribuída', 'Nenhuma demanda alta de membros inferiores a menos de 24 h de perna pesada; pegada e superiores com ≥ 36 h entre luta e puxadas.')}`;
  const sev = st === 'alto' ? 'bad' : 'warn';
  return `<h1>Interferência</h1><p class="muted small">Conflito de agenda ≠ interferência fisiológica. Aqui vão os dois, com gravidade e confiança.</p>
  <div class="timeline"><div class="h">qua 19:00</div><div>${evt('functional', 'Funcional (fixa)', 'inferiores 55 · sistêmica 50', { planned: true })}</div><div class="h">qui 07:00</div><div>${evt('strength', 'Perna pesada', 'agachamento 4×5 · terra 3×5', { planned: true })}</div><div class="h">qui 19:00</div><div>${evt('combat', 'Jiu-Jitsu', 'pegada 90 · superiores 61', { planned: true })}</div><div class="h">sex 07:00</div><div>${evt('strength', 'Costas/bíceps', 'puxada, remada, rosca', { planned: true })}</div></div>
  ${callout(sev, st === 'alto' ? 'Risco alto · confiança alta' : 'Risco moderado · confiança média', 'Funcional → perna em 12 h (inferiores 55) e Jiu-Jitsu → costas em 12 h (pegada 90). ' + (st === 'alto' ? 'Recuperação baixa esta semana agrava.' : 'Com recuperação boa, o segundo é o que mais pesa.'))}
  ${actionCard('Proposta: mover Costas/bíceps para sábado e Perna para quarta de manhã', ['Funcional e Jiu-Jitsu <b>não se movem</b> (fixas, prioritárias).', 'Perna qua 07:00 → funcional qua 19:00 fica <b>depois</b> da perna (12 h, mas perna já feita).', 'Costas/bíceps sex → sáb 09:00 (38 h após o Jiu-Jitsu).', 'Mesmo número de sessões; volume de perna mantido.'], 'Aplicar reorganização')}`;
} });

journey({ id: 'planejamento', title: 'Planejamento integrado', group: 'Planejamento', states: ['padrão'], render() {
  return `<h1>Semana montada em volta das suas âncoras</h1><p class="muted small">Âncoras: Funcional ter/qui 19h (fixa) · Jiu-Jitsu seg 19h (fixa) · Futebol sáb (recreativa, pode faltar).</p>
  <div class="week">${WEEK.map((c) => `<div class="col"><h5>${c.d}</h5>${c.items.map(([f, t, s, o]) => evt(f, t, s, o)).join('')}</div>`).join('')}</div>
  ${callout('info', 'Como o Coach decidiu', 'Perna longe de funcional e futebol (≥ 36 h); puxadas longe do Jiu-Jitsu (≥ 36 h); cardio Z2 reduzido a 1×/sem porque luta + funcional já somam 58/100 de estímulo cardiovascular; natação mantida (objetivo declarado).')}
  <div class="grid3">${metric('4', '', 'Musculação')}${metric('4', '', 'Atividades externas')}${metric('1.180', 'au', 'Carga prevista', '<span class="tiny">≈ semana passada</span>')}</div>
  ${actionCard('Aplicar esta semana', ['Reprograma musculação (schedule_config) — <b>não</b> toca nas atividades externas.', 'Cardio recomendado: 1× Z2 30 min (era 2×).', 'Nutrição: qui e sáb marcados como dias de maior demanda (previsão, não gasto realizado).'])}`;
} });

journey({ id: 'sync', title: 'Diagnóstico de sincronização', group: 'Sistema', states: ['ok', 'permissão faltando', 'erro'], render(st) {
  const k = st === 'ok' ? 'ok' : st === 'erro' ? 'bad' : 'warn';
  return `<h1>Relógio e Health Connect</h1>
  ${callout(k, st === 'ok' ? 'Sincronizado há 12 min' : st === 'erro' ? 'Última tentativa falhou' : 'Falta permissão', st === 'ok' ? 'Changes API ativa · 3 novas, 1 atualizada, 0 excluídas na origem.' : st === 'erro' ? 'O Health Connect devolveu erro ao ler sessões de exercício. Tento de novo ao abrir o app; toque para tentar agora.' : 'Leitura em segundo plano não autorizada: só sincronizo quando o app está aberto. Também posso ler só os últimos 30 dias (histórico não autorizado).')}
  <div class="grid3">${metric('Zepp', '', 'App de origem', '<span class="tiny">com.huami.watch</span>')}${metric('Amazfit GTR 4', '', 'Dispositivo')}${metric('30', 'dias', 'Histórico disponível')}</div>
  <div class="card flat"><b>Permissões</b><table class="table"><tr><td>Sessões de exercício</td><td>${chip('ok', 'ok')}</td></tr><tr><td>Frequência cardíaca</td><td>${chip('ok', 'ok')}</td></tr><tr><td>Distância · calorias · elevação</td><td>${chip('ok', 'ok')}</td></tr><tr><td>Leitura em segundo plano</td><td>${st === 'permissão faltando' ? chip('faltando', 'warn') : chip('ok', 'ok')}</td></tr><tr><td>Histórico além de 30 dias</td><td>${chip('não pedida', 'info')}</td></tr></table></div>
  <div class="card flat"><b>O que o relógio envia e o que não envia</b><p class="small muted">Envia: tipo, horário, duração, FC, distância, calorias ativas, elevação, voltas (natação). Não envia: RPE, rounds de luta, tipo de aula, estilo de nado (neste modelo). O que não vem, você pode completar — nunca é inventado.</p></div>
  <div class="card flat"><b>Últimas 7 importações</b><table class="table"><tr><th>Quando</th><th>Tipo original</th><th>Virou</th></tr><tr><td>seg 19:05</td><td>MARTIAL_ARTS</td><td>Jiu-Jitsu (você)</td></tr><tr><td>qui 19:03</td><td>OTHER_WORKOUT "Treino funcional"</td><td>Funcional (título)</td></tr><tr><td>qua 06:40</td><td>SWIMMING_POOL</td><td>Natação piscina</td></tr><tr><td>qua 12:10</td><td>OTHER_WORKOUT</td><td>${chip('não identificada', 'warn')}</td></tr></table></div>
  <div class="row"><button class="btn primary" data-toast="Sincronizando…">Sincronizar agora</button><button class="btn" data-toast="Abrindo Health Connect">Abrir permissões</button></div>`;
} });

journey({ id: 'historico', title: 'Histórico multiesportivo', group: 'Sistema', states: ['padrão'], render() {
  return `<h1>Histórico</h1><div class="row">${chip('Todas', 'on')}${Object.entries(FAM).map(([k, v]) => chip(v, '', k)).join('')}</div><div class="row small muted" style="margin-top:6px">Origem: ${chip('relógio')}${chip('manual')}${chip('GPS Coach')} · Estado: ${chip('realizada')}${chip('a confirmar')}${chip('não realizada')}${chip('cancelada')}</div>
  <table class="table"><tr><th>Data</th><th>Atividade</th><th>Dur.</th><th>Carga</th><th>Origem</th><th>Estado</th></tr>
  ${[['01/12', 'Jiu-Jitsu (rola)', '62', '212', 'Zepp', 'ok|realizada'], ['29/11', 'Futebol', '85', '240', 'Samsung', 'ok|realizada'], ['27/11', 'Funcional', '54', '378', 'Mi Fitness', 'ok|realizada'], ['26/11', 'Natação piscina', '48', '158', 'Samsung', 'ok|realizada'], ['26/11', 'Não identificada', '40', '40', 'Mi Fitness', 'warn|a confirmar'], ['25/11', 'Boxe (sparring)', '60', '265', 'manual', 'ok|realizada'], ['20/11', 'Funcional (qui)', '—', '—', '—', 'bad|não realizada']].map(([d, a, m, l, o, s]) => { const [k, t] = s.split('|'); return `<tr><td>${d}</td><td>${a}</td><td>${m}</td><td>${l}</td><td>${o}</td><td>${chip(t, k)}</td></tr>`; }).join('')}</table>
  <p class="tiny">Exportar CSV (Web) · toque longo para ações (Android).</p>`;
} });

// ── shell ────────────────────────────────────────────────────────────────────
const GROUPS = ['Calendário', 'Atividades', 'Planejamento', 'Sistema'];
function params() { const [id, q] = location.hash.replace(/^#\//, '').split('?'); const st = new URLSearchParams(q || '').get('state'); return { id: id || 'calendario', st }; }
function go(id) { location.hash = `#/${id}`; }
function renderRail(cur) {
  $('#rail').innerHTML = GROUPS.map((g) => `<h4>${g}</h4>` + J.filter((j) => j.group === g).map((j) => `<a href="#/${j.id}" ${j.id === cur ? 'aria-current="page"' : ''}>${esc(j.title)}<small>${j.states.length} estado(s)</small></a>`).join('')).join('')
    + `<h4>Documentos</h4><a href="../18-APEX-UI-MOCKUPS.md">18 · especificação das telas</a><a href="../00-EXECUTIVE-SUMMARY.md">00 · sumário</a>`;
}
function render() {
  const { id, st } = params();
  const j = J.find((x) => x.id === id) || J[0];
  const state = st && j.states.includes(st) ? st : j.states[0];
  renderRail(j.id);
  $('#states').innerHTML = j.states.map((s) => `<button aria-pressed="${s === state}" data-state="${esc(s)}">${esc(s)}</button>`).join('');
  $('#screen').innerHTML = j.render(state);
  $('#screen').scrollTop = 0;
  const dev = $('#device'); dev.className = `device ${S.frame}`;
  const bb = $('#bottombar'); bb.hidden = S.frame !== 'android';
  bb.innerHTML = [['Hoje', 'calendario?state=dia'], ['Treino', 'planejamento'], ['Atividades', 'calendario'], ['Coach', 'interferencia'], ['Perfil', 'sync']].map(([l, h]) => `<button data-go="${h}" ${h.startsWith(j.id) ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  document.title = `${j.title} · Multisport`;
}
document.addEventListener('click', (e) => {
  const sb = e.target.closest('[data-state]'); if (sb) { const { id } = params(); location.hash = `#/${id}?state=${encodeURIComponent(sb.dataset.state)}`; return; }
  const g = e.target.closest('[data-go]'); if (g && g.dataset.go) { closeSheet(true); go(g.dataset.go); return; }
  const t = e.target.closest('[data-toast]'); if (t) { toast(t.dataset.toast); return; }
  const th = e.target.closest('.theme-btn'); if (th) { setTheme(th.dataset.theme); return; }
  const f = e.target.closest('.frame-btn'); if (f) { S.frame = f.dataset.frame; localStorage.setItem('ms-frame', S.frame); document.querySelectorAll('.frame-btn').forEach((b) => b.setAttribute('aria-pressed', b === f)); render(); return; }
  const c = e.target.closest('.chip'); if (c && !c.closest('.table') && c.closest('.field,.row')) { const grp = c.parentElement; if (grp && grp.querySelectorAll('.chip.on').length <= 1 && grp.classList.contains('row')) grp.querySelectorAll('.chip').forEach((x) => x.classList.remove('on')); c.classList.toggle('on'); }
  const r = e.target.closest('.rpe button'); if (r) { r.parentElement.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }); r.classList.add('on'); r.setAttribute('aria-pressed', 'true'); }
});
/* Tema: Volt é a identidade atual (logo Anilhas, commit 07b4c0e); 'ember' (laranja) fica só para comparação. */
function setTheme(t) { const v = t === 'ember' ? 'ember' : 'volt'; document.documentElement.dataset.theme = v === 'ember' ? 'ember' : ''; document.querySelectorAll('.theme-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === v))); try { localStorage.setItem('ms-theme', v); } catch { /* sem storage */ } }
(() => { let t = new URLSearchParams(location.search).get('theme'); if (!t) { try { t = localStorage.getItem('ms-theme'); } catch { /* */ } } setTheme(t); })();
window.addEventListener('hashchange', render);
document.querySelectorAll('.frame-btn').forEach((b) => b.setAttribute('aria-pressed', b.dataset.frame === S.frame));
render();
