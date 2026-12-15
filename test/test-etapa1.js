/* Teste da Etapa 1 — Dados do projeto (correção de fluxo, 14/12/2026).
 * Executa o código de produção (../app.js) em Node.
 * Critérios:
 *  (a) o formulário da Etapa 1 tem EXATAMENTE os 6 campos do print do
 *      Marcos (PROJETO, CONTRATO Nº, OBRA, INÍCIO DA OBRA, TÉRMINO DA
 *      OBRA, DATA), nesta ordem, e NÃO tem SEMANA nem INTERVALO DA SEMANA;
 *  (b) preencher o formulário e importar a validação reflete
 *      projeto/contrato/obra/datas no cabeçalho da One Page;
 *  (c) TÉRMINO DA OBRA preenchido vira a data contratual e NÃO é
 *      sobrescrito pela importação; vazio, vale a regra anterior
 *      (data final do projeto importado = 26/03/2027 na validação);
 *  (d) DATA preenchida é o valor inicial da data de status; vazia, vale
 *      a StatusDate do arquivo (22/01/2027 na validação);
 *  (e) exportar/importar os lançamentos em JSON preserva os 6 campos.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const app = require(path.join(__dirname, '..', 'app.js'));

let failures = 0;
function check(label, actual, expected) {
  const ok = actual === expected;
  console.log((ok ? '  OK  ' : 'FALHA ') + label + ' → obtido: ' + actual +
    ' | esperado: ' + expected);
  if (!ok) failures++;
}

const validacao = fs.readFileSync(
  '/home/hatch/workspace/proactivity/app-czz-fase-a-20261214/obra-exemplo-validacao-fase-a.xml', 'utf8');

console.log('=== (a) Formulário da Etapa 1: exatamente os 6 campos, sem Semana/Intervalo ===');
{
  const html = app.renderProjectForm(app.emptyProjeto(), false);
  const campos = [];
  const re = /data-projeto="([a-zA-Z]+)"/g;
  let mm;
  while ((mm = re.exec(html)) !== null) campos.push(mm[1]);
  check('nº de campos', campos.length, 6);
  check('campos na ordem do print', campos.join(','),
    'projeto,contratoNumero,obra,inicioObra,terminoObra,dataRelatorio');
  ['PROJETO', 'CONTRATO Nº', 'OBRA', 'INÍCIO DA OBRA', 'TÉRMINO DA OBRA', 'DATA']
    .forEach(function (rotulo) {
      check('rótulo "' + rotulo + '" presente', html.includes('>' + rotulo + '<'), true);
    });
  check('campos de data são type=date',
    (html.match(/type="date"/g) || []).length, 3);
  check('SEM "Semana" no formulário', html.includes('Semana'), false);
  check('SEM "SEMANA" no formulário', html.includes('SEMANA'), false);
  check('SEM "Intervalo" no formulário', html.includes('Intervalo'), false);
  check('botão Continuar presente', html.includes('id="btn-continue"'), true);
  check('normalizeProjeto descarta campo desconhecido',
    'semana' in app.normalizeProjeto({ projeto: 'X', semana: 3 }), false);
  check('projetoHasValues (vazio)', app.projetoHasValues(app.emptyProjeto()), false);
  check('projetoHasValues (preenchido)',
    app.projetoHasValues({ obra: '4G a 4R' }), true);
}

/* ---------- Harness de DOM (mesma técnica da suíte da Fase A) ---------- */
function makeStorage() {
  return {
    _d: {},
    getItem: function (k) { return k in this._d ? this._d[k] : null; },
    setItem: function (k, v) { this._d[k] = String(v); },
    removeItem: function (k) { delete this._d[k]; }
  };
}
function boot(storage) {
  const elements = {};
  function makeEl(id) {
    return {
      id: id, value: '', hidden: false, textContent: '', innerHTML: '', files: [],
      classList: { toggle: function () {}, add: function () {}, remove: function () {} },
      _handlers: {},
      addEventListener: function (ev, fn) { this._handlers[ev] = fn; },
      querySelectorAll: function () { return []; },
      click: function () {}
    };
  }
  function getEl(id) {
    if (!elements[id]) elements[id] = makeEl(id);
    return elements[id];
  }
  global.document = {
    readyState: 'complete',
    getElementById: getEl,
    addEventListener: function () {}
  };
  global.localStorage = storage;
  global.FileReader = function () {};
  global.FileReader.prototype.readAsArrayBuffer = function (file) {
    this.result = file._buffer;
    if (this.onload) this.onload();
  };
  const appPath = path.join(__dirname, '..', 'app.js');
  delete require.cache[require.resolve(appPath)];
  require(appPath); // initApp() roda na carga do módulo
  return { els: elements, get: getEl };
}
function importarValidacao(elements) {
  const buf = fs.readFileSync(
    '/home/hatch/workspace/proactivity/app-czz-fase-a-20261214/obra-exemplo-validacao-fase-a.xml');
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const fi = elements['file-input'];
  fi.files = [{ name: 'obra-exemplo-validacao-fase-a.xml', _buffer: ab }];
  fi._handlers.change();
}
function continuar(elements) {
  elements['import-screen']._handlers.click({ target: { id: 'btn-continue' } });
}

