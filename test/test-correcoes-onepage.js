/* Teste das correções da One Page (pedido do Marcos, 14/12/2026) + refino
 * de FONTE ÚNICA — executa o código de produção (../app.js) em Node:
 *  (a) Recursos da semana: o bloco da One Page mostra os totais da grade
 *      de histogramas (fonte única); editar o total no bloco grava a
 *      diferença na linha "Ajuste (One Page)" da própria grade — o total
 *      é a soma da grade nos dois lugares. Terceirizadas: o bloco edita a
 *      MESMA tabela de subcontratadas da aba Histogramas;
 *  (b) Clima editável no bloco: total e dias com chuva recalculados; o
 *      campo do bloco e o do painel são o mesmo lançamento (data-clima)
 *      [15/12/2026: o valor é o objeto {mm, condicao, praticavel} do
 *      Diário de Obras — ver suíte test-diario.js];
 *  (c) SSMA editável no bloco: bloco e painel usam o mesmo data-week-bind;
 *      o valor aparece na One Page e no JSON exportado (round-trip);
 *  (d) Programação: janela de 15 dias (segunda da semana de status + 14);
 *      atividade manual aparece na Quinzenal (com barra e marca "manual")
 *      e no bloco "Programação dos próximos 15 dias" da One Page;
 *  (e) Refino: contrato da Etapa 1 aparece TRAVADO no painel e manda na
 *      One Page; um meta.contrato divergente (JSON de versão antiga) é
 *      ignorado.
 *  (f) Refino 2: o "Resumo por disciplina" da One Page é uma tabela
 *      MANUAL editável por semana (Disciplina, % Prev., % Real, Ação;
 *      Desvio e Farol calculados pela regra PS; sem o selo automático
 *      PLANO DE AÇÃO); a análise calculada por disciplina continua na
 *      aba Previsto × Realizado e Desvio.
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
function count(haystack, needle) {
  return (haystack.match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
}

const validacao = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'obra-exemplo-validacao-fase-a.xml'), 'utf8');
const model = app.parseScheduleFile(validacao, 'obra-exemplo-validacao-fase-a.xml');
const m = app.computeMetrics(model, {});
const wkKey = app.dateToISO(m.statusDate);
const win = app.fortnightWindow(m.statusDate);

console.log('=== (a) Recursos — fonte única (grade de histogramas) ===');
{
  const e = app.emptyEntries();
  const w = app.getWeek(e, wkKey);
  w.efetivo.MOD.funcoes[0].prev = '10'; w.efetivo.MOD.funcoes[0].real = '8';
  w.efetivo.MOD.funcoes[2].prev = '5'; w.efetivo.MOD.funcoes[2].real = '5';
  check('total MOD da grade (prev)', app.efetivoTotals(w.efetivo.MOD).prev, 15);
  check('total MOD da grade (real)', app.efetivoTotals(w.efetivo.MOD).real, 13);
  let op = app.renderOnePage(model, m, e);
  check('bloco: campo do total MOD prev com o total da grade',
    op.includes('data-res-total="MOD.prev" value="15"'), true);
  check('bloco: campo do total MOD real com o total da grade',
    op.includes('data-res-total="MOD.real" value="13"'), true);
  // Editar o total NO BLOCO grava na grade (linha de ajuste), não numa cópia
  app.setEfetivoTotal(w, 'MOD', 'prev', '20');
  check('após editar no bloco: total da grade vira 20',
    app.efetivoTotals(w.efetivo.MOD).prev, 20);
  const ajuste = w.efetivo.MOD.funcoes.find(f => f.nome === app.EFETIVO_AJUSTE_NOME);
  check('linha de ajuste criada na grade com a diferença (20-15)',
    ajuste ? ajuste.prev : null, '5');
  const hist = app.renderHistogramaTab(model, m, e);
  check('aba Histogramas mostra o mesmo total (20 prev.)',
    hist.includes('total: 20 prev. × 13 real'), true);
  op = app.renderOnePage(model, m, e);
  check('bloco relê a grade: campo MOD prev = 20',
    op.includes('data-res-total="MOD.prev" value="20"'), true);
  // Voltar ao total original remove a linha de ajuste (sem resíduo)
  app.setEfetivoTotal(w, 'MOD', 'prev', '15');
  check('ajuste zerado: linha removida da grade',
    w.efetivo.MOD.funcoes.some(f => f.nome === app.EFETIVO_AJUSTE_NOME), false);
  check('total de volta a 15', app.efetivoTotals(w.efetivo.MOD).prev, 15);
  // Terceirizadas: mesma tabela nos dois lugares
  e.subcontratadas.push({
    empresa: 'Terraplenagem X', atividade: 'Escavação', efetivo: '12',
    mobPrev: '', mobReal: '', desmobPrev: '', desmobReal: ''
  });
  check('tercTotal = soma da tabela', app.tercTotal(e), 12);
  op = app.renderOnePage(model, m, e);
  check('bloco lista a subcontratada da tabela', op.includes('Terraplenagem X'), true);
  check('bloco edita o efetivo pela mesma tabela (data-field)',
    op.includes('data-field="subcontratadas.efetivo"'), true);
  check('bloco mostra o total (12 pessoas mobilizadas)',
    op.includes('12 pessoas mobilizadas'), true);
  const hist2 = app.renderHistogramaTab(model, m, e);
  check('aba Histogramas mostra o mesmo total de terceirizadas',
    hist2.includes('Efetivo total mobilizado: <strong>12</strong>'), true);
}

console.log('=== (b) Clima — editável no bloco, total recalculado ===');
{
  const e = app.emptyEntries();
  const w = app.getWeek(e, wkKey);
  w.clima[app.dateToISO(win.start)] = '5.5';
  w.clima['2027-01-20'] = '2';
  const op = app.renderOnePage(model, m, e);
  check('total da semana recalculado (5,5 + 2)', op.includes('Total 7,5 mm'), true);
  check('dias com chuva recalculados', op.includes('2 dia(s) com chuva'), true);
  check('campo do bloco usa data-clima (mesmo lançamento do painel)',
    count(op, 'data-clima="' + app.dateToISO(win.start) + '"') >= 2, true);
  const rt = app.normalizeEntries(JSON.parse(JSON.stringify(e)));
  /* Ajuste 15/12/2026 (Diário de Obras): o clima virou o objeto
   * {mm, condicao, praticavel} — a asserção lê `.mm`; o comportamento
   * provado (mesmo dado, round-trip sem perda) é o mesmo. */
  check('round-trip JSON: clima preservado',
    rt.weeks[wkKey].clima['2027-01-20'].mm, '2');
}

