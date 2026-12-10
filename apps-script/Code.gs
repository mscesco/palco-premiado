/**
 * PALCO PREMIADO — ponte entre o site, o Sympla e esta planilha.
 *
 * Como instalar (passo a passo completo no README):
 *  1. Crie uma planilha nova no Google Sheets.
 *  2. Extensões > Apps Script. Apague o conteúdo e cole este arquivo inteiro.
 *  3. Selecione a função "setup" no topo e clique em Executar (autorize).
 *  4. Volte para a planilha, recarregue a página e use o menu "Palco Premiado"
 *     para colar o token do Sympla e ver a chave de acesso.
 *  5. Implantar > Nova implantação > App da Web
 *     (Executar como: Eu · Quem pode acessar: Qualquer pessoa).
 *  6. Copie a URL do App da Web e cole nas Configurações do site, junto com a chave.
 *
 * O token do Sympla fica guardado nas propriedades do script e nunca vai para o site.
 */

var SYMPLA_API = 'https://api.sympla.com.br/public/v1.6.0';

var ABAS = {
  Bases:    ['id', 'nome', 'tipo', 'evento', 'filtro_ingresso', 'so_checkin', 'criado_em'],
  Listas:   ['base_id', 'id', 'nome', 'detalhe'],
  Premios:  ['id', 'nome', 'quantidade', 'ordem', 'ativo'],
  Sorteios: ['id', 'data_hora', 'base_id', 'base_nome', 'premio_id', 'premio_nome',
             'participante_id', 'nome', 'detalhe', 'status', 'atualizado_em']
};

/* ------------------------------------------------------------------ */
/* Instalação e menu                                                   */
/* ------------------------------------------------------------------ */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(ABAS).forEach(function (nome) {
    var aba = ss.getSheetByName(nome) || ss.insertSheet(nome);
    var cab = ABAS[nome];
    aba.getRange(1, 1, 1, cab.length).setValues([cab])
       .setFontWeight('bold').setBackground('#1A3666').setFontColor('#ffffff');
    aba.setFrozenRows(1);
    // tudo como texto para não virar data/número sozinho
    aba.getRange(2, 1, aba.getMaxRows() - 1, cab.length).setNumberFormat('@');
  });
  var padrao = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (padrao && ss.getSheets().length > 1) ss.deleteSheet(padrao);

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CHAVE')) props.setProperty('CHAVE', gerarChave_());
  Logger.log('Pronto. Chave de acesso do site: ' + props.getProperty('CHAVE'));
  Logger.log('Agora recarregue a planilha e use o menu Palco Premiado > Configurar token do Sympla.');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Palco Premiado')
    .addItem('Configurar token do Sympla', 'menuToken_')
    .addItem('Ver chave de acesso do site', 'menuChave_')
    .addItem('Testar conexão com o Sympla', 'menuTestar_')
    .addSeparator()
    .addItem('Gerar nova chave de acesso', 'menuNovaChave_')
    .addToUi();
}

function menuToken_() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Token do Sympla',
    'Cole o token gerado no Sympla em Minha Conta > Integrações.\nEle fica guardado só neste script.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var token = r.getResponseText().trim();
  if (!token) return;
  PropertiesService.getScriptProperties().setProperty('SYMPLA_TOKEN', token);
  CacheService.getScriptCache().removeAll(['eventos']);
  ui.alert('Token salvo. Use "Testar conexão com o Sympla" para conferir.');
}

