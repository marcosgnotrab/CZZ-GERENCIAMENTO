# Obra residencial — exemplo com reprogramação

Este cronograma representa a construção da Residencial Horizonte, organizada em
Fundações, Estrutura e Acabamentos. A escavação e a execução das fundações
atrasaram em relação ao plano original (P0). A equipe registrou a reprogramação
como a baseline número 1, deslocando o trabalho subsequente. Na data de status,
os baldrames do bloco B ainda estão em andamento enquanto a estrutura do bloco A
já começou.

## Data de status e premissas

- Data de status: **19/02/2027**, sexta-feira.
- O avanço real e os percentuais previstos usam as 11 tarefas-folha com duração
  positiva; o marco de entrega não entra na ponderação.
- A ponderação usa a duração atual de cada tarefa-folha (em dias úteis), como no
  app. Cada dia útil equivale a 8 horas; a baseline distribui o previsto
  linearmente entre suas datas de início e término, contando os dias úteis de
  segunda a sexta-feira inclusive.
- Há 80 dias-tarefa (640 horas) na ponderação: 3 + 7 + 11 + 16 + 7 + 5 + 7 + 5
  + 5 + 5 + 9 = **80 dias**.

## Números esperados

### Avanço real: **42,9%**

As três primeiras tarefas estão concluídas; baldrames está 70% concluído e a
montagem das formas e armaduras está 30% concluída. As demais tarefas têm 0%.

```text
(3×100% + 7×100% + 11×100% + 16×70% + 7×30% + 5×0% + 7×0%
 + 5×0% + 5×0% + 5×0% + 9×0%) ÷ 80
= 34,3 ÷ 80
= 42,875% ≈ 42,9%
```

### Previsto P0 (Baseline 0) em 19/02/2027: **65,0%**

No P0, as tarefas 1 a 6 já passaram do término de baseline; a tarefa 7
(7 dias de duração atual) tem 3 de seus 7 dias úteis decorridos. As tarefas
restantes ainda não começaram na baseline.

```text
(3×100% + 7×100% + 11×100% + 16×100% + 7×100% + 5×100%
 + 7×(3/7) + 5×0% + 5×0% + 5×0% + 9×0%) ÷ 80
= 52 ÷ 80
= 65,0%
```

### Previsto Reprogramado (Baseline 1) em 19/02/2027: **50,0%**

Na baseline reprogramada, as tarefas 1 a 4 já passaram do término; a tarefa 5
(formas e armaduras, 7 dias de duração atual) tem 3 de seus 7 dias úteis
decorridos. As demais ainda não começaram na baseline 1.

```text
(3×100% + 7×100% + 11×100% + 16×100% + 7×(3/7) + 5×0% + 7×0%
 + 5×0% + 5×0% + 5×0% + 9×0%) ÷ 80
= 40 ÷ 80
= 50,0%
```

### Términos

- Término previsto no cronograma (maior `Finish`): **19/04/2027** — marco de
  vistoria e entrega.
- Término da baseline P0 (maior `Baseline` número 0 / `Finish`): **01/04/2027**.
- Término da baseline reprogramada (maior `Baseline` número 1 / `Finish`):
  **19/04/2027**.

## Conferência dos critérios de aceite

- [x] XML bem-formado; estrutura MS Project XML reconhecida pelo parser da
  aplicação.
- [x] 3 tarefas-resumo de nível 1; 12 tarefas-folha (4 por frente); 1 marco de
  duração zero; 11 ligações predecessoras FS.
- [x] As 12 tarefas-folha têm baseline 0 e baseline 1; 11 têm datas de baseline
  diferentes entre P0 e Reprogramado.
- [x] Percentual variado: 3 tarefas a 100%, 2 em andamento (70% e 30%) e 7 a
  0%.
- [x] Percentuais e términos esperados acima; cálculos ponderados pelas
  durações das tarefas-folha e arredondados a uma casa decimal.
