# 18 — Resultado dos testes

**Auditoria do Coach EDN.** Tabela dos testes rodados por frente e dos testes pré-existentes do
repositório. Todos chamam os **motores reais** com atletas sintéticos, via `npx tsx`, **sem banco e
sem rede** (`scripts/methodology-audit/**`).

> **Leitura obrigatória:** aqui **FAIL = lacuna**, não erro de execução. O script roda até o fim; o
> "FAIL" significa que o código **violou a invariante** que o método exige (ex.: liberou corrida para
> joelho em reabilitação). Quanto mais FAIL, mais lacunas — não mais bugs no teste.

---

## 1. Visão geral por frente

| Frente | Checks | Passam | Expõem lacuna (FAIL) | Scripts |
|---|---:|---:|---:|---|
| Treino | 45 | 9 | 36 | `training/t01..t04` |
| Descanso | 19 | 4 | 15 | `rest/rest-scenarios.ts` |
| Nutrição | 110 | 74 | 36 | `nutrition/*.ts` |
| Cardio | 46 | 12 | 34 | `cardio/01..04` (`run-all`) |
| Integração | 50 | 5 | 45 | `integration/01..08` |
| **Total** | **270** | **104** | **166** | — |

Nutrição passa mais porque boa parte das invariantes (energia, macros 4/4/9, registro) está
coerente; o que falha é concentrado e grave (piso, confirmação, saldo semanal). Integração é a de
pior desempenho — os módulos não conversam (5 coordenadas em 50).

---

## 2. Treino — detalhe por script

| Script | Passa | Total | Principais FAIL (lacuna) |
|---|---:|---:|---|
| `t01-generation-volume` | 4 | 16 | alvo de volume sem histórico; bloco v3 afirma desequilíbrio sem plano; volume inclui aquecimento; janela fixa de 90 dias; composto antes de isolado quebra com `is_compound` nulo |
| `t02-set-classification` | 2 | 12 | execução não preserva séries efetivas; Top Set automático em isolado/iniciante; RIR não depende de nível; Back-off prometido e ausente; nº de séries ≠ nº de linhas |
| `t03-progression-deload` | 1 | 10 | sobe carga sem saber esforço; +reps na mesma carga não é progressão; deload não separa por nível; caminho de deload não aplica o que exibe |
| `t04-substitution-matrix` | 2 | 7 | substituto não preserva função nem equipamento; fallback usa proibido/restrito; fallback 3 dias não dá 2×/semana; falta glúteos |

## 3. Cardio — detalhe por script (`run-all`)

| Script | Passa | Total | Principais FAIL |
|---|---:|---:|---|
| `01-prescricao` | 1 | 12 | meta abaixo do volume crônico; autopilot × cardio-plan divergem; longão a iniciante; pace impossível; "competitivo" inalcançável |
| `02-zonas-fc` | 2 | 8 | FCmáx = FC média ÷ 0,92 rotulada "medido"; FCmáx inventada sem FC/idade; FCmáx de amostra isolada (outlier-engine não é chamado); zonas divergentes entre motores |
| `03-interferencia` | 3 | 11 | restrição em inglês/status não trava; `intensity`/HIIT ignorados; "perna pesada" = 8.000 kg absolutos; nenhum evento reavalia o cardio |
| `04-restricao-progressao` | 6 | 15 | (matemática de restrição/progressão — compõe o total 46 oficial) |

> Agregado oficial da frente: **cardio 12/46** (`00-EXECUTIVE-SUMMARY`). As três primeiras colunas
> somam 6/31 na saída lida (`saida-run-all.txt`); o 4º script fecha o total.

## 4. Descanso — `rest-scenarios`

4 OK em 19 (marcadores `[OK]` × `[ACHADO]`). Passam: top RIR0 recebe ≥180 s; back-off ≠ top por RIR;
o ajuste manual do usuário realimenta; há teto contra deriva. **Expõem lacuna:** mesmo RIR dá
descanso igual a top e back-off (C2b); 3 reps pesada = 20 reps leve (C6); `systemicDemand` não
diferencia compostos (C7); rest-pause/drop set caem em "working" sem técnica (C8); a tela **não
chama** o motor após aquecimento (C4); aprendizado nunca converge (C10b).

## 5. Integração — detalhe por cenário

| Cenário | Coordenadas | Total | Tema |
|---|---:|---:|---|
| 01 déficit+volume+cardio+sono | 2 | 7 | recuperação ignora energia; déficit aprofundado |
| 02 restrição joelho | 1 | 10 | segurança não trava; Coach aplica restrito (**P0**) |
| 03 bioimpedância inconsistente | 0 | 7 | leitura incoerente passa; 1 medição troca objetivo |
| 04 wearable ausente | 1 | 5 | sem dado vira "good"; dado antigo tratado como atual |
| 05 conflito de peso | 0 | 3 | 2 pesos ao mesmo tempo; conflito não confirmado |
| 06 retorno de pausa | 0 | 5 | destreino lido como "recuperado"; sugere PR |
| 07 mudança de objetivo | 0 | 4 | 4 normalizadores divergem; `strength` recusado |
| 08 portão / idempotência | 1 | 9 | ações sem confirmação; deload não idempotente (**P0**) |
| **Total** | **5** | **50** | — |

---

## 6. Testes pré-existentes do repositório

Os testes que **já existiam** no repo **passam** — mas cobrem **unidades isoladas**, não a
integração nem os achados acima. Exemplo citado na auditoria: **`test-coach-action-preview` 41/41**.

Isso não contradiz os FAIL desta auditoria: os testes antigos usam entradas "felizes" (ex.: lesão
escrita "joelho" em português, que casa o regex), então não exercitam o vocabulário real do banco
(`knee`, `recovering`) nem os cruzamentos entre domínios. Por isso o joelho em reabilitação
"passava" nos testes antigos e **falha** aqui.

---

## Resumo

| | Valor |
|---|---|
| Checks de auditoria | **270** (104 passam · 166 expõem lacuna) |
| Testes pré-existentes do repo | passam (ex.: coach-action-preview 41/41), mas só unidades isoladas |
| Significado de FAIL | **lacuna** (código viola a invariante), não erro de execução |
| P0 entre as lacunas | 15 (ver `19-FUNCTIONAL-GAPS.csv`) |

Modo de rodar em `25-ACCEPTANCE-CRITERIA.md`. Nada foi executado contra banco, rede ou app em
produção.
