# 24 — Antes × depois por jornada

Cada bloco: o que o usuário vê hoje (descrito a partir do código, sem captura do app em produção nesta sessão), o que passa a ver (protótipo `23`, mockups `21`/`22`), o número de interações e o que é preservado. A coluna "Risco" aponta onde a mudança toca algo além da interface.

## J01 — Início

| | Antes | Depois |
|---|---|---|
| Primeira dobra | "Hoje: Treino B" + Iniciar + Ver plano; chips; 4 cards estáticos | "Hoje: Treino B · 6 exercícios" + **um** Iniciar; **uma** "Sua próxima ação"; 4 cards clicáveis |
| Próximas ações | até 6 (NBA, limitador, AOS, Seu momento, briefing, prescrições) | 1, com "por quê" |
| Pontuações | 5 (EDN 360, liga, prontidão, qualidade, confiança) | 0 no nível 1; todas em "Ver análise completa" |
| Peso | card "Peso" (3 fontes) e "Composição corporal" (bio, sem data) | card único com valor, data e origem; bio rotulada como bio |
| Carregando | tela anterior congelada; cards somem em erro | skeleton por bloco; erro por bloco com "tentar de novo" |
| Interações para a tarefa mais comum (iniciar treino) | 1 | 1 |
| Preservado | todos os motores, dados, links | idem |
| Risco | — | nenhum em motor; só apresentação |

## J02 — Atualizar peso

| | Antes | Depois |
|---|---|---|
| Caminho | Mais → Perfil → "Atualizar peso" → Evolução (aba Bio) → Registrar → formulário de 11 campos → Salvar | Início › card Peso (ou "+") → digitar → Salvar |
| Interações | 5 + digitação | **3** |
| Feedback | toast; Evolução continua mostrando a bio | toast com Desfazer; card e Evolução atualizados; aviso de diferença grande com Confirmar; "Recalcular metas?" |
| Recalcula nutrição? | só se for bioimpedância | pergunta e passa pelo portão de confirmação |
| Preservado | bioimpedância (importar, revisar), Medidas, histórico | idem; a bio deixa de ser a porta do peso |
| Risco | — | precedência e validade da bio exigem decisão (11 §6.3) |

## J03 — Registrar refeição

| | Antes | Depois |
|---|---|---|
| Caminho | Mais → Nutrição → Registrar → digitar → "Texto" (acima do campo) → Confirmar; padrão "Almoço" | Nutrição (barra) ou "+" → refeição do horário já marcada; recentes/favoritos no topo → digitar + Enter (ou tocar recente) → Confirmar |
| Interações | 5 + digitação | **3** + digitação (2 com recente) |
| Revisão | faixa, fonte, perguntas (bom) | igual + fração consumida para foto/texto + total sempre visível |
| 2ª abertura | tela anterior presa (defeito) | limpa |
| Preservado | foto, voz, código, busca (não reconstruída), receitas, rascunhos, NV3 | idem |
| Risco | — | recentes/favoritos: dado novo (lista local ou tabela), exige aprovação |

## J04 — Criar plano

| | Antes | Depois |
|---|---|---|
| Caminho | Treinos → Novo → nome → Criar (vazio) → Editar plano → Montar com Coach → Confirmar (+ Ativar) | Treinos → Novo → nome/dias/objetivo → Montar com Coach → prévia editável → Confirmar (ativo) |
| Interações | 7–8 | **4** |
| Prévia | aceitar tudo ou cancelar; "Substituir" marcado | editar/remover itens; substituição só com confirmação explícita |
| Preservado | gerador, gate de 80 %, fallback sem IA, importar ficha | idem |

## J05 — Editar exercício

| | Antes | Depois |
|---|---|---|
| Caminho | excluir → adicionar → buscar → selecionar → digitar → adicionar (9); perde ordem e vínculo | tocar no valor → ajustar (2); ⋯ para trocar/remover/duplicar/mover |
| Interações | 9 | **2** |
| Feedback | toast "Exercício removido" sem desfazer | salvamento inline com Desfazer; versão do plano registrada |
| Preservado | validações do motor, `workout_plan_versions`, trocar pelo Coach | idem |
| Risco | — | nova escrita em `workout_exercises` fora da execução: exige aprovação |

## J06 — Executar treino

| | Antes | Depois |
|---|---|---|
| Série | "Usar sugestão" → RIR → Registrar (3); "RIR = Repetições em Recâmara"; "RIR 2" fixo | sugestão preenchida → Concluir (2); "quantas repetições ainda conseguiria?" com 3 respostas + "não sei" |
| Contexto | sem "última vez"; técnica por toque longo | "última vez: 40 kg × 10"; técnica por botão; substituir exercício no ⋯ |
| Descanso | anel, ±, motivos, pular | igual + pausar; motivo em frase |
| Termos | Top Set, Working, Back-off, Feeder, Deload | série principal, de trabalho, de redução, de aproximação, semana de recuperação |
| Preservado | prescrição de carga, descanso adaptativo, check-in, FC, offline | idem |

## J07 — Excluir

| | Antes | Depois |
|---|---|---|
| Sessão realizada | não existe | Histórico › ⋯ › Excluir sessão › confirmar (consequência escrita) + Desfazer |
| Exercício | ícone sem rótulo, sem confirmação | ⋯ › Remover exercício › Desfazer |
| Plano | ícone sem rótulo; diálogo diz que remove treinos (falso) | "Excluir plano" com texto correto ("as sessões realizadas ficam no histórico") |
| Corrida | lixeira que não responde no Histórico | lixeira funcional; confirmação padrão; restaurar mantido |
| Preservado | lixeira do cardio com restaurar; cascade do plano | idem |
| Risco | — | excluir sessão: nova operação, exige aprovação |

