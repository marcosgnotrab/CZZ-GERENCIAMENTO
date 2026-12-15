# CZZ - Gestão · Gestão de Obras — Fase A (núcleo do cronograma)

App web estático da Concretizze, réplica do motor de cronograma estudado na KSP,
com as fórmulas fechadas na spec da Fase A (14/12/2026). Status do projeto: **preliminar**.

## Como abrir / usar

- **Local:** abra `index.html` no navegador (duplo clique) — não precisa de servidor.
  Se o navegador bloquear algo por `file://`, sirva a pasta: `python3 -m http.server` e acesse `http://localhost:8000`.
- **Publicado:** a pasta é estática (HTML + CSS + JS + logo); sobe direto no GitHub Pages
  quando o repositório for criado. Nada foi publicado ainda.
- **Uso:** clique em "Escolher XML ou XER" (ou arraste o arquivo). O arquivo é lido
  **só no navegador** — nada é enviado nem salvo; fechar a aba apaga tudo.
  Depois de importar, ajuste **data de status** e **data contratual** na barra superior —
  a contratual já vem preenchida com a **data final do projeto importado** (ver método abaixo)
  e continua editável;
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
- **Data contratual (término):** ao importar, é preenchida com a **data final do projeto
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

## Arquivos

- `index.html` — página (importação + painel + cronograma)
- `style.css` — identidade Concretizze (verde do cubo, dourado, grafite)
- `app.js` — parsers, cálculos e renderização (sem dependências)
- Logo oficial horizontal de fundo branco embutida no `index.html` como data URI
  (versão otimizada de `logo-concretizze.png`, que fica só na cópia local)
- `test/` — teste de aceite + exemplos sintéticos P6/XER

## Fora da Fase A (próximas fases do plano consolidado)

Desvios 6M e causas, recursos/clima da semana, histórico semana a semana e relatório
PDF de 1 página (Fase B); Matriz de Portfólio Lyon, One Page e marcos com farol (Fase C);
templates e rotina semanal (Fase D); contas, acesso do cliente e integrações (Fase E).
