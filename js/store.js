/* Palco Premiado — núcleo compartilhado entre o Controle e o Telão.
 * Estado guardado no navegador (localStorage). As duas telas abertas no mesmo
 * computador conversam pelo evento "storage". A planilha (via Apps Script) é a
 * fonte oficial quando configurada; sem ela tudo funciona em modo local. */
(function () {
  'use strict';

  var KEY = 'palco-premiado:v1';
  var DURACAO_PADRAO = 6;

  function padrao() {
    return {
      config: { apiUrl: '', chave: '', ausentesVoltam: false, duracao: DURACAO_PADRAO },
      bases: [],      // {id, nome, tipo:'sympla'|'lista', evento, filtro_ingresso, so_checkin:'SIM'|'NAO', criado_em}
      premios: [],    // {id, nome, quantidade, ordem, ativo:'SIM'|'NAO'}
      listas: {},     // baseId -> [{id, nome, detalhe}]
      sympla: {},     // evento -> {participantes, ingressos, atualizadoEm}
      sorteios: [],   // ver novoSorteio()
      pendentes: [],  // ids de sorteios a enviar
      sujo: { bases: false, premios: false, listas: [] },
      palco: { baseId: '', premioId: '', fase: 'aguardando', sorteioId: '', inicio: 0, seq: 0 }
    };
  }

  function carregar() {
    var base = padrao();
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s) return base;
      Object.keys(base).forEach(function (k) {
        if (s[k] === undefined) return;
        if (k === 'config' || k === 'sujo' || k === 'palco') base[k] = Object.assign(base[k], s[k]);
        else base[k] = s[k];
      });
    } catch (e) { console.warn('Estado local ilegível, começando do zero.', e); }
    return base;
  }

  var estado = carregar();
  var ouvintes = [];
  var rede = { status: 'local', msg: '', ultimo: 0 };
  var remoto = false;   // telão de outro computador: só espelha o palco, nunca grava

  function emitir() { ouvintes.forEach(function (fn) { try { fn(estado); } catch (e) { console.error(e); } }); }
  function salvar() {
    if (remoto) { emitir(); return; }   // o espelho do outro computador nunca sobrescreve os dados daqui
    try { localStorage.setItem(KEY, JSON.stringify(estado)); }
    catch (e) { console.error('Não foi possível salvar no navegador', e); }
    emitir();
    publicarPalco();
  }
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || remoto) return;
    estado = carregar();
    emitir();
  });

  /* ---------------- utilidades ---------------- */

  function aleatorio(n) {
    // inteiro uniforme em [0, n) com aleatoriedade criptográfica (sem viés de módulo)
    if (n <= 0) throw new Error('lista vazia');
    var max = Math.floor(0x100000000 / n) * n;
    var buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= max);
    return buf[0] % n;
  }
  function uid(prefixo) {
    var b = new Uint8Array(6); crypto.getRandomValues(b);
    return (prefixo || '') + Array.prototype.map.call(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
  }
  function agoraTexto() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function normaliza(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  var MINUSCULAS = { da: 1, de: 1, di: 1, do: 1, das: 1, dos: 1, e: 1 };
  function nomeBonito(nome) {
    return String(nome || '').toLowerCase().replace(/\s+/g, ' ').trim().split(' ').map(function (p, i) {
      if (i > 0 && MINUSCULAS[p]) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    }).join(' ');
  }
  function detalheBonito(d) { return String(d || '').replace(/\s*\[\d+\]\s*$/, '').trim(); }

  /* ---------------- consultas ---------------- */

  function base(id) { return estado.bases.find(function (b) { return b.id === id; }) || null; }
  function premio(id) { return estado.premios.find(function (p) { return p.id === id; }) || null; }
  function sorteio(id) { return estado.sorteios.find(function (s) { return s.id === id; }) || null; }

  function premiosOrdenados() {
    return estado.premios.slice().sort(function (a, b) { return (Number(a.ordem) || 0) - (Number(b.ordem) || 0); });
  }

  /** Tipos de ingresso marcados na base. Gravado como lista JSON, porque os nomes do Sympla têm "|". */
  function filtrosIngresso(b) {
    var f = String(b.filtro_ingresso || '');
    if (!f) return [];
    if (f.charAt(0) === '[') { try { return JSON.parse(f); } catch (e) { /* cai no formato antigo */ } }
    // formato antigo "a|b|c": o split quebrava "Ingresso Único | Colaborador"; acha os nomes conhecidos inteiros
    var cache = estado.sympla[b.evento];
    var achados = ((cache && cache.ingressos) || []).map(function (i) { return i.nome; })
      .filter(function (n) { return ('|' + f + '|').indexOf('|' + n + '|') >= 0; });
    return achados.length ? achados : f.split('|').map(function (s) { return s.trim(); }).filter(Boolean);
  }

  /** Todos os participantes da base, já com filtros de ingresso e check-in. */
  function participantes(baseId) {
    var b = base(baseId);
    if (!b) return [];
    if (b.tipo === 'lista') return estado.listas[b.id] || [];
    var cache = estado.sympla[b.evento];
    var lista = (cache && cache.participantes) || [];
    var filtros = filtrosIngresso(b);
    var vistos = {};
    return lista.filter(function (p) {
      if (filtros.length && filtros.indexOf(p.ingresso) < 0) return false;
      if (b.so_checkin === 'SIM' && !p.checkin) return false;
      // a mesma pessoa com dois ingressos concorre uma vez só (o Sympla traz um registro por ingresso)
      var k = normaliza(p.nome);
      if (vistos[k]) return false;
      vistos[k] = true;
      return true;
    });
  }

  function idsForaDoSorteio(baseId) {
    var fora = {};
    estado.sorteios.forEach(function (s) {
      if (s.base_id !== baseId) return;
      if (s.status === 'ganhador' || (s.status === 'ausente' && !estado.config.ausentesVoltam)) {
        fora[s.participante_id] = true;
        fora['nome:' + normaliza(s.nome)] = true;
      }
    });
    return fora;
  }

  function elegiveis(baseId) {
    var fora = idsForaDoSorteio(baseId);
    var b = base(baseId);
    // no Sympla, quem ganhou com um ingresso não volta pelo outro ingresso
    var porNome = b && b.tipo === 'sympla';
    return participantes(baseId).filter(function (p) { return !fora[p.id] && !(porNome && fora['nome:' + normaliza(p.nome)]); });
  }

  function entregues(premioId) {
    return estado.sorteios.filter(function (s) { return s.premio_id === premioId && s.status === 'ganhador'; }).length;
  }
  function restantes(p) { return Math.max(0, (Number(p.quantidade) || 0) - entregues(p.id)); }
  function premiosAtivos() { return premiosOrdenados().filter(function (p) { return p.ativo !== 'NAO'; }); }
  function totalRestante() { return premiosAtivos().reduce(function (t, p) { return t + restantes(p); }, 0); }

  function premioAtual() {
    var escolhido = premio(estado.palco.premioId);
    if (escolhido && escolhido.ativo !== 'NAO' && restantes(escolhido) > 0) return escolhido;
    return premiosAtivos().find(function (p) { return restantes(p) > 0; }) || null;
  }

  /** Fase que as telas devem mostrar agora (a animação é calculada pelo relógio). */
  function faseVisivel() {
    var pal = estado.palco;
    if (pal.fase === 'sorteando') {
      var dur = (Number(estado.config.duracao) || DURACAO_PADRAO) * 1000;
      return Date.now() - pal.inicio < dur ? 'sorteando' : 'revelado';
    }
    return pal.fase;
  }

  /* ---------------- ações do sorteio ---------------- */

  function sortear(opcoes) {
    opcoes = opcoes || {};
    var b = base(estado.palco.baseId);
    if (!b) throw new Error('Escolha uma base antes de sortear.');
    var p = premioAtual();
    if (!p) throw new Error('Não há prêmios restantes. Cadastre ou reative um prêmio.');
    var pool = elegiveis(b.id);
    if (opcoes.excluir) pool = pool.filter(function (x) { return opcoes.excluir.indexOf(x.id) < 0; });
    if (!pool.length) throw new Error('Ninguém disponível nesta base. Atualize os participantes ou escolha outra base.');

    var g = pool[aleatorio(pool.length)];
    var s = {
      id: uid('s_'),
      data_hora: agoraTexto(),
      base_id: b.id, base_nome: b.nome,
      premio_id: p.id, premio_nome: p.nome,
      participante_id: g.id, nome: g.nome, detalhe: g.detalhe || '',
      status: 'ganhador',
      atualizado_em: agoraTexto()
    };
    estado.sorteios.push(s);
    marcarPendente(s.id);
    estado.palco = {
      baseId: b.id, premioId: p.id, fase: 'sorteando', sorteioId: s.id,
      inicio: Date.now(), seq: (estado.palco.seq || 0) + 1, concorrentes: pool.length
    };
    salvar();
    return s;
  }

  function mudarStatus(id, status) {
    var s = sorteio(id);
    if (!s) return;
    s.status = status;
    s.atualizado_em = agoraTexto();
    marcarPendente(id);
  }

  /** Ganhador não apareceu: registra ausência e sorteia de novo o mesmo prêmio. */
  function ausenteESortearDeNovo() {
    var s = sorteio(estado.palco.sorteioId);
    if (!s || s.status !== 'ganhador') throw new Error('Não há ganhador na tela para marcar como ausente.');
    mudarStatus(s.id, 'ausente');
    estado.palco.premioId = s.premio_id;
    try {
      return sortear({ excluir: [s.participante_id] });
    } catch (e) {
      estado.palco.fase = 'aguardando';
      salvar();
      throw e;
    }
  }

  /** Cancela o último sorteio (o prêmio volta para a fila e a pessoa volta para a base). */
  function desfazer() {
    var s = sorteio(estado.palco.sorteioId);
    if (!s) return;
    mudarStatus(s.id, 'cancelado');
    estado.palco.fase = 'aguardando';
    estado.palco.premioId = s.premio_id;
    estado.palco.sorteioId = '';
    salvar();
  }

  function voltarParaEspera() {
    estado.palco.fase = 'aguardando';
    salvar();
  }

  function escolherBase(id) { estado.palco.baseId = id; if (estado.palco.fase !== 'sorteando') estado.palco.fase = 'aguardando'; salvar(); }
  function escolherPremio(id) { estado.palco.premioId = id; estado.palco.fase = 'aguardando'; salvar(); }

  /* ---------------- cadastros ---------------- */

  function salvarBase(b) {
    if (!b.id) { b.id = uid('b_'); b.criado_em = agoraTexto(); estado.bases.push(b); }
    else {
      var i = estado.bases.findIndex(function (x) { return x.id === b.id; });
      if (i >= 0) estado.bases[i] = Object.assign(estado.bases[i], b); else estado.bases.push(b);
    }
    estado.sujo.bases = true;
    salvar(); sincronizarDepois();
    return b;
  }
  function removerBase(id) {
    estado.bases = estado.bases.filter(function (b) { return b.id !== id; });
    if (estado.listas[id]) { delete estado.listas[id]; marcarListaSuja(id); }
    if (estado.palco.baseId === id) estado.palco.baseId = '';
    estado.sujo.bases = true;
    salvar(); sincronizarDepois();
  }
  function salvarLista(baseId, itens) {
    estado.listas[baseId] = itens;
    marcarListaSuja(baseId);
    salvar(); sincronizarDepois();
  }
  function marcarListaSuja(id) { if (estado.sujo.listas.indexOf(id) < 0) estado.sujo.listas.push(id); }

  function salvarPremios(lista) {
    lista.forEach(function (p, i) { if (!p.id) p.id = uid('p_'); p.ordem = String(i + 1); });
    estado.premios = lista;
    estado.sujo.premios = true;
    salvar(); sincronizarDepois();
  }

  function liberarBase(baseId) {
    // apaga o histórico da base: todos voltam a concorrer.
    // Com planilha, apaga lá primeiro: se falhar, nada muda aqui (senão os ganhadores voltariam no próximo puxar).
    var limpo = estado.config.apiUrl ? naFila(function () { return api('limparSorteios', { baseId: baseId }); }) : Promise.resolve();
    return limpo.then(function () {
      estado.sorteios = estado.sorteios.filter(function (s) { return s.base_id !== baseId; });
      estado.pendentes = estado.pendentes.filter(function (id) { return sorteio(id); });
      if (sorteio(estado.palco.sorteioId) === null) { estado.palco.sorteioId = ''; estado.palco.fase = 'aguardando'; }
      salvar();
    });
  }

  function marcarPendente(id) { if (estado.pendentes.indexOf(id) < 0) estado.pendentes.push(id); }

  /** Lê texto colado (planilha, CSV ou um nome por linha). */
  function lerLista(texto) {
    var linhas = String(texto || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (!linhas.length) return [];
    var sep = linhas[0].indexOf('\t') >= 0 ? '\t' : (linhas[0].indexOf(';') >= 0 ? ';' : (linhas[0].indexOf(',') >= 0 ? ',' : null));
    var partir = function (l) { return sep ? partirLinha(l, sep) : [l]; };
    var cab = partir(linhas[0]).map(normaliza);
    var iNome = 0, iDet = 1, inicio = 0;
    var achaNome = cab.findIndex(function (c) { return c === 'nome' || c === 'name' || c === 'participante' || c === 'nome completo'; });
    if (achaNome >= 0) {
      iNome = achaNome; inicio = 1;
      iDet = cab.findIndex(function (c, i) { return i !== iNome && /polo|detalhe|unidade|curso|empresa|cidade|setor/.test(c); });
    }
    var vistos = {};
    var itens = [];
    linhas.slice(inicio).forEach(function (l) {
      var c = partir(l);
      var nome = (c[iNome] || '').trim();
      if (!nome) return;
      var det = iDet >= 0 ? (c[iDet] || '').trim() : '';
      var chave = normaliza(nome) + '|' + normaliza(det);
      if (vistos[chave]) return;
      vistos[chave] = true;
      itens.push({ id: 'l_' + hash(chave), nome: nome, detalhe: det });
    });
    return itens;
  }
  /** Separa uma linha de CSV respeitando aspas: "Silva, João" fica numa coluna só. */
  function partirLinha(l, sep) {
    var cols = [], atual = '', aspas = false;
    for (var i = 0; i < l.length; i++) {
      var ch = l[i];
      if (ch === '"') {
        if (aspas && l[i + 1] === '"') { atual += '"'; i++; } else aspas = !aspas;
      } else if (ch === sep && !aspas) { cols.push(atual.trim()); atual = ''; }
      else atual += ch;
    }
    cols.push(atual.trim());
    return cols;
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  /* ---------------- rede (Apps Script) ---------------- */

  function setRede(status, msg) { rede.status = status; rede.msg = msg || ''; emitir(); }

  function api(acao, dados) {
    var cfg = estado.config;
    if (!cfg.apiUrl) return Promise.reject(new Error('Planilha não configurada.'));
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, 45000);
    var corpo = Object.assign({ acao: acao, chave: cfg.chave }, dados || {});
    return fetch(cfg.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(corpo),
      signal: ctrl.signal,
      redirect: 'follow'
    }).then(function (r) {
      if (!r.ok) throw new Error('A planilha respondeu ' + r.status + '.');
      return r.json();
    }).then(function (j) {
      if (!j.ok) throw new Error(j.erro || 'Erro desconhecido.');
      return j;
    }).catch(function (e) {
      if (e.name === 'AbortError') throw new Error('A planilha demorou demais para responder.');
      if (e instanceof TypeError) throw new Error('Sem conexão com a planilha.');
      throw e;
    }).finally(function () { clearTimeout(t); });
  }

  var timerSync = null;
  function sincronizarDepois() {
    if (!estado.config.apiUrl) return;
    clearTimeout(timerSync);
    timerSync = setTimeout(sincronizar, 600);
  }

  // Uma conversa com a planilha por vez: ler o estado enquanto um envio ainda está
  // a caminho trazia a versão antiga e apagava a edição recém-feita (ex.: a base do Sympla).
  var fila = Promise.resolve();
  function naFila(fn) {
    var p = fila.then(fn);
    fila = p.catch(function () {});
    return p;
  }

  /** Envia o que mudou aqui (cadastros e sorteios pendentes). */
  function sincronizar() {
    if (!estado.config.apiUrl) { setRede('local'); return Promise.resolve(); }
    // se já há um envio esperando a vez, ele leva tudo: não empilha um por timer com a rede lenta
    if (!envioEsperando) envioEsperando = naFila(function () { envioEsperando = null; return enviar(); });
    return envioEsperando;
  }
  var envioEsperando = null;
  function enviar() {
    var passos = Promise.resolve();
    // Cada marca de "falta enviar" só é apagada se o dado não mudou durante o envio;
    // se mudou, continua marcado e sai no próximo envio.
    var igual = function (a, b) { return JSON.stringify(a) === b; };
    if (estado.sujo.bases) passos = passos.then(function () {
      var envio = JSON.stringify(estado.bases);
      return api('salvarBases', { bases: estado.bases }).then(function () {
        if (igual(estado.bases, envio)) estado.sujo.bases = false;
      });
    });
    if (estado.sujo.premios) passos = passos.then(function () {
      var envio = JSON.stringify(estado.premios);
      return api('salvarPremios', { premios: estado.premios }).then(function () {
        if (igual(estado.premios, envio)) estado.sujo.premios = false;
      });
    });
    estado.sujo.listas.slice().forEach(function (id) {
      passos = passos.then(function () {
        var itens = estado.listas[id] || [], envio = JSON.stringify(itens);
        return api('salvarLista', { baseId: id, itens: itens }).then(function () {
          if (igual(estado.listas[id] || [], envio)) estado.sujo.listas = estado.sujo.listas.filter(function (x) { return x !== id; });
        });
      });
    });
    if (estado.pendentes.length) passos = passos.then(function () {
      var regs = estado.pendentes.map(sorteio).filter(Boolean);
      var envio = {};
      regs.forEach(function (s) { envio[s.id] = JSON.stringify(s); });
      return api('registrar', { sorteios: regs }).then(function () {
        estado.pendentes = estado.pendentes.filter(function (id) {
          var s = sorteio(id);
          return s && !igual(s, envio[id]);
        });
      });
    });
    return passos.then(function () {
      rede.ultimo = Date.now();
      salvar();
      setRede('online');
    }).catch(function (e) {
      salvar();
      setRede('erro', e.message);
    });
  }

  /** Traz da planilha bases, prêmios, listas e histórico (o que não estiver pendente aqui). */
  function puxar() {
    if (!estado.config.apiUrl) return Promise.resolve();
    return naFila(function () { return enviar().then(function () {
      if (rede.status === 'erro') return;
      return api('estado').then(function (r) {
        if (!estado.sujo.bases) estado.bases = r.bases || [];
        if (!estado.sujo.premios) estado.premios = r.premios || [];
        var listas = r.listas || {};
        Object.keys(estado.listas).forEach(function (id) { if (estado.sujo.listas.indexOf(id) >= 0) listas[id] = estado.listas[id]; });
        estado.listas = listas;

        var locais = {};
        estado.sorteios.forEach(function (s) { locais[s.id] = s; });
        var mesclados = (r.sorteios || []).map(function (rs) {
          var l = locais[rs.id];
          if (l && estado.pendentes.indexOf(l.id) >= 0) return l;
          return rs;
        });
        var doServidor = {};
        mesclados.forEach(function (s) { doServidor[s.id] = true; });
        estado.pendentes.forEach(function (id) { if (!doServidor[id] && locais[id]) mesclados.push(locais[id]); });
        estado.sorteios = mesclados;
        rede.ultimo = Date.now();
        salvar();
        setRede('online');
      });
    }); }).catch(function (e) { setRede('erro', e.message); });
  }

  function atualizarSympla(evento) {
    return api('sympla', { evento: evento }).then(function (r) {
      estado.sympla[evento] = { participantes: r.participantes, ingressos: r.ingressos, atualizadoEm: r.atualizadoEm };
      salvar();
      setRede('online');
      return r;
    });
  }

  /* ---------------- telão remoto (via Apps Script) ---------------- */

  /** Só o que o telão precisa para desenhar: palco, prêmios, ganhadores e até ~150 nomes para a roleta. */
  function retratoPalco() {
    var b = base(estado.palco.baseId);
    var listas = {};
    if (b) {
      var eleg = elegiveis(b.id), passo = Math.max(1, Math.ceil(eleg.length / 150));
      listas[b.id] = [];
      for (var i = 0; i < eleg.length; i += passo) listas[b.id].push({ id: eleg[i].id, nome: eleg[i].nome });
    }
    return {
      config: { duracao: estado.config.duracao },
      palco: estado.palco,
      premios: estado.premios.map(function (p) { return { id: p.id, nome: p.nome, quantidade: p.quantidade, ordem: p.ordem, ativo: p.ativo }; }),
      bases: b ? [{ id: b.id, nome: b.nome, tipo: 'lista' }] : [],
      listas: listas,
      sorteios: estado.sorteios.filter(function (s) { return s.status === 'ganhador' || s.id === estado.palco.sorteioId; })
        .map(function (s) {
          return { id: s.id, base_id: s.base_id, premio_id: s.premio_id, premio_nome: s.premio_nome,
            participante_id: s.participante_id, nome: s.nome, detalhe: s.detalhe, status: s.status };
        })
    };
  }

  // um envio por vez; se o palco mudar no meio, manda o mais novo quando o atual terminar
  var palcoEnviado = '', palcoEnviando = false, palcoDeNovo = false;
  function publicarPalco() {
    if (remoto || !estado.config.apiUrl) return;
    var r = JSON.stringify(retratoPalco());
    if (r === palcoEnviado) return;
    if (palcoEnviando) { palcoDeNovo = true; return; }
    palcoEnviando = true;
    api('palcoSet', { retrato: r }).then(function () { palcoEnviado = r; })
      .catch(function (e) { console.warn('Telão remoto: palco não enviado', e.message); })
      .finally(function () {
        palcoEnviando = false;
        if (palcoDeNovo) { palcoDeNovo = false; publicarPalco(); }
      });
  }
  /** Reenvia mesmo sem mudança (o cache do Apps Script pode ter expirado ou um envio falhou). */
  function republicarPalco() { palcoEnviado = ''; publicarPalco(); }

  /** Liga o modo telão remoto: começa vazio (ignora os dados deste navegador) e nunca grava nem publica. */
  function ativarRemoto(cfg) {
    remoto = true;
    estado = padrao();
    estado.config = Object.assign(estado.config, cfg);
    emitir();
  }

  /** Telão remoto: troca o estado em memória pelo retrato recebido, sem gravar neste navegador. */
  function espelhar(retrato) {
    remoto = true;
    var cfg = estado.config;
    estado = Object.assign(padrao(), retrato);
    estado.config = Object.assign({}, cfg, { duracao: (retrato.config && retrato.config.duracao) || cfg.duracao });
    emitir();
  }

  /* ---------------- backup ---------------- */

  function exportar() { return JSON.stringify(estado, null, 2); }
  function importar(texto) {
    var s = JSON.parse(texto);
    if (!s || !Array.isArray(s.sorteios)) throw new Error('Arquivo de backup inválido.');
    localStorage.setItem(KEY, JSON.stringify(s));
    estado = carregar();
    salvar();
  }
  function zerarLocal() { localStorage.removeItem(KEY); estado = carregar(); salvar(); }

  function definirConfig(parcial) {
    estado.config = Object.assign(estado.config, parcial);
    salvar();
  }

  window.PP = {
    get estado() { return estado; },
    get rede() { return rede; },
    ouvir: function (fn) { ouvintes.push(fn); },
    // consultas
    base: base, premio: premio, sorteio: sorteio,
    premiosOrdenados: premiosOrdenados, premiosAtivos: premiosAtivos, premioAtual: premioAtual,
    participantes: participantes, elegiveis: elegiveis, restantes: restantes, entregues: entregues,
    totalRestante: totalRestante, faseVisivel: faseVisivel, filtrosIngresso: filtrosIngresso,
    // sorteio
    sortear: sortear, ausenteESortearDeNovo: ausenteESortearDeNovo, desfazer: desfazer,
    voltarParaEspera: voltarParaEspera, escolherBase: escolherBase, escolherPremio: escolherPremio,
    mudarStatus: function (id, st) { mudarStatus(id, st); salvar(); sincronizarDepois(); },
    // cadastros
    salvarBase: salvarBase, removerBase: removerBase, salvarLista: salvarLista, salvarPremios: salvarPremios,
    liberarBase: liberarBase, lerLista: lerLista,
    // rede
    api: api, sincronizar: sincronizar, sincronizarDepois: sincronizarDepois, puxar: puxar, atualizarSympla: atualizarSympla,
    definirConfig: definirConfig,
    // telão remoto
    retratoPalco: retratoPalco, republicarPalco: republicarPalco, ativarRemoto: ativarRemoto, espelhar: espelhar,
    // backup
    exportar: exportar, importar: importar, zerarLocal: zerarLocal,
    // utilidades
    uid: uid, nomeBonito: nomeBonito, detalheBonito: detalheBonito, normaliza: normaliza, agoraTexto: agoraTexto
  };
})();
