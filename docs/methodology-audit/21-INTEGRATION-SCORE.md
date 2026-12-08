# 21 — Score de integração esportiva

**Auditoria do Coach EDN.** Mede se os domínios (treino, nutrição, cardio, recuperação, perfil,
objetivos) **conversam entre si** — se compartilham dado e se um reavalia o outro quando algo muda.

**Veredito:** os módulos agem como motores isolados. Há seis construtores de estado do atleta que
dão **dois pesos diferentes** para a mesma pessoa; a recuperação é calculada de quatro formas; um
`event-bus` existe mas **não tem assinantes** (nenhum `.on/.emit` em `src/`); e `decide()` chega a
mandar "descansar" e "cortar calorias" ao mesmo tempo. Já existe um orquestrador (AOS) com
hierarquia — a proposta (`13-`) é **ligar o que existe**, não criar motor novo.

> **Os pesos de cada par abaixo são proposta de engenharia**, para leitura, não números do Jayme.
> E a regra de ouro: **uma violação crítica de segurança (P0) não é compensada por nota alta em
> outro par.** As violações P0 estão listadas à parte, na seção 3, e mandam no veredito.

---

## 1. Score por par de domínios

Para cada par: **há dado compartilhado?** · **há reavaliação quando algo muda?** · nota qualitativa
(forte / parcial / ausente) · evidência (gap IDs e cenário de teste).

| # | Par | Dado compartilhado? | Reavaliação? | Nota | Evidência |
|---|---|---|---|---|---|
| 1 | **Treino × perfil** | parcial (nível/objetivo chegam, mas 4 normalizadores de objetivo divergem) | não | **parcial** | IN-07a (7 valores, 4 traduções) |
| 2 | **Nutrição × perfil** | parcial (peso canônico ≠ do treino: 81,4 × 85 kg) | não | **parcial** | IN-05a (2 pesos ao mesmo tempo) |
| 3 | **Cardio × perfil** | **não** (plano de cardio nem recebe condição/esporte do atleta) | não | **ausente** | CA-02, TC-07 (longão a iniciante) |
| 4 | **Treino × nutrição** | parcial (objetivo em comum, metas calculadas em rotas distintas) | não | **parcial** | NU-02 (TDEE diferente por rota) |
| 5 | **Treino × cardio** | parcial (interferência só olha o passado/calendário) | não | **ausente** | CA-05/07, TC-23..28, TC-31 |
| 6 | **Nutrição × cardio** | parcial (gasto de corrida não entra no balanço com piso) | não | **parcial** | IN-01b, NU-01 |
| 7 | **Recuperação × planejamento** | parcial (recuperação calculada 4×: 52 "baixa" × 79 "boa" no mesmo dia) | não | **ausente** | IN-04d, IN-01, cardio TC-30 |
| 8 | **Restrições × planejamento** | **não** (nenhuma ação lê `physical_conditions` antes de prescrever) | não | **ausente (P0)** | SF-01/02, AI-02i/j |
| 9 | **Evolução × ajustes** | parcial (medição isolada troca objetivo sem tendência/confirmação) | parcial | **parcial** | SF-03e, IN-07c |
| 10 | **Objetivos × decisões** | parcial (sem objetivo principal × secundário; "força" é recusado) | não | **parcial** | IN-07b/d |

**Contagem de integração (testes):** 50 verificações entre domínios, **5 coordenadas · 45 não
coordenadas** (`integration-tests-output.txt`). É o retrato numérico do veredito.

---

## 2. Por que a reavaliação não acontece

- O `event-bus` publica eventos (`WorkoutGenerated`, `PlanCreated`, `WorkoutCompleted`,
  `WorkoutPlanStructureChanged`) mas **não há nenhum `.on`/assinante** em `src/` — nada no servidor
  reage a uma mudança de treino para reavaliar cardio ou nutrição (TC-31, IN-07c).
