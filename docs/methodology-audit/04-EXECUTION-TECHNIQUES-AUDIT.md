# 04 — Auditoria das TÉCNICAS DE EXECUÇÃO e do registro de séries (Coach EDN)

> Commit `afdae17`. Somente leitura. Critério: técnica só conta se existir de verdade em cada camada; **nome em texto livre (notes, prompt, whyText) NÃO conta**.
> Busca feita em `src/` e `supabase/` por: drop set, rest-pause, cluster, myo, superset/supersérie, bi-set/tri-set, parcial/lengthened, isometria/pausa/sticky, excêntrica/cadência/tempo, pré/pós-exaustão.

## 1. Fonte metodológica

| Técnica | O que a fonte secundária diz | Classe |
|---|---|---|
| Drop set | Ir à falha e reduzir a carga sem descanso; uso pontual, fim da sessão | JAYME_INFERRED (fonte secundária, a confirmar) |
| Rest-pause | Falha → pausa 10-20 s → mais reps com a mesma carga | JAYME_INFERRED |
| Pausa isométrica no sticky point | Modelo de progressão: pausar no ponto mais difícil e aumentar a duração; útil em agachamento/supino | JAYME_INFERRED |
| Cluster, myo-reps, superset/bi-set, parciais, excêntrica/tempo, pré/pós-exaustão | Não aparecem na fonte secundária | UNVERIFIED (sem fonte EDN); ciência: referência a confirmar |

O `EDN_SYSTEM_PROMPT` (`src/lib/ai-coach/index.ts:40`) cita "Isométrica(pausa sticky point)" como modelo de progressão — é só instrução para a IA.

## 2. Matriz técnica × camada (denominador: 9 técnicas × 10 camadas = 90 células)

Legenda: ✔ existe · ◐ parcial · ✖ ausente · T só texto (não conta).

| Técnica | Contrato de dados | Gerador | Prescrição | Execução c/ registro por segmento | Volume/fadiga | Histórico | Progressão | Restrições | UI explicativa | Demonstração |
|---|---|---|---|---|---|---|---|---|---|---|
| Drop set | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Rest-pause | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | T¹ | ✖ |
| Cluster | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Myo-reps | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Superset / bi-set | ✖ | T² | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Parciais (alongada/encurtada) | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Pausa isométrica / sticky point | ✖ | T³ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | T¹ | ✖ |
| Excêntrica / tempo (cadência) | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Pré / pós-exaustão | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |

¹ `exercise-selector.ts:507` (`buildWorkoutRationale`, exibido no "Por que este treino"): "Nível Avançado: Top Sets + Back-offs, **Rest-Pause e Isometrias disponíveis**" — promessa ao usuário de algo que não existe.
² `generate-workout/route.ts:274`: "considere bi-sets nos isolados" no prompt; o JSON de saída (`route.ts:601`) não tem campo de agrupamento, e a tela grava exercícios isolados.
³ Só no `EDN_SYSTEM_PROMPT`.

**Resultado: 0/90 células implementadas; 9/9 técnicas ausentes.** `workout-complexity-engine.ts:13` tem um campo `advancedTechniquesCount` ("dropsets, restpause, etc"), mas o motor não tem chamador e nada popula o campo.

### 2.1 O que existe e NÃO é técnica de intensidade

| Recurso | Situação | Observação |
|---|---|---|
| Exercício isométrico por tempo (`exercises.is_isometric`) | ◐ | Gerador força 30-60 s (route.ts:640-651); execução registra segundos em `reps_done`; progressão +10 s (`progression-engine.ts:37-41`). É o exercício isométrico (prancha), não a pausa isométrica num exercício dinâmico. |
| Série corretiva (`corrective`) | ◐ | Tipo existe na UI e em `additional-set-engine`; sem critério de quando usar nem vínculo com condição física. |
| Adicionar série durante o treino | ◐ | `additional-set-engine` com aviso; contexto passado é errado (volume da sessão como "semanal", MRV 22 fixo, recuperação 70 fixa) — TR-25. |

