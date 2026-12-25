# CZZ - Gerenciamento de Projetos · Gestão de Obras — Fases A (cronograma), B (controle semanal) e Diário de Obras (RDO)

App web estático da Concretizze, réplica do motor de cronograma estudado na KSP,
com as fórmulas fechadas na spec da Fase A (14/12/2026). Status do projeto: **preliminar**.

## Como abrir / usar

- **Local:** abra `index.html` no navegador (duplo clique) — não precisa de servidor.
  Se o navegador bloquear algo por `file://`, sirva a pasta: `python3 -m http.server` e acesse `http://localhost:8000`.
- **Publicado:** https://marcosgnotrab.github.io/czz-gestao/ (GitHub Pages, repositório
  público `marcosgnotrab/czz-gestao`). O cronograma importado **nunca sai do navegador**;
  os lançamentos da Fase B ficam no navegador de quem usa (ver abaixo).
- **Uso:** a entrada de dados tem **2 etapas**. Na **Etapa 1 — Dados do projeto**, o
  usuário preenche o formulário (PROJETO, CONTRATO Nº, OBRA, INÍCIO DA OBRA,
  TÉRMINO DA OBRA e DATA — os campos da aba Entrada do Relatório Semanal, **sem**
  Semana e Intervalo da Semana, que são cálculo interno). Na **Etapa 2**, importa o
  cronograma em "Escolher XML ou XER" (ou arrastando o arquivo). O arquivo é lido
  **só no navegador** — nada é enviado nem salvo; fechar a aba apaga tudo.
  Os dados da Etapa 1 ficam salvos nos lançamentos do projeto e **prevalecem** no
  cabeçalho da One Page e do relatório impresso: o PROJETO substitui o nome do
  projeto do arquivo (que continua visível no Painel como referência técnica),
  o **TÉRMINO DA OBRA** pré-preenche a **data contratual** (a regra da data final
  do projeto importado só vale se o campo estiver vazio) e a **DATA** é o valor
  inicial da **data de status** (vazia, vale a StatusDate do arquivo). O botão
  **Dados do projeto**, na barra superior, reabre o formulário para editar sem
  perder os lançamentos — ao abrir, as datas do formulário refletem os valores
  atuais da barra superior, então salvar nunca reverte um ajuste manual.
  Depois de importar, ajuste **data de status** e **data contratual** na barra superior —
  a contratual já vem preenchida (ver método abaixo) e continua editável;
  os cards de status levam à aba Cronograma já filtrada; clicar numa atividade abre o detalhe
  (datas, avanço, predecessoras/sucessoras).

## O que a Fase A faz

- **Importação local:** MS Project XML, Primavera P6 XML e XER, convertidos para um modelo interno único.
- **Painel da obra:** avanço real × previsto, aderência, desvio (p.p.), entrega prevista ×
  baseline × tendência, prazo consumido, status das atividades (finalizadas / em execução /
  atrasadas / futuras / marcos), selo **SEM LINHA DE BASE** quando aplicável.
- **Curva S** semanal em SVG: previsto (baseline), realizado e tendência.
- **Gantt por frente** (EAP nível 1): período previsto com preenchimento do realizado,
  barra da linha de base e linha da data de status.
- **Aba Cronograma:** busca por nome/EAP (mantém ancestrais), filtro por status, nível de EAP,
  expandir/recolher; colunas EAP · atividade · início · término · duração · % previsto ·
  % real · desvio · status; marcos com ◆; detalhe com predecessoras/sucessoras.
- **Baselines versionadas:** a primeira abertura cria LB0 com as datas de baseline importadas
  e mantém essa versão vigente. Em Cronograma, **Nova baseline** congela as datas planejadas
  atuais após registrar motivo e aprovador; versões anteriores permanecem no histórico,
  somente para leitura. A legenda da Curva S identifica a baseline vigente (por exemplo,
  **Previsto (LB1)**); o reprogramado segue como curva de trabalho até uma nova baseline.

## O que a Fase B faz (controle semanal — modelos Lyon/Santos Brasil)

Ao importar, o app abre na **One Page**. São 9 abas:

