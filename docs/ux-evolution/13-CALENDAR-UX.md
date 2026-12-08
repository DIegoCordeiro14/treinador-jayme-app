# 13 — Calendário: mês, semana, dia, recorrência e registro

## 1. Resumo

O calendário unificado existe e é sólido por baixo (RRULE, reconciliação planejado × realizado, escopo "só esta / próximas / toda a série", reagendar por arrastar). Por cima, ele está escondido no menu "Mais", não tem visão de dia, pinta toda atividade realizada de laranja "Cardio feito", tem dois formulários de registro manual com catálogos diferentes (13 rótulos × 78 modalidades) e expõe RRULE crua ("FREQ=WEEKLY;BYDAY=TU"). Dois defeitos fazem o usuário achar que "não é dinâmico": "Reagendar → Toda a série" responde "Reagendada." sem mudar nada, e "É a mesma?" em ocorrência de série sempre dá erro. A proposta: Calendário na barra inferior, visão Dia, cores por família em tudo, um formulário só, recorrência em frase, edição de ocorrência e de série na interface. Motores (RRULE, reconciliação, dedup) intactos.

## 2. O que existe hoje

| id | Funcionalidade | Evidência | Estado |
|---|---|---|---|
| F01 | Mês / Semana (planejado × realizado) | `calendario/page.tsx:382, 463-493, 502-539` | Existe; **Dia não existe** (painel lateral só) |
| F02 | Painel do dia | `page.tsx:553-658` | Existe; no celular fica abaixo da grade sem scroll automático |
| F03 | Programar treinos (IA) | `page.tsx:760-811` → `/api/schedule-workouts` | Só com plano ativo |
| F04 | Registrar atividade realizada (calendário) | `activity-sheets.tsx:78-143` | Existe; sem distância/FC/kcal; obrigatórios sem marcação |
| F11 | Registrar atividade (Cardio) | `cardio/page.tsx:1359-1446, 414-430` | Existe; **sem data/hora**; sem validação; 13 rótulos sem acento |
| F05 | Agendar avulsa / recorrente | `activity-sheets.tsx:146-257` | Existe; 11–12 toques; local/objetivo descartados em série (`:193-196`); flexibilidade sobrescrita (`:189`) |
| F06 | Cancelar / Reagendar com escopo | `activity-sheets.tsx:260-306` → PATCH `/api/planned-activities` | Existe; **"Toda a série" não muda nada** (`route.ts:144-156`) |
| F07 | Arrastar para reagendar | `page.tsx:360-370, 522, 534` | Só semana, só mouse (HTML5 drag) |
| F08 | Marcar como feita | `page.tsx:347-358, 583` | Existe; sem duração/RPE reais (API aceita, `route.ts:93`); sem desfazer |
| F09 | "É a mesma?" (reconciliação) | `activity-sheets.tsx:309-339` | **Quebra em ocorrência virtual** (`:315-322`); "São diferentes" não persiste |
| — | Editar campos de uma ocorrência | API aceita `patch`; **sem UI** | Não existe na tela |
| — | Editar / pausar regra da série | `planned-activities/route.ts:153` (pausar) | **Só API** |
| — | Ver/editar atividade realizada a partir do dia | — | Não existe |
| — | Carga da semana | `page.tsx:502-510` | "au", "ACWR interno", ids em inglês (`strength`, `combat`) |

Estados exibidos (`lib/sports/calendar.ts:227-229`): planejada, em andamento (nunca produzido), realizada, realizada em parte, a confirmar, não realizada, cancelada.

## 3. Jornadas: atual × proposta

