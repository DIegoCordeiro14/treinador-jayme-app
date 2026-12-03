# 06 — Perfis fisiológicos por modalidade

## 1. O que um perfil é — e o que não é

Um perfil é um **prior** por modalidade, não uma medida do atleta. Ele responde "se eu só sei que foi uma aula de Jiu-Jitsu de 60 min, o que é razoável supor?" e é **sobrescrito** por tudo que for medido ou informado: FC (intensidade real), RPE da sessão, tipo de sessão (técnica × sparring), duração, histórico individual (`cardio_response_profiles`, `training_response_profiles`) e desconfortos.

Todos os valores abaixo são **faixas** com fonte declarada. Status de validação:

- `LIT` — literatura de fisiologia do exercício (compêndio de METs de Ainsworth 2011; revisões de treinamento concorrente; perfis de demanda por esporte).
- `EDN_ENGINEERING` — estimativa de engenharia para fechar o modelo; **deve ser revisada com Jayme De Lamadrid** antes de virar regra de produção. É o mesmo rótulo usado no registry metodológico do app (`EDN_SOURCE_REGISTRY.md`).
- `JAYME_CONFIRMED` — só após validação explícita.

Versão do perfil: `sp-1`. Todo cálculo persiste `load_version` para reprocessar quando o perfil mudar.

## 2. Dimensões (0–100, exceto onde indicado)

| Dimensão | Significado | Como é modulada na sessão |
|---|---|---|
| `aerobic` | demanda aeróbica contínua | FC média/%FCmáx, duração |
| `anaerobic` | esforços supramáximos intermitentes | `sessionType` (sparring/intervalado ↑), rounds, FC máx, RPE |
| `neuromuscular` | força/potência/coordenação | `sessionType` (técnica ↓, sparring ↑), carga externa (funcional) |
| `metabolic` | custo energético relativo | MET base × intensidade |
| `jointImpact` | impacto articular (membros inferiores) | fixo por modalidade; ↑ com volume de saltos/distância |
| `muscular.upper/lower/core/grip` | demanda local (0–100 cada) | perfil × `sessionType`; funcional usa `musclesInvolved` |
| `eccentric` | componente excêntrico (DOMS) | descida/trilha ↑, corrida ↑, bike ↓ |
| `interference` | potencial de interferir na hipertrofia (membros inferiores vs superiores) | derivado: `lower`×`aerobic` alto = interferência de perna; `upper`+`grip` = interferência de superiores/pegada |
| `recoveryBaseH` | janela base de recuperação (horas) para fadiga localizada cair à metade | min–max; o `fatigue-state-engine` já usa meia-vida (36 h); passa a ser por perfil |
| `metBase` | MET de referência por intensidade (leve/moderada/alta) | só para estimar energia **quando não há** calorias nem FC |

## 3. Tabela de perfis (versão `sp-1`)

Legenda de colunas: AE aeróbico · AN anaeróbico · NM neuromuscular · IMP impacto · UP/LO/CO/GR demanda superior/inferior/core/pegada · ECC excêntrico · REC h (meia-vida local) · MET leve/mod/alta · Fonte.

