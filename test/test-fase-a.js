/* Teste da Fase A — executa o código de produção (../app.js) em Node.
 * Critérios de aceite:
 *  - arquivo original (sem baseline): real 21,8%, sem baseline, prazo consumido null,
 *    entrega 26/03/2027, status 1 finalizada / 1 em execução / 3 futuras + 1 marco
 *    (= 1/1/4 contando o marco nas futuras, como no brief), Fundação 60%, Estrutura 0%.
 *  - arquivo de validação (com baseline): real 21,8 × previsto 27,3, aderência 80,0%,
 *    desvio −5,5 p.p., prazo consumido 25,0% (15/60 dias úteis),
 *    status 1/1/1(atrasada)/3 + 1 marco, Blocos 20% real × 50% previsto.
 *  - parsers P6 XML e XER com arquivos sintéticos mínimos.
 *  - data contratual: pré-preenchida com a data final do projeto importado
 *    (tarefa-raiz → maior término baseline → maior término planejado) e
 *    preservada quando o usuário a edita e troca a data de status (stub de DOM).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const app = require(path.join(__dirname, '..', 'app.js'));

let failures = 0;
function check(label, actual, expected, tol) {
  const ok = tol !== undefined
    ? Math.abs(actual - expected) <= tol
    : actual === expected;
  console.log((ok ? '  OK  ' : 'FALHA ') + label + ' → obtido: ' + actual +
    ' | esperado: ' + expected);
  if (!ok) failures++;
}
function approx(v, dec) { return v === null ? null : Number(v.toFixed(dec)); }

const original = fs.readFileSync(
  path.join(__dirname, '..', '..', 'obra-exemplo-msproject.xml'), 'utf8');
const validacao = fs.readFileSync(
  '/home/hatch/workspace/proactivity/app-czz-fase-a-20261214/obra-exemplo-validacao-fase-a.xml', 'utf8');

console.log('=== Arquivo original (sem baseline) ===');
{
  const model = app.parseScheduleFile(original, 'obra-exemplo-msproject.xml');
  const m = app.computeMetrics(model, {});
  check('formato', model.format, 'msproject');
  check('atividades no cálculo (folhas)', m.leaves.length, 5);
  check('marcos', m.milestones.length, 1);
  check('duração total (h)', m.totalDurationH, 440);
  check('avanço real %', approx(m.realPct, 1), 21.8, 0.05);
  check('hasBaseline', m.hasBaseline, false);
  check('previsto (null sem baseline)', m.plannedPct, null);
  check('aderência (null sem baseline)', m.adherence, null);
  check('prazo consumido (null)', m.prazoConsumido, null);
  check('entrega prevista', app.fmtDate(m.entregaPrevista), '26/03/2027');
  check('finalizadas', m.counts.finalizadas, 1);
  check('em execução', m.counts.emExecucao, 1);
  check('atrasadas (não calculadas)', m.counts.atrasadas, 0);
  check('futuras (folhas)', m.counts.futuras, 3);
  check('futuras + marco (brief 1/1/4)', m.counts.futuras + m.counts.marcos, 4);
  const fund = m.groups.find(g => g.name === 'Fundacao');
  const estr = m.groups.find(g => g.name === 'Estrutura');
  check('grupo Fundação real %', approx(fund.realPct, 1), 60, 0.05);
  check('grupo Estrutura real %', approx(estr.realPct, 1), 0, 0.05);
  const html = app.renderPanel(model, m);
  check('painel mostra selo SEM LINHA DE BASE', html.includes('SEM LINHA DE BASE'), true);
}

console.log('=== Arquivo de validação (com baseline, status 22/01/2027) ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const m = app.computeMetrics(model, {});
  check('data de status do arquivo', app.fmtDate(model.statusDate), '22/01/2027');
  check('hasBaseline', m.hasBaseline, true);
  check('avanço real %', approx(m.realPct, 1), 21.8, 0.05);
  check('previsto %', approx(m.plannedPct, 1), 27.3, 0.05);
  check('aderência %', approx(m.adherence, 1), 80.0, 0.1);
  check('desvio p.p.', approx(m.deviationPP, 1), -5.5, 0.05);
  check('prazo consumido %', approx(m.prazoConsumido.pct, 1), 25.0, 0.05);
  check('prazo consumido dias úteis', m.prazoConsumido.elapsedWD + '/' + m.prazoConsumido.totalWD, '15/60');
  check('entrega prevista', app.fmtDate(m.entregaPrevista), '26/03/2027');
  check('entrega baseline', app.fmtDate(m.entregaBaseline), '26/03/2027');
  // tendência: 45 dias úteis restantes / aderência 0,80 = 56,25 → 57 dias úteis
  // após 22/01/2027 (arredonda para cima: entrega ao fim do dia) = 13/04/2027
  check('tendência de entrega', app.fmtDate(m.tendenciaDate), '13/04/2027');
  check('finalizadas', m.counts.finalizadas, 1);
  check('em execução', m.counts.emExecucao, 1);
  check('atrasadas', m.counts.atrasadas, 1);
  check('futuras', m.counts.futuras, 3);
  check('marcos', m.counts.marcos, 1);
  const blocos = model.activities.find(a => a.name === 'Blocos e baldrames');
  const info = m.perActivity[blocos.uid];
  check('Blocos % previsto', approx(info.plannedPct, 1), 50, 0.05);
  check('Blocos % real', blocos.percent, 20);
  check('Blocos atrasada', info.late, true);
  const fund = m.groups.find(g => g.name === 'Fundacao');
  check('Fundação real %', approx(fund.realPct, 1), 60, 0.05);
  check('Fundação previsto %', approx(fund.plannedPct, 1), 75, 0.05);
  const html = app.renderPanel(model, m);
  check('painel mostra 21,8% × 27,3%', html.includes('21,8%') && html.includes('27,3%'), true);
  const table = app.renderScheduleTable(model, m,
    { search: '', statusFilter: 'todas', maxLevel: 0, collapsed: new Set() });
  check('tabela lista Blocos e o marco',
    table.includes('Blocos e baldrames') && table.includes('Entrega da estrutura'), true);
}

console.log('=== Parser P6 XML (sintético) ===');
{
  const xml = fs.readFileSync(path.join(__dirname, 'exemplo-p6.xml'), 'utf8');
  const model = app.parseScheduleFile(xml, 'exemplo-p6.xml');
  const m = app.computeMetrics(model, {});
  check('formato', model.format, 'p6xml');
  check('nome do projeto', model.name, 'Obra P6 Exemplo');
  check('folhas', m.leaves.length, 2);
  check('marcos', m.milestones.length, 1);
  check('avanço real %', approx(m.realPct, 1), 50, 0.05);
  check('hasBaseline (Planned*)', m.hasBaseline, true);
}

console.log('=== Parser XER (sintético) ===');
{
  const xer = fs.readFileSync(path.join(__dirname, 'exemplo.xer'), 'utf8');
  const model = app.parseScheduleFile(xer, 'exemplo.xer');
  const m = app.computeMetrics(model, {});
  check('formato', model.format, 'xer');
  check('folhas', m.leaves.length, 2);
  check('marcos', m.milestones.length, 1);
  check('avanço real %', approx(m.realPct, 1), 50, 0.05);
  check('hasBaseline (projeto-base)', m.hasBaseline, true);
  check('data de status (last_recalc_date)', app.fmtDate(model.statusDate), '22/01/2027');
}

console.log('=== Data contratual padrão (data final do projeto importado) ===');
{
  const modelV = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  check('validação: término da tarefa-raiz (nível 0)', app.fmtDate(modelV.projectFinish), '26/03/2027');
  check('validação: contratual pré-preenchida', app.fmtDate(app.defaultContractualDate(modelV)), '26/03/2027');
  const mV = app.computeMetrics(modelV, { contractualDate: app.defaultContractualDate(modelV) });
  const htmlV = app.renderPanel(modelV, mV);
  check('validação: card Entrega prevista mostra contratual (no prazo)',
    htmlV.includes('contratual 26/03/2027') && htmlV.includes('no prazo'), true);

  const modelO = app.parseScheduleFile(original, 'obra-exemplo-msproject.xml');
  check('original (sem baseline): contratual pré-preenchida',
    app.fmtDate(app.defaultContractualDate(modelO)), '26/03/2027');

  const modelP6 = app.parseScheduleFile(
    fs.readFileSync(path.join(__dirname, 'exemplo-p6.xml'), 'utf8'), 'exemplo-p6.xml');
  check('P6 XML: contratual = maior término da baseline (Planned*)',
    app.fmtDate(app.defaultContractualDate(modelP6)), '26/03/2027');

  const modelX = app.parseScheduleFile(
    fs.readFileSync(path.join(__dirname, 'exemplo.xer'), 'utf8'), 'exemplo.xer');
  check('XER: contratual = maior término da baseline (projeto-base)',
    app.fmtDate(app.defaultContractualDate(modelX)), '26/03/2027');
}

console.log('=== Interface (stub de DOM): importação preenche; edição manual é preservada ===');
{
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
  global.document = {
    readyState: 'complete',
    getElementById: function (id) {
      if (!elements[id]) elements[id] = makeEl(id);
      return elements[id];
    },
    addEventListener: function () {}
  };
  global.FileReader = function () {};
  global.FileReader.prototype.readAsArrayBuffer = function (file) {
    this.result = file._buffer;
    if (this.onload) this.onload();
  };
  const appPath = path.join(__dirname, '..', 'app.js');
  delete require.cache[require.resolve(appPath)];
  require(appPath); // com document definido, initApp() roda na carga do módulo

  const buf = fs.readFileSync(
    '/home/hatch/workspace/proactivity/app-czz-fase-a-20261214/obra-exemplo-validacao-fase-a.xml');
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const fileInput = elements['file-input'];
  fileInput.files = [{ name: 'obra-exemplo-validacao-fase-a.xml', _buffer: ab }];
  fileInput._handlers.change();
  check('DOM: contratual preenchida na importação', elements['contractual-date'].value, '2027-03-26');
  check('DOM: data de status preenchida na importação', elements['status-date'].value, '2027-01-22');

  // Usuário edita a contratual...
  const cd = elements['contractual-date'];
  cd.value = '2027-04-30';
  cd._handlers.change({ target: cd });
  // ...e depois troca a data de status: a contratual editada NÃO pode mudar.
  const sd = elements['status-date'];
  sd.value = '2027-02-01';
  sd._handlers.change({ target: sd });
  check('DOM: contratual editada preservada após troca da data de status', cd.value, '2027-04-30');

  delete global.document;
  delete global.FileReader;
}

console.log(failures === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + failures + ' FALHA(S)');
process.exit(failures === 0 ? 0 : 1);
