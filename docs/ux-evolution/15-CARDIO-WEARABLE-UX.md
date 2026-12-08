# 15 — Cardio, multiesporte e dispositivos

## 1. Resumo

O Cardio tem GPS nativo com auto-pausa, auditoria de trajeto, zonas de frequência cardíaca, importação do Health Connect, Strava e deduplicação em três níveis. Mas a tela foi desenhada para corrida: o tracker grava sempre "Corrida", bike e natação entram na meta de km de corrida e os textos dizem "corrida" para tudo. Três defeitos travam tarefas básicas: a lixeira do Histórico parece não fazer nada, o Strava fica inacessível na web e o registro manual não tem data nem hora. A sincronização com o relógio roda em silêncio e seu estado só aparece numa rota de depuração sem link. A proposta cria a tela "Dispositivos e sincronização", unifica o registro manual com o catálogo de 78 modalidades, corrige a lixeira e traduz toda mensagem técnica. Motores de dedup, ACWR, zonas e GPS não mudam.

## 2. O que existe hoje

| id | Funcionalidade | Evidência | Situação |
|---|---|---|---|
| F10 | KPIs e abas Visão geral / Evolução / Histórico / Projeção | `src/app/app/cardio/page.tsx:577-1249` | Funciona; no celular está em "Mais" |
| F11 | Registro manual (13 tipos livres) | `cardio/page.tsx:1359-1446, 129` | **Sem data/hora**; duração 0 aceita; "Eliptico", "Natacao" sem acento |
| F04 | Registro manual pelo Calendário (78 modalidades) | `calendar/activity-sheets.tsx:78-143` | Segundo formulário, campos diferentes |
| F12 | Corrida com GPS | `components/cardio/running-tracker.tsx` | Sempre `type: 'Corrida'` (`:528, 533`) |
| F13 | Detalhe/replay/story | `run-detail-modal.tsx` | Só itens com `distance_km`; formato de corrida para bike/natação |
| F14 | Importar do relógio (Health Connect) | `cardio/page.tsx:260-399, 1252-1347` | Só Android; na web o modal fecha |
| F15 | Strava conectar/sincronizar | `cardio/page.tsx:1263-1270` | Dentro do modal de importação; **sem desconectar** |
| F16 | "Completar" atividade | `activity-enrich-sheet.tsx` | Funciona |
| F17 | Lixeira | `cardio/page.tsx:995` vs `:557-575` | **Quebrada**: confirmação só renderiza dentro do detalhe |
| F18/F19 | Sync automático | `wearable-auto-sync.tsx` (órfão); `cardio/page.tsx:251-258` | Silencioso, só `console.info` |
| F20 | Diagnóstico | `/app/debug/health` | Sem link, sem trava |
| F21 | Fila offline | `offline-queue-flusher.tsx` | Pílula global; itens não aparecem nas listas |
| F22 | Token Atalhos/Tasker | `/api/wearable-sync` | API sem UI |
| F24 | `auditTrack` | `lib/cardio/gps-track-audit.ts` | Código morto |
| — | Revisão de duplicidade Strava | `strava/sync/route.ts:76` | Toast "N com possível duplicidade" **sem tela** |

## 3. Jornadas: atual × proposta

| Jornada | Hoje | Proposta | Redução |
|---|---|---|---|
| Registrar atividade manual (celular) | Mais → Cardio → Manual → tipo → campos → Salvar = **5**, sem data | "+" → Registrar atividade → modalidade (recentes no topo) → duração → Salvar = **4**, com data/hora | −20 % toques, +campo essencial |
| Excluir uma atividade do histórico | Toque na lixeira **sem efeito visível**; modal aparece depois ao abrir qualquer detalhe | Lixeira → confirmação → toast "Excluída" com Desfazer = **2** | passa a funcionar |
| Conectar Strava na web | **Impossível** (modal fecha ao falhar o Health Connect) | Mais → Dispositivos → Strava → Conectar = **3** | novo |
| Saber se o relógio sincronizou | **Impossível** (só `/app/debug/health` digitando a URL) | Mais → Dispositivos: "Última sincronização há 2 h · 3 atividades" = **2** | novo |
| Reconceder permissão do Health Connect | Só pela página de debug | Dispositivos → "Permissões incompletas" → Abrir Health Connect = **3** | novo |
| Revisar possível duplicidade | **Impossível** | Dispositivos ou Histórico → "2 a revisar" → Juntar / Manter ambas = **2–3** | novo |
| Gravar pedalada com GPS | Grava como "Corrida" | Iniciar atividade → escolher modalidade (Corrida padrão) → Iniciar = **+1 toque opcional** | correto |
| Ir ao Cardio | 2 toques (Mais) | Início → card "Cardio da semana" clicável ou Treinos › aba Cardio = **1** | −50 % |

