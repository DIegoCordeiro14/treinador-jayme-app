# 08 — Auditoria metodológica: cardio, condicionamento e interferência com musculação

Commit auditado: `afdae17` (main). Nenhum arquivo de `src/` foi alterado.
Testes: `scripts/methodology-audit/cardio/` (rodar `npx tsx scripts/methodology-audit/cardio/run-all.ts`; saída real em `saida-run-all.txt`).
Lacunas: `_parts/gaps-cardio.csv` (CA-01 … CA-28).

## 1. Resumo

| Indicador | Valor |
|---|---|
| Requisitos avaliados | 31 |
| Implementado e validado | 3 (10%) |
| Parcial | 11 (35%) |
| Incorreto | 9 (29%) |
| Ausente | 7 (23%) |
| Não verificável | 1 (3%) |
| Checks automáticos (motores reais, cenários sintéticos) | 46: 12 OK, 34 violados |
| Lacunas registradas | 28: 4 P0, 9 P1, 12 P2, 3 P3 |

O que funciona: progressão de +10%/semana com deload (ACWR da própria progressão fica em 1,14), redução da carga quando a recuperação está baixa, Karvonen quando há FC de repouso, distância de GPS por Haversine com filtro (erro de 0,1% no teste) e detecção pelo motor de "intervalado a menos de 24h de perna pesada".

O que falha:
1. **Restrição física.** O planner de segurança não reconhece o vocabulário que o banco grava (`knee`, `recovering`). Por isso a corrida nunca fica restrita, e o plano de cardio nem recebe as restrições.
2. **Prescrição do calendário.** O cardio que aparece no calendário é escrito por LLM, sem passar por motor.
3. **FCmáx inventada.** A FCmáx marcada como "medida" é calculada como (maior FC média) ÷ 0,92.
4. **Interferência.** Ela é detectada pelo motor, mas a rota quase nunca a enxerga. O calendário só avisa no caso "perna acima de 8.000 kg + longão de 12 km ou mais", e só para treinos já feitos.

## 2. Fontes e classificação

| Fonte | Situação | O que diz sobre cardio |
|---|---|---|
| Curso EDN (Drive), Instagram | Inacessíveis | — |
| Fonte secundária (`SECUNDARIA-skill-treinador-jayme.md`) | Lida, classe JAYME_INFERRED | **Nada.** Zero menções a cardio, corrida, aeróbio, HIIT, zonas ou interferência. As únicas ocorrências de "corr…" são o verbo "ocorrer". |
| `methodology-registry` / `EDN_SOURCE_REGISTRY` / `EDN_RULE_MAPPING` | Lidos | A categoria `cardio` existe no tipo (types.ts:22), mas não há nenhuma regra registrada. |

**Lacuna metodológica (CA-28):** nenhum parâmetro de cardio do app tem origem rastreável ao Jayme. Isso inclui +10%/sem, distribuição 80/20, "hipertrofia ⇒ ≤3×30 min", deload de 60%, `heavy > 8.000 kg` e `long ≥ 12 km`. Todos são EDN_ENGINEERING, e alguns têm respaldo apenas como SCIENTIFIC_COMPLEMENT.

Ciência complementar citada só quando a referência é certa:

| Referência | Tipo | Uso nesta auditoria |
|---|---|---|
| Wilson JM et al., 2012, J Strength Cond Res | Meta-análise sobre treino concorrente | A interferência sobre hipertrofia e força depende de modalidade (corrida > ciclismo), frequência e duração do aeróbio. Base para CA-05, CA-12 e CA-18 (o motor ignora modalidade, intensidade e frequência). |
| Schumann M et al., 2022, Sports Medicine | Revisão sistemática e meta-análise (atualização) | Sem interferência significativa para hipertrofia e força máxima. Há atenuação da força explosiva, sobretudo quando força e aeróbio são feitos na mesma sessão. Conclusão: não se deve proibir o cardio; o certo é **organizar** ordem e espaçamento (CA-19). |
| Nes BM et al., 2013, Scand J Med Sci Sports | Estudo populacional (HUNT) | FCmáx ≈ 211 − 0,64·idade. A fórmula está no motor "unificado", que não é usado (CA-06). |
| Karvonen, 1957 | Clássico | O método da FC de reserva exige FC de repouso real (CA-14). |
| ACWR / "regra dos 10%" | — | Referência a confirmar. O app trata como regra de segurança; registrar como EDN_ENGINEERING. |

## 3. Mapa de motores: decide, só exibe ou morto