- **Seis construtores de estado** (athlete-context, athlete-360, snapshot diário, body-state,
  measurement-resolver, autopilot) leem o atleta por caminhos próprios → **pesos e recuperação
  divergentes** (IN-04d, IN-05a).
- **Quatro leituras de recuperação**: pré-treino 52 "baixa" × Central 79 "boa", mesmo dia, mesma
  pessoa (IN-04d).
- `decide()` opera por regras locais: na recuperação crítica recomenda **aprofundar o déficit** ao
  mesmo tempo que manda descansar (IN-01c) — sem visão de carga global.
- O AOS (orquestrador) **já suprime** especialização quando a recuperação está ruim (IN-01e
  coordenado) — prova de que a arquitetura para coordenar **existe** e só não está ligada em todos
  os pontos.

---

## 3. Violações críticas (P0) — NÃO compensáveis

Estas entram **acima** do score. Enquanto abertas, a integração está reprovada, por melhor que
esteja qualquer par individual. Todas são de **segurança/consistência** e aparecem nos cenários de
restrição (02-restricao-joelho) e portão (08-coach-portao):

| ID | Violação | Observado |
|---|---|---|
| **SF-01** | Coach aplica exercício restrito por condição confirmada | troca leg press por agachamento livre com joelho em reabilitação, `ok:true` (AI-02i/j) |
| **SF-02 / CA-01 / SF-06** | Segurança de cardio ignora região em inglês (`knee`, `shoulder`) e status `rehab/recovering` | corrida liberada para joelho em reabilitação; ombro cai no ramo "membro inferior" (TC-32/33) |
| **CA-02** | Plano de cardio não recebe a condição física | safety só é exibido, não filtra o plano |
| **SF-03** | Pré-treino sugere +carga sem ler condição/desconforto | ajuste = "progress" na região afetada |
| **SF-04** | Condição com confirmação **nula** tratada como confirmada | `!== false` + POST grava `true` por padrão |
| **SF-05** | Quatro implementações de segurança divergentes; o "portão universal" é **código morto** | `training-safety-gate` não é importado por ninguém |
| **PR-05** | Ações do Coach não idempotentes | aplicar deload 2× corrompe `pre_deload_sets` (5→3, PR-08c) |
| **NU-01** | Meta calórica sem piso | mulher 48 kg em corte → 996 kcal, abaixo da TMB, sem alerta |
| **NU-02** | Meta gravada sem confirmação, com TDEE divergente | fura o portão de confirmação |
| **CA-03** | Cardio do calendário escrito por LLM sem motor | "HIIT 15 min após o treino" sem checar restrição |
| **CA-04** | FCmáx "medida" inventada (FC média ÷ 0,92) | distorce todas as zonas |
| **TR-01** | Execução subconta volume efetivo | 13 → 8 séries de peito |
| **TR-02** | Gerador reserva (cliente) ignora proibidos/condições/equipamento | — |

**15 P0 no total** (`19-FUNCTIONAL-GAPS.csv`). A frase operacional: *um par "forte" em
nutrição×perfil não anula um joelho em reabilitação recebendo corrida.*

---

## 4. Como ficaria "integrado" (resumo da proposta `13-`)

1. **Um estado canônico do atleta** (peso/recuperação/objetivo com fonte e data), consumido por
   todos — fim dos seis construtores e dos dois pesos.
2. **Um portão de segurança único** (`SF-05`) chamado por geração, Coach, pré-treino, cardio e
   progressão, com taxonomia de movimento e vocabulário unificado (inglês/status).
3. **Assinantes reais no event-bus**: mudança de treino → reavaliar cardio e nutrição; condição
   física → `stateVersion` muda (hoje não muda, PR-08i).
4. **Hierarquia de decisão** no AOS: recuperação > energia (não aprofundar déficit com recuperação
   ruim), objetivo principal × secundário explícito.

Nada disso cria motor novo: os motores (recovery-engine, physical-condition-engine, cardio-plan,
nutrition-autopilot, AOS) já existem — falta **ligá-los**.
