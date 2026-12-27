/* Teste da issue #42 — Operar sem cronograma + atividades da obra por campos.
 * Executa o código de produção (../app.js) em Node:
 *  1. Com model = null, render() executa e a troca de abas marca hidden
 *     corretamente em todas as 9 abas, sem exceção (e estado vazio da
 *     One Page preservado).
 *  2. Diário salva e relê um dia completo sem modelo (renderDiarioTab sem
 *     referência a model + round-trip JSON/localStorage).
 *  3. Atividade manual por campos entra na lista, persiste e é relida;
 *     atividade sem datas é aceita; sync remoto em obra_registros espelha
 *     o padrão das baselines.
 *  4. Modelo sintetizado de atividades manuais produz métricas (previsto > 0
 *     com datas/pesos; realizado a partir de lançamento semanal em week.avancos).
 *  5. Importação XML (fixtures existentes) popula entries.atividades e
 *     sintetiza modelo equivalente ao parser atual (regressão zero).
 *  6. Curva S em dois degraus: realizado sem previsto quando não há atividade
 *     datada; curva completa quando há atividades datadas.
 *  7. Quinzenal híbrida (atividades manuais datadas + itens manuais) e
 *     estados vazios de Painel / Previsto × Realizado / Histogramas.
 *  8. D9: Voltar aos Projetos com model = null permanece na lista de projetos;
 *     login explícito sempre cai na Tela de Projetos mesmo com contexto salvo;
 *     reload em sessão autenticada restaura o projeto salvo.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const app = require(path.join(__dirname, '..', 'app.js'));

let checks = 0;
function check(label, actual, expected, tol) {
  if (tol !== undefined) {
    assert.ok(actual !== null && actual !== undefined && Math.abs(actual - expected) <= tol,
      label + ' → obtido: ' + actual + ' | esperado: ' + expected);
  } else {
    assert.deepStrictEqual(actual, expected, label);
  }
  checks++;
  console.log('  OK  ' + label);
}
function approx(v, dec) { return v === null || v === undefined ? null : Number(v.toFixed(dec)); }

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

console.log('=== 1. model = null: render() e troca de abas sem exceção ===');
{
  const origDoc = global.document;
  const origLS = global.localStorage;
  const origWin = global.window;
  const env = makeDomEnv();
  const ls = makeStorage();
  global.document = env.doc;
  global.localStorage = ls;
  global.window = { CZZSupabase: null, addEventListener: function () {} };

  try {
    const appPath = path.join(__dirname, '..', 'app.js');
    delete require.cache[require.resolve(appPath)];
    require(appPath);

    // Preenche dados na Etapa 1 e pula importação (modo local sem cronograma)
    env.doc.getElementById('pj-projeto').value = 'Obra Sem Cronograma';
    env.doc.getElementById('pj-obra').value = 'Galpão Norte';
    env.doc.getElementById('pj-dataRelatorio').value = '2026-12-26';
    env.elements['btn-skip-import']._handlers.click();

    check('app-screen visível sem cronograma', env.elements['app-screen'].hidden, false);
    check('import-screen oculto sem cronograma', env.elements['import-screen'].hidden, true);
    check('One Page mantém estado vazio da issue #39',
      env.elements['view-onepage'].innerHTML.includes('remote-empty-panel') &&
      env.elements['view-onepage'].innerHTML.includes('Importar cronograma'), true);

    const tabs = ['onepage', 'diario', 'painel', 'cronograma', 'curvas', 'desvios',
      'pendencias', 'histogramas', 'quinzenal'];
    tabs.forEach(function (activeTab) {
      env.elements['tab-' + activeTab]._handlers.click();
      tabs.forEach(function (t) {
        check('aba ' + activeTab + ' ativa → view-' + t + '.hidden=' + (t !== activeTab),
          env.elements['view-' + t].hidden, t !== activeTab);
      });
      check('aba ' + activeTab + ' marcou classe active',
        env.elements['tab-' + activeTab].classList.contains('active'), true);
    });

    // Conteúdo de estado vazio / editor nas abas dependentes
    check('Painel sem modelo mostra estado vazio',
      env.elements['view-painel'].innerHTML.includes('Nenhuma atividade cadastrada'), true);
    check('Cronograma sem modelo mostra editor Atividades da obra',
      env.elements['schedule-table'].innerHTML.includes('Atividades da obra') &&
      env.elements['schedule-table'].innerHTML.includes('data-action="add-atividade"'), true);
    check('Curva S sem dados mostra estado vazio',
      env.elements['view-curvas'].innerHTML.includes('Sem atividades datadas nem lançamentos'), true);
    check('Previsto × Realizado sem atividades mostra estado vazio',
      env.elements['view-desvios'].innerHTML.includes('Nenhuma atividade cadastrada'), true);
    check('Quinzenal sem dados mostra estado vazio digno',
      env.elements['view-quinzenal'].innerHTML.includes('Nenhuma atividade datada nem item manual'), true);
    check('Histogramas sem dados mostra aviso vazio',
      env.elements['view-histogramas'].innerHTML.includes('Sem efetivo lançado ainda'), true);

    // Clicar em "Fechar tudo" sem modelo não lança erro
    env.elements['btn-collapse']._handlers.click();
    check('btn-collapse sem modelo não lança erro', true, true);
  } finally {
    global.document = origDoc;
    global.localStorage = origLS;
    global.window = origWin;
  }
}

console.log('=== 2. Diário salva e relê um dia completo sem modelo ===');
{
  const origLS = global.localStorage;
  const ls = makeStorage();
  global.localStorage = ls;
  try {
    const e = app.emptyEntries();
    e.projeto.projeto = 'Obra Campo';
    e.projeto.obra = 'Reservatório Sul';
    const diaISO = '2026-12-23';
    const wk = app.weekKeyOf(app.isoToDate(diaISO));
    const week = app.getWeek(e, wk);
    app.setClimaDia(week, diaISO, { mm: '4.5', condicao: 'Chuva', praticavel: 'Parcial' });
    const dia = app.getDia(e, diaISO);
    dia.efetivo.MOD = { Pedreiro: { p: '4', r: '3' } };
    dia.atividades.push({ texto: 'Concretagem da base', situacao: 'Em andamento', codigo: 'R' });
    dia.ocorrencias.push({ texto: 'Chuva forte à tarde', causa: 'C6', horasParadas: '2' });
    dia.materiais.push({ material: 'Cimento CP-II', fornecedor: 'Cimenteira', nf: '1234', quantidade: '40 sc', conferido: true });
    app.addAdendo(dia, 'Retomada após chuva', '2026-12-23');

    const saveRes = app.saveEntries('obra-sem-modelo', e);
    check('saveEntries sem modelo retorna ok', saveRes.ok, true);

    const raw = ls.getItem('czz-gestao:lancamentos:v1:obra-sem-modelo');
    const relido = app.normalizeEntries(JSON.parse(raw));
    const dRelido = app.getDia(relido, diaISO);
    check('Diário relido preserva atividade', dRelido.atividades[0].texto, 'Concretagem da base');
    check('Diário relido preserva ocorrência', dRelido.ocorrencias[0].texto, 'Chuva forte à tarde');
    check('Diário relido preserva material conferido', dRelido.materiais[0].conferido, true);
    check('Diário relido preserva efetivo MOD', dRelido.efetivo.MOD.Pedreiro.r, '3');
    check('Diário relido preserva adendo', dRelido.adendos[0].texto, 'Retomada após chuva');
    check('Diário relido preserva clima da semana',
      app.climaDia(app.getWeek(relido, wk), diaISO).mm, '4.5');

    const html = app.renderDiarioTab(null, null, relido, diaISO);
    check('renderDiarioTab(null, null, ...) renderiza conteúdo completo',
      html.includes('Concretagem da base') &&
      html.includes('Chuva forte à tarde') &&
      html.includes('Cimento CP-II') &&
      html.includes('Obra Campo'), true);
    check('renderDiarioTab não referencia model.name',
      fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8')
        .match(/function renderDiarioTab[\s\S]*?\n\/\* ==================== Aba Programação Quinzenal/)[0]
        .includes('model.'), false);
  } finally {
    global.localStorage = origLS;
  }
}

console.log('=== 3. Atividade manual por campos: lista, persistência e sync ===');
{
  const e = app.emptyEntries();
  e.atividades.push(app.normalizeAtividadeObra({
    uid: 'pai-1', codigo: '1', descricao: 'Fundação', paiUid: '',
    unidade: 'vb', quantidade: '1', inicio: '', termino: '', peso: 0
  }));
  e.atividades.push(app.normalizeAtividadeObra({
    uid: 'atv-1', codigo: '1.1', descricao: 'Escavação manual', paiUid: 'pai-1',
    unidade: 'm³', quantidade: '120', inicio: '', termino: '', peso: 40
  }));

  const roundTrip = app.normalizeEntries(JSON.parse(JSON.stringify(e)));
  check('round-trip preserva quantidade de atividades', roundTrip.atividades.length, 2);
  check('round-trip preserva paiUid', roundTrip.atividades[1].paiUid, 'pai-1');
  check('round-trip preserva unidade e quantidade',
    roundTrip.atividades[1].unidade + '|' + roundTrip.atividades[1].quantidade, 'm³|120');
  check('atividade sem datas é aceita com strings vazias',
    roundTrip.atividades[1].inicio + '|' + roundTrip.atividades[1].termino, '|');

  const synthSemDatas = app.synthesizeModelFromAtividades(roundTrip, {
    statusDate: app.isoToDate('2026-12-26')
  });
  check('modelo sintetizado sem datas existe e tem 2 nós', synthSemDatas.activities.length, 2);
  check('pai sem datas é identificado como resumo', synthSemDatas.activities[0].isSummary, true);
  check('filha sem datas é identificada como folha', synthSemDatas.activities[1].isLeaf, true);

  // Persistência remota via montarEstadoObra (mesmo padrão das baselines em obra_registros)
  const mounted = app.montarEstadoObra({
    obra_semanas: [], obra_dias: [], obra_itens: [],
    obra_registros: [{ obra_id: 'obra-42', dados: { atividades: e.atividades }, editado_por: 'p-1' }]
  }, app.emptyEntries());
  check('montarEstadoObra restaura atividades de obra_registros', mounted.atividades.length, 2);
  check('montarEstadoObra preserva descrição e peso',
    mounted.atividades[1].descricao + '|' + mounted.atividades[1].peso, 'Escavação manual|40');

  const editorHtml = app.renderAtividadesEditor(roundTrip, synthSemDatas, null, {
    statusDate: app.isoToDate('2026-12-26')
  });
  check('editor exibe campos obrigatórios por atividade',
    editorHtml.includes('data-atv-field="codigo"') &&
    editorHtml.includes('data-atv-field="descricao"') &&
    editorHtml.includes('data-atv-field="paiUid"') &&
    editorHtml.includes('data-atv-field="unidade"') &&
    editorHtml.includes('data-atv-field="quantidade"') &&
    editorHtml.includes('data-atv-field="inicio"') &&
    editorHtml.includes('data-atv-field="termino"') &&
    editorHtml.includes('data-atv-field="peso"') &&
    editorHtml.includes('data-atv-avanco="atv-1"'), true);
}

console.log('=== 4. Modelo sintetizado de atividades manuais produz métricas ===');
{
  const e = app.emptyEntries();
  e.atividades = [
    app.normalizeAtividadeObra({
      uid: 'f1', codigo: '1', descricao: 'Infraestrutura', paiUid: '', peso: 0
    }),
    app.normalizeAtividadeObra({
      uid: 'a1', codigo: '1.1', descricao: 'Sapatas', paiUid: 'f1',
      unidade: 'm³', quantidade: '50', inicio: '2027-01-04', termino: '2027-01-15', peso: 40
    }),
    app.normalizeAtividadeObra({
      uid: 'a2', codigo: '1.2', descricao: 'Vigas baldrame', paiUid: 'f1',
      unidade: 'm³', quantidade: '30', inicio: '2027-01-11', termino: '2027-01-29', peso: 60
    })
  ];
  // Lançamento semanal de avanço (fonte única em week.avancos)
  app.setAvancoAtividadeNaSemana(e, '2027-01-04', 'a1', 30);
  app.setAvancoAtividadeNaSemana(e, '2027-01-11', 'a1', 60);
  app.setAvancoAtividadeNaSemana(e, '2027-01-11', 'a2', 20);

  const statusDate = app.isoToDate('2027-01-15');
  const model = app.synthesizeModelFromAtividades(e, { statusDate: statusDate });
  const m = app.computeMetrics(model, { statusDate: statusDate });

  check('atividades manuais datadas habilitam baseline', m.hasBaseline, true);
  check('previsto > 0 com datas e pesos', m.plannedPct > 0, true);
  // Realizado ponderado: (40*60 + 60*20) / (40 + 60) = (2400 + 1200) / 100 = 36%
  check('realizado derivado dos lançamentos semanais = 36%', approx(m.realPct, 1), 36, 0.05);
  check('Previsto × Realizado renderiza frente Infraestrutura',
    app.renderDeviationTab(model, m, e, 'todas').includes('Infraestrutura'), true);
}

console.log('=== 5. Importação XML popula lista e equivale ao parser atual ===');
{
  ['obra-exemplo-msproject.xml', 'obra-exemplo-validacao-fase-a.xml'].forEach(function (fileName) {
    const xml = fs.readFileSync(path.join(__dirname, 'fixtures', fileName), 'utf8');
    const parsed = app.parseScheduleFile(xml, fileName);
    const entries = app.emptyEntries();
    entries.atividades = app.atividadesFromModel(parsed);
    entries.atividadesMeta = app.atividadesMetaFromModel(parsed);
    const synth = app.synthesizeModelFromAtividades(entries, { statusDate: parsed.statusDate });

    const mParsed = app.computeMetrics(parsed, {});
    const mSynth = app.computeMetrics(synth, {});

    check(fileName + ': lista populada com mesmo nº de atividades',
      entries.atividades.length, parsed.activities.length);
    check(fileName + ': peso = durationH na primeira folha',
      entries.atividades.find(function (a) { return a.uid === mParsed.leaves[0].uid; }).peso,
      mParsed.leaves[0].durationH);
    check(fileName + ': folhas equivalentes', mSynth.leaves.length, mParsed.leaves.length);
    check(fileName + ': marcos equivalentes', mSynth.milestones.length, mParsed.milestones.length);
    check(fileName + ': duração total equivalente', mSynth.totalDurationH, mParsed.totalDurationH);
    check(fileName + ': hasBaseline equivalente', mSynth.hasBaseline, mParsed.hasBaseline);
    check(fileName + ': realPct equivalente', approx(mSynth.realPct, 4), approx(mParsed.realPct, 4));
    check(fileName + ': plannedPct equivalente', approx(mSynth.plannedPct, 4), approx(mParsed.plannedPct, 4));
    check(fileName + ': desvio equivalente', approx(mSynth.deviationPP, 4), approx(mParsed.deviationPP, 4));
    check(fileName + ': entregaPrevista equivalente',
      app.fmtDate(mSynth.entregaPrevista), app.fmtDate(mParsed.entregaPrevista));
    check(fileName + ': entregaBaseline equivalente',
      app.fmtDate(mSynth.entregaBaseline), app.fmtDate(mParsed.entregaBaseline));
    check(fileName + ': contagens equivalentes', mSynth.counts, mParsed.counts);
  });
}

console.log('=== 6. Curva S em dois degraus ===');
{
  // Degrau 1: sem atividade datada, com lançamentos semanais → realizado sem previsto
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

  const m1Model = app.synthesizeModelFromAtividades(e1, { statusDate: app.isoToDate('2027-01-15') });
  const m1 = app.computeMetrics(m1Model, { statusDate: app.isoToDate('2027-01-15') });
  const pts1 = app.buildRealizedOnlyCurve(e1);
  check('degrau 1: série semanal gerada sem datas', pts1.length, 2);
  check('degrau 1: ponto 1 sem previsto (null)', pts1[0].planned, null);
  check('degrau 1: ponto 1 realizado = 10%', approx(pts1[0].realized, 1), 10, 0.05);
  check('degrau 1: ponto 2 realizado = 40%', approx(pts1[1].realized, 1), 40, 0.05);

  const curva1 = app.renderCurveTab(m1Model, m1, e1);
  check('degrau 1: HTML exibe somente realizado e estado vazio do previsto',
    curva1.includes('somente realizado') &&
    curva1.includes('Previsto indisponível') &&
    curva1.includes('40,0%'), true);
  check('degrau 1: HTML não desenha linha de previsto',
    curva1.includes('class="line-planned"'), false);

  // Degrau 2: com atividades datadas → curva completa (previsto + realizado)
  const e2 = app.normalizeEntries(JSON.parse(JSON.stringify(e1)));
  e2.atividades[0].inicio = '2027-01-04';
  e2.atividades[0].termino = '2027-01-15';
  e2.atividades[1].inicio = '2027-01-11';
  e2.atividades[1].termino = '2027-01-29';

  const m2Model = app.synthesizeModelFromAtividades(e2, { statusDate: app.isoToDate('2027-01-15') });
  const m2 = app.computeMetrics(m2Model, { statusDate: app.isoToDate('2027-01-15') });
  const curva2 = app.renderCurveTab(m2Model, m2, e2);
  check('degrau 2: curva completa desenha previsto e realizado',
    curva2.includes('class="line-planned"') &&
    curva2.includes('class="line-realized"') &&
    curva2.includes('Previsto acumulado'), true);
}

console.log('=== 7. Quinzenal híbrida e CACHE_VERSION ===');
{
  const e = app.emptyEntries();
  e.atividades = [
    app.normalizeAtividadeObra({
      uid: 'm1', codigo: '1', descricao: 'Alvenaria bloco A',
      inicio: '2027-01-11', termino: '2027-01-20', peso: 40
    })
  ];
  e.progManual.push({
    nome: 'Entrega de andaimes', inicio: '2027-01-13', fim: '2027-01-16',
    recurso: 'Fornecedor X', risco: 'baixo'
  });
  const sd = app.isoToDate('2027-01-12');
  const model = app.synthesizeModelFromAtividades(e, { statusDate: sd });
  const m = app.computeMetrics(model, { statusDate: sd });
  const qHtml = app.renderQuinzenalTab(model, m, e, { qCollapsed: new Set() });
  check('quinzenal híbrida exibe atividade manual datada e item progManual',
    qHtml.includes('Alvenaria bloco A') && qHtml.includes('Entrega de andaimes'), true);

  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  check('sw.js preserva sufixos antigos e adiciona tema issue #42 / D9',
    sw.includes('abrir-projeto-20261225') &&
    sw.includes('-20261226-f3a') &&
    sw.includes('-20261226-sem-cronograma') &&
    sw.includes('-20261227-voltar-login'), true);
}

console.log('=== 8. D9: Voltar aos Projetos, login e reload ===');
async function flushPromises() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}
async function runD9() {
  const obraSemCron = {
    id: 'obra-42', projeto: 'Obra Sem Cronograma', obra: 'Obra 42',
    status: 'ativa', cliente: 'Cliente Teste', atualizado_em: '2026-12-26T12:00:00Z'
  };
  function makeMockSupabase(sessao) {
    return {
      sessaoAtual: function () { return Promise.resolve(sessao); },
      entrar: function () { return Promise.resolve({ access_token: 'tok', user: { id: 'u-1' } }); },
      perfil: function () { return Promise.resolve({ usuario_id: 'p-1', nome: 'Marcos', papel: 'gestor' }); },
      sair: function () { return Promise.resolve(); },
      listarObras: function (status) {
        return Promise.resolve(status === 'ativa' ? [obraSemCron] : []);
      },
      baixarObraCompleta: function () {
        return Promise.resolve({ obra_semanas: [], obra_dias: [], obra_itens: [], obra_registros: [] });
      },
      upsertRegistro: function () { return Promise.resolve({}); }
    };
  }
  function mountWithSession(sessao, initialContext) {
    const env = makeDomEnv();
    const ls = makeStorage();
    const ss = makeStorage();
    if (initialContext) {
      ss.setItem('czz-gestao:obra-remota-contexto', JSON.stringify(initialContext));
    }
    global.document = env.doc;
    global.localStorage = ls;
    global.sessionStorage = ss;
    global.window = {
      CZZSupabase: makeMockSupabase(sessao),
      addEventListener: function () {},
      USUARIO_ATUAL: null
    };
    const appPath = path.join(__dirname, '..', 'app.js');
    delete require.cache[require.resolve(appPath)];
    require(appPath);
    return { env: env, ls: ls, ss: ss };
  }

  const origDoc = global.document;
  const origLS = global.localStorage;
  const origSS = global.sessionStorage;
  const origWin = global.window;

  try {
    // 8a. Reload em sessão autenticada com contexto restaura o projeto (regressão zero)
    const r1 = mountWithSession({ access_token: 'tok' }, { obra_id: 'obra-42' });
    await flushPromises();
    check('D9 reload autenticado restaura projeto (app-screen visível)',
      r1.env.elements['app-screen'].hidden, false);
    check('D9 reload autenticado oculta projects-screen',
      r1.env.elements['projects-screen'].hidden, true);
    check('D9 reload mantém contexto salvo enquanto projeto está aberto',
      JSON.parse(r1.ss.getItem('czz-gestao:obra-remota-contexto')).obra_id, 'obra-42');

    // 8b. Voltar aos Projetos com model = null permanece na Tela de Projetos e limpa contexto
    r1.env.elements['btn-back-projects']._handlers.click({ target: r1.env.elements['btn-back-projects'] });
    await flushPromises();
    check('D9 voltar (model=null) mostra projects-screen',
      r1.env.elements['projects-screen'].hidden, false);
    check('D9 voltar (model=null) oculta app-screen',
      r1.env.elements['app-screen'].hidden, true);
    check('D9 voltar (model=null) limpa sessionStorage',
      r1.ss.getItem('czz-gestao:obra-remota-contexto'), null);

    // 8c. Voltar pela tela de importação também limpa contexto e permanece na Tela de Projetos
    r1.ss.setItem('czz-gestao:obra-remota-contexto', JSON.stringify({ obra_id: 'obra-42' }));
    r1.env.elements['btn-back-projects-import']._handlers.click({ target: r1.env.elements['btn-back-projects-import'] });
    await flushPromises();
    check('D9 voltar da importação mostra projects-screen',
      r1.env.elements['projects-screen'].hidden, false);
    check('D9 voltar da importação limpa sessionStorage',
      r1.ss.getItem('czz-gestao:obra-remota-contexto'), null);

    // 8d. Login explícito SEMPRE cai na Tela de Projetos mesmo com contexto salvo
    const r2 = mountWithSession(null, { obra_id: 'obra-42' });
    await flushPromises();
    check('D9 sem sessão inicia na tela de login',
      r2.env.elements['login-screen'].hidden, false);
    r2.env.elements['login-email'].value = 'marcos@example.com';
    r2.env.elements['login-password'].value = 'segredo';
    r2.env.elements['login-form']._handlers.submit({ preventDefault: function () {} });
    await flushPromises();
    check('D9 login explícito cai na Tela de Projetos (projects-screen visível)',
      r2.env.elements['projects-screen'].hidden, false);
    check('D9 login explícito não restaura projeto (app-screen oculto)',
      r2.env.elements['app-screen'].hidden, true);
    check('D9 login explícito limpa contexto salvo',
      r2.ss.getItem('czz-gestao:obra-remota-contexto'), null);
  } finally {
    global.document = origDoc;
    global.localStorage = origLS;
    global.sessionStorage = origSS;
    global.window = origWin;
  }

  console.log('\nTODOS OS TESTES PASSARAM (' + checks + ' verificacoes)');
}

runD9().catch(function (err) {
  console.error(err.stack || err);
  process.exitCode = 1;
});