- **One Page (principal):** todos os dashboards em uma página, nos 16 blocos do estudo
  dos modelos: cabeçalho (projeto, contrato, semana, data), farol **PFM** (Matriz PFM da
  Base e Matriz: aderência física × econômica → nota 1–5), avanço físico com farol,
  faixa superior de **metas OKR da obra** (até 4, configuradas em Dados do projeto),
  progresso calculado da aderência física mensal, completude semanal do RDO ou desvio
  físico dentro da tolerância; o farol usa uma regra única: verde ≥ 90% do alvo,
  amarelo ≥ 70% e < 90%, vermelho < 70%; sem metas, a faixa não é exibida,
  prazo, avanço econômico/CapEx, indicadores EVM (VP, VA, variação de prazo, IDP e
  término projetado) calculados sobre as horas planejadas da baseline vigente,
  Curva S resumida, principais marcos (data base ×
  tendência × real, farol de ±3 dias), resumo por disciplina (**tabela manual editável**
  da semana: disciplina/frente, % prev. e % real lançados, desvio e farol calculados pela
  regra PS e a coluna **Ação** — é o resumo curado do relatório, distinto da análise por
  disciplina calculada do cronograma, que fica na aba de desvios), pontos de atenção, plano de
  ação (contadores), recursos da semana, clima/pluviometria, fotos (até 2), SSMA,
  programação dos próximos 15 dias (com farol de risco) e rodapé (elaborado por/revisão).
  O botão **Imprimir One Page** gera o relatório semanal de 1 página (a impressão mostra
  só a One Page, com os valores — os campos de edição não imprimem).
- **EVM da One Page:** VP = percentual planejado × duração total planejada; VA =
  percentual realizado × duração total planejada; a unidade é **horas planejadas**
  (não moeda). A variação percentual é (VA − VP) / VP. IDP = VA / VP, com regra
  única: **verde ≥ 0,95; amarelo ≥ 0,85 e < 0,95; vermelho < 0,85**. O término
  projetado aplica o IDP aos dias úteis restantes da baseline e é sempre rotulado
  como estimativa. O importador não popula custo real nem orçamento por atividade;
  por isso o bloco informa **custo real não lançado** e não calcula IDC. O avanço
  econômico semanal manual não é tratado como custo real do cronograma.
- **Diário (RDO do dia):** o registro diário da obra (ver seção própria abaixo) — o fato
  nasce no dia e a semana é consolidação: clima do dia (mm + condição + praticável),
  efetivo e equipamentos do dia (programado × realizado), atividades do dia (com
  situação e código P/R/F/N/PA da Programação Semanal), ocorrências do dia (com causa
  C1–C13 e horas de paralisação), materiais recebidos, fotos do dia (até 4), fechamento
  do dia com adendos e a impressão da folha do RDO.
- **Painel** e **Cronograma:** os da Fase A, sem mudança de comportamento.
- **Curva S:** previsto (baseline/P0) × **reprogramado** × realizado, com barras do
  período ao fundo e a tabela de dados (acumulados; o período é calculado). A série
  reprogramada é a **dupla linha de base** da aba DADOS: por padrão, cola no realizado
  até a data de status e avança até 100% no término reprogramado (campo editável, ou o
  botão "Usar a tendência"); pontos lançados manualmente substituem a geração na data —
  exatamente como na planilha, onde o reprogramado é digitado.
- **Previsto × Realizado e Desvio:** por disciplina e por atividade, contra o P0 e contra
  o reprogramado (este, por disciplina, via reescalonamento proporcional do projeto —
  a série reprogramada do modelo é do projeto). Status pela fórmula das grades PS
  (`OK / Adiantado / Atrasado`, faróis `#D9E1F2 / #00B050 / #FF0000`); causa do desvio no
  catálogo **C1–C13**; disciplina com desvio **≤ −2 p.p.** ganha o selo **PLANO DE AÇÃO**
  e o botão "criar ação" (regra da aba Resumo, refeita sem o `#REF!` da fonte).
- **Pendências:** lista de pendências/restrições (tema, prazo, status, última anotação) e
  o **plano de ação** com o status automático da Base e Matriz (conclusão → Concluída;
  necessidade ≥ tendência → No prazo; senão Atrasada; override manual Cancelada/Rotina)
  e os contadores por status.