## 4. Wireframes

### 4.1 Dispositivos e sincronização (mobile; Mais › Dispositivos e também Perfil)

```
┌──────────────────────────────────┐
│ ‹ Dispositivos e sincronização   │
├──────────────────────────────────┤
│ RELÓGIO (Health Connect)   ● ok  │
│ Última sincronização: hoje 07:12 │
│ 3 atividades · 2 novas no Cardio │
│ [Sincronizar agora]              │
│                                  │
│ STRAVA                  ● ligado │
│ Última sincronização: ontem 21:40│
│ 2 atividades parecidas a revisar ▸│
│ [Sincronizar] [Desconectar]      │
│                                  │
│ MI FITNESS / XIAOMI              │
│ Chega pelo Health Connect.       │
│ Como ativar ▸                    │
│                                  │
│ GARMIN · POLAR · COROS           │
│ Ainda não disponível.            │
├──────────────────────────────────┤
│ Registros guardados no aparelho  │
│ 1 pendente · enviando…           │
└──────────────────────────────────┘
```

Estados: **web** mostra o bloco do relógio como "Disponível no app Android" e o Strava normal; **permissão incompleta** mostra "⚠ Falta permitir leitura de treinos e frequência cardíaca" + botão "Abrir Health Connect"; **erro** mostra "Não conseguimos ler o relógio agora. Tentar de novo" (nunca `HEALTH_…`); **offline** mostra "Sem internet: a sincronização continua quando voltar".

### 4.2 Cardio (mobile, carregada)

```
┌──────────────────────────────────┐
│ Cardio e atividades    [Dispositivos]│
├──────────────────────────────────┤
│ ESTA SEMANA                       │
│ 18,2 km corrida · 2 h 10 total    │
│ 3 atividades · carga: estável     │
│ [▶ Iniciar atividade] [＋ Registrar]│
├──────────────────────────────────┤
│ Ter · Corrida · 6,1 km · 32 min  ⋯│
│ Seg · Jiu-jitsu · 60 min · RPE 7 ⋯│  ← ícone e cor da família
│ Dom · Bike · 24 km · 1 h 05      ⋯│
│                        Ver tudo ▸ │
├──────────────────────────────────┤
│ Evolução                        ▸ │
│ Plano de corrida e zonas        ▸ │  ← nível 3 (recolhido)
└──────────────────────────────────┘
```

Menu "⋯" por item: Ver detalhes · Completar · Reclassificar · Excluir. Estados: vazio "Nenhuma atividade ainda. Grave com GPS ou registre uma feita fora do app"; carregando skeleton de 3 linhas; erro ErrorState com repetir; offline mostra itens pendentes com selo "aguardando envio".

### 4.3 Registrar atividade (folha única, usada no Cardio, Calendário e "+")

```
│ ─── Registrar atividade          │
│ Recentes: [Corrida] [Jiu-jitsu] [Bike]│
│ 🔍 Buscar modalidade (78)        │
│ Quando: hoje 19:00        alterar │
│ Duração: [ 60 ] min               │
│ ▸ Mais detalhes (distância, FC,   │
│    esforço, calorias, observações)│
│ [Salvar]                          │
```

Campos obrigatórios: modalidade e duração, marcados com asterisco; validação inline (duração > 0). "Mais detalhes" mostra campos por família (distância só para cardio/aquático; rounds para luta).

### 4.4 Desktop

Cardio em duas colunas (semana + lista à esquerda, evolução à direita). Dispositivos como página em Configurações › Dispositivos. Mesmos estados.

## 5. Propostas