| Jornada | Hoje | Proposta | Δ |
|---|---|---|---|
| Abrir o calendário (celular) | 2 (Mais → Calendário) | 1 (barra inferior) | −50 % |
| Ver o que tem hoje | 2 + localizar o painel abaixo da grade | 1 (abre em **Dia = hoje**) | −50 % |
| Registrar atividade feita | 6–7 (Mais → Calendário → dia → Registrar → família → modalidade → Registrar) | 3 ("+" global → Registrar atividade → modalidade recente/busca → Salvar; dia/hora = agora, editáveis) | −55 % |
| Agendar "funcional toda terça e quinta às 19h" | 11–12 | 6 ("+" → Agendar → Funcional → "Repetir" → chips Ter Qui + hora → Agendar; prévia em frase) | −45 % |
| Reagendar uma ocorrência | 3 (toque → Reagendar → data/hora → escopo → Confirmar) | 2 (arrastar com toque, ou ⋯ → Reagendar → nova data → escopo) | −33 % |
| Editar duração/nome de uma ocorrência | não existe | 2 (toque → campo inline) | novo |
| Editar regra da série (dias/hora) | não existe | 3 (⋯ → Editar série → ajustar → Salvar) | novo |
| Pausar a série por 2 semanas | não existe | 3 (⋯ → Pausar série → até quando) | novo |
| Cancelar | 3 | 3, com escopo e consequência escrita (mantido) + Desfazer | igual, mais seguro |
| Confirmar "é a mesma" | 2 (quebra em série) | 2 (funciona) | corrigido |

## 4. Wireframes

### 4.1 Visão Dia (mobile) — abre por padrão em hoje

```
┌──────────────────────────────────────────┐
│ Calendário        [ Dia ] Semana  Mês   +│  + = Registrar / Agendar (mesmo "+" global filtrado)
│ ‹  seg  ter  QUA  qui  sex  sáb  dom  › │  faixa de 7 dias; QUA = hoje em Volt
│      ●    ●    ●●   ○         ◌        │  ● feito · ○ planejado · ◌ a confirmar (cor da família)
├──────────────────────────────────────────┤
│ Quarta, 10 de dezembro                   │
│                                          │
│ ┃ 07:00  Corrida leve · 5 km      ✓ feita│  barra lateral azul (cardio); ✓ realizada
│ ┃        32 min · relógio · 142 bpm  ⋯   │  origem legível: "relógio" (não "Importado do X via Y")
│                                          │
│ ┃ 19:00  Funcional ⟳           planejada │  amarelo (funcional); ⟳ série "toda ter e qui"
│ ┃        60 min · academia               │
│ ┃        [Marcar como feita] [Reagendar] ⋯│  ⋯ = Editar · Cancelar · Editar série · Pausar série
│                                          │
│ ┃ Treino B · Pernas            planejado │  verde (força); vem do plano ativo
│ ┃        [▶ Iniciar]                     │
│                                          │
│ ─ Nada mais hoje ─   [+ Registrar] [+ Agendar]
├──────────────────────────────────────────┤
│ ▸ Carga da semana: dentro do esperado    │  Nível 2: barras por família, "ver detalhes" → au/ACWR em Nível 3
└──────────────────────────────────────────┘
```

### 4.2 Visão Semana (mobile e desktop)

```
┌──────────────────────────────────────────────────────────────┐
│  seg 08     ter 09     QUA 10     qui 11     sex 12  sáb  dom │
│ ┌───────┐ ┌───────┐  ┌───────┐  ┌───────┐  ┌───────┐          │
│ │Treino │ │Funcio │  │Corrida│  │Funcio │  │Treino │  Descanso│
│ │A ✓    │ │nal ⟳ ✓│  │5 km ✓ │  │nal ⟳  │  │C      │          │
│ │       │ │       │  │Treino │  │       │  │       │          │
│ │       │ │       │  │B      │  │       │  │       │          │
│ └───────┘ └───────┘  └───────┘  └───────┘  └───────┘          │
│ cores: força verde · cardio azul · funcional amarelo · luta laranja · aquático azul-claro · mobilidade roxo
│ borda sólida = feito · tracejada = planejado · ponto "?" = a confirmar
│ arrastar um cartão (toque longo 300 ms no celular) → solta em outro dia → folha de escopo
└──────────────────────────────────────────────────────────────┘
```

### 4.3 Folha "Registrar atividade" (um formulário só)

```
┌──────────────────────────────────────────┐
│ ━━  Registrar atividade                  │
│ Recentes: [Corrida] [Funcional] [Jiu-Jitsu]│  últimos 5 usados
│ [ 🔍 buscar entre 78 modalidades ...... ]│  catálogo único: lib/sports/catalog.ts
│ Quando   [ hoje ▾ ] [ 19:00 ]            │  padrão agora; permite passado
│ Duração  [ 60 ] min *                    │  * marca obrigatório na tela
│ ▸ Mais detalhes                          │  Nível 2: distância, FC média/máx, kcal, intensidade,
│                                          │  esforço 1–10, local, observações, desconforto
│ ☐ Conta para a agenda de hoje            │  aparece se houver planejada compatível → reconcilia
│ [ Cancelar ]               [ Salvar ]    │
└──────────────────────────────────────────┘
```
Substitui `activity-sheets.tsx:78-143` **e** `cardio/page.tsx:1359-1446`. Mesma folha chamada do Cardio, do Calendário e do "+" global.

