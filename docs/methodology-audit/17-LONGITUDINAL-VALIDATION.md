# 17 — Validação longitudinal (simulações no tempo)

**Auditoria do Coach EDN.** Resume as simulações que observam o comportamento dos motores **ao longo
de semanas**, não num instante só. A principal é a de **nutrição 30/60/90 dias**
(`scripts/methodology-audit/nutrition/nutrition-autopilot-sim.ts`, lida na íntegra).

> **Ressalva central:** são **simulações sintéticas** — peso gerado por função + ruído pseudo-
> aleatório (semente fixa 42), não medições de pessoas. **Não são previsões clínicas** nem promessa
> de resultado. Servem para ver se as metas e os diagnósticos do app se mantêm coerentes no tempo.

---

## 1. A simulação de nutrição (30/60/90 dias)

Reproduz a lógica das rotas `/api/autopilot` (peso canônico = última pesagem; `weightTrendKg` =
última − primeira dos últimos 30 dias; `periodDays` fixo 30) e `/api/nutrition/calibration` (28
dias). Perfil: homem 95 kg, 178 cm, 40 anos, `fat_loss`, 3×/semana, sedentário, 4 refeições.

**Três cenários**, cada um por 120 dias, medidos nos horizontes de 30, 60 e 90 dias:

| Cenário | Peso "verdadeiro" | Ruído de pesagem | Ingestão |
|---|---|---|---|
| **Favorável** | −0,5 kg/semana | ±0,4 kg | 1950 kcal |
| **Estagnação** | 0 kg/semana (platô real) | ±0,4 kg | 2330 kcal |
| **Oscilação** | 0 kg/semana | ±1,2 kg (retenção hídrica) | 2330 kcal |

**O que a simulação mede** (informativo, a cada horizonte): faixa das metas kcal, nº de mudanças de
meta, maior salto entre dias, nº de trocas de diagnóstico (estado), ações ≠ "manter", e a faixa do
TDEE calibrado.

**Os quatro checks de aceitação no horizonte de 90 dias** (as invariantes que a simulação cobra):

| Check | Invariante esperada |
|---|---|
| `meta-estavel` | a meta muda **no máximo ~1×/2 semanas** (≤ 6 mudanças em 90 dias); cada mudança gera "pendente de confirmação" |
| `estado-estavel` | o diagnóstico troca **≤ 6×** em 90 dias |
| `fecha-o-ciclo` | após dias em "platô/recalcular", a meta mínima cai **< inicial − 100 kcal** (o app converte platô em ajuste real) |
| `calibracao-robusta` | o TDEE calibrado varia **≤ 300 kcal** só por ruído de pesagem (ingestão constante) |

---

## 2. O que as simulações revelam (achados estabelecidos na auditoria)

Os achados abaixo são os que a auditoria registrou para esta frente (`00-EXECUTIVE-SUMMARY`,
`07-NUTRITION-METHODOLOGY-AUDIT`, `gaps-nutrition`):

- **Oscilação de metas.** Como a meta é recalculada por pesagem/tendência de janela curta, o **ruído
  de pesagem** (água/glicogênio) empurra a meta para cima e para baixo. No cenário de oscilação
  (ruído ±1,2 kg sobre peso estável), a tendência de 30 dias vira positiva/negativa por água, e cada
  recálculo gera um novo "pendente de confirmação" — instabilidade que o atleta sente como o app
  "mudando de ideia". Contraria o **saldo semanal** do Jayme (EV-C-05/06, NU-09).
- **Platô travado.** No cenário de estagnação (peso realmente parado), o app diagnostica "platô/
  recalcular" mas **não converte** isso num ajuste de meta que feche o ciclo — a meta mínima não cai
  o suficiente. É o check `fecha-o-ciclo` falhando por desenho: o diagnóstico existe, a ação
  corretiva não (coerente com NU-09 e com o autopilot não fechar o laço).
- **Sem piso ao longo do corte.** Como `computeNutritionTargets` não tem piso (NU-01), um corte
  sustentado tende a empurrar a meta para baixo da TMB sem travar — o risco cresce **com o tempo**,
  exatamente o que o curso alerta (corte drástico come músculo, EV-C-03).
- **Calibração sensível a ruído.** O TDEE calibrado se move por ruído de pesagem mesmo com ingestão
  constante — o check `calibracao-robusta` existe para flagrar isso.

> **Transparência do dado em disco:** o script da simulação está no repositório e foi lido por
> completo (cenários, thresholds e lógica das rotas reproduzidas). **A saída numérica por horizonte
> não está salva em arquivo** no `scripts/methodology-audit/nutrition/` (diferente de treino, cardio
> e rest, que têm `.log`/`.txt` salvos). O número agregado conhecido da frente é **nutrição 74/110**
> (`00-EXECUTIVE-SUMMARY`); os valores exatos de faixa/saltos por cenário só sairiam rodando o
> script — o que esta auditoria **não** faz nesta etapa. Os achados acima vêm do desenho do teste e
> dos gaps já registrados, não de números inventados.

---

## 3. Outras observações no tempo

- **Carga acumulada (integração 01):** o cenário de déficit + volume + cardio + sono usa sinais de
  tendência (ACWR 1,40, queda de performance −5%, perda 0,8 kg/sem) — uma foto de **acúmulo**, não um
  instante. Revelou que nenhuma saída integra esses sinais numa leitura única de carga (IN-01g).
- **Retorno de pausa (integração 06):** 45 dias sem treino — o eixo temporal mostra que o
  `recovery-engine` lê "totalmente recuperado" em vez de **destreino**, e o Coach sugere PR na volta
  (IN-06a/b). É validação longitudinal de um único salto temporal, não de uma série.

---

## Resumo

| Simulação | Janela | Achado | Natureza |
|---|---|---|---|
| Nutrição autopilot | 30/60/90 dias, 3 cenários | metas oscilam por ruído; platô não vira ajuste; sem piso no tempo | sintética, peso por função+ruído |
| Carga acumulada | foto com tendências | acúmulo não lido como causa única | sintética, instantânea |
| Retorno de pausa | salto de 45 dias | destreino lido como recuperação plena | sintética, 1 salto |

Nenhuma destas prevê evolução clínica. São testes de coerência dos motores no tempo.