- **Histogramas:** MOD, MOI e Equipamentos com gráfico semanal Prev. × Real. (totais =
  soma das funções da classe, o SUMIFS dos modelos) e grade de lançamento da semana.
  Classificação (estudo próprio): efetivo de **outra empresa = Terceirizada** (sai dos
  histogramas; controla-se empresa, atividade, efetivo mobilizado e datas de
  mobilização/desmobilização prev. × real — sem série semanal, como no modelo); no
  efetivo próprio, **executa = MOD**, **apoia/supervisiona = MOI**. As funções vêm
  pré-semeadas com as 16 funções reais do quadro da Programação Semanal (classificadas
  pela regra) e os 10 equipamentos reais do modelo — tudo editável.
- **Programação Quinzenal:** horizonte de **15 dias corridos** (da segunda-feira da
  semana da data de status) com a hierarquia completa **Resumo → Tarefas → Subtarefas**
  (expansível/recolhível), coluna de **recursos** (do arquivo importado, quando há
  atribuições — MS Project Resources/Assignments, P6 ResourceAssignment, XER TASKRSRC;
  sem atribuições, campo de lançamento no app) e **barras programado × realizado** por
  tarefa (programado = baseline; barra atual com o % real preenchido; linha da data de
  status). Aceita também **atividades manuais** (nome, início, fim, recurso/responsável
  e farol de risco), exibidas na grade com barra sálvia e a marca "manual". O bloco
  "Programação dos próximos 15 dias" da One Page resume o horizonte (cronograma +
  manuais).

### Lançamentos semanais (persistência e portabilidade)

O que não vem do cronograma (pendências, ações, efetivo, clima, econômico, pontos de
atenção, fatos, SSMA, fotos, causas, riscos, tendências de marco, recursos lançados,
reprogramação, atividades manuais da programação) é lançado nas próprias abas e fica
salvo **neste navegador** (`localStorage`, chave por projeto = nome + arquivo). Nada é
enviado a servidor.

**Regra de fonte única:** o que já existe em etapa anterior aparece importado e
travado nas telas seguintes — o **Contrato nº** vem da Etapa 1 (o painel de
lançamentos só o exibe, sem edição; valores digitados ali em versões antigas do JSON
são ignorados). E o mesmo dado nunca é digitado duas vezes: os **Recursos da semana**
da One Page são os totais da grade de histogramas (editar o total no bloco grava a
diferença na linha "Ajuste (One Page)" da própria grade); **Clima** e **SSMA** têm um
só lançamento da semana, editável no bloco da One Page e no painel; as
**terceirizadas** do bloco são a mesma tabela de subcontratadas da aba Histogramas.

- **Exportar lançamentos** (barra superior): baixa um JSON com tudo.
- **Importar lançamentos:** carrega o JSON no mesmo projeto (outro computador/navegador).
- Trocar a **data de status** muda a semana de lançamento exibida; semanas anteriores
  ficam guardadas e alimentam os gráficos dos histogramas.
- O **Plano de ação dos desvios** é persistido por obra em `acoes` (id, texto,
  responsável, prazo, origem/data de status, status e data de conclusão). A One Page
  lista todas as ações abertas, independentemente da semana corrente, marca **VENCIDA**
  quando o prazo é anterior à data de status e mantém as concluídas no histórico.
  Essa camada não altera a coluna **Ação** do resumo por disciplina.
- Fotos são reduzidas no navegador (máx. 1200 px, JPEG) antes de salvar — no máximo 2
  por semana (One Page) e 4 por dia (Diário).

### Diário de Obras (RDO) — o dia como origem da semana

Estudo do app Diário de Obras aplicado em 15/12/2026 (análise de valor em
`../diario-analise-valor-20261215.md`). A aba **Diário** tem seletor de dia dentro da
semana corrente (segunda a domingo da semana da data de status; o dia padrão é a data
de status) e guarda os dias em `entries.dias[ISO]`:
`{ efetivo: {MOD|MOI|EQUIP: {função: {p, r}}}, atividades[], ocorrencias[],
materiais[], fotos[], fechado, adendos[] }`. JSONs antigos (sem `dias`) normalizam
para vazio, sem perda.

- **Clima — fonte única estendida:** o clima do dia continua sendo `week.clima[ISO]`,
  agora o objeto `{mm, condicao, praticavel}` (condição: Sol / Nublado / Chuva fraca /
  Chuva forte; praticável: Praticável / Parcial / Impraticável). Valores antigos
  (número/texto simples) normalizam para `{mm: valor, condicao: '', praticavel: ''}`.
  O mm é editável no Diário, no bloco Clima da One Page e no painel — sempre o mesmo
  objeto; condição e praticável editam-se no Diário, e a One Page mostra o marcador de
  praticável junto ao dia. **Não há campo de clima dentro de `entries.dias`.**
