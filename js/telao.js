/* Palco Premiado — Telão */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var VISTAS = ['vEspera', 'vSorteando', 'vRevelado', 'vEncerrado', 'vInicio'];

  var seqAnimando = -1;     // sorteio cuja roleta está rodando
  var seqRevelado = -1;     // sorteio cujo confete já disparou
  var rafRoleta = 0;
  var timerParada = 0, timerRevela = 0;

  function mostrar(id) {
    VISTAS.forEach(function (v) { document.getElementById(v).classList.toggle('ativa', v === id); });
  }

  /** Reduz a fonte até o texto caber na largura disponível. */
  function caber(el, maxVw) {
    var px = window.innerWidth * maxVw / 100;
    var min = window.innerWidth * 0.025;
    el.style.fontSize = px + 'px';
    var limite = window.innerWidth * 0.9;
    var guarda = 0;
    while (el.scrollWidth > limite && px > min && guarda++ < 80) {
      px *= 0.94;
      el.style.fontSize = px + 'px';
    }
  }

  function render() {
    var e = PP.estado;
    var fase = PP.faseVisivel();
    var s = PP.sorteio(e.palco.sorteioId);
    var b = PP.base(e.palco.baseId);
    var atual = PP.premioAtual();

    if (fase === 'sorteando' && s) {
      if (seqAnimando !== e.palco.seq) iniciarRoleta(s);
      mostrar('vSorteando');
      return;
    }
    pararRoleta();

    if (fase === 'revelado' && s) {
      mostrarGanhador(s, e.palco.seq);
      return;
    }

    if (!e.premios.length || !b) {
      // o telão não mostra instruções nem contagens: o público vê só o "Já já tem sorteio!"
      mostrar('vInicio');
      return;
    }

    if (!atual) { mostrarEncerrado(); return; }

    $('#esperaPremio').textContent = atual.nome;
    mostrar('vEspera');
  }


  /* ---------------- roleta ---------------- */
  function iniciarRoleta(s) {
    var e = PP.estado;
    seqAnimando = e.palco.seq;
    $('#sorteandoPremio').textContent = s.premio_nome;

    var nomes = PP.elegiveis(s.base_id).map(function (p) { return p.nome; });
    if (nomes.length < 8) nomes = nomes.concat(PP.participantes(s.base_id).map(function (p) { return p.nome; }));
    if (!nomes.length) nomes = [s.nome];

    // fita: nomes aleatórios, o ganhador na penúltima posição (fica no meio da janela de 3)
    var tamanho = 46;
    var fita = [];
    var anterior = '';
    for (var i = 0; i < tamanho - 2; i++) {
      var n = nomes[Math.floor(Math.random() * nomes.length)];
      if (n === anterior && nomes.length > 1) n = nomes[(nomes.indexOf(n) + 1) % nomes.length];
      fita.push(n); anterior = n;
    }
    fita.push(s.nome);
    fita.push(nomes[Math.floor(Math.random() * nomes.length)]);

    var el = $('#roletaFita');
    el.innerHTML = fita.map(function (n) { return '<div>' + esc(PP.nomeBonito(n)) + '</div>'; }).join('');
    el.classList.remove('parou');
    var alvo = el.children[fita.length - 2];
    alvo.classList.add('alvo');
    var dur = (Number(e.config.duracao) || 6) * 1000;
    var pausa = Math.min(1100, dur * 0.2);        // tempo parado no ganhador antes da revelação
    var giro = dur - pausa;
    var inicio = e.palco.inicio;

    // offsetTop/offsetHeight ignoram transforms (a tela entra com leve escala),
    // então o ganhador para exatamente no centro da janela de 3 linhas
    function posicao(p) {
      var destino = alvo.offsetTop - alvo.offsetHeight;
      el.style.transform = 'translateY(' + (-destino * (1 - Math.pow(1 - p, 4))) + 'px)';
    }
    cancelAnimationFrame(rafRoleta);
    clearTimeout(timerParada); clearTimeout(timerRevela);
    (function quadro() {
      var p = Math.min(1, (Date.now() - inicio) / giro);
      posicao(p);
      if (p < 1) rafRoleta = requestAnimationFrame(quadro);
    })();
    // a parada e a revelação usam relógio próprio (não dependem da taxa de quadros)
    timerParada = setTimeout(function () {
      cancelAnimationFrame(rafRoleta);
      posicao(1);
      el.classList.add('parou');
    }, Math.max(0, inicio + giro - Date.now()));
    timerRevela = setTimeout(function () { rafRoleta = 0; render(); }, Math.max(0, inicio + dur - Date.now()) + 60);
  }
  function pararRoleta() {
    clearTimeout(timerParada); clearTimeout(timerRevela);
    if (rafRoleta) cancelAnimationFrame(rafRoleta);
    rafRoleta = 0;
    seqAnimando = -1;
  }

  /* ---------------- ganhador ---------------- */
  function mostrarGanhador(s, seq) {
    var nome = $('#reveladoNome');
    nome.textContent = PP.nomeBonito(s.nome);
    $('#reveladoDetalhe').textContent = PP.detalheBonito(s.detalhe);
    $('#reveladoPremio').textContent = s.premio_nome;
    var vista = $('#vRevelado');
    vista.classList.toggle('ausente', s.status === 'ausente');
    $('#reveladoSobre').textContent = s.status === 'ausente' ? 'Ausente' : (s.status === 'cancelado' ? 'Sorteio cancelado' : 'Parabéns!');
    mostrar('vRevelado');
    caber(nome, 9);
    if (seqRevelado !== seq && s.status === 'ganhador') {
      seqRevelado = seq;
      confete();
    }
  }

  function mostrarEncerrado() {
    var ganh = PP.estado.sorteios.filter(function (s) { return s.status === 'ganhador'; });
    var lista = $('#listaGanhadores');
    lista.classList.toggle('compacta', ganh.length > 12);
    lista.innerHTML = ganh.map(function (s) {
      return '<li><strong>' + esc(PP.nomeBonito(s.nome)) + '</strong><span>' + esc(s.premio_nome) +
        (s.detalhe ? ' · ' + esc(PP.detalheBonito(s.detalhe)) : '') + '</span></li>';
    }).join('');
    mostrar('vEncerrado');
  }

  /* ---------------- confete (quadradinhos do símbolo UniFECAF) ---------------- */
  var CORES = ['#95de68', '#17a460', '#0e77cc', '#00b1d2', '#f2cb0a', '#ffffff', '#0145a8'];
  function confete() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var cv = $('#confete'), ctx = cv.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var W = innerWidth, H = innerHeight;
    var pecas = [];
    function lote(x, dir) {
      for (var i = 0; i < 110; i++) {
        var ang = (-Math.PI / 2) + dir * (Math.random() * 0.9 + 0.1);
        var v = (Math.random() * 0.55 + 0.6) * H * 0.028;
        pecas.push({
          x: x, y: H * 0.95, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v,
          t: (Math.random() * 0.6 + 0.6) * W * 0.011, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
          c: CORES[Math.floor(Math.random() * CORES.length)], f: Math.random() * Math.PI * 2
        });
      }
    }
    lote(W * 0.08, 1); lote(W * 0.92, -1);
    var inicio = performance.now();
    (function quadro(agora) {
      var dt = Math.min(2, (agora - (quadro.ult || agora)) / 16.67); quadro.ult = agora;
      ctx.clearRect(0, 0, W, H);
      var vivos = 0;
      pecas.forEach(function (p) {
        p.vy += 0.32 * dt; p.vx *= 0.992; p.vy *= 0.992;
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.f += 0.15 * dt;
        if (p.y > H + 40) return;
        vivos++;
        var giro = Math.abs(Math.cos(p.f));
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, giro * 0.8 + 0.2);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.t / 2, -p.t / 2, p.t, p.t);
        ctx.restore();
      });
      if (vivos && agora - inicio < 9000) requestAnimationFrame(quadro);
      else ctx.clearRect(0, 0, W, H);
    })(inicio);
  }

  /* ---------------- teclado e tela cheia ---------------- */
  var timerAviso;
  function avisar(msg) {
    var a = $('#tAviso');
    a.textContent = msg; a.classList.add('visivel');
    clearTimeout(timerAviso);
    timerAviso = setTimeout(function () { a.classList.remove('visivel'); }, 5000);
  }
  function telaCheia() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(function () { /* ignora */ });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var fase = PP.faseVisivel();
    try {
      // telão remoto só mostra: sortear, ausente e limpar ficam no Controle
      if (remoto && (ev.code === 'Space' || ev.key === 'a' || ev.key === 'A' || (ev.key === 'Escape' && $('#ajuda').hidden))) return;
      if (ev.code === 'Space') {
        ev.preventDefault();
        if (fase !== 'sorteando') PP.sortear();
      } else if (ev.key === 'a' || ev.key === 'A') {
        if (fase === 'revelado') PP.ausenteESortearDeNovo();
      } else if (ev.key === 'f' || ev.key === 'F') telaCheia();
      else if (ev.key === 'h' || ev.key === 'H' || ev.key === '?') $('#ajuda').hidden = !$('#ajuda').hidden;
      else if (ev.key === 'Escape') {
        if (!$('#ajuda').hidden) $('#ajuda').hidden = true;
        else if (fase === 'revelado') PP.voltarParaEspera();
      }
    } catch (e) { avisar(e.message); }
    render();
  });
  document.addEventListener('dblclick', telaCheia);

  var timerCursor;
  document.addEventListener('mousemove', function () {
    document.body.classList.remove('cursor-oculto');
    clearTimeout(timerCursor);
    timerCursor = setTimeout(function () { document.body.classList.add('cursor-oculto'); }, 2500);
  });

  window.addEventListener('resize', function () {
    if (PP.faseVisivel() === 'revelado') caber($('#reveladoNome'), 9);
  });

  /* ---------------- telão remoto (telao.html?remoto) ---------------- */
  // Outro computador: consulta o Apps Script a cada segundo e espelha o palco publicado pelo Controle.
  // A roleta começa quando o sorteio chega aqui (usa só o relógio do servidor, não o do outro computador).
  var remoto = /[?&]remoto\b/.test(location.search);
  var CHAVE_REMOTO = 'palco-premiado:remoto';
  function iniciarRemoto() {
    // URL e chave ficam guardadas à parte: abrir o Controle aqui publicaria outro palco e brigaria com o seu
    var cfg = {};
    try { cfg = JSON.parse(localStorage.getItem(CHAVE_REMOTO) || '{}'); } catch (e) { /* pede de novo */ }
    if (!cfg.apiUrl || !cfg.chave) {
      cfg = {
        apiUrl: (prompt('Telão remoto: cole a URL do App da Web (termina em /exec)') || '').trim(),
        chave: (prompt('Telão remoto: cole a chave de acesso') || '').trim()
      };
      if (!cfg.apiUrl || !cfg.chave) { avisar('Telão remoto sem URL e chave. Recarregue a página para tentar de novo.'); return; }
      localStorage.setItem(CHAVE_REMOTO, JSON.stringify(cfg));
    }
    PP.ativarRemoto(cfg);
    var ultimoSeq = null, inicioLocal = 0, falhas = 0, parar = false;
    (function consultar() {
      PP.api('palco').then(function (r) {
        falhas = 0;
        document.body.classList.remove('sem-sinal');
        if (!r.palco) return;
        var retrato = JSON.parse(r.palco.retrato);
        if (retrato.palco.seq !== ultimoSeq) {
          ultimoSeq = retrato.palco.seq;
          // sorteio recém-chegado roda a roleta inteira; se o telão abriu bem depois, vai direto ao ganhador
          var passou = Math.max(0, r.agora - r.palco.recebidoEm);
          var dur = (Number(retrato.config && retrato.config.duracao) || 6) * 1000;
          inicioLocal = passou < dur ? Date.now() : Date.now() - passou;
        }
        retrato.palco.inicio = inicioLocal;
        PP.espelhar(retrato);
      }).catch(function (e) {
        if (/chave/i.test(e.message)) {   // chave errada: esquece e pede de novo ao recarregar
          localStorage.removeItem(CHAVE_REMOTO);
          parar = true;
          avisar('Telão remoto: chave inválida. Recarregue a página e digite de novo.');
        }
        if (++falhas >= 3) document.body.classList.add('sem-sinal');   // ponto discreto no rodapé
      }).finally(function () { if (!parar) setTimeout(consultar, 1000); });
    })();
  }

  PP.ouvir(render);
  render();
  if (remoto) iniciarRemoto();
  // relógio de segurança: garante a troca de fase mesmo sem eventos
  setInterval(function () { if (!rafRoleta) render(); }, 1000);
})();
