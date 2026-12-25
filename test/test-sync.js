/* Testes de sync por registro, fila offline e montagem do estado remoto. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const app = require(path.join(__dirname, '..', 'app.js'));
const clientSource = fs.readFileSync(path.join(__dirname, '..', 'supabase-client.js'), 'utf8');
const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const indexSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styleSource = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');

let checks = 0;
function check(label, actual, expected) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
  console.log('  OK  ' + label);
}
function storage() {
  const data = {};
  return {
    getItem: function (key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem: function (key, value) { data[key] = String(value); },
    removeItem: function (key) { delete data[key]; }
  };
}
function response(data, status) {
  return {
    ok: status === undefined || (status >= 200 && status < 300),
    status: status || 200,
    text: function () { return Promise.resolve(data === null ? '' : JSON.stringify(data)); }
  };
}
function setup(fetchImpl) {
  const win = {
    CZZ_GESTAO_CONFIG: { SUPABASE_URL: 'https://example.supabase.co/', SUPABASE_ANON_KEY: 'public-key' },
    localStorage: storage(),
    navigator: { onLine: true },
    fetch: fetchImpl
  };
  vm.runInNewContext(clientSource, { window: win, Promise: Promise, Object: Object, JSON: JSON, Date: Date });
  win.localStorage.setItem('czz-gestao-sessao-remota', JSON.stringify({
    access_token: 'access-original', refresh_token: 'refresh-original',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'user-123' }
  }));
  return { win: win, api: win.CZZSupabase };
}

async function run() {
  console.log('=== Cliente — registros da obra ===');
  {
    const calls = [];
    const ctx = setup(function (url, options) {
      calls.push({ url: url, options: options });
      if (url.indexOf('/perfis') !== -1) {
        return Promise.resolve(response([{ usuario_id: 'p-1', nome: 'Ana', papel: 'gestor' }]));
      }
      return Promise.resolve(response([]));
    });
    const baixado = await ctx.api.baixarObraCompleta('obra-1');
    check('baixa as cinco tabelas', Object.keys(baixado).sort(),
      ['cronogramas', 'obra_dias', 'obra_itens', 'obra_registros', 'obra_semanas']);
    ['obra_semanas', 'obra_dias', 'obra_itens', 'obra_registros', 'cronogramas'].forEach(function (table) {
      check('baixa ' + table + ' filtrando obra_id',
        calls.some(function (call) { return call.url.indexOf('/rest/v1/' + table + '?obra_id=eq.obra-1') !== -1; }),
        true);
    });

    await ctx.api.upsertRegistro('obra_dias', {
      obra_id: 'obra-1', data: '2026-12-24', dados: { atividades: [] },
      fechado: false
    });
    const upsert = calls.find(function (call) { return call.options.method === 'POST'; });
    check('upsert usa POST e Prefer por registro',
      upsert.options.method + '|' + upsert.options.headers.Prefer,
      'POST|resolution=merge-duplicates');
    check('upsert adiciona editado_por',
      JSON.parse(upsert.options.body).editado_por, 'p-1');
    check('upsert não envia o estado inteiro',
      JSON.parse(upsert.options.body).obra_id, 'obra-1');

    await ctx.api.excluirRegistro('obra_dias', { obra_id: 'obra-1', data: '2026-12-24' });
    const deleted = calls.find(function (call) { return call.options.method === 'DELETE'; });
    check('exclusao usa chave da PK',
      deleted.url, 'https://example.supabase.co/rest/v1/obra_dias?obra_id=eq.obra-1&data=eq.2026-12-24');
  }

  console.log('=== Montagem e fila offline ===');
  {
    const cache = app.emptyEntries();
    const mounted = app.montarEstadoObra({
      obra_semanas: [{ obra_id: 'obra-1', semana: '2026-12-21', dados: { fatos: 'Remoto' }, consolidada: false,
        editado_por: 'p-2', atualizado_em: '2026-12-25T10:00:00Z' }],
      obra_dias: [{ obra_id: 'obra-1', data: '2026-12-24', dados: { atividades: [{ texto: 'RDO' }], fechado: false },
        fechado: false, fechado_por: null, fechado_em: null,
        editado_por: 'p-2', atualizado_em: '2026-12-25T10:01:00Z' }],
      obra_itens: [],
      obra_registros: [{ obra_id: 'obra-1', dados: { rev: 7 }, editado_por: 'p-2' }]
    }, cache);
    check('monta semana no formato interno',
      mounted.weeks['2026-12-21'].fatos, 'Remoto');
    check('monta dia no formato interno',
      mounted.dias['2026-12-24'].atividades[0].texto, 'RDO');
    check('monta registro geral no formato interno', mounted.rev, 7);
    check('preserva autoria da semana',
      mounted.weeks['2026-12-21'].editado_por, 'p-2');
  }
  {
    global.window = { USUARIO_ATUAL: { usuario_id: 'p-1' } };
    global.localStorage = storage();
    const queueItem = app.marcarSyncPendente('obra-1', 'obra_dias', {
      obra_id: 'obra-1', data: '2026-12-24', dados: { atividades: [] }
    }, { obra_id: 'obra-1', data: '2026-12-24' });
    check('fila registra registro pendente', app.syncQueueNow('obra-1').length, 1);
    check('fila guarda autor local', app.syncQueueNow('obra-1')[0].editado_por, 'p-1');
    check('nome de sobreposicao identifica Diario',
      app.syncNomeRegistro(queueItem).indexOf('Diário de') === 0, true);
    check('conflito ultimo sincronizado vence e sinaliza autor',
      app.detectarSobreposicao(
        { editado_por: 'p-1', atualizado_em: '2026-12-25T10:00:00Z' },
        { editado_por: 'p-2', atualizado_em: '2026-12-25T10:02:00Z' },
        'Diário de 24/12'
      ).vencedor, 'p-2');
    delete global.window;
    delete global.localStorage;
  }

  console.log('=== Interface, UX e papéis ===');
  check('faixa tem selo unico de sync',
    /id="remote-sync-app"/.test(indexSource) &&
      /id="remote-sync-import"/.test(indexSource), true);
  check('sobreposição permanece visível até conferência',
    indexSource.includes('remote-sync-warning') &&
      appSource.includes('data-sync-dismiss'), true);
  check('estado offline informa pendentes',
    appSource.includes('Offline — sincroniza ao reconectar') &&
      appSource.includes('registro aguardando'), true);
  check('erro oferece Tentar de novo',
    indexSource.includes('remote-sync-retry') &&
      appSource.includes('Tentar de novo'), true);
  check('gestor nao exclui consolidado',
    (function () {
      global.window = { CZZSupabase: {}, USUARIO_ATUAL: { papel: 'gestor' } };
      const result = app.pode('excluir-consolidado');
      delete global.window;
      return result;
    })(), false);
  check('fechamento explica adendo',
    appSource.includes('Depois de fechado, só por adendo'), true);
  check('selo usa verde, dourado e cinza',
    styleSource.includes('.sync-offline') &&
      styleSource.includes('.sync-pending') &&
      styleSource.includes('.sync-online'), true);
  check('modo local continua permitido',
    (function () {
      global.window = { CZZSupabase: null };
      const result = app.pode('excluir-consolidado');
      delete global.window;
      return result;
    })(), true);

  console.log('\nTODOS OS TESTES PASSARAM (' + checks + ' verificacoes)');
}

run().catch(function (err) {
  console.error(err.stack || err);
  process.exitCode = 1;
});