| Motor | Chamado por | Papel real |
|---|---|---|
| `cardio-plan-engine.buildCardioPlan` | `/api/cardio-intelligence` | **Decide** as metas da tela Cardio. Não chega ao calendário. |
| `cardio-autopilot.computeCardioPrescription` | `/api/autopilot` e dentro do plan-engine | **Decide** sessões × min no AutopilotCard, na mesma tela, com número diferente (CA-13). |
| `cardio-progression-engine` | plan-engine, rota | **Decide** km/semana e o bloqueio de progressão. |
| `cardio-safety-planner` | rota | **Só exibido.** Não altera o plano (CA-02). Vocabulário incompatível (CA-01). |
| `physical-condition-engine.evaluateCardioSafety` | nenhum caminho de cardio | Está correto para o vocabulário real, mas **não é usado** no cardio. |
| `concurrent-training-engine` | rota | **Só exibido.** Recebe slots montados de forma errada (CA-05). |
| `athlete-timeline.detectInterference` | `/api/athlete-timeline` → calendário | **Exibido** no banner "Interferência detectada". Só olha o passado (CA-07). |
| `cardio-diagnosis-engine`, `cardio-adherence-engine` | rota | Exibidos. Em paralelo, a IA livre de `analyze-cardio` dá outro diagnóstico (CA-23). |
| `cardio-response-profile` | rota (só grava) | **Escrita sem leitura** (CA-21). |
| `heart-rate-zone-engine`, `hr-outlier-engine`, `sport-intelligence-profiles`, `gps-validation`, `timeInZones` | nenhum | **Código morto.** |
| `/api/generate-cardio-plan` | nenhum | **Rota morta.** Template fixo com pace padrão de 7:00/km. |
| `schedule-workouts` (IA) | calendário | **Decide** o cardio planejado do calendário sem motor (CA-03). |
| `endurance-engine.computeTrainingZones` | rota, ai-coach | **Decide** as zonas exibidas, com FCmáx derivada de forma errada (CA-04). |
| `event-bus` | ninguém faz `.on`/`.emit` | Declarativo, sem efeito (CA-20). |

## 4. Matriz de requisitos (31)

| # | Requisito | Status | Evidência |
|---|---|---|---|
| R01 | Objetivo principal modula a dose | Parcial | autopilot/plan por `main_goal`. Hipertrofia detectada por regex (route:123). |
| R02 | Objetivo secundário | Ausente | Não há campo. CA-16. |
| R03 | Nível do atleta modula a dose | Ausente | `classifyRunner` só é exibido. CA-16. |
| R04 | Histórico real como base de volume | Incorreto | TC-01: 16,3 km reais viram meta de 8 km. CA-08. |
| R05 | FC usada na prescrição | Parcial | Só nas tendências (pace/FC). |
| R06 | Distância × duração × pace coerentes no plano | Incorreto | TC-06 (5:27/km para sedentário), TC-08 (4:21/km com 70% Z2). CA-10. |
| R07 | Modalidade | Parcial | `athlete_sport`, com padrão `running`. Afeta só longão e intervalado. |
| R08 | Intensidade LISS/MISS/HIIT | Parcial | Distribuição em % de zonas; HIIT só no texto livre da IA. |
| R09 | Fadiga/recuperação reduz cardio | **Validado** | TC-29. |
| R10 | Treino de pernas considerado | Incorreto | TC-24, TC-28. CA-05, CA-12. |
| R11 | Restrição de impacto/joelho respeitada | Incorreto | TC-32..TC-37. CA-01, CA-02. |
| R12 | Disponibilidade | Parcial | Usa a frequência de musculação. CA-26. |
| R13 | FCmáx medida × estimada, com rótulo correto | Incorreto | TC-13, TC-14. CA-04. |
| R14 | FC de reserva (Karvonen) | Parcial | Fórmula OK (TC-20), mas a FCrep vem do mínimo durante os treinos (CA-14). |
| R15 | Nenhuma zona sem FC base | Parcial | Motor da tela OK (TC-15). Motor unificado e importação inventam (TC-16, TC-17). |
| R16 | Fonte única de FCmáx/zonas | Incorreto | TC-18: quatro implementações. CA-06. |
| R17 | Filtro de outlier de FC em produção | Ausente | TC-19: o motor existe e não é chamado. |
| R18 | Consistência matemática pace/velocidade | Parcial | TC-41, TC-42, TC-45 OK. TC-43 (":60") e TC-44 (média não ponderada) falham. |
| R19 | Progressão semanal ≤ 10% com deload | **Validado** | TC-38, TC-39. |
| R20 | Pico agudo bloqueia progressão | Incorreto | TC-40. CA-11. |
| R21 | Conflito HIIT/intervalado ↔ pernas detectado | Parcial | Motor OK (TC-21). Rota e calendário falham (TC-24, TC-25). |
| R22 | Aumento simultâneo de força e cardio controlado | Ausente | TC-28. |
| R23 | Cardio incompatível com restrição removido do plano | Ausente | TC-37. |
| R24 | Demanda alta + recuperação baixa | Parcial | Plano OK (TC-29). Interferência ignora a recuperação (TC-30). |
| R25 | Reorganiza sem eliminar o estímulo | Ausente | TC-22. CA-19. |
| R26 | Mudança de treino dispara reavaliação do cardio | Parcial | Só há recálculo passivo ao abrir `/app/cardio`. TC-31. CA-20. |
| R27 | Cardio do calendário vem do motor | Incorreto | Gerado por LLM (CA-03). |
| R28 | FC de repouso de wearable fidedigna | Incorreto | wearable-hub.ts:195-208 (leitura de código, sem teste). |
| R29 | Aprendizado individual de progressão usado | Ausente | CA-21. |
| R30 | Distância GPS ≈ real | **Validado** | TC-45. |
| R31 | Regras de cardio rastreáveis à metodologia Jayme | Não verificável | Fontes inacessíveis; a secundária não fala do tema. CA-28. |