function menuChave_() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CHAVE')) props.setProperty('CHAVE', gerarChave_());
  SpreadsheetApp.getUi().alert('Chave de acesso do site',
    props.getProperty('CHAVE') + '\n\nCole esta chave em Configurações no Palco Premiado.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

function menuNovaChave_() {
  var ui = SpreadsheetApp.getUi();
  var ok = ui.alert('Gerar nova chave?',
    'A chave antiga para de funcionar e será preciso colar a nova no site.', ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  PropertiesService.getScriptProperties().setProperty('CHAVE', gerarChave_());
  menuChave_();
}

function menuTestar_() {
  var ui = SpreadsheetApp.getUi();
  try {
    var eventos = symplaEventos_();
    var nomes = eventos.slice(0, 8).map(function (e) { return '• ' + e.reference_id + ' — ' + e.nome; });
    ui.alert('Conexão OK', eventos.length + ' evento(s) encontrados.\n\n' + nomes.join('\n'), ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('Falhou', String(err.message || err), ui.ButtonSet.OK);
  }
}

function gerarChave_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

/* ------------------------------------------------------------------ */
/* API do site                                                         */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, app: 'Palco Premiado', mensagem: 'Use POST.' });
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var chave = PropertiesService.getScriptProperties().getProperty('CHAVE');
    if (!chave || req.chave !== chave) return json_({ ok: false, erro: 'Chave de acesso inválida.' });

    var acoes = {
      ping: function () { return { ok: true, token: !!PropertiesService.getScriptProperties().getProperty('SYMPLA_TOKEN') }; },
      estado: estado_,
      salvarBases: function (r) { return salvarTudo_('Bases', r.bases || []); },
      salvarPremios: function (r) { return salvarTudo_('Premios', r.premios || []); },
      salvarLista: salvarLista_,
      registrar: registrar_,
      limparSorteios: limparSorteios_,
      palcoSet: palcoSet_,
      palco: palco_,
      symplaEventos: function () { return { ok: true, eventos: symplaEventos_() }; },
      sympla: function (r) { return symplaParticipantes_(r.evento); }
    };
    var fn = acoes[req.acao];
    if (!fn) return json_({ ok: false, erro: 'Ação desconhecida: ' + req.acao });

    var lock = LockService.getScriptLock();
    var escreve = /^(salvar|registrar|limpar)/.test(req.acao);
    if (escreve) lock.waitLock(20000);
    try {
      var res = fn(req);
      if (res.ok === undefined) res.ok = true;
      return json_(res);
    } finally {
      if (escreve) lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, erro: String(err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/* Planilha                                                            */
/* ------------------------------------------------------------------ */

function aba_(nome) {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!aba) throw new Error('Aba "' + nome + '" não encontrada. Rode a função setup.');
  return aba;
}

function ler_(nome) {
  var aba = aba_(nome);
  var dados = aba.getDataRange().getDisplayValues();
  if (dados.length < 2) return [];
  var cab = dados[0];
  return dados.slice(1)
    .filter(function (l) { return l.join('').trim() !== ''; })
    .map(function (l) {
      var o = {};
      cab.forEach(function (c, i) { o[c] = l[i]; });
      return o;
    });
}

function escreverTudo_(nome, objetos) {
  var aba = aba_(nome);
  var cab = ABAS[nome];
  var ult = aba.getLastRow();
  if (ult > 1) aba.getRange(2, 1, ult - 1, cab.length).clearContent();
  if (!objetos.length) return;
  var linhas = objetos.map(function (o) {
    return cab.map(function (c) { return o[c] === undefined || o[c] === null ? '' : String(o[c]); });
  });
  aba.getRange(2, 1, linhas.length, cab.length).setNumberFormat('@').setValues(linhas);
}

function estado_() {
  var listas = {};
  ler_('Listas').forEach(function (l) {
    (listas[l.base_id] = listas[l.base_id] || []).push({ id: l.id, nome: l.nome, detalhe: l.detalhe });
  });
  return {
    bases: ler_('Bases'),
    premios: ler_('Premios'),
    sorteios: ler_('Sorteios'),
    listas: listas
  };
}

function salvarTudo_(nome, objetos) {
  escreverTudo_(nome, objetos);
  return { ok: true, total: objetos.length };
}

function salvarLista_(req) {
  var baseId = String(req.baseId || '');
  if (!baseId) throw new Error('baseId obrigatório.');
  var outras = ler_('Listas').filter(function (l) { return l.base_id !== baseId; });
  var novas = (req.itens || []).map(function (i) {
    return { base_id: baseId, id: i.id, nome: i.nome, detalhe: i.detalhe || '' };
  });
  escreverTudo_('Listas', outras.concat(novas));
  return { ok: true, total: novas.length };
}

/** Insere ou atualiza sorteios pelo id (o site pode reenviar sem duplicar). */
function registrar_(req) {
  var aba = aba_('Sorteios');
  var cab = ABAS.Sorteios;
  var ult = aba.getLastRow();
  var ids = ult > 1 ? aba.getRange(2, 1, ult - 1, 1).getDisplayValues().map(function (l) { return l[0]; }) : [];
  var novos = [];
  (req.sorteios || []).forEach(function (s) {
    var linha = cab.map(function (c) { return s[c] === undefined || s[c] === null ? '' : String(s[c]); });
    var i = ids.indexOf(String(s.id));
    if (i >= 0) aba.getRange(i + 2, 1, 1, cab.length).setNumberFormat('@').setValues([linha]);
    else { novos.push(linha); ids.push(String(s.id)); }
  });
  if (novos.length) {
    aba.getRange(aba.getLastRow() + 1, 1, novos.length, cab.length).setNumberFormat('@').setValues(novos);
  }
  return { ok: true, gravados: (req.sorteios || []).length };
}

/** Apaga o histórico de uma base (ou de todas, se baseId vier vazio). */
function limparSorteios_(req) {
  var baseId = String(req.baseId || '');
  var resto = baseId ? ler_('Sorteios').filter(function (s) { return s.base_id !== baseId; }) : [];
  escreverTudo_('Sorteios', resto);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Telão remoto: o Controle publica o palco, o telão de outro          */
/* computador consulta a cada segundo                                  */
/* ------------------------------------------------------------------ */

/** Guarda o retrato do palco (texto JSON) com a hora do servidor em que chegou. */
function palcoSet_(req) {
  var retrato = String(req.retrato || '');
  if (!retrato || retrato.length > 90000) throw new Error('Retrato do palco vazio ou grande demais.');
  CacheService.getScriptCache().put('palco', JSON.stringify({ retrato: retrato, recebidoEm: Date.now() }), 21600);
  return { ok: true };
}

/** Entrega o último retrato e a hora do servidor (o telão calcula há quanto tempo o sorteio começou). */
function palco_() {
  var c = CacheService.getScriptCache().get('palco');
  return { ok: true, palco: c ? JSON.parse(c) : null, agora: Date.now() };
}

/* ------------------------------------------------------------------ */
/* Sympla                                                              */
/* ------------------------------------------------------------------ */

function symplaGet_(caminho, params) {
  var token = PropertiesService.getScriptProperties().getProperty('SYMPLA_TOKEN');
  if (!token) throw new Error('Token do Sympla não configurado (menu Palco Premiado na planilha).');
  var qs = Object.keys(params || {}).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
  }).join('&');
  var url = SYMPLA_API + caminho + (qs ? '?' + qs : '');
  var resp = UrlFetchApp.fetch(url, { headers: { s_token: token }, muteHttpExceptions: true });
  var code = resp.getResponseCode();
  if (code === 401 || code === 403) throw new Error('Sympla recusou o token (' + code + ').');
  if (code >= 300) throw new Error('Sympla respondeu ' + code + ': ' + resp.getContentText().slice(0, 200));
  return JSON.parse(resp.getContentText());
}

/** Percorre todas as páginas (o Sympla usa next_cursor). */
function symplaTodas_(caminho, params, maxPaginas) {
  var itens = [];
  var cursor = null;
  for (var i = 0; i < (maxPaginas || 30); i++) {
    var p = JSON.parse(JSON.stringify(params || {}));
    if (cursor) p.cursor = cursor;
    var body = symplaGet_(caminho, p);
    (body.data || []).forEach(function (x) { itens.push(x); });
    cursor = body.pagination && body.pagination.next_cursor;
    if (!cursor) break;
  }
  return itens;
}

function symplaEventos_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('eventos');
  if (hit) return JSON.parse(hit);
  var eventos = symplaTodas_('/events', { page_size: 100 }, 20).map(function (e) {
    return {
      id: e.id,
      reference_id: String(e.reference_id || ''),
      nome: e.name || '',
      inicio: e.start_date || ''
    };
  });
  eventos.sort(function (a, b) { return String(b.inicio).localeCompare(String(a.inicio)); });
  cache.put('eventos', JSON.stringify(eventos), 600);
  return eventos;
}

