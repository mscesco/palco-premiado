// Teste das regras do sorteio (js/store.js). Rodar: node tests/store.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// navegador falso: localStorage em memória e um fetch que só responde quando o teste mandar
const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
global.window = { addEventListener() {} };
if (!global.crypto) global.crypto = require('crypto').webcrypto;
const chamadas = [];
global.fetch = (url, opt) => new Promise((ok) => {
  chamadas.push({ corpo: JSON.parse(opt.body), responder: (j) => ok({ ok: true, json: async () => j }) });
});
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'store.js'), 'utf8'));
const PP = window.PP;
const esperar = () => new Promise((r) => setImmediate(r));

async function main() {
  // lista colada: cabeçalho, tabulação, repetido e vírgula entre aspas
  const itens = PP.lerLista('Nome\tPolo\nAna Silva\tCentro\nana silva\tCentro\nBruno\tSul\nCarla\tNorte');
  assert.deepStrictEqual(itens.map((i) => i.nome), ['Ana Silva', 'Bruno', 'Carla'], 'repetido deve sair');
  assert.strictEqual(itens[1].detalhe, 'Sul');
  const csv = PP.lerLista('nome,polo\n"Silva, João",Centro\n"Dias ""Dedé""",Sul');
  assert.deepStrictEqual(csv.map((i) => [i.nome, i.detalhe]), [['Silva, João', 'Centro'], ['Dias "Dedé"', 'Sul']]);

  // quem ganha sai da base; o prêmio acaba na quantidade cadastrada
  const b = PP.salvarBase({ nome: 'Teste', tipo: 'lista', evento: '', filtro_ingresso: '', so_checkin: 'NAO' });
  PP.salvarLista(b.id, itens);
  PP.salvarPremios([{ nome: 'Camisa', quantidade: '2', ativo: 'SIM' }]);
  PP.escolherBase(b.id);
  const g1 = PP.sortear();
  const g2 = PP.sortear();
  assert.notStrictEqual(g1.participante_id, g2.participante_id, 'ninguém ganha duas vezes');
  assert.strictEqual(PP.elegiveis(b.id).length, 1);
  assert.throws(() => PP.sortear(), /prêmios restantes/);

  // ausente: fica fora por padrão, volta se a opção estiver ligada
  PP.mudarStatus(g2.id, 'ausente');
  assert.strictEqual(PP.elegiveis(b.id).length, 1);
  PP.definirConfig({ ausentesVoltam: true });
  assert.strictEqual(PP.elegiveis(b.id).length, 2);
  PP.definirConfig({ ausentesVoltam: false });

  // desfazer: o prêmio volta para a fila e a pessoa volta para a base
  PP.mudarStatus(g2.id, 'ganhador');
  PP.estado.palco.sorteioId = g2.id;
  PP.desfazer();
  assert.strictEqual(PP.restantes(PP.premioAtual()), 1);
  assert.strictEqual(PP.elegiveis(b.id).length, 2);

  // tipos de ingresso com "|" no nome (como vêm do Sympla): formato novo e antigo
  PP.estado.sympla['999'] = {
    participantes: [
      { id: 't1', nome: 'X', ingresso: 'Ingresso Único | Colaborador', checkin: false },
      { id: 't2', nome: 'Y', ingresso: 'Time SEDE UniFECAF', checkin: false },
      { id: 't3', nome: 'Z', ingresso: 'Time STAFF UniFECAF', checkin: false }
    ],
    ingressos: [{ nome: 'Ingresso Único | Colaborador' }, { nome: 'Time SEDE UniFECAF' }, { nome: 'Time STAFF UniFECAF' }]
  };
  const bs = PP.salvarBase({ nome: 'S', tipo: 'sympla', evento: '999', so_checkin: 'NAO',
    filtro_ingresso: JSON.stringify(['Ingresso Único | Colaborador', 'Time SEDE UniFECAF']) });
  assert.deepStrictEqual(PP.participantes(bs.id).map((p) => p.id), ['t1', 't2'], 'formato novo');
  bs.filtro_ingresso = 'Ingresso Único | Colaborador|Time SEDE UniFECAF';
  assert.deepStrictEqual(PP.participantes(bs.id).map((p) => p.id), ['t1', 't2'], 'formato antigo já gravado');
  PP.removerBase(bs.id);

  // envio para a planilha: o que muda durante o envio continua marcado
  PP.definirConfig({ apiUrl: 'https://script.google.com/x/exec', chave: 'k' });
  const envio = PP.sincronizar();
  await esperar();
  assert.strictEqual(chamadas[0].corpo.acao, 'salvarBases');
  PP.estado.premios[0].nome = 'Camisa nova';   // muda o prêmio enquanto as bases estão sendo enviadas
  PP.estado.sujo.premios = true;
  chamadas[0].responder({ ok: true });
  await esperar(); await esperar();
  chamadas[1].responder({ ok: true });         // salvarPremios saiu com o nome novo
  await esperar(); await esperar();
  assert.strictEqual(chamadas[1].corpo.premios[0].nome, 'Camisa nova');
  chamadas[2].responder({ ok: true });         // salvarLista
  await esperar(); await esperar();
  assert.strictEqual(chamadas[3].corpo.acao, 'registrar');
  PP.mudarStatus(g1.id, 'ausente');             // status muda com o registro ainda a caminho
  chamadas[3].responder({ ok: true });
  await envio;
  assert.ok(PP.estado.pendentes.includes(g1.id), 'status trocado durante o envio continua pendente');
  assert.ok(!PP.estado.pendentes.includes(g2.id), 'o que não mudou sai da fila');
  assert.strictEqual(PP.estado.sujo.premios, false);
  assert.strictEqual(PP.estado.sujo.bases, false);

  // liberar todos sem conexão: nada muda aqui
  const antes = PP.estado.sorteios.length;
  const lib = PP.liberarBase(b.id);
  await esperar();
  chamadas[chamadas.length - 1].responder({ ok: false, erro: 'Sem conexão' });
  await assert.rejects(lib);
  assert.strictEqual(PP.estado.sorteios.length, antes, 'histórico fica se a planilha falhar');

  console.log('ok: todas as regras conferidas');
  process.exit(0);   // os timers de sincronização do store ficariam esperando
}
main().catch((e) => { console.error(e); process.exit(1); });