console.log('=== (c) SSMA — editável no bloco (mesmo campo do painel) ===');
{
  const e = app.emptyEntries();
  const w = app.getWeek(e, wkKey);
  w.ssma = 'Semana sem acidentes; DDS realizado com 32 colaboradores.';
  const op = app.renderOnePage(model, m, e);
  check('bloco e painel usam o mesmo campo (2× data-week-bind="ssma")',
    count(op, 'data-week-bind="ssma"'), 2);
  check('valor aparece na One Page (versão de impressão)',
    op.includes('Semana sem acidentes; DDS realizado'), true);
  const rt = app.normalizeEntries(JSON.parse(JSON.stringify(e)));
  check('round-trip JSON: SSMA preservado',
    rt.weeks[wkKey].ssma, 'Semana sem acidentes; DDS realizado com 32 colaboradores.');
}

console.log('=== (d) Programação — janela de 15 dias + atividades manuais ===');
{
  check('janela: início na segunda da semana de status',
    app.dateToISO(win.start), '2027-01-18');
  check('janela: fim no 15º dia', app.dateToISO(win.end), '2027-02-01');
  check('janela: 15 dias corridos',
    Math.round((win.end - win.start) / 86400000) + 1, 15);
  const e = app.emptyEntries();
  e.progManual.push({
    nome: 'Concretagem do radier', inicio: '2027-01-27', fim: '2027-01-29',
    recurso: 'Equipe própria', risco: 'alto'
  });
  e.progManual.push({
    nome: 'Atividade fora do horizonte', inicio: '2027-03-01', fim: '2027-03-03',
    recurso: '', risco: ''
  });
  check('manualOverlaps: dentro do horizonte',
    app.manualOverlaps(e.progManual[0], win), true);
  check('manualOverlaps: fora do horizonte',
    app.manualOverlaps(e.progManual[1], win), false);
  const view = { qCollapsed: new Set() };
  const q = app.renderQuinzenalTab(model, m, e, view);
  check('quinzenal: título com horizonte de 15 dias',
    q.includes('horizonte de 15 dias'), true);
  check('quinzenal: atividade manual na grade', q.includes('Concretagem do radier'), true);
  check('quinzenal: marca de origem manual', q.includes('badge-manual'), true);
  check('quinzenal: barra da atividade manual', q.includes('q-bar manual'), true);
  check('quinzenal: editor da atividade manual',
    q.includes('data-manual-field="nome"'), true);
  check('quinzenal: a de fora aparece 1× (só no editor, fora da grade)',
    count(q, 'Atividade fora do horizonte'), 1);
  const op = app.renderOnePage(model, m, e);
  check('One Page: a de fora do horizonte não entra no bloco',
    op.includes('Atividade fora do horizonte'), false);
  check('One Page: bloco "Programação dos próximos 15 dias"',
    op.includes('Programação dos próximos 15 dias'), true);
  check('One Page: atividade manual no bloco', op.includes('Concretagem do radier'), true);
  check('One Page: marca manual no bloco', op.includes('badge-manual'), true);
  check('One Page: farol de risco da manual (Alto risco)',
    op.includes('Alto risco'), true);
  const rt = app.normalizeEntries(JSON.parse(JSON.stringify(e)));
  check('round-trip JSON: atividade manual preservada',
    rt.progManual.length, 2);
  check('round-trip JSON: campos da manual',
    rt.progManual[0].nome + '|' + rt.progManual[0].risco, 'Concretagem do radier|alto');
  const antigo = app.normalizeEntries({ v: 1, weeks: {} });
  check('JSON antigo (sem progManual): normaliza sem perda',
    Array.isArray(antigo.progManual) && antigo.progManual.length === 0, true);
}