## 3. Registro de série na tela de execução

Arquivo: `src/app/app/treinos/[id]/executar/page.tsx`. Campos por série: tipo (ciclo de toque), kg, reps (ou segundos), RIR (0-4), concluída.

| Item | Situação | Evidência |
|---|---|---|
| Tipos de série | 6 rótulos: aquecimento, feeder, top, working, back-off, corretiva | linhas 31-44 |
| Tipos padrão | `autoSetTypes(n)` converte as N séries do plano: 3 → aquecimento/top/working; 4 → aquecimento/feeder/top/working; 5 → 2 aquec./feeder/top/working | linhas 46-56; t02 |
| RIR alvo padrão | aquecimento 4, feeder 3, top/working 2 — **para qualquer nível e exercício** | linhas 120-125 |
| RIR relatado | Pré-preenchido com o planejado; gravado como `rir_source='user_confirmed'` mesmo sem toque do atleta | linha 655 |
| Opções de RIR | 0-4 (sem "5+" nem "não sei") | linha 118 |
| Registro por segmento (mini-séries, drop, pausa) | **ausente** — uma linha = um par kg×reps | — |
| Técnica/amplitude/dor na série | ausente por série; há registro de desconforto genérico sem exercício/sessão (`logDiscomfort` grava `session_id:null, exercise_id:null`, linha 155) | — |
| Mudança de estrutura salva no plano | `workout_exercise_sets` + `workout_plan_versions` (linhas 161-185) | ✔ |
| Carga sugerida por tipo | pool de `prescribe-loads` só com aquecimento/feeder/top/working — back-off fica sem sugestão | linhas 616-627 |
| Ajuste pré-treino (adaptive session) | Mostra "Working −X%", "RIR ≥ N", "Carga −Y%" mas **não aplica** às séries nem às cargas | linhas 749-765 |
| Orientação técnica do exercício | Só player do YouTube (`youtube_url`); `description/tips/common_errors` aparecem só na biblioteca | linha 1264 |
| Dica/feedback por IA | `target_rir: 2` fixo; RIR vazio vira 0 (`parseInt(s.rir) || 0`) no feedback | linhas 415, 445 |

## 4. Requisitos mínimos para cada técnica existir de verdade (proposta)

1. **Contrato de dados**: `workout_exercise_sets.technique` (enum) + `technique_params` (jsonb: nº de drops e % de redução; pausa rest-pause em s e mini-séries; cluster reps/intra-descanso; tempo `3-1-1-0`; parcial = faixa da amplitude; grupo de superset/ordem).
2. **Registro por segmento**: `session_sets.segment_index` + `parent_set_id` (cada drop/mini-série é um segmento com kg×reps×RIR).
3. **Contagem**: regra explícita de volume efetivo por técnica (ex.: drop set conta 1 série efetiva + fator de fadiga) — parâmetro EDN_ENGINEERING até validação com o curso.
4. **Restrições**: bloquear para iniciante e para exercício com cautela/condição física; limite por sessão; nunca em aquecimento/feeder.
5. **Progressão própria** (ex.: pausa isométrica progride em segundos, como a fonte secundária descreve).
6. **UI**: explicação curta + demonstração aprovada (ver 07-EXERCISE-MEDIA-STRATEGY).
7. **Remover** a frase de `buildWorkoutRationale` que anuncia Rest-Pause/Isometrias até isso existir.

## 5. Contagem

| Escopo | Implementado-validado | Parcial | Incorreto | Ausente | Não verificável |
|---|---:|---:|---:|---:|---:|
| Técnicas (9) | 0 | 0 | 0 | 9 | 0 |
| Células técnica × camada (90) | 0 | 0 | 0 | 90 (5 com texto que não conta) | 0 |

Achados ligados: TR-30 (técnicas ausentes + promessa no whyText), TR-04, TR-05, TR-19, TR-25, TR-26, TR-31, TR-33 em `_parts/gaps-training.csv`.