| modality_id | AE | AN | NM | IMP | UP | LO | CO | GR | ECC | REC h | MET l/m/a | Fonte |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cardio.running | 80 | 25 | 20 | 75 | 10 | 75 | 30 | 0 | 65 | 24–48 | 7/9.8/12 | LIT |
| cardio.treadmill | 78 | 20 | 15 | 60 | 10 | 70 | 25 | 0 | 50 | 24–36 | 7/9/11.5 | LIT |
| cardio.trail | 75 | 30 | 35 | 70 | 15 | 85 | 40 | 5 | 85 | 36–60 | 6/8.5/11 | LIT/EDN_ENG |
| cardio.walking | 50 | 5 | 10 | 30 | 5 | 50 | 15 | 0 | 20 | 12–24 | 3/3.8/5 | LIT |
| cardio.cycling / spinning | 80 | 30 | 25 | 5 | 10 | 80 | 25 | 10 | 10 | 24–36 | 5.8/8/12 | LIT |
| cardio.mtb | 75 | 40 | 40 | 25 | 35 | 80 | 40 | 40 | 35 | 36–48 | 6/8.5/14 | LIT/EDN_ENG |
| cardio.elliptical | 70 | 15 | 15 | 15 | 25 | 65 | 25 | 5 | 15 | 12–24 | 4.5/5.5/8 | LIT |
| cardio.stairs | 75 | 30 | 30 | 45 | 10 | 85 | 30 | 0 | 55 | 24–48 | 5/8/11 | LIT |
| cardio.rowing / rowing_water | 75 | 35 | 40 | 10 | 65 | 60 | 55 | 50 | 20 | 24–48 | 4.8/7/12 | LIT |
| cardio.jump_rope | 65 | 50 | 30 | 85 | 20 | 70 | 30 | 15 | 40 | 24–48 | 8.8/11.8/12.3 | LIT |
| cardio.hiit | 60 | 85 | 50 | 55 | 40 | 70 | 55 | 20 | 50 | 36–60 | 6/8/12 | LIT/EDN_ENG |
| swim.pool / open_water | 80 | 30 | 30 | 0 | 80 | 35 | 50 | 25 | 10 | 24–36 | 6/8.3/10 | LIT |
| aquatic.hydro | 45 | 10 | 15 | 0 | 40 | 40 | 30 | 10 | 5 | 12 | 3/5.3/6.5 | LIT |
| aquatic.water_polo | 70 | 55 | 40 | 0 | 75 | 55 | 50 | 35 | 15 | 24–48 | 7/10/12 | LIT/EDN_ENG |
| combat.boxing | 65 | 75 | 55 | 40 | 85 | 45 | 70 | 40 | 30 | 36–48 | 5.5/7.8/12.8 | LIT/EDN_ENG |
| combat.muay_thai / kickboxing | 65 | 75 | 60 | 55 | 75 | 65 | 70 | 35 | 45 | 36–60 | 5.5/8/12.5 | LIT/EDN_ENG |
| combat.karate / taekwondo | 55 | 65 | 60 | 55 | 50 | 65 | 60 | 20 | 40 | 24–48 | 5.3/7.5/10.3 | LIT/EDN_ENG |
| combat.bjj | 50 | 65 | 70 | 15 | 70 | 50 | 80 | **95** | 35 | 36–72 | 5/7.5/10 | LIT/EDN_ENG |
| combat.judo / wrestling | 55 | 75 | 80 | 35 | 75 | 65 | 80 | 90 | 50 | 48–72 | 5.3/8/11.3 | LIT/EDN_ENG |
| combat.mma | 60 | 80 | 75 | 45 | 80 | 65 | 80 | 80 | 45 | 48–72 | 5.5/8.5/12.5 | EDN_ENG |
| combat.capoeira | 60 | 50 | 55 | 50 | 50 | 65 | 60 | 20 | 40 | 24–48 | 5/7.3/9.5 | EDN_ENG |
| functional.general / circuit | 55 | 60 | 60 | 45 | 60 | 65 | 60 | 35 | 50 | 36–60 | 4/6.5/9 | LIT/EDN_ENG |
| functional.crossfit | 60 | 80 | 80 | 50 | 70 | 75 | 70 | 55 | 60 | 48–72 | 5.5/8/12 | LIT/EDN_ENG |
| strength.gym / general | 20 | 45 | 85 | 20 | *mapa muscular* | — | 40 | 45 | 70 | 48–72 | 3.5/5/6 | LIT (séries/RIR mandam) |
| strength.calisthenics | 25 | 50 | 80 | 25 | 75 | 40 | 70 | 60 | 55 | 36–60 | 3.8/5.5/8 | LIT/EDN_ENG |
| strength.powerlifting / olympic | 10 | 55 | 95 | 20 | 70 | 85 | 70 | 70 | 60 | 48–96 | 3.5/6/6 | LIT |
| team.soccer / futsal | 70 | 60 | 45 | 65 | 15 | 80 | 40 | 0 | 60 | 36–60 | 5/7/10 | LIT |
| team.basketball / handball | 65 | 60 | 45 | 65 | 40 | 75 | 40 | 15 | 55 | 36–48 | 4.5/6.5/9.3 | LIT |
| team.volleyball / beach | 50 | 55 | 50 | 70 | 50 | 70 | 40 | 10 | 60 | 24–48 | 3/4/8 | LIT |
| team.rugby | 65 | 75 | 70 | 60 | 60 | 75 | 60 | 40 | 60 | 48–72 | 6.3/8.3/10 | LIT/EDN_ENG |
| racket.tennis / padel / beach_tennis | 60 | 55 | 40 | 55 | 55 | 65 | 45 | 40 | 45 | 24–48 | 4.5/7.3/8 | LIT |
| racket.badminton / squash | 65 | 65 | 40 | 60 | 50 | 70 | 45 | 35 | 50 | 24–48 | 5.5/7/9 | LIT |
| racket.table_tennis | 35 | 25 | 25 | 20 | 40 | 35 | 25 | 20 | 15 | 12 | 3/4/5 | LIT |
| mobility.yoga / pilates | 15 | 5 | 30 | 5 | 30 | 30 | 50 | 10 | 15 | 0–12 | 2.3/3/4 | LIT |
| mobility.stretching / mobility / breathing | 5 | 0 | 10 | 0 | 10 | 10 | 15 | 0 | 5 | 0 | 2.3/2.5/— | LIT |
| mobility.active_recovery | 30 | 0 | 5 | 15 | 10 | 35 | 10 | 0 | 10 | 0 | 2.5/3/— | LIT |
| other.dance | 60 | 35 | 30 | 45 | 30 | 65 | 40 | 5 | 35 | 12–24 | 3.5/5/7.8 | LIT |
| other.climbing | 35 | 55 | 80 | 10 | 85 | 40 | 70 | **100** | 40 | 36–72 | 5/7.5/8 | LIT |
| other.custom | herda da modalidade-mãe | | | | | | | | | | | — |
| other.unknown | **sem perfil** — só duração/FC, carga de baixa confiança | | | | | | | | | | | — |