## J08 — Agendar recorrência

| | Antes | Depois |
|---|---|---|
| Caminho | 11–12 toques; "FREQ=WEEKLY;BYDAY=TU" no Coach | "+" → Agendar → modalidade → dias → hora → Agendar (6); frase "toda terça e quinta às 19h" |
| Defeitos | flexibilidade sobrescrita; local/objetivo perdidos; "toda a série" não reagenda | corrigidos |
| Escopo de edição | bom (consequência escrita) | mantido; + editar/pausar série (hoje só API) |
| Preservado | RRULE, prévia das datas, "nada é criado em massa" | idem |

## J09 — Registrar atividade

| | Antes | Depois |
|---|---|---|
| Formulários | 2 (Calendário: 78 modalidades, sem distância/FC; Cardio: 13 rótulos, com métricas, sem data) | 1 (78 modalidades, data/hora, campos por família) |
| Interações | 6–7 / 4–5 | **4** |
| Preservado | catálogo, famílias, reconciliação, dedup | idem |

## J10 — Nova meta nutricional

| | Antes | Depois |
|---|---|---|
| Visível | texto "aguarda sua confirmação" sem botão | banner "Nova meta: 2.350 → 2.180 kcal · Aplicar / Manter" |
| Editar / pausar meta | impossível; Coach não muda ("ele não muda") | Ajustar (com faixa segura) · Usar calculada · Pausar; Coach com ação pelo portão |
| Decisão com dados insuficientes | "Déficit forte" com 0 kcal | "Registre 3 dias para o diagnóstico" |
| Preservado | autopilot, estabilidade de alvo, Theil–Sen | idem |
| Risco | — | editar meta: escrita em `profiles`, exige aprovação |

## J11 — Corrigir refeição salva

| | Antes | Depois |
|---|---|---|
| Edição | só quantidade, só hoje | qualquer campo, com data/hora; histórico de 7 dias editável |
| Desfazer | não | sim (8 s) |
| Risco | — | edição no histórico: exige aprovação |

## J12 — Relógio e sincronização

| | Antes | Depois |
|---|---|---|
| Onde | /app/debug/health (URL digitada, sem guarda) | Mais › Dispositivos e sincronização |
| Mostra | strings internas ("estado=…") | Health Connect: conectado · última sync · permissões → Conceder; Strava: conectado · sincronizar · desconectar; pendentes e falhas em frases |
| Strava na web | inacessível | acessível |
| Preservado | plugin, import, dedup, fila | idem |
| Risco | — | nova tela (superfície), exige aprovação; desconectar Strava: nova rota |

## J13 — Evolução

| | Antes | Depois |
|---|---|---|
| Topo | 4 cards + 4 motores de projeção + Twin + 8 abas | 4 respostas (evoluindo? quanto? atenção? dados atualizados?) + 1 projeção |
| Peso | bio sempre; sem data | mais recente com data e origem |
| Recuperação | espalhada (EDN 360, Sono, Central) | seção própria |
| Termos | Lean Bulk, BF, Matriz, Digital Twin, Score EDN | linguagem natural; termos no nível 3 |
| Preservado | todos os motores, abas, Twin, comparação de bios | idem |

## J14 — Coach

| | Antes | Depois |
|---|---|---|
| Entrada | aba da barra; sem contexto em Treino/Cardio/Evolução | ícone no cabeçalho + "Perguntar ao Coach sobre…" em cada tela |
| Resposta | markdown livre | resumo → recomendação → ação (botão) |
| Cartões | somem ao reabrir | persistidos |
| Roteador | anulado pelo `agentHint` | religado |
| Honestidade | prompt diz "✅ Aplicado no app" | nunca afirma ter feito o que não fez; aponta onde fazer |
| Preservado | portão de confirmação, dupla confirmação destrutiva, memória | idem |

## J15 — Onboarding

| | Antes | Depois |
|---|---|---|
| Caminho | cadastro → Início → Mais → Perfil → 5 abas → Salvar → Treinos → … (≈ 18) | cadastro → 4 passos obrigatórios → "Gerar meu primeiro plano" (≈ 9) |
| Gate | 80 % sem lista; peso trava em 75 %; texto contradiz | lista do que falta; peso editável no passo 1; texto coerente |
| Permissões Android | tudo de uma vez; "Agora não" permanente | em contexto; recuperáveis em Dispositivos |
| Preservado | todos os campos da anamnese (nenhum removido), avaliação `evaluate_athlete`, gate | idem |

## Resumo numérico

| Jornada | Antes | Depois | Δ |
|---|---|---|---|
| J02 Peso | 5 | 3 | −40 % |
| J03 Refeição | 5 | 3 | −40 % |
| J04 Criar plano | 7–8 | 4 | −45 % |
| J05 Editar exercício | 9 | 2 | −78 % |
| J06 Série | 3 | 2 | −33 % |
| J08 Recorrência | 11–12 | 6 | −48 % |
| J09 Atividade | 6–7 | 4 | −40 % |
| J15 Onboarding | ≈ 18 | ≈ 9 | −50 % |
| J07, J10, J11, J12 | inexistente / oculto | 2–3 | novo |

Média nas jornadas com contagem: **−47 %** (meta: −40 %). Tempo (−30 %) e conclusão (> 90 %) só se medem no teste `25`.
