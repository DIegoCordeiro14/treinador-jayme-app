/* Coach EDN · Protótipo Exercise Motion (Fase 24) — sem build, sem rede.
   Simula o ExerciseMotionPlayer (08-EXERCISE-MOTION-ARCHITECTURE.md) com 2 quadros estáticos
   por exercício (free-exercise-db, domínio público) animados por crossfade/ping-pong.
   NÃO é a animação final. */
(function () {
  'use strict';

  var MEDIA = 'media/free-exercise-db/';

  // ---------- dados de exemplo (nomes/instruções em PT-BR escritos para o protótipo) ----------
  var EXERCISES = [
    { slug: 'supino-barra', name: 'Supino Reto (barra)', group: 'Peito', equip: 'Barra', level: 2, dir: 'Barbell_Bench_Press_-_Medium_Grip',
      primary: ['Peitoral maior'], secondary: ['Tríceps', 'Deltoide anterior'], angles: ['Frente', 'Lado'], offline: true, cached: true,
      alt: 'Atleta deitado no banco, barra desce controlada até o peito e sobe até estender os cotovelos.',
      steps: ['Deite no banco com os pés firmes no chão e as escápulas encaixadas.', 'Pegada um pouco mais larga que os ombros.', 'Desça a barra controlada até tocar de leve o peito.', 'Empurre até estender os cotovelos sem travar.'],
      tips: ['Mantenha os punhos neutros, alinhados ao antebraço.', 'Expire na subida.'], errors: ['Quicar a barra no peito.', 'Tirar o quadril do banco.'] },
    { slug: 'supino-halteres', name: 'Supino Reto com Halteres', group: 'Peito', equip: 'Halteres', level: 1, dir: 'Dumbbell_Bench_Press',
      primary: ['Peitoral maior'], secondary: ['Tríceps', 'Deltoide anterior'], angles: ['Frente'], offline: true, cached: true,
      alt: 'Atleta deitado, halteres descem ao lado do peito e sobem até se aproximarem acima do tronco.',
      steps: ['Sente com os halteres nas coxas e deite levando-os junto.', 'Desça os halteres até a altura do peito.', 'Suba sem bater um no outro.'],
      tips: ['Amplitude maior que na barra: respeite o ombro.'], errors: ['Abrir demais os cotovelos.'] },
    { slug: 'agachamento', name: 'Agachamento Livre', group: 'Pernas', equip: 'Barra', level: 3, dir: 'Barbell_Squat',
      primary: ['Quadríceps'], secondary: ['Glúteos', 'Isquiotibiais', 'Lombar'], angles: ['Lado'], offline: true, cached: true,
      alt: 'Atleta em pé com a barra nas costas, desce flexionando joelhos e quadril e volta a ficar em pé.',
      steps: ['Barra apoiada no trapézio, pés na largura dos ombros.', 'Desça empurrando o quadril para trás e os joelhos na linha dos pés.', 'Suba mantendo o tronco firme.'],
      tips: ['Olhe para um ponto fixo à frente.'], errors: ['Joelhos para dentro.', 'Calcanhar sair do chão.'] },
    { slug: 'remada-curvada', name: 'Remada Curvada', group: 'Costas', equip: 'Barra', level: 2, dir: 'Bent_Over_Barbell_Row',
      primary: ['Dorsal', 'Romboides'], secondary: ['Bíceps', 'Deltoide posterior'], angles: ['Lado'], offline: false, cached: false,
      alt: 'Atleta inclinado à frente puxa a barra em direção ao abdome e desce controlado.',
      steps: ['Tronco inclinado ~45°, coluna neutra.', 'Puxe a barra até o abdome levando os cotovelos para trás.', 'Desça controlado sem arredondar as costas.'],
      tips: ['Pense em levar os cotovelos ao teto.'], errors: ['Usar impulso do tronco.'] },
    { slug: 'rosca-direta', name: 'Rosca Direta', group: 'Braços', equip: 'Barra', level: 1, dir: 'Barbell_Curl',
      primary: ['Bíceps'], secondary: ['Antebraço'], angles: ['Frente'], offline: true, cached: false,
      alt: 'Atleta em pé flexiona os cotovelos levando a barra até a altura dos ombros e desce.',
      steps: ['Em pé, cotovelos junto ao tronco.', 'Flexione até a barra chegar perto dos ombros.', 'Desça controlado até estender.'],
      tips: ['Cotovelos fixos: só o antebraço se move.'], errors: ['Balançar o tronco.'] },
    { slug: 'elevacao-lateral', name: 'Elevação Lateral', group: 'Ombros', equip: 'Halteres', level: 1, dir: 'Side_Lateral_Raise',
      primary: ['Deltoide lateral'], secondary: [], angles: ['Frente'], offline: true, cached: false,
      alt: 'Atleta em pé eleva os halteres lateralmente até a linha dos ombros e desce.',
      steps: ['Leve inclinação à frente, cotovelos levemente flexionados.', 'Eleve até a altura dos ombros.', 'Desça em 2 segundos.'],
      tips: ['Mindinho um pouco acima do polegar no topo.'], errors: ['Encolher os ombros.'] },
    { slug: 'puxada-aberta', name: 'Puxada Aberta', group: 'Costas', equip: 'Cabo', level: 1, dir: 'Wide-Grip_Lat_Pulldown',
      primary: ['Dorsal'], secondary: ['Bíceps', 'Romboides'], angles: ['Frente'], offline: false, cached: false, lock: true,
      alt: 'Atleta sentado puxa a barra da polia alta até a parte de cima do peito e retorna.',
      steps: ['Pegada aberta, pronada.', 'Puxe até a barra chegar perto da clavícula.', 'Retorne controlado até estender.'],
      tips: ['Leve inclinação do tronco para trás, fixa.'], errors: ['Puxar atrás da nuca.'] },
    { slug: 'desenvolvimento', name: 'Desenvolvimento com Halteres', group: 'Ombros', equip: 'Halteres', level: 2, dir: 'Dumbbell_Shoulder_Press',
      primary: ['Deltoide anterior', 'Deltoide lateral'], secondary: ['Tríceps'], angles: ['Frente'], offline: true, cached: false,
      alt: 'Atleta sentado empurra os halteres da altura dos ombros até acima da cabeça e desce.',
      steps: ['Sentado com encosto, halteres na altura das orelhas.', 'Empurre até estender sem travar.', 'Desça até ~90°.'],
      tips: ['Não arqueie a lombar.'], errors: ['Descer demais com dor no ombro.'] },
    // sem mídia aprovada → o app mostra o que mostra hoje
    { slug: 'face-pull', name: 'Face Pull', group: 'Ombros', equip: 'Cabo', level: 1, noMotion: 'youtube',
      primary: ['Deltoide posterior'], secondary: ['Romboides'], steps: ['Corda na polia alta.', 'Puxe em direção ao rosto abrindo as mãos.'], tips: [], errors: [] },
    { slug: 'panturrilha', name: 'Panturrilha em Pé', group: 'Pernas', equip: 'Máquina', level: 1, noMotion: 'texto',
      primary: ['Gastrocnêmio'], secondary: ['Sóleo'], steps: ['Ponta dos pés no degrau.', 'Suba o máximo e desça abaixo da linha.'], tips: [], errors: [] }
  ];
  var BY = {};
  EXERCISES.forEach(function (e) { BY[e.slug] = e; });

  // ---------- estado global do protótipo ----------
  var sim = { reduced: false, offline: false, fail: false, desktop: false };
  var prefs = { rate: 1 };
  var cache = {};
  EXERCISES.forEach(function (e) { if (e.cached) cache[e.slug] = true; });
  var cleanups = [];
  var session = { start: null, exIndex: 0, done: {}, drop: false };
  var rest = { left: 0, total: 0, iv: null };

  var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  function reducedMotion() { return sim.reduced || mq.matches; }

  // ---------- helpers ----------
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v != null) el.setAttribute(k, v);
    });
    (children || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  function onCleanup(fn) { cleanups.push(fn); }
  function runCleanups() { cleanups.splice(0).forEach(function (f) { try { f(); } catch (e) { /* noop */ } }); }
  function fmt(s) { s = Math.max(0, Math.round(s)); return (s / 60 | 0) + ':' + ('0' + (s % 60)).slice(-2); }
  function toast(msg, ms) {
    var t = h('div', { class: 'toast', role: 'status' }, [msg]);
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2200);
  }
  function stars(n) { return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); }
  function muscleChips(ex) {
    var row = h('div', { class: 'muscles' });
    row.appendChild(h('span', { class: 'lab' }, ['Primários']));
    ex.primary.forEach(function (m) { row.appendChild(h('span', { class: 'chip primary-m' }, ['● ' + m])); });
    if (ex.secondary.length) {
      row.appendChild(h('span', { class: 'lab' }, ['Secundários']));
      ex.secondary.forEach(function (m) { row.appendChild(h('span', { class: 'chip secondary-m' }, ['○ ' + m])); });
    }
    return row;
  }
  function cloudLabel(ex) {
    if (ex.lock) return { txt: '🔒 só com internet', title: 'A licença desta mídia não permite cópia offline' };
    if (cache[ex.slug]) return { txt: '☁✓ offline', title: 'Disponível offline' };
    return { txt: '☁ não baixado', title: 'Será baixado no Wi-Fi' };
  }

  // ---------- componente: fallback de hoje (ExerciseMediaPlayer) ----------
  function todayFallback(ex, compact) {
    if (ex.noMotion === 'youtube') {
      return h('div', { class: 'motion' + (compact ? ' compact' : ''), role: 'group', 'aria-label': 'Demonstração em vídeo (YouTube): ' + ex.name }, [
        h('div', { class: 'state plain' }, [
          h('div', { class: 'ico' }, ['🎬']),
          h('p', {}, ['Capa do vídeo do YouTube (como hoje)']),
          h('button', { class: 'playbtn sm', 'aria-label': 'Reproduzir demonstração: ' + ex.name, onclick: function () { toast('No app real abre o iframe do YouTube dentro do app.'); } }, ['▶'])
        ]),
        h('span', { class: 'label' }, ['Toca aqui no app · usa dados móveis'])
      ]);
    }
    return h('div', { class: 'dashed', role: 'note' }, [h('span', {}, ['🎞']), h('span', {}, ['Demonstração em vídeo em produção para este exercício. Siga as instruções em texto.'])]);
  }

  // ---------- componente: ExerciseMotionPlayer (simulado) ----------
  // opts: variant 'full' | 'compact' | 'mini' ; autoplay ; forceState ; onFullscreen ; context (string) ; square
  function createMotion(ex, opts) {
    opts = opts || {};
    if (ex.noMotion) return { el: todayFallback(ex, opts.variant === 'compact'), setActive: function () {}, destroy: function () {}, state: 'no_media' };

    var variant = opts.variant || 'full';
    var root = h('div', { class: 'motion' + (variant === 'compact' ? ' compact' : '') + (opts.square ? ' square' : ''), role: 'group', tabindex: '0',
      'aria-label': 'Demonstração: ' + ex.name + ', ângulo ' + ex.angles[0].toLowerCase() });
    var f0 = h('img', { class: 'frame show', src: MEDIA + ex.dir + '/0.jpg', alt: '', draggable: 'false' });
    var f1 = h('img', { class: 'frame', src: MEDIA + ex.dir + '/1.jpg', alt: '', draggable: 'false' });
    root.appendChild(f0); root.appendChild(f1);
    var layer = h('div');
    root.appendChild(layer);

    var api = { el: root, state: 'loading', rate: prefs.rate, angle: ex.angles[0], loopIv: null, idleTo: null, destroyed: false, active: opts.autoplay !== false };
    var flip = false;

    function setRate(r) {
      api.rate = r; prefs.rate = r;
      root.classList.toggle('rate-half', r === 0.5);
      if (api.state === 'playing') startLoop();
      renderLayer();
    }
    function startLoop() {
      stopLoop();
      var period = api.rate === 0.5 ? 2200 : 1100;
      api.loopIv = setInterval(function () {
        flip = !flip;
        f0.classList.toggle('show', !flip);
        f1.classList.toggle('show', flip);
      }, period);
    }
    function stopLoop() { if (api.loopIv) { clearInterval(api.loopIv); api.loopIv = null; } }
    function go(state) {
      api.state = state;
      if (state === 'playing') startLoop(); else stopLoop();
      root.classList.toggle('greyed', state === 'offline_unavail');
      renderLayer();
      if (opts.onState) opts.onState(state);
      root.setAttribute('aria-label', 'Demonstração: ' + ex.name + ', ângulo ' + api.angle.toLowerCase() + (state === 'playing' ? ', tocando' : state === 'paused' ? ', pausada' : ''));
    }
    function toggle() { if (api.state === 'playing') go('paused'); else if (api.state === 'paused' || api.state === 'reduced') go('playing'); }
    function armIdle() {
      root.classList.remove('idle');
      clearTimeout(api.idleTo);
      if (api.state === 'playing' && variant !== 'mini') api.idleTo = setTimeout(function () { root.classList.add('idle'); }, 2200);
    }

    function ctlBar() {
      var bar = h('div', { class: 'controls' });
      bar.appendChild(h('button', { class: 'ctl', 'aria-label': api.state === 'playing' ? 'Pausar demonstração' : 'Tocar demonstração', onclick: function (e) { e.stopPropagation(); toggle(); } }, [api.state === 'playing' ? '❚❚' : '▶']));
      if (variant !== 'mini') {
        bar.appendChild(h('button', { class: 'ctl', 'aria-label': 'Velocidade meio', 'aria-pressed': String(api.rate === 0.5), title: 'Só disponível no formato em vídeo', onclick: function (e) { e.stopPropagation(); setRate(api.rate === 0.5 ? 1 : 0.5); } }, [api.rate === 0.5 ? '0,5×' : '1×']));
        ['Frente', 'Lado', 'Costas'].forEach(function (a) {
          var ok = ex.angles.indexOf(a) >= 0;
          bar.appendChild(h('button', { class: 'chip' + (api.angle === a ? ' on' : ''), disabled: !ok, 'aria-pressed': String(api.angle === a), title: ok ? 'Ângulo ' + a.toLowerCase() : 'Sem ângulo aprovado',
            onclick: function (e) { e.stopPropagation(); if (!ok) return; api.angle = a; flip = !flip; renderLayer(); toast('Ângulo ' + a.toLowerCase() + ' (no protótipo a imagem é a mesma)'); } }, [a]));
        });
        bar.appendChild(h('span', { class: 'spacer' }));
        if (opts.onFullscreen) bar.appendChild(h('button', { class: 'ctl', 'aria-label': 'Tela cheia', onclick: function (e) { e.stopPropagation(); opts.onFullscreen(); } }, ['⤢']));
        if (opts.onCollapse) bar.appendChild(h('button', { class: 'ctl', 'aria-label': 'Recolher demonstração', onclick: function (e) { e.stopPropagation(); opts.onCollapse(); } }, ['︿']));
      }
      return bar;
    }

    function renderLayer() {
      layer.innerHTML = '';
      var cl = cloudLabel(ex);
      var s = api.state;
      if (s === 'loading') {
        layer.appendChild(h('div', { class: 'bar', 'aria-hidden': 'true' }));
        layer.appendChild(h('span', { class: 'label' }, ['Carregando…']));
        layer.appendChild(h('span', { class: 'sr-only' }, ['Carregando demonstração']));
        return;
      }
      if (s === 'failed') {
        layer.appendChild(h('div', { class: 'state' }, [
          h('div', { class: 'ico' }, ['ⓘ']), h('p', {}, ['Animação indisponível agora.']),
          h('button', { class: 'btn sm', onclick: function (e) { e.stopPropagation(); boot(true); } }, ['Tentar de novo'])
        ]));
        layer.appendChild(h('span', { class: 'label' }, ['Imagem estática']));
        return;
      }
      if (s === 'offline_unavail') {
        layer.appendChild(h('div', { class: 'state' }, [
          h('div', { class: 'ico' }, ['☁⃠']), h('p', {}, ['Não disponível offline.']),
          ex.lock ? h('p', { class: 'tiny' }, ['Esta demonstração só funciona com internet (licença).'])
                  : h('button', { class: 'btn sm', onclick: function (e) { e.stopPropagation(); toast('Entra na fila: baixa quando houver Wi-Fi.'); } }, ['Baixar no Wi-Fi'])
        ]));
        return;
      }
      if (s === 'reduced') {
        layer.appendChild(h('div', { class: 'state' }, [
          h('button', { class: 'playbtn', 'aria-label': 'Tocar animação: ' + ex.name, onclick: function (e) { e.stopPropagation(); go('playing'); } }, ['▶']),
          h('p', {}, ['Imagem estática · movimento reduzido ativo'])
        ]));
        return;
      }
      // playing / paused
      layer.appendChild(h('button', { class: 'tap', 'aria-label': s === 'playing' ? 'Pausar demonstração' : 'Tocar demonstração', onclick: function (e) { e.stopPropagation(); toggle(); } }));
      if (s === 'paused') layer.appendChild(h('div', { class: 'center' }, [h('button', { class: 'playbtn' + (variant === 'mini' ? ' sm' : ''), 'aria-label': 'Tocar demonstração', onclick: function (e) { e.stopPropagation(); toggle(); } }, ['▶'])]));
      layer.appendChild(h('span', { class: 'label top right', title: cl.title }, [cl.txt]));
      if (variant === 'mini') layer.appendChild(h('span', { class: 'label top' }, [s === 'playing' ? '● loop' : api.angle]));
      if (variant !== 'mini') layer.appendChild(ctlBar());
      armIdle();
    }

    function boot(retry) {
      go('loading');
      if (sim.fail && !retry) { setTimeout(function () { if (!api.destroyed) go('failed'); }, 500); return; }
      if (sim.fail && retry) { setTimeout(function () { if (!api.destroyed) go('failed'); }, 700); return; }
      if (sim.offline && !cache[ex.slug]) { setTimeout(function () { if (!api.destroyed) go('offline_unavail'); }, 150); return; }
      var pending = 2, to = setTimeout(function () { if (!api.destroyed && api.state === 'loading') go('failed'); }, 6000);
      function ready() { if (--pending > 0) return; clearTimeout(to); if (api.destroyed) return;
        if (reducedMotion()) go('reduced'); else go(api.active ? 'playing' : 'paused'); }
      [f0, f1].forEach(function (img) { if (img.complete && img.naturalWidth) ready(); else { img.addEventListener('load', ready, { once: true }); img.addEventListener('error', function () { clearTimeout(to); go('failed'); }, { once: true }); } });
    }

    root.addEventListener('mousemove', armIdle);
    root.addEventListener('keydown', function (e) {
      if (e.key === ' ' || e.key === 'Enter') { if (e.target !== root) return; e.preventDefault(); toggle(); }
      else if (e.key.toLowerCase() === 's' && variant !== 'mini') setRate(api.rate === 0.5 ? 1 : 0.5);
      else if (e.key.toLowerCase() === 'f' && opts.onFullscreen) opts.onFullscreen();
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && ex.angles.length > 1) { var i = ex.angles.indexOf(api.angle); api.angle = ex.angles[(i + (e.key === 'ArrowRight' ? 1 : ex.angles.length - 1)) % ex.angles.length]; renderLayer(); }
    });
    var onVis = function () { if (document.hidden && api.state === 'playing') go('paused'); };
    document.addEventListener('visibilitychange', onVis);

    api.setActive = function (on) {
      api.active = on;
      if (on && (api.state === 'paused') && !reducedMotion()) go('playing');
      if (!on && api.state === 'playing') go('paused');
    };
    api.pause = function () { if (api.state === 'playing') go('paused'); };
    api.destroy = function () { api.destroyed = true; stopLoop(); clearTimeout(api.idleTo); document.removeEventListener('visibilitychange', onVis); };
    onCleanup(api.destroy);

    if (opts.forceState) {
      if (opts.forceState === 'loading') { go('loading'); }
      else if (opts.forceState === 'playing') { go('playing'); }
      else go(opts.forceState);
    } else boot(false);
    return api;
  }

  // ---------- regra "um loop por vez" ----------
  function listController() {
    var items = [], ratios = new Map(), activeEl = null, t = null;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { ratios.set(en.target, en.intersectionRatio); });
      clearTimeout(t); t = setTimeout(pick, 300);  // histerese
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    function pick(forceEl) {
      var best = forceEl || null, bestR = 0.5;
      if (!best) items.forEach(function (it) { var r = ratios.get(it.el) || 0; if (r >= bestR) { bestR = r; best = it.el; } });
      if (!best) return;
      if (best === activeEl) return;
      activeEl = best;
      items.forEach(function (it) { it.api.setActive(it.el === best); });
    }
    onCleanup(function () { io.disconnect(); clearTimeout(t); });
    return {
      add: function (el, api) { items.push({ el: el, api: api }); io.observe(el); api.setActive(false);
        // toque num card inativo só o ativa (não chega ao botão tocar/pausar); toque no ativo cai no tocar/pausar normal
        el.addEventListener('click', function (e) { if (activeEl !== el) { pick(el); e.stopPropagation(); } }, true); }
    };
  }

  // ---------- telas ----------
  var app = document.getElementById('app');
  var overlayRoot = document.getElementById('overlay-root');

  function screenBiblioteca() {
    var filter = 'Todos', onlyMotion = false;
    var wrap = h('div');
    function draw() {
      wrap.innerHTML = '';
      wrap.appendChild(h('div', { class: 'row between' }, [h('h1', { class: 'h1' }, ['Exercícios']), h('span', { class: 'muted small' }, [EXERCISES.filter(function (e) { return !e.noMotion; }).length + ' de ' + EXERCISES.length + ' com animação'])]));
      var filters = h('div', { class: 'filters', role: 'tablist' });
      ['Todos', 'Peito', 'Costas', 'Ombros', 'Pernas', 'Braços'].forEach(function (g) {
        filters.appendChild(h('button', { class: 'chip' + (filter === g ? ' on' : ''), role: 'tab', 'aria-selected': String(filter === g), onclick: function () { filter = g; draw(); } }, [g]));
      });
      wrap.appendChild(filters);
      var cb = h('input', { type: 'checkbox', id: 'only-motion' }); cb.checked = onlyMotion; cb.addEventListener('change', function () { onlyMotion = cb.checked; draw(); });
      wrap.appendChild(h('label', { class: 'row small muted', style: 'margin-bottom:10px' }, [cb, 'Só com animação']));
      var grid = h('div', { class: 'grid' });
      var ctl = listController();
      EXERCISES.filter(function (e) { return (filter === 'Todos' || e.group === filter) && (!onlyMotion || !e.noMotion); }).forEach(function (ex) {
        var m = createMotion(ex, { variant: 'mini', square: true, autoplay: false });
        var card = h('div', { class: 'excard', role: 'link', tabindex: '0', 'aria-label': ex.name + ', abrir detalhes',
          onclick: function (e) { if (e.target.closest('.motion')) return; location.hash = '#detalhes/' + ex.slug; },
          onkeydown: function (e) { if (e.key === 'Enter' && !e.target.closest('.motion')) location.hash = '#detalhes/' + ex.slug; } }, [
          m.el,
          h('div', { class: 'body' }, [
            h('p', { class: 'name' }, [ex.name]),
            h('div', { class: 'meta' }, [h('span', {}, [ex.group]), h('span', {}, ['·']), h('span', {}, [ex.equip]), h('span', {}, ['·']), h('span', { 'aria-label': 'nível ' + ex.level }, [stars(ex.level)])]),
            h('div', { class: 'foot' }, [h('span', { 'aria-label': 'favoritar' }, [ex.slug === 'supino-barra' ? '♥' : '♡']), h('span', {}, ['›'])])
          ])
        ]);
        grid.appendChild(card);
        if (!ex.noMotion) ctl.add(m.el, m);
      });
      wrap.appendChild(grid);
      wrap.appendChild(h('p', { class: 'tiny muted', style: 'margin-top:12px' }, ['Regra: só um card com loop por vez (o mais visível ou o tocado). Cards sem mídia aprovada mostram exatamente o componente de hoje.']));
    }
    draw();
    return wrap;
  }

  function screenDetalhes(slug) {
    var ex = BY[slug] || EXERCISES[0];
    var wrap = h('div');
    wrap.appendChild(h('div', { class: 'row between' }, [h('a', { class: 'back', href: '#biblioteca' }, ['‹ Voltar']), h('span', { class: 'row' }, [h('button', { class: 'btn ghost sm', 'aria-label': 'favoritar' }, ['♥']), h('button', { class: 'btn ghost sm', 'aria-label': 'mais opções' }, ['⋯'])])]));
    wrap.appendChild(h('h1', { class: 'h1' }, [ex.name]));
    var left = h('div'), right = h('div');
    var player = createMotion(ex, { variant: 'full', onFullscreen: function () { openFullscreen(ex, null); } });
    left.appendChild(player.el);
    if (!ex.noMotion) left.appendChild(h('p', { class: 'attrib' }, ['Fonte (protótipo): free-exercise-db, domínio público · v1 · ' + cloudLabel(ex).txt]));
    left.appendChild(h('p', { class: 'sr-only' }, [ex.alt || '']));
    right.appendChild(h('h2', { class: 'h2' }, ['Músculos']));
    right.appendChild(muscleChips(ex));
    right.appendChild(h('button', { class: 'btn sm', onclick: function () { toast('Abriria o mapa muscular (BottomSheet).'); } }, ['Ver mapa muscular']));
    var d1 = h('details', { open: true }, [h('summary', {}, ['Como executar']), h('ol', {}, ex.steps.map(function (s) { return h('li', {}, [s]); }))]);
    var d2 = h('details', {}, [h('summary', {}, ['Dicas']), h('ul', {}, (ex.tips.length ? ex.tips : ['—']).map(function (s) { return h('li', {}, [s]); }))]);
    var d3 = h('details', {}, [h('summary', {}, ['Erros comuns']), h('ul', {}, (ex.errors.length ? ex.errors : ['—']).map(function (s) { return h('li', {}, [s]); }))]);
    right.appendChild(h('div', { style: 'margin-top:10px' }, [d1, d2, d3]));
    right.appendChild(h('h2', { class: 'h2' }, ['Alternativas']));
    var alts = h('div', { class: 'alts' });
    EXERCISES.filter(function (e) { return e.group === ex.group && e.slug !== ex.slug; }).slice(0, 3).forEach(function (a) {
      alts.appendChild(h('a', { class: 'alt', href: '#detalhes/' + a.slug }, [a.noMotion ? h('span', { class: 'thumb', style: 'display:grid;place-items:center;color:#71717a' }, ['🎬']) : h('img', { class: 'thumb', src: MEDIA + a.dir + '/0.jpg', alt: '', loading: 'lazy' }), h('span', {}, [a.name])]));
    });
    right.appendChild(alts);
    right.appendChild(h('div', { style: 'margin-top:14px' }, [h('button', { class: 'btn primary', style: 'width:100%', onclick: function () { toast('Adicionado ao treino (simulação).'); } }, ['Adicionar ao treino'])]));
    wrap.appendChild(h('div', { class: 'two' }, [left, right]));
    return wrap;
  }

  var PLAN = ['supino-barra', 'supino-halteres', 'remada-curvada', 'elevacao-lateral'];
  function screenExecutar() {
    if (!session.start) session.start = Date.now();
    var wrap = h('div');
    var collapsed = false;
    var exSlug = PLAN[session.exIndex] || PLAN[0];
    var ex = BY[exSlug];
    var next = BY[PLAN[session.exIndex + 1]];
    var done = session.done[exSlug] || (session.done[exSlug] = [true, true, false, false]);

    var timerEl = h('span', { class: 'timer', 'aria-label': 'tempo de sessão' }, [fmt((Date.now() - session.start) / 1000)]);
    var iv = setInterval(function () { timerEl.textContent = fmt((Date.now() - session.start) / 1000); }, 1000);
    onCleanup(function () { clearInterval(iv); });
    wrap.appendChild(h('div', { class: 'exec-head' }, [h('a', { class: 'back', href: '#biblioteca' }, ['‹ Treino A']), h('span', {}, ['⏱ ', timerEl]), h('span', {}, [(session.exIndex + 1) + '/' + PLAN.length])]));

    var left = h('div'), right = h('div');
    var playerBox = h('div');
    var player;
    function drawPlayer() {
      playerBox.innerHTML = '';
      if (player) player.destroy();
      if (collapsed) {
        playerBox.appendChild(h('div', { class: 'collapse' }, [
          ex.noMotion ? h('span', { class: 'thumb sq', style: 'display:grid;place-items:center' }, ['🎬']) : h('img', { class: 'thumb sq', src: MEDIA + ex.dir + '/0.jpg', alt: '' }),
          h('span', { style: 'flex:1;font-weight:700' }, [ex.name]),
          h('button', { class: 'btn sm ghost', 'aria-label': 'Expandir demonstração', onclick: function () { collapsed = false; drawPlayer(); } }, ['﹀'])
        ]));
        return;
      }
      player = createMotion(ex, { variant: sim.desktop ? 'full' : 'compact', onFullscreen: function () { openFullscreen(ex, session.drop ? 'Drop set' : null); }, onCollapse: function () { collapsed = true; drawPlayer(); } });
      playerBox.appendChild(player.el);
    }
    drawPlayer();
    left.appendChild(playerBox);
    if (!sim.desktop) left.appendChild(h('p', { class: 'tiny muted', style: 'margin:4px 0 0' }, ['Toque = pausar · ︿ recolhe para 56 px · abre teclado = recolhe sozinho']));

    var dropBox = h('div');
    function drawDrop() {
      dropBox.innerHTML = '';
      if (session.drop) dropBox.appendChild(h('div', { class: 'warn', role: 'note', style: 'margin:8px 0' }, [h('span', { 'aria-hidden': 'true' }, ['⚠']), h('span', {}, [h('strong', {}, ['Drop set: ']), 'ao falhar, reduza ~20 % da carga e continue sem descanso. Máx. 2 reduções. A execução é a mesma.'])]));
    }
    drawDrop();
    left.appendChild(dropBox);
    left.appendChild(h('div', { class: 'row between', style: 'margin-top:8px' }, [h('strong', {}, [ex.name]), h('span', { class: 'small muted' }, ['Meta 4 × 8–10'])]));
    left.appendChild(muscleChips(ex));
    left.appendChild(h('details', {}, [h('summary', {}, ['Instruções']), h('ol', {}, ex.steps.map(function (s) { return h('li', {}, [s]); }))]));

    var table = h('table', { class: 'sets', 'aria-label': 'Registro de séries' });
    function drawTable() {
      table.innerHTML = '';
      table.appendChild(h('thead', {}, [h('tr', {}, [h('th', {}, ['Sér']), h('th', {}, ['Anterior']), h('th', {}, ['Carga kg']), h('th', {}, ['Reps']), h('th', {}, [''])])]));
      var tb = h('tbody');
      var cur = done.indexOf(false);
      var prev = ['60 × 10', '60 × 9', '60 × 8', '—'];
      for (var i = 0; i < done.length; i++) {
        var row = h('tr', { class: i === cur ? 'cur' : '' }, [
          h('td', {}, [String(i + 1)]), h('td', { class: 'prev' }, [prev[i] || '—']),
          h('td', {}, [h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'carga série ' + (i + 1), value: done[i] ? '62,5' : '' })]),
          h('td', {}, [h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'repetições série ' + (i + 1), value: done[i] ? String(10 - i) : '' })]),
          h('td', { class: 'done' }, [done[i] ? '✓' : '○'])
        ]);
        tb.appendChild(row);
      }
      if (session.drop) {
        tb.appendChild(h('tr', {}, [h('td', {}, [cur + '↓1']), h('td', {}), h('td', {}, [h('input', { type: 'text', value: '50', 'aria-label': 'carga redução 1' })]), h('td', {}, [h('input', { type: 'text', 'aria-label': 'reps redução 1' })]), h('td', { class: 'done' }, ['○'])]));
      }
      table.appendChild(tb);
      cta.textContent = cur < 0 ? (next ? 'Próximo exercício ›' : 'Finalizar treino') : '✓ Concluir série ' + (cur + 1);
    }
    var cta = h('button', { class: 'btn primary', onclick: concluir });
    function concluir() {
      var cur = done.indexOf(false);
      if (cur < 0) { if (next) { session.exIndex++; render(); } else { toast('Treino finalizado (simulação).'); } return; }
      done[cur] = true; drawTable();
      openRest(60, next);
    }
    drawTable();
    right.appendChild(table);
    var dropBtn = h('button', { class: 'btn sm', 'aria-pressed': String(session.drop), onclick: function () { session.drop = !session.drop; dropBtn.setAttribute('aria-pressed', String(session.drop)); drawDrop(); drawTable(); } }, ['Técnica: drop set']);
    right.appendChild(h('div', { class: 'row', style: 'margin-top:10px;flex-wrap:wrap' }, [
      h('button', { class: 'btn sm', onclick: function () { done.push(false); drawTable(); } }, ['+ Série extra']),
      h('button', { class: 'btn sm', onclick: function () { if (player) player.pause(); openSubstituir(ex, function () { if (player) player.setActive(true); }); } }, ['Substituir ⇄']),
      dropBtn
    ]));
    if (next) right.appendChild(h('div', { class: 'next' }, [next.noMotion ? h('span', { class: 'thumb', style: 'display:grid;place-items:center' }, ['🎬']) : h('img', { class: 'thumb', src: MEDIA + next.dir + '/0.jpg', alt: '', loading: 'lazy' }), h('div', {}, [h('div', { class: 'small muted' }, ['Próximo (pré-carregado)']), h('div', { style: 'font-weight:600' }, [next.name])])]));
    if (sim.desktop) right.appendChild(h('div', { style: 'margin-top:12px' }, [cta]));
    right.appendChild(h('p', { class: 'tiny muted', style: 'margin-top:10px' }, ['Atalhos no player: Espaço tocar/pausar · S velocidade · F tela cheia · ← → ângulo. Timer e séries não dependem do player: ligue "Forçar falha" e veja.']));

    wrap.appendChild(h('div', { class: 'exec' }, [left, right]));
    if (!sim.desktop) { var fixed = h('div', { class: 'fixed-cta' }, [cta]); wrap.appendChild(fixed); }
    return wrap;
  }

  function openRest(seconds, next) {
    rest.total = seconds; rest.left = seconds;
    var num = h('div', { class: 'inner' }, [fmt(rest.left)]);
    var ring = h('div', { class: 'ring', style: '--p:100%' }, [num]);
    var ov = h('div', { class: 'rest', role: 'dialog', 'aria-label': 'Descanso' }, [
      h('div', { class: 'muted small', style: 'letter-spacing:.2em' }, ['DESCANSO']), ring,
      h('div', { class: 'row' }, [h('button', { class: 'btn sm', onclick: function () { rest.left = Math.max(0, rest.left - 15); } }, ['−15 s']), h('button', { class: 'btn sm primary', onclick: close }, ['Pular']), h('button', { class: 'btn sm', onclick: function () { rest.left += 15; rest.total = Math.max(rest.total, rest.left); } }, ['+15 s'])]),
      next ? h('div', { class: 'card', style: 'width:100%;max-width:380px;text-align:left' }, [h('div', { class: 'small muted' }, ['Próximo']), h('div', { class: 'row', style: 'margin-top:6px' }, [next.noMotion ? h('span', { class: 'thumb lg', style: 'display:grid;place-items:center' }, ['🎬']) : h('img', { class: 'thumb lg', src: MEDIA + next.dir + '/0.jpg', alt: '' }), h('div', { style: 'flex:1' }, [h('div', { style: 'font-weight:700' }, [next.name]), h('div', { class: 'small muted' }, ['3 × 12 · anterior 14 kg'])])]),
        h('button', { class: 'btn sm', style: 'margin-top:8px', onclick: function () { openDemoSheet(next); } }, ['Ver demonstração ▸'])]) : null,
      h('p', { class: 'tiny muted' }, ['ⓘ O descanso continua contando enquanto a demonstração estiver aberta. Nenhum loop roda sozinho aqui: o timer é dono da tela.'])
    ]);
    function tick() {
      num.textContent = fmt(rest.left);
      ring.style.setProperty('--p', (rest.left / rest.total * 100) + '%');
      if (rest.left <= 0) { close(); return; }
      rest.left -= 1;
    }
    function close() { clearInterval(rest.iv); rest.iv = null; rest.left = 0; ov.remove(); }
    clearInterval(rest.iv); rest.iv = setInterval(tick, 1000); tick();
    overlayRoot.appendChild(ov);
  }

  function openDemoSheet(ex) {
    var restLab = h('span', { class: 'small muted' }, []);
    var iv = setInterval(function () { restLab.textContent = rest.iv ? 'Descanso ' + fmt(rest.left) : ''; }, 250);
    var p = createMotion(ex, { variant: 'full' });
    var scrim = h('div', { class: 'scrim', onclick: function (e) { if (e.target === scrim) close(); } }, [
      h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Demonstração: ' + ex.name }, [
        h('div', { class: 'handle' }), h('div', { class: 'row between' }, [h('strong', {}, [ex.name]), restLab, h('button', { class: 'btn sm ghost', 'aria-label': 'Fechar', onclick: close }, ['✕'])]),
        p.el, muscleChips(ex)
      ])
    ]);
    function close() { clearInterval(iv); p.destroy(); scrim.remove(); }
    overlayRoot.appendChild(scrim);
  }

  function openSubstituir(ex, onClose) {
    var ctl = listController();
    var list = h('div');
    var same = EXERCISES.filter(function (e) { return e.group === ex.group && e.slug !== ex.slug; });
    var others = EXERCISES.filter(function (e) { return e.group !== ex.group && !e.noMotion; });
    same.concat(others).slice(0, 3).forEach(function (c, i) {
      var m = createMotion(c, { variant: 'mini', square: true, autoplay: i === 0 });
      list.appendChild(h('div', { class: 'cand' }, [m.el, h('div', {}, [h('div', { style: 'font-weight:700' }, [c.name]), h('div', { class: 'small muted' }, [c.group + ' · ' + c.equip + ' · ' + stars(c.level)]), h('button', { class: 'btn sm primary', style: 'margin-top:6px', onclick: function () { toast('Substituído por ' + c.name + ' (simulação).'); close(); } }, ['Escolher'])])]));
      if (!c.noMotion) ctl.add(m.el, m);
    });
    var scrim = h('div', { class: 'scrim', onclick: function (e) { if (e.target === scrim) close(); } }, [
      h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Substituir exercício' }, [
        h('div', { class: 'handle' }), h('div', { class: 'row between' }, [h('strong', {}, ['Substituir "' + ex.name + '"']), h('button', { class: 'btn sm ghost', 'aria-label': 'Fechar', onclick: close }, ['✕'])]),
        h('p', { class: 'small muted', style: 'margin:2px 0 6px' }, ['Mesmo grupo · mesmo padrão de movimento · só o primeiro candidato toca']),
        list,
        h('div', { class: 'row', style: 'margin-top:10px;flex-wrap:wrap' }, [h('span', { class: 'small muted' }, ['Motivo:']), h('span', { class: 'chip' }, ['Dor']), h('span', { class: 'chip' }, ['Equipamento ocupado']), h('span', { class: 'chip' }, ['Outro'])])
      ])
    ]);
    function close() { scrim.remove(); if (onClose) onClose(); }
    overlayRoot.appendChild(scrim);
  }

  function openFullscreen(ex, context) {
    var p = createMotion(ex, { variant: 'full' });
    var restLab = h('span', { class: 'small muted' });
    var iv = setInterval(function () { restLab.textContent = rest.iv ? '⏱ Descanso ' + fmt(rest.left) : ''; }, 250);
    var ov = h('div', { class: 'full', role: 'dialog', 'aria-label': 'Tela cheia: ' + ex.name }, [
      h('div', { class: 'top' }, [h('button', { class: 'btn sm ghost', onclick: close }, ['✕ Fechar']), h('span', {}, [ex.name + ' · ' + ex.angles[0]]), context ? h('span', { style: 'color:#fde68a' }, ['⚠ ' + context]) : h('span')]),
      h('div', { class: 'stage' }, [p.el]),
      h('div', { class: 'bottom' }, [muscleChips(ex), h('div', { class: 'row between' }, [h('span', { class: 'tiny muted' }, ['Fonte (protótipo): free-exercise-db · Esc fecha · Espaço tocar/pausar · S velocidade']), restLab])])
    ]);
    function onKey(e) { if (e.key === 'Escape') close(); }
    function close() { clearInterval(iv); p.destroy(); ov.remove(); document.removeEventListener('keydown', onKey); }
    document.addEventListener('keydown', onKey);
    overlayRoot.appendChild(ov);
    setTimeout(function () { p.el.focus(); }, 50);
  }

  function screenOffline() {
    var used = 87, cap = 150, net = 'wifi';
    var wrap = h('div');
    wrap.appendChild(h('a', { class: 'back', href: '#biblioteca' }, ['‹ Ajustes']));
    wrap.appendChild(h('h1', { class: 'h1' }, ['Demonstrações offline']));
    var usage = h('div', { class: 'usage', role: 'progressbar', 'aria-valuenow': used, 'aria-valuemax': cap }, [h('i', { style: 'width:' + (used / cap * 100) + '%' })]);
    wrap.appendChild(h('div', { class: 'card' }, [
      h('div', { class: 'row between' }, [h('strong', {}, [used + ' MB de ' + cap + ' MB']), h('span', { class: 'small muted' }, ['42 exercícios offline'])]), usage,
      h('div', { class: 'row between', style: 'margin-top:8px;flex-wrap:wrap;gap:8px' }, [h('span', { class: 'small muted' }, ['Teto']), seg(['50 MB', '150 MB', '300 MB'], 1)]),
      h('div', { class: 'row between', style: 'margin-top:8px;flex-wrap:wrap;gap:8px' }, [h('span', { class: 'small muted' }, ['Baixar']), seg(['Só no Wi-Fi', 'Sempre', 'Nunca'], 0)])
    ]));
    if (sim.offline) wrap.appendChild(h('div', { class: 'warn', style: 'margin-top:10px' }, [h('span', {}, ['📶']), h('span', {}, ['Sem conexão — downloads pausados. O que já foi baixado continua disponível.'])]));
    var rows = [
      ['Treino de hoje', '8 · 2,4 MB', '✓ completo', 'Remover'],
      ['Semana (4 dias)', '31 · 9,8 MB', sim.offline ? '⏸ pausado (sem rede)' : '⟳ baixando 22/31 (Wi-Fi)', 'Pausar'],
      ['Favoritos', '12 · 3,6 MB', '✓ completo', 'Remover'],
      ['Recentes (30 dias)', '19 · 5,1 MB', '○ aguardando Wi-Fi', 'Baixar agora ⚠'],
      ['Planejados (14 dias)', '6 · 1,8 MB', '○ aguardando Wi-Fi', 'Baixar agora ⚠'],
      ['Ângulos extras', '—', 'sob demanda', null]
    ];
    var card = h('div', { class: 'card', style: 'margin-top:10px' });
    rows.forEach(function (r) {
      card.appendChild(h('div', { class: 'offrow' }, [h('div', {}, [h('div', { style: 'font-weight:600' }, [r[0]]), h('div', { class: 'st' }, [r[1] + ' · ' + r[2]])]), r[3] ? h('button', { class: 'btn sm', onclick: function () { toast(r[3].indexOf('Baixar') === 0 ? 'Fora do Wi-Fi: confirma usar dados móveis? (ConfirmDialog)' : r[3] + ' (simulação)'); } }, [r[3]]) : h('span')]));
    });
    wrap.appendChild(card);
    wrap.appendChild(h('p', { class: 'small muted', style: 'margin-top:10px' }, ['🔒 1 exercício não pode ficar offline por licença (Puxada Aberta).']));
    wrap.appendChild(h('button', { class: 'btn', style: 'width:100%;margin-top:6px;border-color:rgba(255,107,138,.4);color:#FF6B8A', onclick: function () { if (confirm('Limpar todas as demonstrações offline? Serão baixadas de novo quando houver Wi-Fi. Seus treinos e registros não são afetados.')) toast('Cache limpo (simulação).'); } }, ['Limpar tudo']));
    function seg(opts, on) { var s = h('div', { class: 'seg', role: 'radiogroup' }); opts.forEach(function (o, i) { s.appendChild(h('button', { class: i === on ? 'on' : '', role: 'radio', 'aria-checked': String(i === on), onclick: function () { Array.prototype.forEach.call(s.children, function (b, j) { b.classList.toggle('on', j === i); b.setAttribute('aria-checked', String(j === i)); }); } }, [o])); }); return s; }
    return wrap;
  }

  function screenEstados() {
    var ex = BY['supino-barra'];
    var wrap = h('div');
    wrap.appendChild(h('h1', { class: 'h1' }, ['Estados do player']));
    wrap.appendChild(h('p', { class: 'small muted' }, ['Todos os estados que o ExerciseMotionPlayer pode mostrar. Nenhum deles bloqueia timer, séries ou navegação. Em nenhum caso um poster aparece sem rótulo.']));
    var grid = h('div', { class: 'states' });
    function cell(title, el, note) { grid.appendChild(h('div', { class: 'card' }, [h('div', { class: 'row between' }, [h('strong', { class: 'small' }, [title])]), h('div', { style: 'margin:8px 0' }, [el]), note ? h('p', { class: 'tiny muted', style: 'margin:0' }, [note]) : null])); }
    cell('Carregando (poster + barra)', createMotion(ex, { forceState: 'loading' }).el, 'Sem spinner. 6 s sem resposta → Falha.');
    cell('Tocando (loop)', createMotion(ex, { variant: 'full', forceState: reducedMotion() ? 'reduced' : 'playing' }).el, 'Controles somem após 2 s; toque = pausar.');
    cell('Pausado', createMotion(ex, { variant: 'full', forceState: 'paused' }).el, 'Último quadro + botão grande.');
    cell('Falha (mp4 e webp falharam)', createMotion(ex, { forceState: 'failed' }).el, 'Poster + "Tentar de novo" + rótulo "Imagem estática".');
    cell('Movimento reduzido', createMotion(ex, { forceState: 'reduced' }).el, 'prefers-reduced-motion ou preferência do app.');
    cell('Offline sem cache', createMotion(BY['rosca-direta'], { forceState: 'offline_unavail' }).el, 'Explícito; oferece baixar no Wi-Fi.');
    cell('Offline, licença não permite', createMotion(BY['puxada-aberta'], { forceState: 'offline_unavail' }).el, 'offline_allowed = false → sem botão de download.');
    cell('Sem mídia aprovada (YouTube hoje)', todayFallback(BY['face-pull']), 'ExerciseMediaPlayer atual, sem mudança.');
    cell('Sem mídia nem vídeo (texto)', todayFallback(BY['panturrilha']), '"Demonstração em produção" como hoje.');
    wrap.appendChild(grid);
    return wrap;
  }

  // ---------- roteador ----------
  function render() {
    runCleanups();
    overlayRoot.innerHTML = '';
    if (rest.iv) { clearInterval(rest.iv); rest.iv = null; }
    var hash = location.hash.replace(/^#/, '') || 'biblioteca';
    var parts = hash.split('/');
    var name = parts[0];
    document.querySelectorAll('.demo-nav a').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === name); });
    app.innerHTML = '';
    var el;
    if (name === 'detalhes') el = screenDetalhes(parts[1]);
    else if (name === 'executar') el = screenExecutar();
    else if (name === 'offline') el = screenOffline();
    else if (name === 'estados') el = screenEstados();
    else el = screenBiblioteca();
    app.appendChild(el);
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', render);

  // toggles de simulação
  function bind(id, key) { var cb = document.getElementById(id); cb.addEventListener('change', function () { sim[key] = cb.checked; if (key === 'desktop') document.body.classList.toggle('desktop', cb.checked); render(); }); }
  bind('tg-reduced', 'reduced'); bind('tg-offline', 'offline'); bind('tg-fail', 'fail'); bind('tg-desktop', 'desktop');
  mq.addEventListener && mq.addEventListener('change', render);
  if (window.innerWidth >= 1024) { sim.desktop = true; document.body.classList.add('desktop'); document.getElementById('tg-desktop').checked = true; }

  render();
})();
