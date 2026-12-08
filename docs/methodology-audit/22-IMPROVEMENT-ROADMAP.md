# 22 — Roadmap de melhoria em 3 ondas

**Auditoria do Coach EDN.** Plano de correção priorizado. **Nada é implementado até você aprovar;
o app termina no pacote pronto, sem publicar.**

Princípio que atravessa todo o roadmap:

> **Corrigir e reusar a arquitetura existente, não criar motor novo.** Os blocos certos já estão no
> código (motores determinísticos, resolvedor de dados com proveniência, portão de confirmação,
> motor de segurança, AOS). O trabalho é **ligar e alinhar**, não reescrever.
>
> **Motores determinísticos calculam; a IA só interpreta/narra.** Todo número (volume, carga,
> macros, cardio, zonas) sai de motor; o LLM explica, nunca prescreve.

Esforço: **P** (pequeno, horas), **M** (médio, dias), **G** (grande, semana+). Da base de 162
lacunas, 99 são P, 54 M, 8 G — ou seja, a maior parte é correção pontual, não obra.

---

## Onda P0 — Segurança e consistência crítica (15 lacunas)

**Objetivo:** nenhuma prescrição viola restrição confirmada; nenhum número estimado é mostrado como
medido; nenhuma meta é gravada sem porteiro. É a onda que destrava tudo — enquanto aberta, não faz
sentido afinar fidelidade.

| Tema | Lacunas | O que fazer | Esforço |
|---|---|---|---|
| **Vocabulário de condição** | CA-01, SF-02, SF-06 | unificar região (enum `BodyRegion`) e status (`rehab/recovering` = restritivo); apagar os regex em português; migrar testes antigos para `knee`/`recovering` | P |
| **Portão de segurança único** | SF-01, SF-05, SF-03, TR-02, CA-02 | um `evaluateSafety` chamado por geração, Coach, pré-treino, cardio e progressão; ativar o `training-safety-gate` morto; mover o fallback do cliente p/ servidor | M |
| **Confirmação de condição** | SF-04 | só `user_confirmed === true` restringe; POST sem `default true` | P |
| **Piso calórico** | NU-01 | `clamp(targetKcal ≥ max(TMB, piso))`, alerta e explicação do motivo | P |
| **Portão de confirmação da nutrição** | NU-02 | uma só `buildNutritionInput` + uma só via de gravação com confirmação; `generate-nutrition` só lê | M |
| **Idempotência do Coach** | PR-05 | `coach_proposals` com status; ações absolutas; guarda `deload_active` | M |
| **Estimado × medido** | CA-04 | usar `max_hr` real; remover `÷0,92`; rotular `estimado` sem pico | P |
| **Cardio sem LLM solto** | CA-03 | `schedule_config.cardio` determinístico de `buildCardioPlan` + interferência; IA só narra | M |
| **Contagem de volume** | TR-01 | contrato `sets` = só séries de trabalho; aquecimento/feeder à parte | M |

**Dependências:** o portão único (SF-05) depende do vocabulário unificado (CA-01/SF-06); NU-02
depende de extrair `buildNutritionInput`; CA-03 depende de CA-01/CA-02.

**O que NÃO fazer:** não criar um quinto motor de segurança — unificar os quatro existentes. Não
reescrever o cardio — ligar o motor que já existe ao calendário. Não "ensinar" o LLM a respeitar
restrição por prompt — bloquear no motor antes de a IA ver.

---

## Onda P1 — Fidelidade numérica e integração (~71 lacunas)

**Objetivo:** fonte única de peso/recuperação/objetivo; os números passam a seguir o curso; o que é
engenharia fica **marcado como engenharia** no `source-registry`; os eventos de reavaliação ganham
assinantes.