console.log('=== (b, c, d) Formulário preenchido → importação: precedência no cabeçalho e nas datas ===');
{
  const storage = makeStorage();
  const B = boot(storage);
  const el = B.els;
  check('tela inicial é a Etapa 1 (importação oculta)', el['step-import'].hidden, true);
  check('Etapa 1 visível', el['step-projeto'].hidden, false);
  check('formulário renderizado na Etapa 1',
    el['step-projeto'].innerHTML.includes('data-projeto="projeto"'), true);

  B.get('pj-projeto').value = 'CANOPUS';
  B.get('pj-contratoNumero').value = 'CT-77/2026';
  B.get('pj-obra').value = '4G a 4R e 5G a 5R';
  B.get('pj-inicioObra').value = '2026-05-04';
  B.get('pj-terminoObra').value = '2026-11-13';
  B.get('pj-dataRelatorio').value = '2026-08-18';
  continuar(el);
  check('Continuar leva à Etapa 2', el['step-import'].hidden, false);
  check('Etapa 1 oculta após Continuar', el['step-projeto'].hidden, true);

  importarValidacao(el);
  check('(c) TÉRMINO do formulário vira a contratual (não a do arquivo)',
    el['contractual-date'].value, '2026-11-13');
  check('(d) DATA do formulário é a data de status inicial',
    el['status-date'].value, '2026-08-18');

  const op = el['view-onepage'].innerHTML;
  check('(b) One Page: título é o PROJETO do formulário', op.includes('<h2>CANOPUS</h2>'), true);
  check('(b) One Page: contrato do formulário', op.includes('Contrato CT-77/2026'), true);
  check('(b) One Page: obra do formulário', op.includes('Obra: 4G a 4R e 5G a 5R'), true);
  check('(b) One Page: início da obra do formulário', op.includes('Início da obra: 04/05/2026'), true);
  check('(b) One Page: término da obra do formulário', op.includes('Término da obra: 13/11/2026'), true);
  check('(b) One Page: data do relatório', op.includes('Data: 18/08/2026'), true);

  const lancKey = Object.keys(storage._d).find(k => k.includes('lancamentos'));
  const saved = JSON.parse(storage._d[lancKey]);
  check('(b) dados gravados nos lançamentos do projeto',
    saved.projeto.projeto + '|' + saved.projeto.terminoObra, 'CANOPUS|2026-11-13');

  // Voltar (Etapa 2 → Etapa 1) mantém os valores no formulário
  el['import-screen']._handlers.click({ target: { id: 'btn-back' } });
  check('Voltar reexibe a Etapa 1', el['step-projeto'].hidden, false);
  check('formulário re-renderizado com os valores',
    el['step-projeto'].innerHTML.includes('value="CANOPUS"'), true);
}

console.log('=== (c, d) Formulário vazio: valem as regras anteriores do arquivo ===');
{
  const el = boot(makeStorage()).els;
  continuar(el); // sem preencher nada
  importarValidacao(el);
  check('(c) contratual = data final do projeto importado',
    el['contractual-date'].value, '2027-03-26');
  check('(d) status = StatusDate do arquivo', el['status-date'].value, '2027-01-22');
  check('One Page: título cai para o nome do arquivo',
    el['view-onepage'].innerHTML.includes('Obra Exemplo'), true);
}

console.log('=== (e) Exportar/importar JSON preserva os 6 campos ===');
{
  const e = app.emptyEntries();
  e.projeto = {
    projeto: 'CANOPUS', contratoNumero: 'CT-77/2026', obra: '4G a 4R e 5G a 5R',
    inicioObra: '2026-05-04', terminoObra: '2026-11-13', dataRelatorio: '2026-08-18'
  };
  const payload = { app: 'CZZ - Gestão', tipo: 'lancamentos-fase-b', versao: 1, entries: e };
  const back = app.normalizeEntries(JSON.parse(JSON.stringify(payload)).entries);
  ['projeto', 'contratoNumero', 'obra', 'inicioObra', 'terminoObra', 'dataRelatorio']
    .forEach(function (k) {
      check('JSON preserva projeto.' + k, back.projeto[k], e.projeto[k]);
    });
  const vazio = app.normalizeEntries({});
  check('entries sem projeto → projeto vazio (6 campos)',
    Object.keys(vazio.projeto).length, 6);
}

delete global.document;
delete global.FileReader;
delete global.localStorage;

console.log(failures === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + failures + ' FALHA(S)');
process.exit(failures === 0 ? 0 : 1);