### 4.4 Folha "Agendar" com recorrência em frase

```
┌──────────────────────────────────────────┐
│ ━━  Agendar atividade                    │
│ Modalidade  [ Funcional            ▾ ]   │
│ Começa em   [ ter 16/12 ] às [ 19:00 ]   │
│ Duração     [ 60 ] min                   │
│ Repetir     (●) Sim  ( ) Não             │
│   Toda semana ▾   [S][T][Q][Q][S][S][D]  │  T e Q selecionados
│   Termina:  (●) nunca ( ) em [data] ( ) após [12] vezes │
│ ┌──────────────────────────────────────┐ │
│ │ Toda terça e quinta às 19h, 60 min,  │ │  frase gerada da RRULE
│ │ a partir de 16/12. Próximas: 16, 18, │ │
│ │ 23, 25/12…                           │ │
│ └──────────────────────────────────────┘ │
│ ▸ Prioridade e flexibilidade             │  Nível 2 (fixa / pode mudar hora / pode mudar dia)
│ ▸ Local e objetivo                       │  Nível 2 (persistidos também em série)
│ [ Cancelar ]              [ Agendar ]    │
└──────────────────────────────────────────┘
```

### 4.5 Folha de escopo (mantida, texto revisado)

```
Esta atividade faz parte de "Funcional · toda ter e qui".
( ) Só esta (qui 18/12)      → só este dia muda; a série continua igual
( ) Esta e as próximas       → a partir de 18/12 a série passa a ser nova
( ) Toda a série             → todas as ocorrências, inclusive as passadas não realizadas
[ Cancelar ]  [ Confirmar ]
```

### 4.6 Editar série

```
┌──────────────────────────────────────────┐
│ ━━  Editar série "Funcional"             │
│ Dias   [S][T][Q][Q][S][S][D]    Hora [19:00] │
│ Duração [60] min   Termina (●) nunca …   │
│ [ ⏸ Pausar série até [ 05/01 ] ]         │  usa `pause` já existente na API
│ [ Cancelar série ]  (destrutivo, confirma)│
│ Aplicar a partir de: (●) próxima ocorrência ( ) hoje │
│ [ Cancelar ]               [ Salvar ]    │
└──────────────────────────────────────────┘
```

### 4.7 Estados

| Estado | Dia | Semana/Mês | Folhas |
|---|---|---|---|
| Vazio | "Nada hoje. Dia de descanso ou de registrar algo." + [Registrar] [Agendar] | mês sem nada: "Comece agendando sua primeira atividade" | — |
| Sem plano ativo | banner "Sem plano de treino ativo" + [Ir para Treinos] (não bloqueia agendar) | — | — |
| Carregando | skeleton de 3 linhas | grade com células cinza | botões com spinner |
| Erro | ErrorState "Não consegui carregar a agenda" [Tentar de novo] | idem | mensagem traduzida; nunca `error.message` do Postgres |
| Offline | itens pendentes aparecem com chip "pendente" (hoje não aparecem até sincronizar) | idem | "Salvo no aparelho; sobe ao reconectar" |

## 5. Propostas

### C-01 Calendário na barra inferior e abrindo em Dia
- **Problema:** 2 toques para chegar; painel do dia abaixo da grade sem scroll (`nav-config.ts:15`; `bottom-nav.tsx:12-15`; P2-09).
- **Causa:** navegação. **Solução:** item "Calendário" na barra; visão Dia (4.1) como padrão em hoje. **Benefício:** 1 toque para "o que tem hoje". **Impacto:** alto. **Esforço:** P (nav) + M (visão Dia). **Risco:** baixo. **Preservado:** consultas atuais. **Mockup:** 21 J-CA-01, 22 A-CA-01. **Aprovação:** "o que tem hoje" em 1 toque.