console.log('=== (e) Refino — Contrato nº travado (fonte: Etapa 1) ===');
{
  const e = app.emptyEntries();
  e.projeto = app.normalizeProjeto({
    projeto: 'CANOPUS', contratoNumero: 'CT-77/2026', obra: 'Torres A e B',
    inicioObra: '2026-08-03', terminoObra: '2026-11-13', dataRelatorio: '2026-08-18'
  });
  e.meta.contrato = 'CT-DIVERGENTE'; // valor digitado no painel em versão antiga
  const op = app.renderOnePage(model, m, e);
  check('One Page: contrato da Etapa 1 no cabeçalho',
    op.includes('Contrato CT-77/2026'), true);
  check('One Page: valor divergente do JSON antigo é ignorado',
    op.includes('CT-DIVERGENTE'), false);
  check('painel: nenhum campo editável de contrato (sem data-bind)',
    op.includes('data-bind="meta.contrato"'), false);
  check('painel: contrato exibido como travado (readonly)',
    op.includes('readonly') && op.includes('CT-77/2026'), true);
  check('painel: rótulo indica a fonte (Etapa 1 — travado)',
    op.includes('Contrato nº (Etapa 1 — travado)'), true);
}

console.log('=== (f) Refino 2 — Resumo por disciplina MANUAL da One Page ===');
{
  // JSON antigo (semana sem resumoDisc): abre com 1 linha vazia, sem perda
  const antigo = app.normalizeEntries({ v: 1, weeks: { '2027-01-18': { pontos: [], fatos: '', ssma: '', clima: {} } } });
  const wAnt = app.getWeek(antigo, '2027-01-18');
  check('JSON antigo: tabela abre com 1 linha', wAnt.resumoDisc.length, 1);
  check('JSON antigo: linha vazia (disciplina)', wAnt.resumoDisc[0].disciplina, '');
  // Criar/editar linhas e %s → desvio e farol recalculam
  const e = app.emptyEntries();
  const w = app.getWeek(e, wkKey);
  check('semana nova: começa com 1 linha vazia', w.resumoDisc.length, 1);
  w.resumoDisc[0].disciplina = 'Estrutura';
  w.resumoDisc[0].prev = '50'; w.resumoDisc[0].real = '42';
  w.resumoDisc[0].acao = 'Reforçar equipe de armação';
  let c = app.resumoDiscComputed(w.resumoDisc[0]);
  check('desvio calculado (42 − 50)', c.deviationPP, -8);
  check('farol PS: real < prev → Atrasado', c.farol.label, 'Atrasado');
  w.resumoDisc[0].real = '50';
  c = app.resumoDiscComputed(w.resumoDisc[0]);
  check('farol PS: real = prev → OK', c.farol.label, 'OK');
  w.resumoDisc[0].real = '55';
  c = app.resumoDiscComputed(w.resumoDisc[0]);
  check('farol PS: real > prev → Adiantado', c.farol.label, 'Adiantado');
  check('desvio com real > prev (+5)', c.deviationPP, 5);
  w.resumoDisc[0].real = '42';
  // Render: campos editáveis, coluna Ação, valores na impressão, sem selo
  const op = app.renderOnePage(model, m, e);
  check('One Page: campo Disciplina editável', op.includes('data-disc-field="disciplina"'), true);
  check('One Page: campo % Prev. editável', op.includes('data-disc-field="prev"'), true);
  check('One Page: campo % Real editável', op.includes('data-disc-field="real"'), true);
  check('One Page: coluna Ação (campo de texto)', op.includes('data-disc-field="acao"'), true);
  check('One Page: cabeçalho da coluna Ação', op.includes('<th>Ação</th>'), true);
  check('One Page: botão Adicionar linha', op.includes('data-action="add-disc"'), true);
  check('One Page: botão remover linha', op.includes('data-action="del-disc"'), true);
  check('One Page: selo automático PLANO DE AÇÃO removido desta tabela',
    op.includes('PLANO DE AÇÃO'), false);
  check('One Page: disciplina aparece (impressão)', op.includes('Estrutura'), true);
  check('One Page: ação aparece (impressão)', op.includes('Reforçar equipe de armação'), true);
  check('One Page: desvio calculado exibido (−8,0 p.p.)',
    op.includes('−8,0 p.p.') || op.includes('-8,0 p.p.'), true);
  check('One Page: farol calculado exibido (Atrasado)', op.includes('Atrasado'), true);
  // Adicionar/remover linhas persiste
  w.resumoDisc.push(app.emptyResumoDiscRow());
  w.resumoDisc[1].disciplina = 'Alvenaria';
  w.resumoDisc[1].prev = '30'; w.resumoDisc[1].real = '30';
  check('adicionar linha: 2 linhas', w.resumoDisc.length, 2);
  const rt = app.normalizeEntries(JSON.parse(JSON.stringify(e)));
  check('round-trip JSON: 2 linhas preservadas', rt.weeks[wkKey].resumoDisc.length, 2);
  check('round-trip JSON: Ação salva e reaparece',
    rt.weeks[wkKey].resumoDisc[0].acao, 'Reforçar equipe de armação');
  check('round-trip JSON: %s preservados',
    rt.weeks[wkKey].resumoDisc[1].prev + '/' + rt.weeks[wkKey].resumoDisc[1].real, '30/30');
  const op2 = app.renderOnePage(model, m, rt);
  check('One Page após round-trip: 2ª linha renderiza', op2.includes('Alvenaria'), true);
  const wRt = app.getWeek(rt, wkKey);
  wRt.resumoDisc.splice(1, 1);
  check('remover linha: volta a 1 linha', wRt.resumoDisc.length, 1);
  check('remover linha: a que fica é a primeira', wRt.resumoDisc[0].disciplina, 'Estrutura');
  // A análise CALCULADA por disciplina continua na aba de desvios (intacta)
  const dev = app.renderDeviationTab(model, m, e, 'todas');
  check('aba Desvios: tabela calculada continua existindo',
    dev.includes('Por disciplina / frente'), true);
  check('aba Desvios: sem campos da tabela manual',
    dev.includes('data-disc-field'), false);
  check('aba Desvios: regra ≤ −2 p.p. → PLANO DE AÇÃO mantida no texto',
    dev.includes('PLANO DE AÇÃO'), true);
}