**CW-01 · Tela "Dispositivos e sincronização"**
Problema: estado do relógio invisível; sync silencioso; permissões irrecuperáveis. Evidência: `wearable-auto-sync.tsx:24-32`; `cardio/page.tsx:251-258`; `debug/health/page.tsx:73-80`; `first-launch-permissions.tsx:57-60`. Causa: diagnóstico só em rota interna. Solução: página pública com os blocos do wireframe 4.1, lendo o que `/app/debug/health` já lê; "Sincronizar agora" chama a mesma função do debug. Benefício: usuário sabe se o relógio funciona. Impacto: alto. Esforço: M. Risco: baixo. Preservado: plugin, dedup, tombstones. Mockup: 22-J31. Aprovação: usuário identifica última sincronização em ≤ 2 toques.

**CW-02 · Strava fora do modal do Health Connect, com desconectar**
Problema: Strava inacessível na web; sem desconectar. Evidência: `cardio/page.tsx:271-273, 1263-1270`. Causa: bloco dentro do modal que fecha ao falhar. Solução: bloco próprio na tela Dispositivos; botão Desconectar (apaga `strava_connections` do usuário: **mudança funcional pequena, exige aprovação**). Esforço: P. Aprovação: conectar Strava na web funciona.

**CW-03 · Lixeira do Histórico funcional, com confirmação e Desfazer**
Problema: toque sem efeito. Evidência: `cardio/page.tsx:995` vs `:557-575`. Causa: modal renderizado só em `detailRun`. Solução: ConfirmationDialog do design system fora do ramo; soft delete já existe, toast com Desfazer já existe (`:160`). Esforço: P. **Defeito.** Aprovação: excluir do histórico em 2 toques.

**CW-04 · Registro manual único com data/hora e catálogo de 78 modalidades**
Problema: dois formulários (13 tipos × 78 modalidades); Cardio sem `performed_at`; duração 0 aceita. Evidência: `cardio/page.tsx:129, 414-430`; `activity-sheets.tsx:16, 78-143`. Solução: uma folha (4.3) usada em todos os pontos de entrada, com recentes, data/hora padrão agora, validação. Esforço: M. Preservado: `cardio_sessions`, reconciliação com planejadas. Mockup: 22-J29. Aprovação: registro de atividade de ontem aparece no calendário de ontem.

**CW-05 · Cardio não só corrida**
Problema: tracker grava sempre "Corrida"; ícone único; meta de km soma bike e natação; pace ignora esteira e trilha; textos "corrida" para tudo. Evidência: `running-tracker.tsx:528, 533`; `cardio/page.tsx:463, 467, 518, 690, 160, 563, 332, 1274`. Solução: seletor de modalidade antes de iniciar (Corrida como padrão em 1 toque); ícone e cor por família (já existem em `calendar.ts:224-226`); meta semanal por família; textos neutros ("atividade"). O cálculo de pace por modalidade de corrida (`type in corrida/esteira/trilha`) é **mudança funcional pequena** (exige aprovação). Esforço: M. Mockup: 22-J28. Aprovação: pedalada gravada aparece como "Bike" com km fora da meta de corrida.

**CW-06 · Revisão de duplicidade**
Problema: toast "N com possível duplicidade a revisar" sem tela. Evidência: `strava/sync/route.ts:76`; `cardio/page.tsx:240`. Solução: lista "Atividades parecidas" com par lado a lado e botões "É a mesma (juntar)" / "São diferentes"; usa `provenance.duplicateSuggestion` existente. Esforço: M. Preservado: score L0/L1/L2. Aprovação: usuário resolve duplicidade sem suporte.

**CW-07 · Confirmação ao parar/descartar corrida**
Problema: "Descartar" apaga corrida e pontos sem confirmar; "Parar" idem. Evidência: `running-tracker.tsx:550, 853, 758`. Solução: ConfirmationDialog ("Descartar esta atividade? Os 6,1 km não serão salvos."). Esforço: P. Aprovação: nenhum descarte sem confirmação.

**CW-08 · Itens offline visíveis nas listas**
Problema: pendentes só na pílula; não aparecem no Cardio nem no calendário; reconciliação não roda no flush. Evidência: `offline-queue-flusher.tsx`; relatório §7. Solução: listas mesclam fila local com selo "aguardando envio"; flush chama `POST /api/activities` para reconciliar (**mudança funcional, exige aprovação**). Esforço: M–G. Aprovação: atividade registrada sem rede aparece imediatamente na lista.