Observações obrigatórias ao implementar:
- Musculação: o perfil **não** substitui o cálculo por séries/RIR/músculos que o app já faz (`activity-impact-engine` com `strengthMuscles`). O perfil só vale para musculação **externa** sem séries.
- `grip` é a dimensão nova decisiva para o cenário "Jiu-Jitsu antes de treino com pegada" (BLOCO 15): puxada, remada, terra e rosca têm `gripDemand` alto no catálogo de exercícios (deriva de `functional_family`/padrão já existente).

## 4. Modulação por tipo de sessão (`sessionType`)

Multiplicadores sobre as dimensões do perfil (não sobre a carga final, que vem do método em `09`):

| Família | sessionType | AN | NM | muscular | REC h |
|---|---|---|---|---|---|
| combat | `technical` / `class` / `drilling` | ×0.5 | ×0.7 | ×0.7 | ×0.6 |
| combat | `positional` / `pads` / `bag` | ×0.8 | ×0.9 | ×0.9 | ×0.85 |
| combat | `sparring` / `rolling` | ×1.2 | ×1.2 | ×1.1 | ×1.3 |
| combat | `competition` | ×1.4 | ×1.3 | ×1.2 | ×1.6 |
| functional | `circuit` leve (`format=circuit`, RPE ≤ 5) | ×0.7 | ×0.8 | ×0.8 | ×0.7 |
| functional | `for_time` / `amrap` pesado (RPE ≥ 8 ou carga externa) | ×1.2 | ×1.2 | ×1.1 | ×1.3 |
| cardio.running | `easy` | ×0.5 | ×0.8 | — | ×0.8 |
| cardio.running | `interval` / `race` | ×1.5 | ×1.2 | — | ×1.3 |
| cardio.running | `long` | ×0.8 | ×1.1 | ×1.1 | ×1.3 |
| team/racket | `training` vs `official` | ×1.0 / ×1.3 | — | — | ×1.0 / ×1.3 |

Fonte: `EDN_ENGINEERING` (todas). O que o atleta informa (RPE, FC) **prevalece** sobre o multiplicador: se a aula "técnica" veio com 88% FCmáx média, a intensidade medida manda e o app avisa a divergência ("marcada como técnica, mas a FC indica sessão intensa").

## 5. O que o perfil NÃO faz

- Não converte minutos em séries efetivas (BLOCO 15, 39). A integração com musculação é por **fadiga localizada e carga**, não por equivalência.
- Não cria tempo de recuperação universal: `recoveryBaseH` é prior; a resposta real vem de `fatigue-state-engine` + HRV/sono/desconforto/desempenho (BLOCO 18).
- Não classifica arbitrariamente: `other.unknown` não recebe perfil.

## 6. Módulo proposto

`src/lib/sports/profiles.ts` (puro): `getProfile(modalityId): SportProfile`, `modulateBySession(profile, { sessionType, rpe, hrPctMax, durationMin }): SessionDemand`, versionado `sp-1`, com testes de invariantes (BJJ técnica < BJJ rola em todas as dimensões; natação `upper` > `lower`; `other.unknown` → `null`).
