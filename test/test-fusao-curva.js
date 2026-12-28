/* Teste da issue #44 — Fusão Curva S + Previsto × Realizado (aba única).
 * Executa o código de produção (../app.js) em Node cobrindo D1–D8:
 *  (a) existe UMA aba com o rótulo fundido ("Curva S e Previsto × Realizado"),
 *      8 abas na navegação, e não existem mais tab-desvios/view-desvios;
 *      valor antigo salvo ('desvios') redireciona para 'curvas';
 *  (b) a view fundida contém os 4 blocos do D2 em ordem estrita:
 *      faixa-resumo → Curva S completa → Dados da curva (acumulado) →
 *      seção Previsto × Realizado (e editor de reprogramação abaixo);
 *  (c) o filtro de desvios (#dev-filter) continua filtrando na aba fundida;
 *  (d) o modo somente-realizado (sem atividades datadas) renderiza as duas
 *      seções com suas notas explicativas, sem erro e sem NaN; o estado
 *      vazio total também renderiza ambas as notas;
 *  (e) os valores exibidos na faixa-resumo e na seção de desvios batem
 *      identicamente com computeMetrics(), One Page e renderDeviationTab();
 *  (D5/D7) citações internas atualizadas e CACHE_VERSION incrementada.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const app = require(path.join(__dirname, '..', 'app.js'));

const rootDir = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const styleCss = fs.readFileSync(path.join(rootDir, 'style.css'), 'utf8');
const swJs = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
const appJs = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const readmeMd = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
const validacao = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'obra-exemplo-validacao-fase-a.xml'), 'utf8');

let checks = 0;
function check(label, actual, expected) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
  console.log('  OK  ' + label);
}

function makeStorage() {
  const data = {};
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) { data[k] = String(v); },
    removeItem: function (k) { delete data[k]; }
  };
}

function makeDomEnv() {
  const elements = {};
  function makeEl(id) {
    const classes = new Set();
    return {
      id: id,
      value: '',
      hidden: false,
      textContent: '',
      innerHTML: '',
      files: [],
      open: false,
      _handlers: {},
      classList: {
        toggle: function (c, force) {
          if (force === undefined) {
            if (classes.has(c)) classes.delete(c); else classes.add(c);
          } else if (force) classes.add(c);
          else classes.delete(c);
        },
        add: function (c) { classes.add(c); },
        remove: function (c) { classes.delete(c); },
        contains: function (c) { return classes.has(c); }
      },
      addEventListener: function (ev, fn) { this._handlers[ev] = fn; },
      querySelector: function () { return null; },
      querySelectorAll: function () { return []; },
      getAttribute: function () { return null; },
      setAttribute: function () {},
      focus: function () {},
      click: function () {}
    };
  }
  const doc = {
    readyState: 'complete',
    documentElement: { classList: makeEl('doc-el').classList },
    body: { classList: makeEl('body').classList },
    getElementById: function (id) {
      if (!elements[id]) elements[id] = makeEl(id);
      return elements[id];
    },
    addEventListener: function () {}
  };
  return { elements: elements, doc: doc };
}

console.log('=== (a) Aba única e remoção de tab-desvios/view-desvios (D1) ===');
{
  const navMatch = indexHtml.match(/<nav class="tabs">([\s\S]*?)<\/nav>/);
  assert.ok(navMatch, 'nav.tabs presente no index.html');
  const tabButtons = navMatch[1].match(/<button[^>]*class="tab(?:\s[^"]*)?"[^>]*>/g) || [];
  check('exatamente 8 abas na navegação', tabButtons.length, 8);
  check('aba tab-curvas com rótulo fundido',
    indexHtml.includes('<button type="button" id="tab-curvas" class="tab">Curva S e Previsto × Realizado</button>'),
    true);
  check('view-curvas mantida', indexHtml.includes('id="view-curvas"'), true);
  check('tab-desvios removida do index.html', indexHtml.includes('tab-desvios'), false);
  check('view-desvios removida do index.html', indexHtml.includes('view-desvios'), false);
  check('#view-desvios removido do style.css', styleCss.includes('#view-desvios'), false);
  check('normalizeTab redireciona valor antigo "desvios" para "curvas"',
    app.normalizeTab('desvios'), 'curvas');
  check('normalizeTab preserva outras abas', app.normalizeTab('onepage'), 'onepage');
  check('TABS em app.js tem 8 entradas e não contém "desvios"',
    /var TABS = \['onepage', 'diario', 'painel', 'cronograma', 'curvas',\s*'pendencias', 'histogramas', 'quinzenal'\]/.test(appJs),
    true);
}

console.log('=== (b) Ordem dos 4 blocos na aba fundida (D2) ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const m = app.computeMetrics(model, {});
  const e = app.emptyEntries();
  const html = app.renderCurveTab(model, m, e, 'atrasadas');

  const iTitle = html.indexOf('<h2>Curva S e Previsto × Realizado</h2>');
  const iStrip = html.indexOf('class="cards curva-resumo"');
  const iSvg = html.indexOf('class="curve"');
  const iLegend = html.indexOf('class="legend"');
  const iDataTable = html.indexOf('<h3>Dados da curva (acumulado)</h3>');
  const iDevSection = html.indexOf('<h2>Previsto × Realizado e Desvio</h2>');
  const iDisc = html.indexOf('<h3>Por disciplina / frente</h3>');
  const iAtv = html.indexOf('<h3>Por atividade</h3>');
  const iFilter = html.indexOf('id="dev-filter"');
  const iReprog = html.indexOf('curva-reprog-editor');

  check('título da aba fundida presente', iTitle >= 0, true);
  check('bloco 1 (faixa-resumo) após título', iStrip > iTitle, true);
  check('bloco 2 (Curva S + legenda) após faixa-resumo',
    iSvg > iStrip && iLegend > iSvg, true);
  check('bloco 3 (tabela de dados) após legenda', iDataTable > iLegend, true);
  check('bloco 4 (Previsto × Realizado + filtro) após tabela de dados',
    iDevSection > iDataTable && iDisc > iDevSection && iAtv > iDisc && iFilter > iAtv, true);
  check('editor de reprogramação fica após os 4 blocos', iReprog > iFilter, true);
  check('faixa-resumo exibe os 4 rótulos esperados',
    html.includes('Previsto acum.') &&
    html.includes('Realizado acum.') &&
    html.includes('Desvio') &&
    html.includes('Aderência'), true);
}

console.log('=== (c) Filtro de desvios (#dev-filter) na aba fundida (D2/D8) ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const m = app.computeMetrics(model, {});
  const e = app.emptyEntries();

  const htmlAtrasadas = app.renderCurveTab(model, m, e, 'atrasadas');
  const htmlTodas = app.renderCurveTab(model, m, e, 'todas');
  check('filtro "atrasadas" inclui Blocos e baldrames',
    htmlAtrasadas.includes('Blocos e baldrames'), true);
  check('filtro "atrasadas" exclui atividade futura (Alvenaria)',
    htmlAtrasadas.includes('Alvenaria'), false);
  check('filtro "todas" inclui atividade futura (Alvenaria)',
    htmlTodas.includes('Alvenaria'), true);
  check('filtro "todas" marca option todas como selected',
    htmlTodas.includes('<option value="todas" selected>'), true);

  // Teste via DOM: troca do select #dev-filter dentro da aba tab-curvas re-renderiza view-curvas
  const origDoc = global.document;
  const origLS = global.localStorage;
  const origFR = global.FileReader;
  const origWin = global.window;
  const env = makeDomEnv();
  global.document = env.doc;
  global.localStorage = makeStorage();
  global.window = { CZZSupabase: null, addEventListener: function () {} };
  global.FileReader = function () {};
  global.FileReader.prototype.readAsArrayBuffer = function (file) {
    this.result = file._buffer;
    if (this.onload) this.onload();
  };

  try {
    const appPath = path.join(rootDir, 'app.js');
    delete require.cache[require.resolve(appPath)];
    require(appPath);

    const buf = fs.readFileSync(path.join(__dirname, 'fixtures', 'obra-exemplo-validacao-fase-a.xml'));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    env.elements['file-input'].files = [{ name: 'obra-exemplo-validacao-fase-a.xml', _buffer: ab }];
    env.elements['file-input']._handlers.change();

    env.elements['tab-curvas']._handlers.click();
    check('DOM: aba curvas ativa e contém filtro',
      env.elements['view-curvas'].hidden === false &&
      env.elements['view-curvas'].innerHTML.includes('id="dev-filter"'), true);
    check('DOM: inicialmente em atrasadas (sem Alvenaria)',
      env.elements['view-curvas'].innerHTML.includes('Alvenaria'), false);

    env.elements['dev-filter'].value = 'todas';
    env.elements['dev-filter']._handlers.change();
    check('DOM: após trocar filtro para "todas", Alvenaria aparece',
      env.elements['view-curvas'].innerHTML.includes('Alvenaria'), true);
  } finally {
    global.document = origDoc;
    global.localStorage = origLS;
    global.FileReader = origFR;
    global.window = origWin;
  }
}

console.log('=== (d) Estados vazios e somente-realizado preservados (D4) ===');
{
  const e1 = app.emptyEntries();
  e1.atividades = [
    app.normalizeAtividadeObra({
      uid: 'u1', codigo: '1', descricao: 'Serviço sem datas', inicio: '', termino: '', peso: 50
    }),
    app.normalizeAtividadeObra({
      uid: 'u2', codigo: '2', descricao: 'Outro sem datas', inicio: '', termino: '', peso: 50
    })
  ];
  app.setAvancoAtividadeNaSemana(e1, '2027-01-04', 'u1', 20);
  app.setAvancoAtividadeNaSemana(e1, '2027-01-11', 'u1', 60);
  app.setAvancoAtividadeNaSemana(e1, '2027-01-11', 'u2', 20);

  const sd = app.isoToDate('2027-01-15');
  const m1Model = app.synthesizeModelFromAtividades(e1, { statusDate: sd });
  const m1 = app.computeMetrics(m1Model, { statusDate: sd });
  const htmlRealOnly = app.renderCurveTab(m1Model, m1, e1, 'atrasadas');

  check('somente-realizado mostra faixa-resumo com 40,0% e traços no previsto/desvio/aderência',
    htmlRealOnly.includes('class="cards curva-resumo"') &&
    htmlRealOnly.includes('40,0%') &&
    htmlRealOnly.includes('sem atividades datadas'), true);
  check('somente-realizado mostra nota explicativa da curva e não desenha previsto',
    htmlRealOnly.includes('Previsto indisponível:') &&
    !htmlRealOnly.includes('class="line-planned"'), true);
  check('somente-realizado inclui tabela de dados e seção de desvios com nota',
    htmlRealOnly.includes('<h3>Dados da curva (acumulado)</h3>') &&
    htmlRealOnly.includes('<h2>Previsto × Realizado e Desvio</h2>') &&
    htmlRealOnly.includes('nenhuma atividade datada (com baseline ou datas planejadas)'), true);
  check('somente-realizado sem NaN', htmlRealOnly.includes('NaN'), false);

  const htmlEmpty = app.renderCurveTab(null, null, app.emptyEntries(), 'atrasadas');
  check('vazio total renderiza notas vazias das duas seções sem NaN',
    htmlEmpty.includes('Sem atividades datadas nem lançamentos de avanço ainda.') &&
    htmlEmpty.includes('Nenhuma atividade cadastrada para comparação de previsto × realizado.') &&
    !htmlEmpty.includes('NaN'), true);
}

console.log('=== (e) Valores idênticos ao motor e One Page (D3) ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const m = app.computeMetrics(model, {});
  const e = app.emptyEntries();
  const mergedHtml = app.renderCurveTab(model, m, e, 'atrasadas');
  const stripHtml = mergedHtml.split('class="cards curva-resumo"')[1].split('</div><svg')[0];
  const opHtml = app.renderOnePage(model, m, e);
  const devHtml = app.renderDeviationTab(model, m, e, 'atrasadas');

  check('faixa-resumo exibe mesmo Previsto acum. do motor (27,3%)',
    stripHtml.includes(app.fmtPct(m.plannedPct)) && opHtml.includes(app.fmtPct(m.plannedPct)), true);
  check('faixa-resumo exibe mesmo Realizado acum. do motor (21,8%)',
    stripHtml.includes(app.fmtPct(m.realPct)) && opHtml.includes(app.fmtPct(m.realPct)), true);
  check('faixa-resumo exibe mesmo Desvio do motor (−5,5 p.p.)',
    stripHtml.includes(app.fmtPP(m.deviationPP)) && opHtml.includes(app.fmtPP(m.deviationPP)), true);
  check('faixa-resumo exibe mesma Aderência do motor (80,0%)',
    stripHtml.includes(app.fmtPct(m.adherence)) && opHtml.includes(app.fmtPct(m.adherence)), true);
  check('seção de desvios na aba fundida é idêntica à renderDeviationTab()',
    mergedHtml.includes(devHtml), true);
}

console.log('=== (D5 / D7) Referências internas e CACHE_VERSION ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const m = app.computeMetrics(model, {});
  const opHtml = app.renderOnePage(model, m, app.emptyEntries());
  check('One Page referencia aba "Curva S e Previsto × Realizado"',
    opHtml.includes('aba Curva S e Previsto × Realizado.'), true);
  check('app.js não referencia mais "aba Previsto × Realizado e Desvio"',
    appJs.includes('aba Previsto × Realizado e Desvio'), false);
  check('README.md não referencia mais "aba de desvios"',
    readmeMd.includes('aba de desvios'), false);
  check('sw.js incrementou CACHE_VERSION com tema 20261228-fusao-curva preservando anteriores',
    swJs.includes('-20261227-voltar-login-20261228-fusao-curva'), true);
}

console.log('\nTODOS OS TESTES PASSARAM (' + checks + ' verificacoes)');