**CW-09 · Mensagens traduzidas**
Problema: SQL, códigos e inglês na tela. Evidência: §E do relatório (`strava/sync/route.ts:38`, `planned-activities/route.ts:14`, `import-runs.ts:224-225`, `location/index.ts:130`, `strava/connect/route.ts:11-12`). Solução: mapa de erro → frase; erros de migração viram "Recurso em atualização, tente mais tarde" + log interno; link "Conectar" do Strava vira botão que trata a resposta em vez de abrir a API no navegador. Esforço: P–M. Aprovação: nenhum `.sql`, `HEALTH_`, `{"error"` ou inglês visível.

**CW-10 · Cardio acessível em 1 toque**
Problema: Cardio em "Mais"; card do Início não clicável. Solução: card "Cardio da semana" com link; Treinos ganha aba "Cardio e atividades" (decisão do `09`). Esforço: P. Só interação.

### Defeitos

| # | Defeito | Evidência | Correção |
|---|---|---|---|
| DC-1 | Lixeira sem efeito (CW-03) | `cardio/page.tsx:995, 557-575` | Mover modal para fora do `if (detailRun)` |
| DC-2 | Strava fecha com o modal (CW-02) | `cardio/page.tsx:271-273` | Separar blocos |
| DC-3 | Registro manual sem `performed_at` | `cardio/page.tsx:414-430` | Gravar data/hora |
| DC-4 | Calorias do resumo (`distance*65`) ≠ salvas (`computeCardioEnergy`) | `running-tracker.tsx:620, 784` vs `:528-530` | Usar o mesmo cálculo |
| DC-5 | "Corrida não finalizada encontrada" nunca aparece (`setResumable` sem uso) | `running-tracker.tsx:106, 733-742` | Religar ou remover |
| DC-6 | Slider RPE mostra "—" com barra em 5 | `cardio/page.tsx:1419-1423` | Sincronizar valor |
| DC-7 | `confirm()` nativo na exclusão definitiva | `cardio/page.tsx:1035` | ConfirmationDialog |
| DC-8 | "Importado do Manual via manual" | `activity-fingerprint.ts:60-61` | Rótulo "Registro manual" |
| DC-9 | `auditTrack` morto; `WearableAutoSync` órfão | `gps-track-audit.ts`; `wearable-auto-sync.tsx` | Usar ou remover |
| DC-10 | `/app/debug/health` sem trava | `debug/health/page.tsx:1-14` | Restringir a admin ou remover do build |

## 6. Classificação

- **Só visual:** ícones/cores por família, textos neutros de CW-05, DC-8, acentos ("Elíptico", "Natação").
- **Interação:** CW-01, CW-03, CW-04 (folha), CW-06, CW-07, CW-09, CW-10.
- **Defeitos:** DC-1 a DC-10.
- **Mudança funcional (exige aprovação):** CW-02 (desconectar Strava), CW-05 (meta e pace por modalidade), CW-08 (reconciliação no flush), seletor de modalidade no tracker se alterar `computeCardioEnergy`.

## 7. Glossário de termos trocados

| Hoje | Proposto |
|---|---|
| ACWR / ACWR interno / "au" | carga da semana comparada ao mês (estável · subindo rápido · caindo) |
| Z2 · Limiar · Intervalado | leve · forte · tiros |
| GPS spikes corrigidos | pontos de GPS corrigidos |
| Aguardando sinal de GPS… (nativo) | Procurando sinal de GPS… |
| Marcada como feita (sem dados do relógio: confiança baixa) | Marcada como feita. Sem dados do relógio, a carga foi estimada. |
| relógio: EXERCISE_TYPE_xx / Tipo original | registrado no relógio como "…" |
| Importado do X via Y | veio do X |
| low / medium / high | baixa / média / alta |
| mandatory / flexible | obrigatória / pode mudar |
| Falha no Health Connect: HEALTH_… | Não conseguimos ler o relógio. Tentar de novo |
| aplique PROPOSAL_…sql | Recurso em atualização. Tente mais tarde. |

## 8. O que NÃO muda

Deduplicação (fingerprint, tombstone, score L0/L1/L2), ACWR e carga por família, zonas de FC, `computeCardioEnergy`, GPS nativo (BackgroundGeolocation, auto-pausa, filtro de pontos), plugin CoachEdnHealth, OAuth do Strava, fila offline, RRULE e reconciliação planejado × realizado, tabelas `cardio_sessions`, `planned_activities`, `activity_recurrences`, `strava_connections`.