| Tema | Lacunas (exemplos) | O que fazer | Esforço |
|---|---|---|---|
| **Estado canônico** | IN-04d, IN-05a, PR-05b | 1 peso e 1 recuperação com fonte+data, consumidos por todos; aposentar os 6 construtores paralelos | M/G |
| **Volume fiel** | TR-08, TR-11, TR-25 | faixa 10–20 séries/grupo/sem (10 inic → 20 avç); remover MRV 22 / MAV 12–18 sem fonte | M |
| **Intensidade fiel** | TR-04, TR-05, TR-18 | RIR por fase (acúmulo 2 → intens. 1 → pico 0) e margem ao iniciante; fim do RIR 2 fixo | M |
| **Progressão fiel** | TR-13, TR-15, TR-14 | progresso = reps/técnica/controle; estagnação = 2 microciclos; ligar `double-progression-engine` (morto) | M |
| **Deload por nível** | TR-16 | iniciante −10% carga; interm./avç −50% volume; um caminho só que aplica o que exibe | M |
| **Nutrição fiel** | NU-09, NU-10, NU-11 | proteína ≤ 2,2 g/kg; carbo flexível (sobra); gordura 15–30%; saldo **semanal** (reviver aderência por macro morta) | M |
| **Reavaliação (event-bus)** | TC-31, IN-07c | assinantes reais: mudança de treino → reavaliar cardio/nutrição; condição → `stateVersion` muda | M |
| **Objetivo** | IN-07a/b/d | 1 normalizador; força/saúde/corrida como objetivos próprios; principal × secundário | M |
| **Interferência treino×cardio** | CA-05/07, TC-23..28 | "não emendar cardio intenso após musculação" aplicado pelo motor, não só no passado | M |
| **Proveniência** | AI-08f, source-registry | marcar nos prompts/motores o que é EDN_ENGINEERING/SCIENTIFIC vs JAYME | P |

**Dependências:** quase tudo depende do **estado canônico** (base da integração) e do
`source-registry` atualizado. Fidelidade de volume/intensidade/progressão depende de o contrato de
`sets` (TR-01, P0) já estar fechado.

**O que NÃO fazer:** não inventar número "do Jayme" onde o curso não dá (cardio, incremento de
carga, carbo %); marcar como engenharia e seguir. Não duplicar normalizador de objetivo — unificar.

---

## Onda P2/P3 — Individualização e técnicas (~76 lacunas)

**Objetivo:** o que diferencia o atleta e o que foi só anunciado.

| Tema | Lacunas (exemplos) | O que fazer | Esforço |
|---|---|---|---|
| **Técnicas de execução (0 de 9)** | TR-30, RS-08 | contrato de dados + execução de drop set, rest-pause, bi-set, parciais, isometria; 1 por grupo/sessão | G |
| **Descanso específico** | RS-01/02/06/07, RS-17 | descanso por recuperação/percepção/zona de reps; top ≠ back-off; densidade como última opção | M |
| **Periodização** | TR-27 | manejo adaptativo (volume/faixa/ordem), não fase por calendário (semana%5) | M |
| **Explicação integrada** | AI-xx | o porquê de cada prescrição: dados usados e módulos afetados (sem expor complexidade) | M |
| **Comparabilidade de medição** | SF-03a..g | bioimpedância com aparelho/jejum/horário; bloquear campo incerto; tendência antes de trocar objetivo | M |
| **Cardio individualizado** | TC-05..12 | sem inventar base de km; longão só com histórico; âncora RPE/pace quando não há FC | M |

**Dependências:** técnicas de execução dependem do contrato de `sets` (P0) e do descanso específico.
Explicação integrada depende do estado canônico (P1).

**O que NÃO fazer:** não anunciar técnica que o app não executa (o problema atual); implementar de
verdade ou não oferecer. Não prescrever cardio por número inventado — individualizar pelo histórico
real ou assumir a incerteza.

---

## Resumo

| Onda | Foco | Lacunas | Destrava |
|---|---|---|---|
| **P0** | segurança + consistência | 15 (P) | o resto do roadmap |
| **P1** | fidelidade + integração | ~71 | o método passa a ser seguido e os módulos conversam |
| **P2/P3** | individualização + técnicas | ~76 | o app passa a diferenciar o atleta e entrega o que promete |

Nenhuma onda promete views, renda ou resultado clínico. Critérios de aceitação verificáveis em
`25-ACCEPTANCE-CRITERIA.md`; prompt de implementação em `24-IMPLEMENTATION-PROMPT.md`.
