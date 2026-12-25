/* Teste da Fase B — executa o código de produção (../app.js) em Node.
 * Regras conferidas contra os modelos Lyon/Santos Brasil (estudo 14/12/2026):
 *  - status PS =IF(%Prev=%Exec,"OK",SE %Exec>%Prev "Adiantado" SENÃO "Atrasado");
 *  - status automático do plano de ação (Base e Matriz) + contadores;
 *  - farol PFM pela grade real da Matriz PFM (faixas extraídas do arquivo);
 *  - Resumo por disciplina com o gatilho de −2 p.p. → PLANO DE AÇÃO;
 *  - série Reprogramado (dupla linha de base) — geração e pontos lançados;
 *  - caso numérico REAL da instância Z8/CANOPUS (DADOS): status 14/08/2026,
 *    previsto acum. 41,13% × realizado acum. 29,0% × reprogramado 29,0%;
 *  - histogramas: totais = soma das funções da classe (SUMIFS dos modelos);
 *  - Programação Quinzenal: janela, hierarquia e barras no arquivo de validação;
 *  - recursos importados (MS Project com Resources/Assignments sintético).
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
function D(s) { return app.isoToDate(s); }

const validacao = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'obra-exemplo-validacao-fase-a.xml'), 'utf8');

console.log('=== Status PS (fórmula das grades PS_Corrente/PS_Justificada) ===');
{
  check('P=R → OK', app.psStatus(50, 50).label, 'OK');
  check('R>P → Adiantado', app.psStatus(50, 60).label, 'Adiantado');
  check('R<P → Atrasado', app.psStatus(50, 40).label, 'Atrasado');
  check('arredondamento 1 casa (50,04 × 50,02 → OK)', app.psStatus(50.04, 50.02).key, 'ok');
  check('sem baseline → null', app.psStatus(null, 40), null);
  check('farol físico 100% → Concluído', app.farolFisico(100, 90).label, 'Concluído');
  check('farol físico P=R → No Prazo', app.farolFisico(50, 50).label, 'No Prazo');
}

console.log('=== Plano de ação — status automático (Base e Matriz) ===');
{
  check('necessidade < tendência → Atrasada',
    app.acaoStatus({ necessidade: '2026-08-05', tendencia: '2026-08-10', conclusao: '' }), 'Atrasada');
  check('necessidade ≥ tendência → No prazo',
    app.acaoStatus({ necessidade: '2026-08-10', tendencia: '2026-08-05', conclusao: '' }), 'No prazo');
  check('com conclusão → Concluída',
    app.acaoStatus({ necessidade: '2026-08-05', tendencia: '2026-08-10', conclusao: '2026-08-09' }), 'Concluída');
  check('manual tem prioridade',
    app.acaoStatus({ necessidade: '2026-08-05', tendencia: '2026-08-10', conclusao: '', statusManual: 'Rotina' }), 'Rotina');
  const c = app.acaoCounters([
    { necessidade: '2026-08-05', tendencia: '2026-08-10', conclusao: '' },
    { necessidade: '2026-08-10', tendencia: '2026-08-05', conclusao: '' },
    { necessidade: '2026-08-05', tendencia: '2026-08-10', conclusao: '2026-08-09' },
    { necessidade: '', tendencia: '', conclusao: '', statusManual: 'Cancelada' }
  ]);
  check('contadores: atrasadas', c['Atrasada'], 1);
  check('contadores: no prazo', c['No prazo'], 1);
  check('contadores: concluídas', c['Concluída'], 1);
  check('contadores: canceladas', c['Cancelada'], 1);
  check('contadores: total', c.total, 4);
}

console.log('=== Farol PFM (grade real da Matriz PFM) ===');
{
  check('PFM(1,00 fís; 1,00 eco) = 3 Bom', app.pfmNote(1.00, 1.00), 3);
  check('PFM(0,90; 0,50) = 4', app.pfmNote(0.90, 0.50), 4);
  check('PFM(1,00; 0,50) = 5', app.pfmNote(1.00, 0.50), 5);
  check('PFM(0,80; 0,80) = 2', app.pfmNote(0.80, 0.80), 2);
  check('PFM(0,90; 0,90) = 3', app.pfmNote(0.90, 0.90), 3);
  check('PFM(1,30; 1,30) = 1', app.pfmNote(1.30, 1.30), 1);
  check('PFM(0,75; 0,60) = 1', app.pfmNote(0.75, 0.60), 1);
  check('PFM(1,10; 0,97) = 4', app.pfmNote(1.10, 0.97), 4);
  check('PFM(0,99; 1,10) = 2', app.pfmNote(0.99, 1.10), 2);
  check('PFM sem econômico → null', app.pfmNote(0.9, null), null);
}

console.log('=== Caso real Z8/CANOPUS (aba DADOS, status 14/08/2026) ===');
{
  const plannedVals = [0, 0, 2, 5.33, 8.67, 10, 15, 16.39, 18.57, 25.74, 27.91,
    30.09, 32.78, 36.46, 41.13, 45.8, 50.39, 55.23, 60.18, 65.48, 72.09, 77.3,
    82.25, 87.2, 91.11, 93.89, 96.67, 99.44, 100, 100, 100];
  const realizedVals = [0, 1, 2, 5, 8, 9, 9, 15, 15.5, 16, 18, 21, 24, 26, 29];
  const curvePoints = plannedVals.map(function (p, i) {
    return {
      date: new Date(Date.UTC(2026, 4, 8) + i * 7 * 86400000),
      planned: p,
      realized: i < realizedVals.length ? realizedVals[i] : null
    };
  });
  const metrics = {
    statusDate: D('2026-08-14'), realPct: 29, plannedPct: 41.13,
    adherence: 29 / 41.13 * 100, tendenciaDate: D('2026-11-13'), curvePoints: curvePoints
  };
  check('Z8: aderência = 29,0/41,13', approx(metrics.adherence, 1), 70.5, 0.05);
  check('Z8: desvio contra P0', approx(29 - 41.13, 2), -12.13, 0.01);
  check('Z8: status PS', app.psStatus(41.13, 29).label, 'Atrasado');
  // Reprogramado DIGITADO na instância (linha 9 da DADOS, do status em diante)
  const reprog = {
    finishDate: '', points: {
      '2026-08-14': 29, '2026-08-21': 37, '2026-08-28': 45,
      '2026-09-04': 53.11, '2026-09-11': 59.11, '2026-09-18': 65.11
    }
  };
  const pts = app.generateReprogramPoints({}, metrics, reprog);
  check('Z8: reprogramado no status = realizado (29,0)',
    app.reprogrammedAt(pts, D('2026-08-14')), 29, 0.01);
  check('Z8: reprogramado em 28/08 = 45,0 (digitado)',
    app.reprogrammedAt(pts, D('2026-08-28')), 45, 0.01);
  check('Z8: reprogramado em 04/09 = 53,11 (digitado)',
    app.reprogrammedAt(pts, D('2026-09-04')), 53.11, 0.01);
  check('Z8: desvio contra reprogramado no status = 0',
    approx(29 - app.reprogrammedAt(pts, D('2026-08-14')), 2), 0, 0.01);
  // Geração automática (sem pontos): cola no realizado e chega a 100 no término
  const auto = app.generateReprogramPoints({}, metrics, { finishDate: '2026-11-13', points: {} });
  check('auto: no status = realizado', app.reprogrammedAt(auto, D('2026-08-14')), 29, 0.01);
  check('auto: no término = 100', app.reprogrammedAt(auto, D('2026-11-13')), 100, 0.01);
  const mid = app.reprogrammedAt(auto, D('2026-09-25'));
  check('auto: meio do caminho entre 29 e 100', mid > 29 && mid < 100, true);
  let mono = true;
  for (let i = 1; i < auto.length; i++) if (auto[i].value < auto[i - 1].value - 1e-9) mono = false;
  check('auto: série monotônica crescente', mono, true);
}

console.log('=== Semanas (Entrada/AUXILIAR) ===');
{
  check('segunda-feira da semana de 22/01/2027', app.dateToISO(app.weekStartMonday(D('2027-01-22'))), '2027-01-18');
  check('nº da semana (início 04/01, status 22/01)', app.weekNumberAt(D('2027-01-04'), D('2027-01-22')), 3);
}

console.log('=== Arquivo de validação — disciplinas, curva e One Page ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const m = app.computeMetrics(model, {});
  const entries = app.emptyEntries();
  const disc = app.disciplineRows(model, m, entries.reprog);
  const fund = disc.rows.find(r => r.name === 'Fundacao');
  const estr = disc.rows.find(r => r.name === 'Estrutura');
  check('Fundação: desvio −15,0 p.p. (real 60 × prev 75)', approx(fund.deviationPP, 1), -15, 0.05);
  check('Fundação: farol Atrasado', fund.farol.label, 'Atrasado');
  check('Fundação: desvio ≤ −2 → PLANO DE AÇÃO', fund.needsPlan, true);
  check('Estrutura: ainda não iniciada (prev 0, desvio 0, sem plano)',
    estr.planned === 0 && estr.deviationPP === 0 && estr.needsPlan === false, true);
  const pts = app.generateReprogramPoints(model, m, entries.reprog);
  check('curva: reprogramado no status = real (21,8)',
    app.reprogrammedAt(pts, m.statusDate), 21.8, 0.05);
  const curveHtml = app.renderCurveFull(model, m, entries.reprog, {});
  check('Curva S: série reprogramado presente', curveHtml.includes('line-reprog'), true);
  check('Curva S: legenda com as 3 séries + períodos',
    curveHtml.includes('Reprogramado acumulado') && curveHtml.includes('Realizado no período'), true);
  const devHtml = app.renderDeviationTab(model, m, entries, 'atrasadas');
  check('Desvios: selo PLANO DE AÇÃO', devHtml.includes('PLANO DE AÇÃO'), true);
  check('Desvios: catálogo de causas C1–C13', devHtml.includes('C13'), true);
  const opHtml = app.renderOnePage(model, m, entries);
  ['Principais marcos', 'Resumo por disciplina', 'Pontos de atenção',
   'Programação dos próximos 15 dias', 'Elaborado por', 'Semana 3', 'Clima da semana'
  ].forEach(function (trecho) {
    check('One Page contém "' + trecho + '"', opHtml.includes(trecho), true);
  });
  check('One Page sem econômico: PFM pendente', opHtml.includes('pfm-none'), true);
  entries.economico.plan = 200000; entries.economico.real = 163600; // ader. eco 0,82
  const opHtml2 = app.renderOnePage(model, m, entries);
  check('One Page com econômico: PFM 2 (fís 0,80 × eco 0,82)', opHtml2.includes('pfm-2'), true);
  const evmBlock = opHtml2.split('<section class="evm-block">')[1].split('</section>')[0];
  check('One Page mostra o bloco EVM calculado', !!evmBlock, true);
  check('obra de validação: VP calculado (440 h × 27,27% = 120 h)',
    evmBlock.includes('120,0 h'), true);
  check('obra de validação: VA calculado (440 h × 21,82% = 96 h)',
    evmBlock.includes('96,0 h'), true);
  check('obra de validação: variação de prazo = −24 h / −20%',
    evmBlock.includes('-24,0 h') && evmBlock.includes('-20,0% do VP'), true);
  check('obra de validação: IDP = 0,80 e farol vermelho',
    evmBlock.includes('0,80') && evmBlock.includes('evm-red'), true);
  check('obra de validação: término estimado em 13/04/2027',
    evmBlock.includes('13/04/2027') && evmBlock.includes('Estimativa pelo IDP'), true);
  check('EVM não tem campos digitáveis', evmBlock.includes('<input'), false);
  check('sem custo real: mostra não lançado sem exibir IDC',
    evmBlock.includes('custo real não lançado') && evmBlock.includes('IDC'), false);
  const histHtml = app.renderHistogramaTab(model, m, entries);
  check('Histogramas: MOD/MOI/EQUIP + Terceirizada',
    histHtml.includes('Mão de Obra Direta (MOD)') &&
    histHtml.includes('Terceirizada (Sub-Contratada)'), true);
}

console.log('=== EVM — cálculo em horas planejadas e farol do IDP ===');
{
  const evm = app.computeEvmMetrics({
    hasBaseline: true,
    totalDurationH: 100,
    plannedPct: 50,
    realPct: 44,
    statusDate: D('2027-01-08'),
    inicioBaseline: D('2027-01-04'),
    entregaBaseline: D('2027-01-15')
  });
  check('VP: 50% de 100 horas planejadas', evm.vp, 50);
  check('VA: 44% de 100 horas planejadas', evm.va, 44);
  check('variação de prazo: VA − VP', evm.scheduleVariance, -6);
  check('variação de prazo percentual: −6 / 50', evm.scheduleVariancePct, -12);
  check('IDP: VA / VP', evm.spi, 0.88);
  check('IDP 0,88 recebe farol amarelo', evm.light, 'yellow');
  check('término: 5 dias úteis restantes / IDP 0,88',
    app.dateToISO(evm.forecastDate), '2027-01-18');
  check('limiar 0,95 pertence ao farol verde',
    app.computeEvmMetrics({
      hasBaseline: true, totalDurationH: 100, plannedPct: 100, realPct: 95
    }).light, 'green');
  check('limiar 0,85 pertence ao farol amarelo',
    app.computeEvmMetrics({
      hasBaseline: true, totalDurationH: 100, plannedPct: 100, realPct: 85
    }).light, 'yellow');
  check('abaixo de 0,85 recebe farol vermelho',
    app.computeEvmMetrics({
      hasBaseline: true, totalDurationH: 100, plannedPct: 100, realPct: 84.9
    }).light, 'red');
  check('VP zero não produz IDP nem percentual indefinidos',
    app.computeEvmMetrics({
      hasBaseline: true, totalDurationH: 100, plannedPct: 0, realPct: 0
    }).spi, null);
  check('baseline parcial não habilita valor agregado',
    app.computeEvmMetrics({
      hasBaseline: false, totalDurationH: 100, plannedPct: 50, realPct: 44
    }).available, false);
}

console.log('=== Plano de ação vivo — persistência entre semanas ===');
{
  const entries = app.emptyEntries();
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const criadaEm = '2027-01-22';
  const acao = app.createWeeklyAction(
    'Liberar frente de concretagem', 'Ana Souza', '2027-01-23', criadaEm);
  entries.acoes.push(acao);
  const metrics = app.computeMetrics(model, { statusDate: D(criadaEm) });
  const semanaSeguinte = Object.assign({}, metrics, { statusDate: D('2027-01-29') });
  let op = app.renderOnePage(model, semanaSeguinte, entries);
  check('ação mantém ID, origem e status aberto',
    !!acao.id && acao.origem === criadaEm && acao.status === 'aberta', true);
  check('ação da semana anterior aparece na lista aberta da One Page seguinte',
    op.includes('data-live-acao-open-list') && op.includes('Liberar frente de concretagem'), true);
  check('ação com prazo anterior à data de status recebe selo VENCIDA',
    op.includes('seal seal-warn">VENCIDA</span>'), true);
  const restored = app.normalizeEntries(JSON.parse(JSON.stringify(entries)));
  check('round-trip mantém a ação e a data de origem',
    restored.acoes[0].origem, criadaEm);
  check('round-trip mantém prazo e responsável',
    restored.acoes[0].prazo + '|' + restored.acoes[0].responsavel, '2027-01-23|Ana Souza');
  app.completeWeeklyAction(restored.acoes[0], '2027-01-29');
  op = app.renderOnePage(model, semanaSeguinte, restored);
  const openList = op.split('<ul class="live-action-list" data-live-acao-open-list>')[1]
    .split('</ul>')[0];
  check('ação concluída sai da lista de abertas', openList.includes('Liberar frente de concretagem'), false);
  check('ação concluída permanece no histórico com data de conclusão',
    op.includes('Liberar frente de concretagem') &&
    restored.acoes[0].status === 'concluida' &&
    restored.acoes[0].concluidaEm === '2027-01-29', true);
}

console.log('=== Baselines versionadas e registro de mudança ===');
{
  const withoutBaseline = app.parseScheduleFile(
    fs.readFileSync(path.join(__dirname, 'fixtures', 'obra-exemplo-msproject.xml'), 'utf8'),
    'obra-exemplo-msproject.xml');
  app.ensureBaselines(app.emptyEntries(), withoutBaseline, '2027-01-22');
  check('migração sem baseline não altera o cálculo da importação',
    app.computeMetrics(withoutBaseline, {}).hasBaseline, false);

  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const entries = app.emptyEntries();
  app.ensureBaselines(entries, model, '2027-01-22');
  const originalBaseline = JSON.stringify(entries.baselines[0]);
  const activity = model.activities.find(a => a.isLeaf && !a.isMilestone);
  check('migração cria LB0 como vigente', entries.baselineVigenteId, 'LB0');
  check('LB0 mantém a baseline importada',
    entries.baselines[0].atividades.find(a => a.uid === activity.uid).inicio,
    app.dateToISO(activity.baselineStart));

  activity.start = D('2027-02-01');
  activity.finish = D('2027-02-12');
  const created = app.createBaseline(entries, model,
    'Reprogramação aprovada', 'Marcos', '2027-01-23');
  check('nova baseline recebe o próximo ID', created.id, 'LB1');
  check('nova baseline congela o início planejado',
    created.atividades.find(a => a.uid === activity.uid).inicio, '2027-02-01');
  check('nova baseline congela o término planejado',
    created.atividades.find(a => a.uid === activity.uid).termino, '2027-02-12');
  check('nova baseline passa a ser vigente', entries.baselineVigenteId, 'LB1');
  check('baseline vigente aplicada ao cronograma',
    app.dateToISO(activity.baselineStart), '2027-02-01');
  check('LB0 permanece intacta', JSON.stringify(entries.baselines[0]), originalBaseline);

  const history = app.renderBaselineManager(entries);
  check('histórico legível inclui motivo e aprovador',
    history.includes('Baseline atual importada') && history.includes('Marcos'), true);
  check('histórico marca LB1 como vigente',
    history.includes('LB1') && history.includes('(vigente)'), true);
  check('datas da baseline antiga ficam legíveis no histórico',
    history.includes(activity.name) && history.includes('04/01/2027'), true);
  const metrics = app.computeMetrics(model, { statusDate: D('2027-01-22') });
  const curve = app.renderCurveTab(model, metrics, entries);
  check('Curva S identifica a baseline vigente',
    curve.includes('Previsto (LB1)'), true);
  check('Curva de trabalho reprogramado continua disponível',
    curve.includes('Reprogramado acumulado'), true);
}

console.log('=== Lançamentos — histogramas (SUMIFS) e persistência ===');
{
  const e = app.emptyEntries();
  const w = app.getWeek(e, '2027-01-22');
  check('semente MOD (funções do quadro da Programação)', w.efetivo.MOD.funcoes.length, 9);
  check('semente EQUIP (lista real do modelo)', w.efetivo.EQUIP.funcoes.length, 10);
  w.efetivo.MOD.funcoes[0].prev = '10'; w.efetivo.MOD.funcoes[0].real = '8';
  w.efetivo.MOD.funcoes[2].prev = 5; w.efetivo.MOD.funcoes[2].real = 5;
  const tot = app.efetivoTotals(w.efetivo.MOD);
  check('total MOD prev (soma das funções)', tot.prev, 15);
  check('total MOD real (soma das funções)', tot.real, 13);
  e.pendencias.push({ tema: 'Liberação de área', prazo: '2027-01-29', status: 'Aberta', anotacao: 'aguardando' });
  e.reprog.points['2027-02-01'] = 55;
  const rt = app.normalizeEntries(JSON.parse(JSON.stringify(e)));
  check('round-trip JSON: pendências', rt.pendencias.length, 1);
  check('round-trip JSON: ponto reprogramado', rt.reprog.points['2027-02-01'], 55);
  check('chave do projeto', app.projectKeyOf({ name: 'Obra X', fileName: 'x.xml' }), 'Obra X|x.xml');
}

console.log('=== Programação Quinzenal (arquivo de validação) ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const m = app.computeMetrics(model, {});
  const win = app.fortnightWindow(m.statusDate);
  check('janela: início (segunda da semana)', app.dateToISO(win.start), '2027-01-18');
  check('janela: fim (15º dia do horizonte)', app.dateToISO(win.end), '2027-02-01');
  const byName = {};
  model.activities.forEach(a => { byName[a.name] = a; });
  check('Blocos e baldrames (18/01–29/01) na janela', app.overlapsWindow(byName['Blocos e baldrames'], m, win), true);
  check('resumo Fundacao (roll-up 04/01–29/01) na janela', app.overlapsWindow(byName['Fundacao'], m, win), true);
  check('Escavacao (04/01–15/01) fora da janela', app.overlapsWindow(byName['Escavacao'], m, win), false);
  check('Estrutura (inicia 01/02 = 15º dia) na janela', app.overlapsWindow(byName['Estrutura'], m, win), true);
  check('Alvenaria (01/03–19/03) fora da janela', app.overlapsWindow(byName['Alvenaria'], m, win), false);
  const entries = app.emptyEntries();
  const view = { qCollapsed: new Set() };
  const html = app.renderQuinzenalTab(model, m, entries, view);
  check('quinzenal: resumo Fundacao presente', html.includes('Fundacao'), true);
  check('quinzenal: tarefa Blocos e baldrames presente', html.includes('Blocos e baldrames'), true);
  check('quinzenal: fora da janela não aparece', html.includes('Escavacao'), false);
  check('quinzenal: barra programado (baseline)', html.includes('q-bar prog'), true);
  check('quinzenal: barra com % real preenchido', html.includes('q-fill'), true);
  check('quinzenal: linha de status', html.includes('q-status'), true);
  check('quinzenal: coluna de recursos lançável', html.includes('data-recurso'), true);
  view.qCollapsed.add(byName['Fundacao'].uid);
  const html2 = app.renderQuinzenalTab(model, m, entries, view);
  check('quinzenal: recolher o resumo oculta as tarefas', html2.includes('Blocos e baldrames'), false);
}

console.log('=== Riscos da quinzena — lançamento, One Page e histórico ===');
{
  const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
  const entries = app.emptyEntries();
  const statusDate = D('2027-01-22');
  const metrics = app.computeMetrics(model, { statusDate: statusDate });
  const risks = app.getFortnightRisks(entries, statusDate);
  risks.push({
    descricao: 'Chuva pode interromper a concretagem',
    tipo: 'ameaca',
    impacto: 'prazo',
    resposta: 'Manter bomba reserva e reprogramar a equipe'
  });
  risks.push({
    descricao: 'Equipe adicional pode antecipar a montagem',
    tipo: 'oportunidade',
    impacto: 'prazo',
    resposta: 'Confirmar disponibilidade até sexta-feira'
  });
  const schedule = app.renderQuinzenalTab(model, metrics, entries, { qCollapsed: new Set() });
  const onePage = app.renderOnePage(model, metrics, entries);
  check('risco lançado aparece na Programação Quinzenal',
    schedule.includes('Chuva pode interromper a concretagem') &&
    schedule.includes('Manter bomba reserva e reprogramar a equipe'), true);
  check('oportunidade lançada aparece na Programação Quinzenal',
    schedule.includes('Equipe adicional pode antecipar a montagem'), true);
  check('selo da One Page conta somente ameaças ativas da quinzena',
    onePage.includes('1 risco na quinzena'), true);
  risks.push({ descricao: '', tipo: 'ameaca', impacto: 'custo', resposta: '' });
  check('risco ainda sem descrição não entra na contagem ativa',
    app.activeThreatCount(entries, statusDate), 1);
  risks.pop();

  const nextStatusDate = D('2027-02-05');
  const nextMetrics = app.computeMetrics(model, { statusDate: nextStatusDate });
  check('virada da quinzena inicia lista ativa vazia',
    app.getFortnightRisks(entries, nextStatusDate).length, 0);
  check('mudança da semana dentro da quinzena mantém os riscos',
    app.getFortnightRisks(entries, D('2027-01-29')).length, 2);
  check('selo da One Page zera na nova quinzena',
    app.renderOnePage(model, nextMetrics, entries).includes('risco na quinzena'), false);
  check('histórico da quinzena anterior continua legível',
    app.renderQuinzenalTab(model, metrics, entries, { qCollapsed: new Set() })
      .includes('Chuva pode interromper a concretagem'), true);
  check('risco por período sobrevive ao round-trip JSON',
    app.normalizeEntries(JSON.parse(JSON.stringify(entries)))
      .riscosQuinzena['2027-01-16'][0].resposta,
    'Manter bomba reserva e reprogramar a equipe');
}

console.log('=== Recursos importados (MS Project sintético) ===');
{
  const xml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Project xmlns="http://schemas.microsoft.com/project/2003">' +
    '<Name>Recursos Teste</Name>' +
    '<StartDate>2027-01-04T08:00:00</StartDate><FinishDate>2027-01-15T17:00:00</FinishDate>' +
    '<StatusDate>2027-01-08T08:00:00</StatusDate><Tasks>' +
    '<Task><UID>0</UID><ID>0</ID><Name>Recursos Teste</Name><OutlineLevel>0</OutlineLevel>' +
    '<OutlineNumber>0</OutlineNumber><Summary>1</Summary><Start>2027-01-04T08:00:00</Start>' +
    '<Finish>2027-01-15T17:00:00</Finish><Duration>PT80H0M0S</Duration><PercentComplete>0</PercentComplete></Task>' +
    '<Task><UID>1</UID><ID>1</ID><Name>Servico A</Name><OutlineLevel>1</OutlineLevel>' +
    '<OutlineNumber>1</OutlineNumber><Summary>0</Summary><Start>2027-01-04T08:00:00</Start>' +
    '<Finish>2027-01-08T17:00:00</Finish><Duration>PT40H0M0S</Duration><PercentComplete>50</PercentComplete>' +
    '<Baseline><Number>0</Number><Start>2027-01-04T08:00:00</Start><Finish>2027-01-08T17:00:00</Finish>' +
    '<Duration>PT40H0M0S</Duration></Baseline></Task>' +
    '<Task><UID>2</UID><ID>2</ID><Name>Servico B</Name><OutlineLevel>1</OutlineLevel>' +
    '<OutlineNumber>2</OutlineNumber><Summary>0</Summary><Start>2027-01-11T08:00:00</Start>' +
    '<Finish>2027-01-15T17:00:00</Finish><Duration>PT40H0M0S</Duration><PercentComplete>0</PercentComplete></Task></Tasks>' +
    '<Resources>' +
    '<Resource><UID>1</UID><ID>1</ID><Name>Pedreiro</Name></Resource>' +
    '<Resource><UID>2</UID><ID>2</ID><Name>Betoneira</Name></Resource></Resources>' +
    '<Assignments>' +
    '<Assignment><UID>1</UID><TaskUID>1</TaskUID><ResourceUID>1</ResourceUID></Assignment>' +
    '<Assignment><UID>2</UID><TaskUID>1</TaskUID><ResourceUID>2</ResourceUID></Assignment>' +
    '</Assignments></Project>';
  const model = app.parseMSProjectXML(xml, 'recursos.xml');
  const svc = model.activities.find(a => a.name === 'Servico A');
  check('recursos da tarefa (importados)', (svc.resources || []).join(';'), 'Pedreiro;Betoneira');
  const svcB = model.activities.find(a => a.name === 'Servico B');
  check('tarefa sem atribuição: recursos vazios', (svcB.resources || []).length, 0);
}

console.log(failures === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + failures + ' FALHA(S)');
process.exit(failures === 0 ? 0 : 1);