/** Aceita o número do link do evento (reference_id) ou o código interno. */
function idInternoEvento_(evento) {
  evento = String(evento || '').trim();
  if (!evento) throw new Error('Informe o número do evento do Sympla.');
  var achado = symplaEventos_().filter(function (e) {
    return e.reference_id === evento || String(e.id) === evento;
  })[0];
  if (!achado) throw new Error('Evento ' + evento + ' não encontrado na conta do Sympla.');
  return achado.id;
}

function normaliza_(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** O custom_form vem ora como lista, ora como objeto. */
function respostas_(cf) {
  if (!cf) return [];
  if (Array.isArray(cf)) return cf;
  return Object.keys(cf).map(function (k) {
    var v = cf[k];
    return v && typeof v === 'object' ? { name: v.name || k, value: v.value } : { name: k, value: v };
  });
}

function symplaParticipantes_(evento) {
  var id = idInternoEvento_(evento);
  var brutos = symplaTodas_('/events/' + id + '/participants', {
    // o Sympla só aceita 'include' aqui; os cancelados são descartados logo abaixo (status != APPROVED)
    page_size: 500, cancelled_filter: 'include', timezone: 'America/Sao_Paulo'
  }, 50);

  var vistos = {};
  var ingressos = {};
  var participantes = [];
  brutos.forEach(function (p) {
    if (!p.ticket_number || vistos[p.ticket_number]) return;
    vistos[p.ticket_number] = true;
    var status = String(p.ticket_status || p.order_status || 'APPROVED').toUpperCase();
    if (status !== 'APPROVED') return;

    var polo = '';
    respostas_(p.custom_form).forEach(function (r) {
      var valor = r.value == null ? '' : String(r.value).trim();
      if (valor && normaliza_(r.name).indexOf('polo') >= 0) polo = valor;
    });

    var ingresso = String(p.ticket_name || '');
    ingressos[ingresso] = (ingressos[ingresso] || 0) + 1;
    var ck = p.checkin || {};
    if (Array.isArray(ck)) ck = ck[0] || {};

    // só o necessário para o sorteio: nada de e-mail ou telefone no navegador
    participantes.push({
      id: p.ticket_number,
      nome: [p.first_name, p.last_name].map(function (x) { return String(x || '').trim(); }).join(' ').trim(),
      detalhe: polo,
      ingresso: ingresso,
      checkin: !!ck.check_in
    });
  });

  return {
    ok: true,
    participantes: participantes,
    ingressos: Object.keys(ingressos).map(function (k) { return { nome: k, total: ingressos[k] }; }),
    atualizadoEm: new Date().toISOString()
  };
}