### C-02 Cores por família em planejado E realizado
- **Problema:** toda `cardio_sessions` aparece laranja "Cardio feito" (luta, funcional, natação) porque a grade legada não lê a família (`page.tsx:213-219, 465, 474, 488`; P2-01). Cor da família só nas agendadas (`calendar.ts:224-226`).
- **Solução:** usar `v_unified_activities`/família também para realizadas; legenda única; estado nunca só por cor (borda + ícone + texto). **Esforço:** P–M. **Só visual + dados já existentes.** **Aprovação:** jiu-jitsu nunca aparece como "Cardio".

### C-03 Um único formulário de registro manual
- **Problema:** dois formulários, catálogos diferentes (13 × 78), o do Cardio sem data/hora (`cardio/page.tsx:129, 414-430`; `activity-sheets.tsx:16`; P1-05, P2-03).
- **Solução:** folha 4.3 com catálogo único, data/hora (passado permitido), recentes, obrigatórios marcados, detalhes em Nível 2. **Impacto:** alto. **Esforço:** M. **Risco:** baixo. **Preservado:** `cardio_sessions`, `insertOrQueue`, reconciliação via POST `/api/activities`. **Aprovação:** registro em 3 toques; `performed_at` sempre gravado.

### C-04 Recorrência em linguagem natural
- **Problema:** RRULE crua no Coach ("repete (FREQ=WEEKLY;BYDAY=TU)", `coach-action-preview.ts:134`); 11–12 toques para agendar série.
- **Solução:** folha 4.4; função única `rruleToFrase()` usada no calendário, no Coach e nos toasts. **Esforço:** P–M. **Preservado:** RRULE no banco. **Aprovação:** nenhuma string `FREQ=` visível.

### C-05 Editar ocorrência e editar/pausar série na interface
- **Problema:** editar nome/duração/modalidade de ocorrência e editar/pausar regra só na API (`planned-activities/route.ts:153`).
- **Solução:** ⋯ → Editar (campos inline) e folha 4.6. **Mudança funcional**: editar a regra exige atualizar `activity_recurrences` (dtstart/rrule) com estratégia de corte, exige aprovação. **Esforço:** M–G. **Risco:** médio (ocorrências virtuais, overrides). **Aprovação:** mudar dias da série sem cancelar e recriar.

### C-06 Arrastar com toque + escopo
- **Problema:** só HTML5 drag, não funciona no Android (`page.tsx:361-369, 522, 534`; P3).
- **Solução:** pointer events com toque longo 300 ms; ao soltar, folha de escopo. **Esforço:** P–M. **Preservado:** PATCH atual.

### C-07 "Marcar como feita" com dados reais e desfazer
- **Problema:** não permite duração/RPE (API aceita, `route.ts:93`); sem desfazer (`page.tsx:583`; P2-10).
- **Solução:** folha curta "Como foi?" (duração pré-preenchida, esforço opcional) + toast com Desfazer. **Esforço:** P.

### C-08 Painel do dia sem duplicidade e com origem legível
- **Problema:** mesmo cardio aparece duas vezes (`dayActs` e `selectedCardio`, `page.tsx:344, 604-616`; P2-02); "Importado do Manual via manual" (`activity-fingerprint.ts:60-61`).
- **Solução:** uma lista unificada; origem como "relógio", "Strava", "GPS do app", "registro manual". **Esforço:** P. **Defeito + texto.**

### C-09 Itens offline visíveis
- **Problema:** pendentes não aparecem até sincronizar; reconciliação não roda no flush (P2-11).
- **Solução:** mesclar fila local na leitura com chip "pendente"; disparar reconciliação ao esvaziar a fila. **Funcional** (flush chama POST `/api/activities`), exige aprovação. **Esforço:** M.

### C-10 Carga da semana em frase
- **Problema:** "au", "ACWR interno", `strength 230` (`page.tsx:504, 508, 573-574`).
- **Solução:** Nível 1: "Carga da semana dentro do esperado / acima do habitual"; Nível 2: barras por família em PT; Nível 3: au e razão de carga com ⓘ. **Só visual.** **Esforço:** P.

## 6. Classificação

