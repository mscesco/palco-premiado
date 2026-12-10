/* Palco Premiado — tela de Controle */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var abaAtual = 'sorteio';
  var editandoBase = null;       // base em edição no formulário
  var ingressosForm = [];        // tipos de ingresso vistos no último carregamento
  var listaForm = [];            // itens reconhecidos na lista colada

  /* ---------------- toast ---------------- */
  var timerToast;
  function avisar(msg, tipo) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast visivel ' + (tipo || '');
    clearTimeout(timerToast);
    timerToast = setTimeout(function () { t.className = 'toast'; }, tipo === 'erro' ? 6000 : 3200);
  }
  function tentar(fn) {
    try { return fn(); } catch (e) { avisar(e.message, 'erro'); }
  }
  /** Mostra o botão "carregando" (desativado, com anel girando) até a promessa terminar. */
  function carregando(bt, promessa) {
    bt.disabled = true; bt.classList.add('carregando'); bt.setAttribute('aria-busy', 'true');
    return promessa.finally(function () {
      bt.disabled = false; bt.classList.remove('carregando'); bt.removeAttribute('aria-busy');
    });
  }

  /* ---------------- abas ---------------- */
  function abrirAba(nome) {
    abaAtual = nome;
    $$('.abas [role=tab]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.aba === nome)); });
    $$('.aba').forEach(function (s) { s.classList.toggle('ativa', s.id === 'aba-' + nome); });
    try { localStorage.setItem('palco-premiado:aba', nome); } catch (e) { /* ok */ }
    renderizar(true);
  }
  $$('.abas [role=tab]').forEach(function (b) { b.addEventListener('click', function () { abrirAba(b.dataset.aba); }); });

  /* ---------------- status da rede ---------------- */
  function renderStatus() {
    var e = PP.estado, r = PP.rede, el = $('#statusRede');
    var pend = e.pendentes.length;
    var txt, cls;
    if (!e.config.apiUrl) { txt = 'Modo local'; cls = 'local'; el.title = 'Sem planilha configurada: dados só neste navegador.'; }
    else if (r.status === 'erro') { txt = 'Sem conexão' + (pend ? ' · ' + pend + ' pendente(s)' : ''); cls = 'erro'; el.title = r.msg; }
    else if (r.status === 'online') {
      txt = pend ? 'Enviando ' + pend + '…' : 'Planilha conectada';
      cls = pend ? 'aviso carregando' : 'ok';
      el.title = r.ultimo ? 'Última sincronização: ' + new Date(r.ultimo).toLocaleTimeString('pt-BR') : '';
    } else { txt = 'Conectando…'; cls = 'aviso carregando'; el.title = ''; }
    el.className = 'pilula ' + cls;
    el.textContent = txt;
  }

  /* ---------------- SORTEIO ---------------- */
  function rotuloBase(b) {
    var n = PP.participantes(b.id).length;
    return b.nome + ' (' + n + ')';
  }

  function renderSorteio() {
    var e = PP.estado;
    var sel = $('#selBase');
    if (document.activeElement !== sel) {
      sel.innerHTML = '<option value="">Escolha a base…</option>' + e.bases.map(function (b) {
        return '<option value="' + esc(b.id) + '"' + (b.id === e.palco.baseId ? ' selected' : '') + '>' + esc(rotuloBase(b)) + '</option>';
      }).join('');
    }
    var b = PP.base(e.palco.baseId);
    var info = $('#infoBase'), idade = $('#idadeBase'), btnAt = $('#btnAtualizarBase');
    if (!b) {
      info.innerHTML = e.bases.length ? 'Escolha de qual base sai o ganhador.' : 'Nenhuma base cadastrada. <a href="#" data-ir="bases">Cadastrar base</a>';
      idade.textContent = ''; btnAt.hidden = true;
    } else {
      var total = PP.participantes(b.id).length, conc = PP.elegiveis(b.id).length;
      info.innerHTML = '<strong>' + conc + '</strong> concorrendo · ' + total + ' na base' +
        (b.tipo === 'sympla' && b.so_checkin === 'SIM' ? ' · só check-in' : '');
      btnAt.hidden = b.tipo !== 'sympla';
      var c = b.tipo === 'sympla' && e.sympla[b.evento];
      idade.textContent = b.tipo === 'sympla' ? (c ? 'atualizado ' + tempoRelativo(c.atualizadoEm) : 'ainda não carregado') : 'lista própria';
    }

    var atual = PP.premioAtual();
    var ativos = PP.premiosAtivos();
    $('#totalRestante').textContent = PP.totalRestante() + ' restantes';
    $('#filaPremios').innerHTML = ativos.length ? ativos.map(function (p) {
      var rest = PP.restantes(p), q = Number(p.quantidade) || 0;
      var cls = (atual && atual.id === p.id ? 'atual ' : '') + (rest === 0 ? 'esgotado' : '');
      return '<li><button type="button" class="' + cls + '" data-premio="' + esc(p.id) + '"' + (rest === 0 ? ' disabled' : '') + '>' +
        '<span class="fila-nome">' + esc(p.nome) + '</span><span class="fila-qtd">' + rest + '/' + q + '</span></button></li>';
    }).join('') : '<li class="vazio">Nenhum prêmio cadastrado. <a href="#" data-ir="premios">Cadastrar prêmios</a></li>';

    // palco
    var fase = PP.faseVisivel();
    var s = PP.sorteio(e.palco.sorteioId);
    var res = $('#palcoResultado');
    var premioTela = (fase !== 'aguardando' && s) ? s.premio_nome : (atual ? atual.nome : (e.premios.length ? 'Prêmios encerrados' : '—'));
    $('#palcoPremio').textContent = premioTela;

    if (fase === 'sorteando') {
      res.className = 'palco-resultado sorteando';
      res.innerHTML = '<span class="pulso"></span> Sorteando no telão…';
    } else if (fase === 'revelado' && s) {
      res.className = 'palco-resultado revelado ' + s.status;
      res.innerHTML = '<div class="ganhador-nome">' + esc(PP.nomeBonito(s.nome)) + '</div>' +
        '<div class="ganhador-detalhe">' + esc(PP.detalheBonito(s.detalhe)) + '</div>' +
        (s.status !== 'ganhador' ? '<div class="selo selo-' + s.status + '">' + s.status + '</div>' : '');
    } else {
      res.className = 'palco-resultado';
      res.innerHTML = b ? '<span class="info">Pronto para sortear entre ' + PP.elegiveis(b.id).length + ' pessoas.</span>' : '<span class="info">Escolha uma base.</span>';
    }
    var podeSortear = !!b && !!atual && fase !== 'sorteando';
    $('#btnSortear').disabled = !podeSortear;
    $('#btnAusente').disabled = !(fase === 'revelado' && s && s.status === 'ganhador');
    $('#btnDesfazer').disabled = !(fase !== 'sorteando' && s && s.status !== 'cancelado' && e.palco.sorteioId);
    $('#btnLimpar').disabled = fase !== 'revelado';
    $('#btnLimpar').innerHTML = (atual ? 'Limpar tela' : 'Mostrar tela final') + ' <kbd>Esc</kbd>';

    // últimos
    var ult = e.sorteios.filter(function (x) { return x.status !== 'cancelado'; }).slice(-8).reverse();
    $('#ultimos').innerHTML = ult.length ? ult.map(function (x) {
      return '<li class="' + x.status + '"><span class="ult-nome">' + esc(PP.nomeBonito(x.nome)) + '</span>' +
        '<span class="ult-premio">' + esc(x.premio_nome) + (x.status === 'ausente' ? ' · ausente' : '') + '</span></li>';
    }).join('') : '<li class="vazio">Ninguém sorteado ainda.</li>';
  }

  function tempoRelativo(iso) {
    var s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (isNaN(s)) return '';
    if (s < 45) return 'agora';
    if (s < 3600) return 'há ' + Math.round(s / 60) + ' min';
    return 'às ' + new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  $('#selBase').addEventListener('change', function (ev) {
    PP.escolherBase(ev.target.value);
    var b = PP.base(ev.target.value);
    if (b && b.tipo === 'sympla') atualizarBaseSympla(b, true);
  });
  $('#filaPremios').addEventListener('click', function (ev) {
    var bt = ev.target.closest('[data-premio]');
    if (bt && PP.faseVisivel() !== 'sorteando') PP.escolherPremio(bt.dataset.premio);
  });
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest('[data-ir]');
    if (a) { ev.preventDefault(); abrirAba(a.dataset.ir); }
  });

  var atualizando = false;
  function atualizarBaseSympla(b, silencioso) {
    if (!PP.estado.config.apiUrl) { if (!silencioso) avisar('Configure a planilha para buscar no Sympla.', 'erro'); return Promise.resolve(); }
    if (atualizando) return Promise.resolve();
    atualizando = true;
    $('#idadeBase').textContent = 'buscando no Sympla…';
    return carregando($('#btnAtualizarBase'), PP.atualizarSympla(b.evento).then(function (r) {
      if (!silencioso) avisar(r.participantes.length + ' participantes carregados do Sympla.', 'ok');
    }).catch(function (e) {
      avisar('Sympla: ' + e.message + ' Seguimos com a última lista carregada.', 'erro');
    })).finally(function () {
      atualizando = false;
      renderizar();
    });
  }
  $('#btnAtualizarBase').addEventListener('click', function () {
    var b = PP.base(PP.estado.palco.baseId);
    if (b) atualizarBaseSympla(b, false);
  });

  function sortear() { tentar(function () { PP.sortear(); agendarRevelacao(); }); }
  function ausente() { tentar(function () { PP.ausenteESortearDeNovo(); agendarRevelacao(); }); }
  function desfazer() {
    var s = PP.sorteio(PP.estado.palco.sorteioId);
    if (!s) return;
    if (!confirm('Cancelar o sorteio de ' + PP.nomeBonito(s.nome) + '? O prêmio volta para a fila.')) return;
    PP.desfazer();
  }
  $('#btnSortear').addEventListener('click', sortear);
  $('#btnAusente').addEventListener('click', ausente);
  $('#btnDesfazer').addEventListener('click', desfazer);
  $('#btnLimpar').addEventListener('click', function () { PP.voltarParaEspera(); });

  var timerRevela;
  function agendarRevelacao() {
    clearTimeout(timerRevela);
    var restante = PP.estado.palco.inicio + (Number(PP.estado.config.duracao) || 6) * 1000 - Date.now();
    if (restante > 0) timerRevela = setTimeout(renderizar, restante + 30);
  }

  document.addEventListener('keydown', function (ev) {
    if (abaAtual !== 'sorteio' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var tag = (ev.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (ev.code === 'Space') { ev.preventDefault(); if (!$('#btnSortear').disabled) sortear(); }
    else if (ev.key === 'a' || ev.key === 'A') { if (!$('#btnAusente').disabled) ausente(); }
    else if (ev.key === 'z' || ev.key === 'Z') { if (!$('#btnDesfazer').disabled) desfazer(); }
    else if (ev.key === 'Escape') { if (!$('#btnLimpar').disabled) PP.voltarParaEspera(); }
  });

  $('#abrirTelao').addEventListener('click', function () {
    var w = window.open('telao.html', 'palco-premiado-telao', 'popup,width=1280,height=720');
    if (!w) avisar('O navegador bloqueou a janela. Permita pop-ups para este site.', 'erro');
  });

  /* ---------------- PRÊMIOS ---------------- */
  var ROTEIRO = [
    { nome: 'Camisa Fluxo W7M', quantidade: '9' },
    { nome: 'Camisa oficial', quantidade: '2' },
    { nome: 'Bola oficial de vôlei', quantidade: '2' }
  ];

  function renderPremios() {
    var corpo = $('#tabPremios');
    if (corpo.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox') return;
    var lista = PP.premiosOrdenados();
    $('#btnSemearPremios').hidden = lista.length > 0;
    corpo.innerHTML = lista.length ? lista.map(function (p, i) {
      var ent = PP.entregues(p.id);
      return '<tr data-id="' + esc(p.id) + '">' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td><input class="campo campo-tabela" data-campo="nome" value="' + esc(p.nome) + '" aria-label="Nome do prêmio"></td>' +
        '<td><input class="campo campo-tabela campo-numero" data-campo="quantidade" type="number" min="' + Math.max(ent, 0) + '" value="' + esc(p.quantidade) + '" aria-label="Quantidade"></td>' +
        '<td class="num">' + ent + '</td>' +
        '<td><label class="chave"><input type="checkbox" data-campo="ativo"' + (p.ativo !== 'NAO' ? ' checked' : '') + '><span></span><span class="sr-only">Ativo</span></label></td>' +
        '<td class="acoes">' +
          '<button type="button" class="btn-icone" data-acao="subir" title="Subir"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="btn-icone" data-acao="descer" title="Descer"' + (i === lista.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" class="btn-icone perigo" data-acao="remover" title="Remover">✕</button>' +
        '</td></tr>';
    }).join('') : '<tr><td colspan="6" class="vazio">Nenhum prêmio ainda. Adicione abaixo ou carregue os 13 do roteiro.</td></tr>';
  }

  $('#tabPremios').addEventListener('change', function (ev) {
    var tr = ev.target.closest('tr[data-id]');
    if (!tr) return;
    var lista = PP.premiosOrdenados();
    var p = lista.find(function (x) { return x.id === tr.dataset.id; });
    var campo = ev.target.dataset.campo;
    if (campo === 'ativo') p.ativo = ev.target.checked ? 'SIM' : 'NAO';
    else if (campo === 'quantidade') p.quantidade = String(Math.max(PP.entregues(p.id), parseInt(ev.target.value, 10) || 0));
    else if (campo === 'nome') { var n = ev.target.value.trim(); if (!n) { ev.target.value = p.nome; return; } p.nome = n; }
    PP.salvarPremios(lista);
  });
  $('#tabPremios').addEventListener('click', function (ev) {
    var bt = ev.target.closest('[data-acao]');
    if (!bt) return;
    var tr = bt.closest('tr');
    var lista = PP.premiosOrdenados();
    var i = lista.findIndex(function (x) { return x.id === tr.dataset.id; });
    var acao = bt.dataset.acao;
    if (acao === 'subir' && i > 0) lista.splice(i - 1, 0, lista.splice(i, 1)[0]);
    else if (acao === 'descer' && i < lista.length - 1) lista.splice(i + 1, 0, lista.splice(i, 1)[0]);
    else if (acao === 'remover') {
      if (PP.entregues(lista[i].id) > 0) { avisar('Esse prêmio já foi sorteado. Desative em vez de remover.', 'erro'); return; }
      if (!confirm('Remover "' + lista[i].nome + '"?')) return;
      lista.splice(i, 1);
    }
    PP.salvarPremios(lista);
    renderPremios();
  });
  $('#formPremio').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var nome = $('#novoPremioNome').value.trim();
    var qtd = parseInt($('#novoPremioQtd').value, 10) || 1;
    if (!nome) return;
    var lista = PP.premiosOrdenados();
    lista.push({ nome: nome, quantidade: String(qtd), ativo: 'SIM' });
    PP.salvarPremios(lista);
    $('#novoPremioNome').value = ''; $('#novoPremioQtd').value = '1';
    $('#novoPremioNome').focus();
    renderPremios();
  });
  $('#btnSemearPremios').addEventListener('click', function () {
    PP.salvarPremios(ROTEIRO.map(function (p) { return { nome: p.nome, quantidade: p.quantidade, ativo: 'SIM' }; }));
    renderPremios();
    avisar('Prêmios do roteiro carregados. Ajuste nomes e ordem se precisar.', 'ok');
  });

  /* ---------------- BASES ---------------- */
  var liberando = {};            // bases esperando a planilha confirmar o "Liberar todos"
  function renderBases() {
    var e = PP.estado;
    $('#listaBases').innerHTML = e.bases.length ? e.bases.map(function (b) {
      var total = PP.participantes(b.id).length, conc = PP.elegiveis(b.id).length;
      var ganh = e.sorteios.filter(function (s) { return s.base_id === b.id && s.status === 'ganhador'; }).length;
      var origem = b.tipo === 'sympla'
        ? 'Sympla · evento ' + esc(b.evento) + (b.so_checkin === 'SIM' ? ' · só check-in' : '') + (PP.filtrosIngresso(b).length ? ' · ' + PP.filtrosIngresso(b).length + ' tipo(s) de ingresso' : '')
        : 'Lista própria';
      return '<li class="base-item' + (editandoBase && editandoBase.id === b.id ? ' editando' : '') + '">' +
        '<div><strong>' + esc(b.nome) + '</strong><small>' + origem + '</small>' +
        '<small>' + total + ' na base · ' + conc + ' concorrendo · ' + ganh + ' ganhador(es)</small></div>' +
        '<div class="base-acoes">' +
          '<button type="button" class="btn btn-fantasma" data-base-acao="editar" data-id="' + esc(b.id) + '">Editar</button>' +
          (liberando[b.id]
            ? '<button type="button" class="btn btn-fantasma carregando" aria-busy="true" disabled>Liberando…</button>'
            : '<button type="button" class="btn btn-fantasma" data-base-acao="liberar" data-id="' + esc(b.id) + '"' + (ganh ? '' : ' disabled') + '>Liberar todos</button>') +
          '<button type="button" class="btn btn-fantasma perigo" data-base-acao="excluir" data-id="' + esc(b.id) + '">Excluir</button>' +
        '</div></li>';
    }).join('') : '<li class="vazio">Nenhuma base ainda. Crie a primeira com “Nova base”.</li>';
  }

  $('#listaBases').addEventListener('click', function (ev) {
    var bt = ev.target.closest('[data-base-acao]');
    if (!bt) return;
    var b = PP.base(bt.dataset.id);
    if (!b) return;
    var acao = bt.dataset.baseAcao;
    if (acao === 'editar') abrirFormBase(b);
    else if (acao === 'excluir') {
      if (!confirm('Excluir a base "' + b.nome + '"? O histórico de sorteios continua guardado.')) return;
      PP.removerBase(b.id);
      if (editandoBase && editandoBase.id === b.id) fecharFormBase();
    } else if (acao === 'liberar') {
      if (!confirm('Liberar todos da base "' + b.nome + '"? O histórico dela será apagado e todos voltam a concorrer.')) return;
      liberando[b.id] = true; renderBases();
      PP.liberarBase(b.id).then(function () { avisar('Base liberada.', 'ok'); }).catch(function (e) { avisar(e.message, 'erro'); })
        .finally(function () { delete liberando[b.id]; renderBases(); });
    }
  });

  function tipoForm() { return $('input[name=baseTipo]:checked').value; }
  function mostrarCamposTipo() {
    var t = tipoForm();
    $('#camposSympla').hidden = t !== 'sympla';
    $('#camposLista').hidden = t !== 'lista';
  }
  $$('input[name=baseTipo]').forEach(function (r) { r.addEventListener('change', mostrarCamposTipo); });

  function abrirFormBase(b) {
    editandoBase = b ? JSON.parse(JSON.stringify(b)) : null;
    $('#formBase').hidden = false;
    $('#formBaseTitulo').textContent = b ? 'Editar base' : 'Nova base';
    $('#baseNome').value = b ? b.nome : '';
    $$('input[name=baseTipo]').forEach(function (r) { r.checked = r.value === (b ? b.tipo : 'sympla'); r.disabled = !!b; });
    $('#baseEvento').value = b ? (b.evento || '') : '';
    $('#baseCheckin').checked = !!b && b.so_checkin === 'SIM';
    $('#baseTexto').value = '';
    listaForm = b && b.tipo === 'lista' ? (PP.estado.listas[b.id] || []).slice() : [];
    $('#infoLista').textContent = listaForm.length ? listaForm.length + ' nomes nesta base. Cole uma nova lista para substituir.' : '';
    var cache = b && b.tipo === 'sympla' && PP.estado.sympla[b.evento];
    ingressosForm = cache ? cache.ingressos : [];
    renderIngressos(b ? PP.filtrosIngresso(b) : []);
    $('#infoSympla').textContent = cache ? cache.participantes.length + ' participantes carregados ' + tempoRelativo(cache.atualizadoEm) : '';
    mostrarCamposTipo();
    renderBases();
    $('#baseNome').focus();
  }
  function fecharFormBase() { editandoBase = null; $('#formBase').hidden = true; renderBases(); }

  function renderIngressos(marcados) {
    $('#blocoIngressos').hidden = !ingressosForm.length;
    $('#listaIngressos').innerHTML = ingressosForm.map(function (i) {
      return '<label class="check"><input type="checkbox" value="' + esc(i.nome) + '"' + (marcados.indexOf(i.nome) >= 0 ? ' checked' : '') + '> ' +
        esc(i.nome || '(sem nome)') + ' <small>' + i.total + '</small></label>';
    }).join('');
  }

  $('#btnNovaBase').addEventListener('click', function () { abrirFormBase(null); });
  $('#btnCancelarBase').addEventListener('click', fecharFormBase);

  $('#btnBuscarEventos').addEventListener('click', function () {
    if (!PP.estado.config.apiUrl) { avisar('Configure a planilha primeiro (aba Configurações).', 'erro'); return; }
    carregando(this, PP.api('symplaEventos').then(function (r) {
      $('#eventosSympla').innerHTML = r.eventos.map(function (ev) {
        return '<option value="' + esc(ev.reference_id) + '">' + esc(ev.nome) + '</option>';
      }).join('');
      avisar(r.eventos.length + ' eventos encontrados. Clique no campo para escolher.', 'ok');
      $('#baseEvento').focus();
    }).catch(function (e) { avisar(e.message, 'erro'); }));
  });

  $('#btnCarregarSympla').addEventListener('click', function () {
    var ev = $('#baseEvento').value.trim();
    if (!ev) { avisar('Informe o número do evento.', 'erro'); return; }
    if (!PP.estado.config.apiUrl) { avisar('Configure a planilha primeiro (aba Configurações).', 'erro'); return; }
    var marcados = $$('#listaIngressos input:checked').map(function (i) { return i.value; });
    $('#infoSympla').textContent = 'Buscando no Sympla…';
    carregando(this, PP.atualizarSympla(ev).then(function (r) {
      ingressosForm = r.ingressos;
      renderIngressos(marcados);
      var ck = r.participantes.filter(function (p) { return p.checkin; }).length;
      $('#infoSympla').textContent = r.participantes.length + ' participantes aprovados · ' + ck + ' com check-in';
    }).catch(function (e) { $('#infoSympla').textContent = ''; avisar(e.message, 'erro'); }));
  });

  function lerTextoLista() {
    listaForm = PP.lerLista($('#baseTexto').value);
    $('#infoLista').textContent = listaForm.length
      ? listaForm.length + ' nomes reconhecidos. Ex.: ' + listaForm.slice(0, 3).map(function (i) { return i.nome + (i.detalhe ? ' (' + i.detalhe + ')' : ''); }).join(', ')
      : 'Nenhum nome reconhecido ainda.';
  }
  $('#baseTexto').addEventListener('input', lerTextoLista);
  $('#baseArquivo').addEventListener('change', function (ev) {
    var f = ev.target.files[0];
    if (!f) return;
    var leitor = new FileReader();
    leitor.onload = function () { $('#baseTexto').value = leitor.result; lerTextoLista(); };
    leitor.readAsText(f, 'utf-8');
    ev.target.value = '';
  });

  $('#formBase').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var tipo = tipoForm();
    var b = Object.assign(editandoBase || {}, { nome: $('#baseNome').value.trim(), tipo: tipo });
    if (!b.nome) return;
    if (tipo === 'sympla') {
      b.evento = $('#baseEvento').value.trim();
      if (!b.evento) { avisar('Informe o número do evento do Sympla.', 'erro'); return; }
      var tipos = $$('#listaIngressos input:checked').map(function (i) { return i.value; });
      b.filtro_ingresso = tipos.length ? JSON.stringify(tipos) : '';
      b.so_checkin = $('#baseCheckin').checked ? 'SIM' : 'NAO';
    } else {
      b.evento = ''; b.filtro_ingresso = ''; b.so_checkin = 'NAO';
      if (!listaForm.length) { avisar('Cole ou importe ao menos um nome.', 'erro'); return; }
    }
    var salva = PP.salvarBase(b);
    if (tipo === 'lista' && ($('#baseTexto').value.trim() || !editandoBase)) PP.salvarLista(salva.id, listaForm);
    if (!PP.estado.palco.baseId) PP.escolherBase(salva.id);
    avisar('Base "' + salva.nome + '" salva.', 'ok');
    fecharFormBase();
  });

  /* ---------------- HISTÓRICO ---------------- */
  var STATUS = ['ganhador', 'ausente', 'cancelado'];
  function renderHistorico() {
    var e = PP.estado;
    var sel = $('#filtroHistorico');
    var filtro = sel.value;
    sel.innerHTML = '<option value="">Todas as bases</option>' + e.bases.map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (b.id === filtro ? ' selected' : '') + '>' + esc(b.nome) + '</option>';
    }).join('');
    var corpo = $('#tabHistorico');
    if (corpo.contains(document.activeElement)) return;
    var lista = e.sorteios.filter(function (s) { return !filtro || s.base_id === filtro; }).slice().reverse();
    corpo.innerHTML = lista.length ? lista.map(function (s) {
      return '<tr class="' + s.status + '"><td class="num">' + esc(String(s.data_hora).slice(11, 19) || s.data_hora) + '</td>' +
        '<td>' + esc(s.base_nome) + '</td><td>' + esc(s.premio_nome) + '</td>' +
        '<td><strong>' + esc(PP.nomeBonito(s.nome)) + '</strong></td><td>' + esc(PP.detalheBonito(s.detalhe)) + '</td>' +
        '<td><select class="campo campo-tabela status-' + s.status + '" data-sorteio="' + esc(s.id) + '">' +
          STATUS.map(function (st) { return '<option' + (st === s.status ? ' selected' : '') + '>' + st + '</option>'; }).join('') +
        '</select></td></tr>';
    }).join('') : '<tr><td colspan="6" class="vazio">Nenhum sorteio registrado.</td></tr>';
  }
  $('#filtroHistorico').addEventListener('change', renderHistorico);
  $('#tabHistorico').addEventListener('change', function (ev) {
    var id = ev.target.dataset.sorteio;
    if (!id) return;
    PP.mudarStatus(id, ev.target.value);
    ev.target.blur();
    renderHistorico();
  });
  $('#btnExportar').addEventListener('click', function () {
    var cab = ['data_hora', 'base_nome', 'premio_nome', 'nome', 'detalhe', 'status', 'participante_id'];
    var linhas = [cab.join(';')].concat(PP.estado.sorteios.map(function (s) {
      return cab.map(function (c) { return '"' + String(s[c] == null ? '' : s[c]).replace(/"/g, '""') + '"'; }).join(';');
    }));
    baixar('palco-premiado-sorteios.csv', '﻿' + linhas.join('\r\n'), 'text/csv;charset=utf-8');
  });

  function baixar(nome, conteudo, tipo) {
    var url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    var a = document.createElement('a');
    a.href = url; a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }

  /* ---------------- CONFIGURAÇÕES ---------------- */
  function renderConfig() {
    var c = PP.estado.config;
    if (!$('#formConfig').contains(document.activeElement)) {
      $('#cfgUrl').value = c.apiUrl || '';
      $('#cfgChave').value = c.chave || '';
    }
    $('#cfgAusentes').checked = !!c.ausentesVoltam;
    $('#cfgDuracao').value = String(c.duracao || 6);
  }
  $('#formConfig').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var url = $('#cfgUrl').value.trim();
    if (url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) {
      avisar('A URL deve ser a do App da Web do Apps Script (script.google.com/.../exec).', 'erro'); return;
    }
    PP.definirConfig({ apiUrl: url, chave: $('#cfgChave').value.trim() });
    var info = $('#infoConexao');
    if (!url) { info.textContent = 'Modo local ativado.'; renderStatus(); return; }
    info.textContent = 'Testando…';
    carregando($('#formConfig [type=submit]'), PP.api('ping').then(function (r) {
      info.textContent = 'Conectado à planilha. ' + (r.token ? 'Token do Sympla configurado.' : 'Falta configurar o token do Sympla (menu Palco Premiado na planilha).');
      return PP.puxar();
    }).then(function () { avisar('Planilha conectada.', 'ok'); renderizar(true); })
      .catch(function (e) { info.textContent = 'Falhou: ' + e.message; avisar(e.message, 'erro'); }));
  });
  $('#btnSincronizar').addEventListener('click', function () {
    carregando(this, PP.puxar().then(function () {
      if (PP.rede.status === 'erro') avisar(PP.rede.msg, 'erro'); else avisar('Sincronizado.', 'ok');
      renderizar(true);
    }));
  });
  $('#cfgAusentes').addEventListener('change', function (ev) { PP.definirConfig({ ausentesVoltam: ev.target.checked }); });
  $('#cfgDuracao').addEventListener('change', function (ev) { PP.definirConfig({ duracao: Number(ev.target.value) }); });
  $('#btnBackup').addEventListener('click', function () {
    baixar('palco-premiado-backup-' + PP.agoraTexto().replace(/[: ]/g, '-') + '.json', PP.exportar(), 'application/json');
  });
  $('#arqBackup').addEventListener('change', function (ev) {
    var f = ev.target.files[0];
    if (!f) return;
    if (!confirm('Restaurar este backup? Os dados atuais deste navegador serão substituídos.')) { ev.target.value = ''; return; }
    var leitor = new FileReader();
    leitor.onload = function () {
      tentar(function () { PP.importar(leitor.result); avisar('Backup restaurado.', 'ok'); renderizar(true); });
    };
    leitor.readAsText(f);
    ev.target.value = '';
  });
  $('#btnZerar').addEventListener('click', function () {
    if (!confirm('Apagar todos os dados deste navegador? O que já está na planilha continua lá.')) return;
    PP.zerarLocal();
    avisar('Dados locais apagados.', 'ok');
    renderizar(true);
  });

  /* ---------------- render geral ---------------- */
  function renderizar() {
    renderStatus();
    if (abaAtual === 'sorteio') renderSorteio();
    else if (abaAtual === 'premios') renderPremios();
    else if (abaAtual === 'bases') renderBases();
    else if (abaAtual === 'historico') renderHistorico();
    else if (abaAtual === 'config') renderConfig();
  }

  var pendentesAntes = PP.estado.pendentes.length;
  PP.ouvir(function (e) {
    renderizar();
    // ações feitas pelo telão (teclado) chegam por aqui: envia para a planilha
    if (e.pendentes.length && e.pendentes.length !== pendentesAntes) PP.sincronizarDepois();
    pendentesAntes = e.pendentes.length;
    if (PP.faseVisivel() === 'sorteando') agendarRevelacao();
  });

  // rotinas de fundo
  setInterval(function () {
    var e = PP.estado;
    if (e.config.apiUrl && (e.pendentes.length || e.sujo.bases || e.sujo.premios || e.sujo.listas.length)) PP.sincronizar();
  }, 15000);
  setInterval(function () {
    // mantém a base do Sympla fresca (a cada ~2 min) sem atrapalhar a animação
    var e = PP.estado, b = PP.base(e.palco.baseId);
    if (!b || b.tipo !== 'sympla' || !e.config.apiUrl || PP.faseVisivel() === 'sorteando') return;
    var c = e.sympla[b.evento];
    if (!c || Date.now() - new Date(c.atualizadoEm).getTime() > 120000) atualizarBaseSympla(b, true);
  }, 30000);
  setInterval(function () { if (abaAtual === 'sorteio') renderSorteio(); }, 20000);
  // telão remoto: reenvia o palco de tempos em tempos (cobre envio que falhou e cache expirado)
  setInterval(function () { if (PP.estado.config.apiUrl) PP.republicarPalco(); }, 20000);
  window.addEventListener('online', function () { PP.sincronizar(); });

  var abaSalva = 'sorteio';
  try { abaSalva = localStorage.getItem('palco-premiado:aba') || 'sorteio'; } catch (e) { /* ok */ }
  abrirAba($('[data-aba="' + abaSalva + '"]') ? abaSalva : 'sorteio');
  if (PP.estado.config.apiUrl) {
    PP.puxar().then(function () {
      renderizar();
      var b = PP.base(PP.estado.palco.baseId);
      if (b && b.tipo === 'sympla') atualizarBaseSympla(b, true);
    });
  }
  agendarRevelacao();
})();