- **Realizado semanal — consolidação, não cópia:** se a semana tiver dias de Diário
  com efetivo realizado lançado (por classe: MOD, MOI ou Equipamentos), o **realizado
  da semana** na grade de Histogramas — e, portanto, no gráfico semanal e no bloco
  Recursos da One Page — passa a ser a **soma dos dias** (cálculo). As células de
  Realizado da grade e o total real do bloco exibem o valor calculado, **travados**,
  com a nota "do Diário"; para corrigir, edita-se o dia na aba Diário. O **previsto**
  semanal continua lançado na grade. Sem nenhum dia de Diário com efetivo na semana,
  vale o comportamento anterior, intacto.
- **Ocorrências → Pontos de atenção:** as ocorrências lançadas nos dias da semana
  aparecem automaticamente no bloco Pontos de atenção da One Page (com data, causa e
  horas de paralisação), junto dos itens automáticos de atividades atrasadas; os
  pontos manuais da semana não mudam.
- **Atividades do dia** são o registro diário (texto, situação Iniciada / Em andamento
  / Concluída, código opcional P/R/F/N/PA) — não duplicam a Programação de 15 dias,
  que segue vindo do cronograma + atividades manuais.
- **Materiais recebidos** (material, fornecedor, NF, quantidade, conferido) é registro
  novo, só do Diário e da folha do RDO — sem estoque nem custo (fora do escopo).
- **Fechamento do dia + adendo:** fechar o dia trava a edição dos seus campos na aba
  Diário e nas células do bloco Clima da One Page daquele dia (o editor semanal do
  painel não é bloqueado); a correção entra como **adendo** — nota datada acrescentada
  a qualquer tempo, que nunca edita o lançamento original. Reabrir o dia é permitido.
- **Completude:** o indicador "Diário: X de Y dias lançados" (dias com qualquer
  conteúdo ÷ dias de segunda até a data de status) aparece no cabeçalho da aba Diário
  e, discreto, no cabeçalho da One Page.
- **Impressão do RDO:** o botão **Imprimir RDO do dia** imprime a folha do dia
  selecionado (cabeçalho da Etapa 1, data, clima, efetivo, equipamentos, atividades,
  ocorrências, materiais, fotos, adendos e as linhas de assinatura **Responsável pela
  obra** e **Fiscalização/Cliente**) — a assinatura é física, sobre o impresso.
- **O que NÃO entrou** (decisão registrada na análise): assinatura digital do cliente,
  aprovação multi-usuário, nuvem/tempo real, vídeos e insights por IA — conflitam com
  o desenho aprovado (100% client-side, dados no navegador, custo zero); ficam para
  uma eventual Fase E, se a arquitetura mudar.

### PWA básico

`manifest.json` (nome "CZZ - Gerenciamento de Projetos", display standalone, `theme_color` #587060,
fundo #FFFFFF) + `sw.js` (service worker conservador: cache versionado dos arquivos
do app, cache-first só para GET same-origin dos arquivos do app, rede como fallback
com atualização do cache em segundo plano; registro defensivo — se não for suportado,
o app segue igual). **Limitação:** o caminho de publicação só leva arquivos de texto,
então os ícones PNG 192/512 não são publicáveis — o manifesto usa um **ícone SVG**
(`icon.svg`, nas cores oficiais); não se promete prompt de instalação. Os dados
(lançamentos) continuam no `localStorage` — o service worker nunca os toca.

### Padrão visual dos gráficos

Os gráficos seguem a linguagem do **Relatório Semanal** do usuário (definições extraídas
dos arquivos; registro em `~/workspace/app-concretizze/padrao-graficos.md`): linhas do
acumulado suavizadas de 2,5 px com marcadores no Previsto, barras claras do período ao
fundo (escala 0–40%), legenda embaixo, grade só horizontal; a série Reprogramado é
discreta (segmentos retos, 2 px), como na instância preenchida de referência. Cores
adaptadas à paleta oficial: previsto = dourado, realizado = verde, reprogramado =
sálvia, tendência = verde tracejado.

## Método de cálculo (spec da Fase A)