| Categoria | Itens |
|---|---|
| **Só visual / texto** | C-02 (cores/legenda), C-04 (frase), C-08 (origem), C-10 |
| **Interação** | C-01, C-03 (folha única), C-06, C-07 |
| **Defeitos** | §6.1 |
| **Mudança funcional (exige aprovação)** | C-05 (editar regra/pausar), C-09 (reconciliação no flush), `performed_at` obrigatório no registro do Cardio (parte de C-03) |

### 6.1 Defeitos a corrigir independentemente

| # | Defeito | Evidência | Correção |
|---|---|---|---|
| CD-1 | "Reagendar → Toda a série" ignora `newStartAt` e responde ok | `api/planned-activities/route.ts:144-156` | Atualizar `dtstart`/hora da recorrência; ou desabilitar a opção até existir |
| CD-2 | "É a mesma?" em ocorrência virtual: PATCH `edit` cria override, `plannedId` fica null, erro sempre | `activity-sheets.tsx:315-322` | Materializar a ocorrência antes de confirmar |
| CD-3 | "São diferentes" não persiste; sugestão volta | idem | Gravar rejeição |
| CD-4 | "Pode mudar de hora" vira "Fixa" sem avisar | `activity-sheets.tsx:189` | Respeitar a escolha ou avisar |
| CD-5 | Local e objetivo descartados em série | `activity-sheets.tsx:193-196` | Incluir em `common` |
| CD-6 | Registro manual do Cardio sem `performed_at` | `cardio/page.tsx:414-430` | Gravar data/hora |
| CD-7 | Cardio realizado duplicado no painel do dia | `page.tsx:344, 604-616` | Lista única |
| CD-8 | Toda realizada em laranja "Cardio feito" | `page.tsx:213-219, 465, 488` | Ler família |
| CD-9 | Drag só com mouse | `page.tsx:534` | Pointer events |
| CD-10 | Mensagens com nome de migração ("aplique PROPOSAL_multisport_phase3.sql") | `planned-activities/route.ts:14`; `activity-sheets.tsx:278`; `calendario:354, 562` | "Recurso indisponível no momento" + log técnico |
| CD-11 | `error.message` do Postgres e "RRULE inválida: …" na tela | `route.ts:56-62, 161` | Traduzir |
| CD-12 | Lixo do Histórico do Cardio só marca; modal só no detalhe | `cardio/page.tsx:995` vs `:557-575` | Renderizar confirmação fora do ramo `detailRun` (ver `15`) |
| CD-13 | "Eliptico", "Natacao" sem acento | `cardio/page.tsx:129` | Catálogo único resolve |
| CD-14 | Estado "em andamento" rotulado mas nunca produzido | `calendar.ts:228` | Remover ou produzir |

## 7. Glossário de termos trocados

| Hoje | Proposto |
|---|---|
| FREQ=WEEKLY;BYDAY=TU,TH | "toda terça e quinta" |
| au / "230 au" | "carga" (Nível 1 em frase; número só em Nível 3 com ⓘ "unidades de carga") |
| ACWR / ACWR interno | "razão de carga recente × habitual" com ⓘ |
| strength, combat, functional… | Força, Luta, Funcional… |
| mandatory, flexible… | Obrigatória, Flexível… |
| low / medium / high (confiança) | baixa / média / alta |
| "Importado do X via Y" | "relógio", "Strava", "GPS do app", "registro manual" |
| "Marcada como feita (sem dados do relógio: confiança baixa)" | "Marcada como feita. Sem dados do relógio, contei só a duração." |
| "a confirmar" | mantido, com ação visível "É a mesma?" |
| "fixa — o planejador não move" | "horário fixo" |

## 8. O que NÃO muda

- RRULE e `activity_recurrences`, ocorrências virtuais e overrides, `planned_activities`, `v_unified_activities`.
- Reconciliação planejado × realizado (`/api/activities`, limiares de score), dedup (`lib/sports/dedup.ts`, fingerprint/tombstone).
- `/api/schedule-workouts`, `schedule_config`, cálculo de carga (au/ACWR) e prioridades do planejador.
- Fila offline (`insertOrQueue`), RLS, catálogo `lib/sports/catalog.ts` (passa a ser a única fonte do formulário).
- Identidade Volt; barra inferior "Início · Treinos · Calendário · Nutrição · Mais"; "+" global.