console.log('=== (g) OKR da obra — progresso calculado e farol ===');
{
  const e = app.emptyEntries();
  e.okrs = [{ metric: 'weekly-rdo', target: 50 }];
  const days = [app.dateToISO(win.start),
    app.dateToISO(new Date(win.start.getTime() + 86400000))];
  days.forEach(iso => { app.getDia(e, iso).fechado = true; });
  const completion = app.diarioCompletude(e, m.statusDate);
  check('RDO da semana: dois de cinco dias lançados',
    completion.lancados + '/' + completion.total, '2/5');
  const okrValue = app.okrMetricValue(e.okrs[0], model, m, e);
  check('métrica RDO: progresso medido em 40%',
    Math.round(okrValue * 10) / 10, 40);
  const okrProgress = app.okrProgress(e.okrs[0], okrValue);
  check('meta RDO 50%: progresso calculado em 80% do alvo',
    Math.round(okrProgress * 10) / 10, 80);
  const op = app.renderOnePage(model, m, e);
  check('One Page: faixa OKR no topo', op.includes('class="okr-strip"'), true);
  check('One Page: indicador com valor conhecido e alvo',
    op.includes('40,0% <small>alvo 50,0%</small>'), true);
  check('One Page: progresso aparece com valor calculado',
    op.includes('data-okr-progress="80.0"'), true);
  check('One Page: farol amarelo para 80% do alvo',
    op.includes('class="okr-light okr-yellow">Amarelo</span>'), true);
  check('farol OKR: 90% do alvo é verde', app.okrFarol(90).key, 'green');
  check('farol OKR: 70% do alvo é amarelo', app.okrFarol(70).key, 'yellow');
  check('farol OKR: abaixo de 70% é vermelho', app.okrFarol(69.9).key, 'red');
  const monthlyGoal = { metric: 'monthly-physical', target: 100 };
  check('métrica mensal: realizado representa 80% do previsto no mês',
    Math.round(app.okrMetricValue(monthlyGoal, model, m, e) * 10) / 10, 80);
  check('meta mensal 100%: progresso calculado em 80% do alvo',
    app.okrProgress(monthlyGoal, app.okrMetricValue(monthlyGoal, model, m, e)), 80);
  const deviationGoal = { metric: 'physical-deviation', target: 5 };
  check('métrica de desvio: progresso relativo à tolerância de 5 p.p.',
    Math.round(app.okrProgress(deviationGoal,
      app.okrMetricValue(deviationGoal, model, m, e)) * 10) / 10, 91.7);

  const absent = app.emptyEntries();
  const noOkr = app.renderOnePage(model, m, absent);
  check('One Page sem metas: faixa OKR não renderizada',
    noOkr.includes('class="okr-strip"'), false);

  const normalized = app.normalizeEntries(JSON.parse(JSON.stringify(e)));
  check('round-trip JSON: OKR preservado',
    normalized.okrs[0].metric + '/' + normalized.okrs[0].target, 'weekly-rdo/50');
  check('Dados do projeto: editor oferece os três tipos de métrica',
    app.OKR_METRICS.every(metric =>
      app.renderProjectForm(app.emptyProjeto(), true, e.okrs).includes(metric.label)), true);
  check('Dados do projeto: até quatro seletores de resultado-chave',
    count(app.renderProjectForm(app.emptyProjeto(), true, e.okrs), 'data-okr-metric'), 4);
  check('JSON antigo sem OKR: normaliza sem metas',
    app.normalizeEntries({ v: 1, weeks: {} }).okrs.length, 0);
  check('normalização: rejeita métrica não permitida e limita a quatro',
    app.normalizeOkrGoals([
      { metric: 'weekly-rdo', target: 75 }, { metric: 'new-metric', target: 1 },
      { metric: 'physical-deviation', target: 5 }, { metric: 'monthly-physical', target: 100 },
      { metric: 'weekly-rdo', target: 80 }, { metric: 'weekly-rdo', target: 90 }
    ]).length, 4);
}

console.log(failures === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + failures + ' FALHA(S)');
process.exit(failures === 0 ? 0 : 1);