## 5. Cenários sintéticos: resultado real

| Cenário | O que o app faz (saída dos testes) |
|---|---|
| Hipertrofia + corrida 3×/sem (6 sem, 5 km a 6:00) | Plano 3×25 min, meta de **8 km** (real: 16,3). Na mesma tela, o autopilot com 12 semanas indica 3×35 min e 13 km, e o plano indica 3×30 min e 8 km. |
| HIIT na véspera de pernas | Motor puro: conflito detectado. Rota (com o `schedule_config` real "HIIT após treino"): **0 conflitos**. Calendário: **0 avisos** (só conta longão de 12 km ou mais). |
| Joelho com restrição (`knee`/`recovering`) | Corrida = "caution" (o outro motor diz "restricted"). O plano mantém corrida, longão de 3 km e "4–6× 800m". Ombro em reabilitação também põe a corrida em cautela. |
| Sem relógio/FC | Zonas da tela = null (correto). O motor unificado inventa FCmáx 192 (idade 30). A importação inventa FCmáx 190. Não existe âncora de RPE. |
| Só FC média (rodagens leves, 30 anos) | FCmáx "medido" = 145 bpm e Z2 = 87–102 bpm. Por idade seria ~190. |
| Iniciante sedentário sem histórico | Base inventada de 10 km e progressão "validada": 11/12/13 km com longão de corrida de 4 km, em 3×20 min, o que exige pace de 5:27/km. |
| Meio-maratonista (45 km/sem, longão 18 km, prova em 6 sem) | Meta 46 km em 5×40 min, o que exige 4:21/km (o atleta roda a 5:00). Longão prescrito de 16 km (regride). Nível "avançado", porque "competitivo" é inalcançável. |

## 6. Interferência: respostas diretas

| Pergunta | Resposta |
|---|---|
| Corrida intensa perto de pernas pesado: o app detecta no calendário? | **Só parcialmente.** O calendário avisa apenas "perna acima de 8.000 kg + longão de 12 km ou mais" em até 1,5 dia, e só para sessões já realizadas. HIIT/intervalado e semanas futuras não são vistos. O motor certo (`analyzeConcurrent`) roda só na tela Cardio e recebe o calendário montado errado. |
| Aumento simultâneo de volume de cardio e musculação? | **Não detecta.** O plano de cardio não recebe nenhum dado de força. |
| Cardio incompatível com restrição confirmada? | **Não.** O planner não reconhece `knee`/`recovering`, e o resultado não altera o plano. |
| Demanda alta com recuperação baixa? | **Sim no plano de cardio** (−1 sessão, −10 min, 90% Z2, sem intervalado). **Não** no risco de interferência. |
| Reorganiza sem eliminar o estímulo? | **Não.** Só gera texto de recomendação. |
| Mudança de treino dispara reavaliação do cardio? | **Não.** O event-bus não tem assinantes. O recálculo só acontece quando o atleta abre `/app/cardio`, e o sinal de fadiga cardio→treino (`activity_fatigue_signals`) também só é gravado nessa visita. |

## 7. Ordem de correção sugerida

1. **P0 (segurança e consistência):**
   - CA-01 + CA-02: usar `evaluateCardioSafety` com o vocabulário real e aplicar a restrição ao plano.
   - CA-03: gerar o cardio do calendário pelo motor.
   - CA-04: FCmáx a partir de `max_hr` limpo.
2. **P1:**
   - CA-05, CA-07, CA-12, CA-18: interferência com os dados reais, planejados e realizados, considerando a intensidade.
   - CA-08, CA-09, CA-10, CA-11: base de volume, ausência de dados, invariante km × min × pace e bloqueio por pico.
   - CA-06, CA-14: fonte única de FC.
3. **P2/P3:** individualização (nível, RPE, longão), dose única na tela, reorganização assistida, registro metodológico.

## 8. O que não deu para verificar

- Qualquer posição explícita do Jayme sobre cardio, porque as fontes primárias estavam inacessíveis.
- O comportamento real do LLM em `schedule-workouts` e `analyze-cardio`: não chamei a API. A análise se baseia no prompt e no código.
- Os dados reais do banco: a distribuição de `status`/`body_region` foi inferida do código (enum em `condition-mapping.ts`, formulários e API) e não consultada no Supabase.
- O formato real do Health Connect e do HealthKit (`wearable-hub`): avaliado só por leitura de código.
- Calorias de cardio (`cardio-energy-engine`): li o código (prioridade wearable > Keytel > MET > distância, coerente), mas não testei nesta frente.