- **Atividades no cálculo:** folhas da hierarquia (sem filhos), **sem marcos** na ponderação.
  Resumo é quem tem filhos na estrutura — a flag `Summary` do arquivo não manda
  (ex.: "Alvenaria" do arquivo de exemplo é folha mesmo com `Summary=1`).
- **% real:** média dos % concluídos das folhas ponderada pela **duração** (horas).
- **% previsto na data de status:** distribuição linear da **baseline** pelos **dias úteis**
  (seg–sex, inclusive nas pontas; status no fim do dia), mesma ponderação.
- **Aderência** = real ÷ previsto. **Desvio** = real − previsto, em pontos percentuais.
- **Atrasada:** folha não concluída com % real < % previsto na data de status,
  ou com término atual posterior ao término baseline. "Em execução" conta quem já iniciou
  (inclui a atrasada em andamento); marcos são contados à parte.
- **Prazo consumido:** dias úteis decorridos desde o início baseline ÷ dias úteis totais
  do baseline (período inclui o marco de entrega). Sem baseline, só calcula se a
  **data contratual** for informada (início do projeto → contratual).
- **Tendência de entrega:** dias úteis restantes do baseline ÷ aderência, somados à data
  de status (arredonda para cima). É tendência, nunca data contratual.
- **Data contratual (término):** se o usuário preencheu o **TÉRMINO DA OBRA** na
  Etapa 1, é ele que pré-preenche a contratual. Sem ele, ao importar ela é preenchida
  com a **data final do projeto
  importado**, nesta ordem: (1) término da tarefa-raiz/projeto, quando o formato a expõe
  (MS Project: tarefa de nível 0); (2) maior término da **linha de base**, quando houver
  baseline; (3) maior término planejado das atividades. O preenchimento é só na
  importação — o campo continua **editável** e nenhum recálculo (ex.: trocar a data de
  status) sobrescreve um valor ajustado pelo usuário. Com a contratual preenchida, o card
  **Entrega Prevista** mostra o desvio em dias contra ela (ex.: "contratual 26/03/2027
  (no prazo)").
- **Sem linha de base:** o app avisa (selo) e **não calcula** previsto, aderência, desvio,
  atrasadas, prazo consumido nem a curva prevista — regra da referência (KSP).
  Baseline parcial (só algumas folhas): selo "LINHA DE BASE PARCIAL" e previsto calculado
  só sobre as folhas com baseline.
- **Curva S realizada:** o % atual de cada atividade é apropriado linearmente, em dias úteis,
  do início até o menor entre término e data de status — na data de status o acumulado
  fecha exatamente com o % real do painel.

## Formatos e limites conhecidos dos parsers

- **MS Project XML:** tarefas, WBS/nível, datas, duração ISO (`PT#H`), % concluído,
  predecessoras, datas reais e baseline (número 0; se houver várias, usa a 0 ou a primeira).
  Data de status: `StatusDate`, senão `CurrentDate`, senão hoje.
- **Primavera P6 XML:** atividades (`Activity`), WBS (árvore e agrupamento por frente),
  relações (`Relationship`), `PlannedDuration` em horas, `PercentComplete` 0–100.
  As datas `PlannedStartDate/PlannedFinishDate` são tratadas como referência de baseline
  (no P6 elas são as datas planejadas; sem baseline atribuída podem espelhar as datas atuais —
  confira o selo do painel). Baseline exportada como projeto separado ainda não é casada.
- **XER:** tabelas `PROJECT`, `PROJWBS`, `TASK`, `TASKPRED`. Percentual: `phys_complete_pct`
  (senão `complete_pct`), escala 0–100. Baseline: se o projeto tiver `base_proj_id` e as
  tarefas do projeto-base estiverem no mesmo arquivo, casa por `task_code`.
  Múltiplos projetos sem baseline associada: usa o primeiro e avisa.
  Codificação: tenta UTF-8 e cai para Windows-1252 se houver caracteres quebrados.
- **Geral:** parser XML próprio, sem dependências (o mesmo código roda no navegador e no
  teste em Node). Arquivos muito grandes (P6 de centenas de MB) podem demorar alguns
  segundos — tudo é processado na máquina do usuário. Calendários de feriados ainda não
  são lidos: dias úteis = segunda a sexta.

## Testes

`node test/test-fase-a.js` — executa o código de produção sobre os dois arquivos de aceite
e arquivos sintéticos de P6 XML/XER (62 verificações):

- **Original sem baseline** (`../obra-exemplo-msproject.xml`): real **21,8%**, selo
  SEM LINHA DE BASE, prazo consumido "—", entrega 26/03/2027, status 1 finalizada /
  1 em execução / 3 futuras + 1 marco, Fundação 60%, Estrutura 0%.
- **Validação com baseline** (`obra-exemplo-validacao-fase-a.xml`, status 22/01/2027):
  real **21,8%** × previsto **27,3%**, aderência **80,0%**, desvio **−5,5 p.p.**,
  prazo consumido **25,0%** (15/60 dias úteis), tendência 13/04/2027,
  Blocos 20% real × 50% previsto (atrasada), Fundação 60% × 75%.
- **Data contratual:** nos quatro arquivos (validação, original, P6 e XER sintéticos) a
  contratual pré-preenchida é **26/03/2027**; o teste de interface (stub de DOM) confirma o
  preenchimento na importação e que editar a contratual e trocar a data de status **não**
  sobrescreve o valor editado.

`node test/test-fase-b.js` — regras da Fase B (103 verificações): status PS, status
automático e contadores do plano de ação, farol PFM contra a grade real da matriz,
gatilho de −2 p.p., totais dos histogramas, janela/hierarquia/barras da Quinzenal,
recursos importados, baselines versionadas e o **caso numérico real da instância Z8/CANOPUS** (aba DADOS,
status 14/08/2026: previsto acum. 41,13% × realizado 29,0% × reprogramado digitado
29,0% → 37% → 45% → 53,11%…; desvio P0 −12,13 p.p., aderência 70,5%); ações abertas
entre semanas, selo de vencimento e preservação do histórico concluído.

`node test/test-etapa1.js` — Etapa 1 · Dados do projeto (42 verificações): o
formulário tem exatamente os 6 campos do print (na ordem, 3 deles de data) e
nenhum campo Semana/Intervalo; com o formulário preenchido (stub de DOM), a
importação da validação mostra projeto/contrato/obra/datas no cabeçalho da
One Page, a contratual vira o TÉRMINO do formulário (2026-11-13, não o do
arquivo) e a data de status vira a DATA do formulário (2026-08-18); com o
formulário vazio, valem as regras do arquivo (contratual 26/03/2027, status
22/01/2027); o round-trip de exportar/importar JSON preserva os 6 campos.

`node test/test-correcoes-onepage.js` — correções da One Page e fonte única
(95 verificações):
recursos/clima/SSMA como lançamento único entre bloco e grade/painel, programação
de 15 dias com atividades manuais, contrato travado da Etapa 1, Resumo por
disciplina manual e metas OKR com progresso/farol calculados e faixa ausente sem
metas configuradas.

`node test/test-diario.js` — Diário de Obras (84 verificações): normalização de
JSON antigo (sem `dias`; clima legado simples → objeto), clima do Diário na
mesma fonte da One Page (mm + total + praticável), realizado semanal somado
dos dias com a grade travada × comportamento antigo sem Diário, ocorrência da
semana nos pontos de atenção automáticos, completude (2 de 5, depois 3 de 5
com o dia de clima), fechamento/adendo sem alterar o original, materiais e
fotos no round-trip JSON e presença do manifest/SW/ícone e da folha do RDO.

> **CI:** o GitHub Actions (`.github/workflows/testes.yml`) roda as 5 suítes:
> Fase A, Fase B, Etapa 1, correções da One Page e Diário de Obras.
> O baseline versionado acrescenta 14 verificações às 365 existentes (379 no total).

## Arquivos

- `index.html` — página (Etapa 1 + Etapa 2 de importação + 9 abas)
- `style.css` — identidade Concretizze (verde do cubo, dourado, grafite)
- `app.js` — parsers, cálculos e renderização (sem dependências)
- `manifest.json`, `sw.js`, `icon.svg` — PWA básico (ver seção própria)
- Logo oficial horizontal de fundo branco embutida no `index.html` como data URI
  (versão otimizada de `logo-concretizze.png`, que fica só na cópia local)
- `test/` — testes de aceite das Fases A e B, da Etapa 1, das correções da
  One Page e do Diário + exemplos sintéticos P6/XER

## Próximas fases (plano consolidado)

Kit CZZ de documentos formais (Folha de Rosto, CAF/CAP, Handover, RASCI, Mobilização,
Report Mensal) na Fase D; contas, acesso do cliente e integrações na Fase E.
