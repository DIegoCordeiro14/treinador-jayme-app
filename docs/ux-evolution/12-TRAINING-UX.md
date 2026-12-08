# 12 — Centro de treinos: criar, editar, excluir, executar

## 1. Resumo

A reclamação "difícil editar e excluir" tem causa direta no código: em `/app/treinos/[id]` **não existe edição de nenhum campo de um exercício salvo** (séries, reps, descanso, ordem, notas, nome do plano, nome do dia). Só dá para adicionar ou remover. O caminho real para mudar reps hoje tem 9 etapas e perde a ordem e o vínculo com o histórico. Trocar exercício só pelo chat do Coach; excluir sessão realizada não existe; o "Aplicar" da progressão automática não grava nada. A proposta: edição inline na tela do treino (≤ 2 interações para chegar ao campo), ações destrutivas com rótulo explícito, confirmação curta e desfazer, tela de execução com uma hierarquia só, e vocabulário em português do atleta. Nenhum motor (prescrição de carga, descanso adaptativo, versões de plano) muda; muda a superfície.

## 2. O que existe hoje

| id | Funcionalidade | Rota | Evidência | Estado |
|---|---|---|---|---|
| T01 | Criar plano (vazio) | /app/treinos | `treinos/page.tsx:195, 289-292` | Existe; nasce vazio, 2º plano nasce inativo (`:216`) |
| T02 | Gerar exercícios por IA | /app/treinos/[id] | `[id]/page.tsx:225, 354, 445-447` | Existe; prévia não editável (`:716-757`); "Substituir" marcado por padrão (`:106, 707-714`) |
| T03 | Adicionar exercício manual | /app/treinos/[id] | `[id]/page.tsx:199, 536-538` | Existe; sem validar reps mín ≤ máx (`:199-209`) |
| T04 | Importar ficha (foto/PDF/texto) | /app/treinos/importar | `importar/page.tsx:33, 62, 124-173` | Existe; objetivo e descanso fixos (`:68, 73`) |
| T05 | Editar séries, reps, descanso, notas | — | sem `update` em `workout_exercises` na tela | **Não existe** |
| T06 | Renomear plano ou dia | — | só no import (`importar:126, 169`) | **Não existe** |
| T07 | Reordenar exercícios | — | índice só exibido (`[id]:491`) | **Não existe** |
| T08 | Substituir exercício | /app/ia | `lib/edn/workout-actions.ts:129-157`; `action-proposals.tsx:57-61` | Só por linguagem natural |
| T09 | Mudar nº/tipo de séries na execução e salvar no plano | /executar | `executar/page.tsx:164-186, 1381-1390` | Existe; grava RIR relatado como alvo e não grava técnica (`:171, 622`) |
| T10 | Remover exercício do plano | /app/treinos/[id] | `[id]/page.tsx:211-214, 509-511` | Ícone 3,5 sem rótulo, sem confirmação, sem desfazer, erro não checado |
| T11 | Excluir plano | /app/treinos/[id] | `[id]/page.tsx:216-222, 448-450, 606-621` | Ícone sem texto/aria-label; diálogo com texto impreciso (`:611`) |
| T12 | Ativar plano | /app/treinos | `treinos/page.tsx:245-265, 406` | Existe; não há desativar/arquivar |
| T13 | Excluir sessão realizada | — | nenhum `.delete()` em `workout_sessions` | **Não existe** |
| T14 | Programar/reagendar/cancelar | /app/calendario | `calendario:274`; `activity-sheets.tsx:260` | Existe (ver `13`) |
| T15 | Executar treino | /app/treinos/[id]/executar | página toda | Existe; 1 toque desde o Início |
| T16 | Biblioteca de exercícios | /app/exercicios | `exercicios/page.tsx` | Existe; 0/134 animações aprovadas |
| T17 | Histórico | /app/historico | `historico/page.tsx` | Só expandir; sem filtro, editar, excluir, repetir |
| T18 | Progressão e evolução | /app/evolucao, [id] | `[id]:143`; `evolucao:973-1000` | Existe; status cru `{v.status}` (`evolucao:889-903`) |
| T19 | Banner de progressão automática | /app/treinos/[id] | `auto-progression-banner.tsx:102-114` | **"Aplicar" é falso** (só toast) |

## 3. Jornadas: atual × proposta

Contagem de etapas a partir do Início (celular). Meta global: −40 % de etapas; edição a ≤ 2 interações.

| Jornada | Hoje | Proposta | Δ |
|---|---|---|---|
| Criar plano com exercícios (IA) | 7–8 (Novo Plano → nome → Criar → lista → Editar plano → Montar com Coach → prévia → Confirmar; +1 Ativar se 2º plano) | 4 (Treinos → "+ Novo treino" → escolher "Montar com o Coach" / "Importar ficha" / "Do zero" → prévia **editável** → Salvar e ativar) | −50 % |
| Mudar reps de um exercício | 9 (Treinos → Editar plano → aba dia → lixeira → Adicionar → buscar → selecionar → digitar → Adicionar); perde ordem e vínculo | 2 (Treinos → tocar no exercício abre linha editável; ajustar; salva ao sair) | −78 % |
| Trocar exercício | 3 + digitar pedido + esperar IA + Aplicar (só pelo chat) | 3 (Treinos → ⋯ no exercício → "Trocar exercício" → escolher na folha) | caminho direto |
| Reordenar | não existe | 2 (Treinos → arrastar pela alça, ou ⋯ → Mover para cima/baixo) | novo |
| Excluir plano | 3–4 (ícone sem rótulo → diálogo) | 3 (Treinos → ⋯ do plano → "Excluir plano" → confirmar) com texto correto e Desfazer 8 s | igual, mais seguro |
| Remover exercício | 3, sem confirmação, sem desfazer | 3 (⋯ → "Remover exercício" → toast com Desfazer) | igual, mais seguro |
| Excluir sessão realizada | não existe | 3 (Histórico → ⋯ da sessão → "Excluir sessão" → confirmar) | novo |
| Registrar uma série na execução | 3 toques (Usar sugestão → RIR → Registrar) ou 2 campos + 2 toques | 2 toques (Carga/reps pré-preenchidos com sugestão ou última vez → "Ainda conseguiria" → Concluir) | −33 % |
| Ver o que fiz da última vez | não aparece na tela ativa (`executar:375-391`) | 0 (linha "Última vez: 40 kg × 10 · 10 · 9" sob o card da série) | novo |

## 4. Wireframes

### 4.1 Tela do treino (mobile) — Nível 1: essencial

```
┌──────────────────────────────────────────┐
│ ‹ Treinos      Hipertrofia A/B/C     ⋯   │  ⋯ = Renomear · Duplicar · Arquivar · Excluir plano
│ ● Ativo · 3×/sem · última: ter 05/12     │
├──────────────────────────────────────────┤
│ [ Treino A ] [ Treino B ] [ Treino C ] + │  abas roláveis; "+" = Adicionar dia; toque longo NÃO é usado
├──────────────────────────────────────────┤
│ ▶ Iniciar Treino A                       │  CTA único, 52 px
├──────────────────────────────────────────┤
│ ≡ 1  Supino reto com barra          ⋯    │  ≡ alça de arrastar · ⋯ = Trocar · Duplicar · Mover · Remover
│      4 séries · 8–12 reps · 90 s         │  toque na linha → expande edição inline (4.2)
│ ≡ 2  Crucifixo inclinado             ⋯   │
│      3 séries · 10–15 reps · 60 s        │
│ ≡ 3  Tríceps corda                   ⋯   │
│      3 séries · 12–15 reps · 60 s        │
│                                          │
│ + Adicionar exercício                    │
├──────────────────────────────────────────┤
│ ▸ Progressão sugerida (1)                │  Nível 2 recolhido
│ ▸ Evolução deste treino                  │  Nível 2 recolhido
└──────────────────────────────────────────┘
```

### 4.2 Edição inline (linha expandida)

```
│ ≡ 1  Supino reto com barra          ⋯    │
│ ┌──────────────────────────────────────┐ │
│ │ Séries   [−]  4  [+]                 │ │  passo 1
│ │ Reps     [ 8 ] a [ 12 ]              │ │  valida mín ≤ máx na hora
│ │ Descanso [−] 90 s [+]                │ │  passo 15 s
│ │ Quantas ainda conseguiria  [ 2 ]  ⓘ │ │  = RIR alvo; ⓘ abre glossário
│ │ Observação  [ pegada média ........ ]│ │
│ │ Séries especiais ▸                   │ │  Nível 3: tipos de série, técnicas
│ │                        [ Pronto ]    │ │  salva ao tocar Pronto ou ao recolher
│ └──────────────────────────────────────┘ │
│   ✓ Salvo · nova versão do plano criada  │  feedback 2 s, usa workout_plan_versions
```

### 4.3 Folha "Trocar exercício" (bottom sheet)

```
┌──────────────────────────────────────────┐
│ ━━                                       │
│ Trocar "Supino reto com barra"           │
│ [ 🔍 buscar na biblioteca ............ ] │
│ Sugestões para o mesmo músculo           │
│ ○ Supino com halteres        peito       │
│ ○ Supino na máquina          peito       │
│ ○ Crucifixo na máquina       peito       │
│ ─ Ver todos os 134 ─                     │
│ ☑ Manter séries, reps e descanso         │
│ [ Cancelar ]            [ Trocar ]       │
└──────────────────────────────────────────┘
```
Mesmo componente que o Coach usa quando propõe `substitute_exercise`: a ação cai no mesmo endpoint `/api/coach-actions/apply` ou no update direto já existente, sem lógica nova de prescrição.

### 4.4 Confirmações destrutivas (padrão único)

```
Remover exercício        → sem diálogo; toast "Supino removido · [Desfazer]" (8 s)
Excluir Treino B (dia)   → diálogo: "Excluir o dia 'Treino B'? Os 5 exercícios saem do plano.
                            Seu histórico de sessões continua." [Cancelar] [Excluir dia]
Excluir plano            → diálogo: "Excluir 'Hipertrofia A/B/C'? O plano e seus dias somem.
                            As sessões já feitas ficam no Histórico." [Cancelar] [Excluir plano]
Arquivar plano           → sem diálogo; toast "Plano arquivado · [Desfazer]"; aparece em "Arquivados"
Excluir sessão realizada → diálogo: "Excluir a sessão de ter 05/12 (45 min, 12 séries)?
                            Isso muda seu volume semanal e sua sequência." [Cancelar] [Excluir sessão]
Cancelar recorrência     → ver 13 (escopo só esta / próximas / toda a série)
```
Nunca `window.confirm`. Botão destrutivo em `edn-danger`, nunca em Volt.

### 4.5 Tela de execução (mobile) — uma série por vez

```
┌──────────────────────────────────────────┐
│ ⏸  28:14   ♥ 132   ████████░░ 7/12   ✕  │  cabeçalho fixo; ✕ = Encerrar (com resumo)
├──────────────────────────────────────────┤
│ Supino reto com barra            2 / 4   │  exercício · série atual / total
│ ▸ Ver demonstração                       │  recolhido; se não houver mídia: "Sem demonstração ainda"
├──────────────────────────────────────────┤
│ Sugestão: 62,5 kg × 10   (série principal)│  linguagem natural; "por quê?" abre o motivo
│ Última vez: 60 kg × 10 · 10 · 9          │  prevLoads, hoje oculto
├──────────────────────────────────────────┤
│   Carga            Reps                  │
│  [−] 62,5 [+]     [−] 10 [+]             │  campos grandes, 56 px, teclado numérico ao tocar
│                                          │
│ Quantas repetições ainda conseguiria?    │  = RIR; respostas em chips
│ [ 0 ] [ 1 ] [ 2 ] [ 3 ] [ 4+ ] [não sei] │
│                                          │
│ ┌──────────────────────────────────────┐ │
│ │        ✓ Concluir série              │ │  52 px, Volt
│ └──────────────────────────────────────┘ │
├──────────────────────────────────────────┤
│ Séries de hoje                           │
│ ✓ 1  60 kg × 10 · sobraram 2    [desfazer]│
│ ● 2  em andamento                        │
│ ○ 3  —            ○ 4  —      + série    │
├──────────────────────────────────────────┤
│ Tipo de série ▸  Técnica ▸  Trocar exercício ▸ │  Nível 2, botões visíveis (não toque longo)
├──────────────────────────────────────────┤
│ ‹ Anterior              Próximo exercício ›│
└──────────────────────────────────────────┘
```

### 4.6 Descanso adaptativo (overlay)

```
┌──────────────────────────────────────────┐
│           Descanso                       │
│          ◯ 1:12  de 1:30                 │  anel, cor por urgência (mantido)
│   Por quê 1:30? Série levada ao limite   │  1 motivo em linguagem simples; "ver todos" → Nível 2
│   [ −15 s ]  [ ⏸ Pausar ]  [ +30 s ]     │  Pausar é novo
│   A seguir: Crucifixo inclinado · série 1│
│   [ Pular descanso ]                     │
└──────────────────────────────────────────┘
```

### 4.7 Desktop (≥ lg): lista + painel

```
┌────────────┬─────────────────────────────────────┬──────────────────────────┐
│ Sidebar    │ Hipertrofia A/B/C          ⋯        │ Progressão sugerida      │
│            │ [A] [B] [C] +     ▶ Iniciar Treino A│ Supino: 60 → 62,5 kg     │
│            │ ≡ 1 Supino reto … 4×8–12 · 90 s  ⋯  │ [Aplicar ao plano]       │
│            │   ┌ edição inline (mesmo bloco) ┐   │                          │
│            │ ≡ 2 Crucifixo …  3×10–15 · 60 s  ⋯  │ Evolução deste treino    │
│            │ ≡ 3 Tríceps …    3×12–15 · 60 s  ⋯  │ (gráfico série principal)│
│            │ + Adicionar exercício               │                          │
└────────────┴─────────────────────────────────────┴──────────────────────────┘
```

### 4.8 Estados

| Estado | Tela do treino | Execução | Histórico |
|---|---|---|---|
| Vazio | "Este dia ainda não tem exercícios." + [Montar com o Coach] [Adicionar exercício] [Importar ficha] | — | "Nenhum treino registrado. Seu primeiro treino aparece aqui." + [Ir para Treinos] |
| Carregando | skeleton de 3 linhas (componente único do `19`) | skeleton do card da série | skeleton de 3 cards |
| Erro | "Não consegui carregar o plano." [Tentar de novo] (ErrorState do `19`) | mantém dados locais; banner "Sem conexão: suas séries ficam salvas no aparelho" | ErrorState |
| Offline | edições ficam na fila; chip "pendente" na linha | já suportado (`executar:852-853`); tornar o chip visível por série | leitura do cache local, selo "pode estar desatualizado" |

## 5. Propostas

### T-01 Edição inline de exercício no plano
- **Problema:** não dá para editar séries, reps, descanso, notas ou ordem de um exercício salvo. O único caminho é excluir e recriar (9 etapas), perdendo a ordem e o vínculo `workout_exercise_id` do histórico (`schema.sql:167 on delete set null`).
- **Evidência:** `[id]/page.tsx:486-533`; ausência de `update` em `workout_exercises`.
- **Causa:** inexistente.
- **Solução:** linha expandível (4.2) com `update` em `workout_exercises`/`workout_exercise_sets`, gravando uma versão em `workout_plan_versions` (mesmo mecanismo de `executar:180`). Validação de mín ≤ máx e faixas já usadas no import (`importar:59-60`).
- **Benefício:** resolve a frase "difícil de mexer"; edição a 2 interações.
- **Impacto:** alto. **Esforço:** M. **Risco:** médio (versionamento e cache do plano).
- **Preservado:** validações do motor, `workout_plan_versions`, geração por IA, import.
- **Mockup:** 21 J-TR-02, 22 A-TR-02, protótipo tela "Treino › editar".
- **Critério de aprovação:** mudar reps de um exercício em ≤ 2 interações; histórico anterior continua vinculado; nova versão registrada.

### T-02 Trocar exercício pela interface (folha)
- **Problema:** trocar exercício só pelo chat, em linguagem natural, esperando a IA.
- **Evidência:** `workout-actions.ts:129-157`; `action-proposals.tsx`.
- **Causa:** difícil de achar / excesso de etapas.
- **Solução:** ⋯ → "Trocar exercício" → folha 4.3 com sugestões do mesmo músculo (dados já existentes em `exercises.muscle_group`). Reaproveita a mesma ação `substitute_exercise` do Coach.
- **Benefício:** 3 toques determinísticos. **Impacto:** alto. **Esforço:** M. **Risco:** baixo.
- **Preservado:** a ação continua passando pela lógica de `workout-actions.ts`; o Coach continua podendo propor.
- **Mockup:** 21 J-TR-03, 22 A-TR-03. **Aprovação:** troca em ≤ 3 toques; mesma gravação que a via Coach.

### T-03 Reordenar e duplicar
- **Problema:** não existe reordenar nem duplicar plano/dia/exercício.
- **Evidência:** `[id]:491` (índice só exibido).
- **Causa:** inexistente.
- **Solução:** alça ≡ com arrastar (pointer events, não HTML5 drag) + fallback ⋯ → "Mover para cima/baixo". ⋯ do plano → "Duplicar plano"; ⋯ do dia → "Duplicar dia"; ⋯ do exercício → "Duplicar". Atualiza `order_index`.
- **Benefício:** reorganização sem recriar. **Impacto:** médio. **Esforço:** M. **Risco:** baixo.
- **Preservado:** estrutura `workout_days`/`workout_exercises`. **Mockup:** 22 A-TR-04. **Aprovação:** reordenar com toque no Android; ordem persistida.

### T-04 Família de ações destrutivas com rótulo, confirmação e desfazer
- **Problema:** ícones sem rótulo (`[id]:448-450, 509-511`), remoção sem confirmação, `window.confirm` nativo em 11 lugares, texto do diálogo de plano incorreto ("todos os seus treinos serão removidos" quando as sessões ficam, `:611` vs `schema.sql:150-151`), nenhum desfazer em treinos (o cardio tem, `cardio/page.tsx:160`).
- **Causa:** sem padrão.
- **Solução:** padrão 4.4: remover exercício e arquivar = toast com Desfazer; excluir dia/plano/sessão = diálogo com consequência escrita; botão destrutivo em `edn-danger`.
- **Benefício:** zero exclusão acidental; vocabulário único. **Impacto:** alto. **Esforço:** P–M. **Risco:** baixo.
- **Preservado:** cascatas do banco. **Mockup:** 21 J-TR-05. **Aprovação:** nenhum `window.confirm` restante em treino; texto de cada diálogo diz exatamente o que some e o que fica.

### T-05 Excluir sessão realizada
- **Problema:** não existe (`historico:229-300`; nenhum `.delete()` em `workout_sessions`).
- **Causa:** inexistente.
- **Solução:** Histórico › ⋯ → "Excluir sessão" com diálogo que avisa o efeito em volume/sequência. **Mudança funcional**: afeta `workout_sessions`, `session_sets`, agregados (streak, volume, ranking). Exige aprovação.
- **Impacto:** alto para quem registra errado. **Esforço:** M. **Risco:** médio (recalcular agregados, XP, leaderboard).
- **Preservado:** RLS; soft delete recomendado (coluna `deleted_at`) para permitir restaurar, como já faz o cardio (lixeira).
- **Aprovação:** sessão somem do Histórico, do calendário e dos totais; restaurável em 30 dias.

### T-06 Arquivar/desativar plano e renomear plano/dia
- **Problema:** só existe "Ativar"; sem renomear (`treinos:43-67, 207-237`; `[id]:461-466`).
- **Solução:** ⋯ do plano → Renomear / Arquivar; aba do dia → toque longo NÃO; usar ⋯ da aba → Renomear dia / Excluir dia / Adicionar dia. Arquivado = `is_active=false` + `archived_at`.
- **Esforço:** P–M. **Risco:** baixo. **Funcional** se criar `archived_at` (exige aprovação); sem a coluna, "Arquivar" vira só "Desativar".

### T-07 Criar treino em um fluxo só, com prévia editável
- **Problema:** criar plano gera plano vazio; geração fica em outra tela; 2º plano nasce inativo; prévia da IA é tudo ou nada (`[id]:716-764`).
- **Solução:** "+ Novo treino" → escolher origem (Coach / Importar / Do zero) → prévia com as mesmas linhas inline de 4.2 (remover, trocar, ajustar) → "Salvar e ativar" (ou "Salvar sem ativar").
- **Esforço:** M. **Risco:** baixo. **Preservado:** `/api/generate-workout`, `/api/extract-workout`, gate de 80 % do perfil (mostrar **o que falta**, ver `18`).
- **Aprovação:** plano com exercícios em ≤ 4 etapas.

### T-08 Tela de execução com hierarquia única e vocabulário natural
- **Problema:** até 6 blocos concorrentes no aquecimento ("Prontidão N/100", "Working −X%", "RIR ≥ N", "Carga −X%"), RIR definido errado como "Repetições em Recâmara" (`executar:945`), "RIR 2" fixo no subtítulo (`:1188`), técnicas por toque longo (`:1338-1340`), `prevLoads` carregado e não exibido (`:375-391`).
- **Solução:** layout 4.5. Chips do aquecimento viram uma frase: "Hoje: carga 5 % menor e parar com 2 repetições sobrando, porque seu sono foi curto" + "Aplicar" (mesma ação de `:881-934`). Tipos de série e técnicas em botões. Linha "Última vez".
- **Esforço:** M–G. **Risco:** médio (tela grande). **Preservado:** `/api/prescribe-loads`, `prescribeSessionRest`, `/api/pre-workout-check`, gravação de `session_sets`.
- **Mockup:** 21 J-EX-01..04, 22 A-EX-01..04. **Aprovação:** registrar série em ≤ 2 toques com sugestão; sem jargão sem ⓘ.

### T-09 Descanso adaptativo com pausa e motivo legível
- **Problema:** sem pausar; motivos limitados a 3 (`rest-timer.tsx:160-183`).
- **Solução:** 4.6; motivo principal em frase; "ver todos" para o detalhe. **Esforço:** P. **Preservado:** `adaptive-rest-engine.ts` intacto.

### T-10 Substituir exercício durante a execução
- **Problema:** máquina ocupada não tem saída (ausente em `executar`).
- **Solução:** botão "Trocar exercício" (folha 4.3) com opção "só hoje" / "também no plano". **Funcional**: gravar substituição na sessão. **Esforço:** M. Exige aprovação se alterar `session_sets.workout_exercise_id`.

### T-11 Histórico com filtros e ações
- **Problema:** só expandir; músculo em inglês (`historico:269`).
- **Solução:** filtros (período, dia do plano, exercício), ações ⋯ → Repetir treino / Ver detalhes / Excluir sessão (T-05); rótulos PT. **Esforço:** P–M.

### T-12 Biblioteca com estado honesto de mídia
- **Problema:** 0/134 animações aprovadas; 35 apontam para busca do YouTube; favoritos em `localStorage` separados do 👍/👎 (`exercicios:44-55`).
- **Solução:** "Sem demonstração ainda; siga as instruções em texto" (já existe em `exercise-media-player.tsx:22-28`), nunca abrir YouTube fora do app no treino; unificar favorito com `exercise_preferences`. **Esforço:** P (UI) · G (mídia, depende de licença, fora do escopo).

### T-13 Progressão em linguagem natural
- **Problema:** "Top Set", "Dupla progressão (carga)", "Deload estratégico", status cru em minúsculas (`evolucao:889-903`).
- **Solução:** tabela do glossário (§7) aplicada a `load-intelligence.ts:105-139` (só os rótulos) e aos cards. **Esforço:** P. **Só visual/texto.**

## 6. Classificação

| Categoria | Itens |
|---|---|
| **Só visual / texto** | T-13; rótulos PT no histórico; definição correta de RIR; glossário ⓘ |
| **Interação (sem mudar dados)** | T-02 (reusa ação existente), T-04 (toast/diálogo), T-07 (fluxo), T-08 (layout), T-09, T-11 (filtros), T-12 (UI) |
| **Defeitos (corrigir independentemente)** | ver §6.1 |
| **Mudança funcional (exige aprovação)** | T-01 (update em `workout_exercises` + versão), T-03 (`order_index`, duplicar), T-05 (excluir sessão), T-06 (`archived_at`, renomear), T-10 (substituição na sessão) |

### 6.1 Defeitos a corrigir independentemente da reformulação

| # | Defeito | Evidência | Correção |
|---|---|---|---|
| TD-1 | "Aplicar" do banner de progressão só mostra toast, não persiste | `auto-progression-banner.tsx:102-114` | Gravar a meta no plano ou remover o botão |
| TD-2 | "Substituir exercícios existentes" marcado por padrão; "Confirmar e adicionar" apaga tudo sem aviso | `[id]:106, 359-361, 707-714` | Padrão desmarcado; se marcado, diálogo destrutivo |
| TD-3 | "Salvar no plano" grava `target_rir` do RIR **relatado**, não do planejado; não grava técnica | `executar:171, 622` | Usar o planejado; persistir técnica |
| TD-4 | Subtítulo "RIR 2" fixo | `executar:1188` | Usar o RIR planejado da série |
| TD-5 | "RIR = Repetições em Recâmara" | `executar:945` | "repetições em reserva: quantas você ainda conseguiria" |
| TD-6 | Músculo em inglês no histórico; `MUSCLE_PT` sem acentos | `historico:269`; `executar:108-111` | Mapa PT com acentos |
| TD-7 | Remover exercício não checa erro | `[id]:211-214` | Tratar erro + toast |
| TD-8 | Import fixa `goal: 'hypertrophy'` e `rest_seconds: 90` | `importar:68, 73` | Herdar do perfil / permitir ajustar na revisão |
| TD-9 | `addExercise` não valida mín ≤ máx | `[id]:199-209` | Validar |
| TD-10 | Card "V3" (`builderResult`) nunca aparece | `[id]:326, 636-671`; `generate-workout/route.ts:829` | Remover código morto |
| TD-11 | "Editar plano" leva a tela sem edição | `treinos:373` | Renomear para "Abrir plano" até T-01 existir |
| TD-12 | Diálogo de excluir plano diz que remove treinos; sessões ficam | `[id]:611` | Texto correto (4.4) |
| TD-13 | Arrastar no calendário só HTML5 drag, sem toque | `calendario:361-369, 534` | ver `13` |
| TD-14 | Doc `ADAPTIVE_REST_ENGINE.md:26` diz que timer V2 não foi religado; o código já usa | doc | Atualizar doc |

## 7. Glossário de termos trocados

| Hoje na tela | Proposto | Onde |
|---|---|---|
| RIR / "Repetições em Recâmara" | "Quantas repetições ainda conseguiria" (repetições em reserva) | execução, edição inline |
| Top Set | Série principal | execução, progressão, evolução |
| Working / Working Set | Série de trabalho | execução |
| Back-off / Back-off Set | Série de redução | execução |
| Feeder | Série de aproximação | execução |
| Aquecimento / Corretiva | mantidos | — |
| Rest-pause / Drop set | mantidos, com ⓘ ("pausa curta e continua" / "reduz a carga e continua") | técnicas |
| Deload / Deload estratégico | Semana de recuperação | progressão, Coach |
| Dupla progressão (carga) | Aumentar a carga | sugestão |
| Progressão por repetições | Aumentar as repetições | sugestão |
| Consolidação | Manter e firmar | sugestão |
| Redução de carga | Reduzir a carga | sugestão |
| PR / "Pode tentar PR" | Recorde pessoal / "Dia bom para tentar um recorde" | aquecimento |
| Prontidão N/100 | "Você está pronto para treinar forte" / "Hoje vale pegar mais leve" + número em Nível 2 | aquecimento |
| Working −N% / Carga N% | "Carga N % menor hoje" | aquecimento |
| Volume / Séries efetivas | "Total levantado" / "Séries que contam" | resumo |
| MRV | "limite de volume que você recupera" | mensagens de volume |
| Split | Divisão | explicação da geração |
| chest, back… | Peito, Costas… | histórico |

## 8. O que NÃO muda

- `/api/prescribe-loads`, `load-intelligence.ts` (só rótulos), `adaptive-rest-engine.ts`, `prescribeSessionRest`.
- `/api/pre-workout-check`, portão de confirmação do Coach, `workout-actions.ts`.
- `/api/generate-workout`, `/api/extract-workout`, gate de 80 % do perfil (muda só a mensagem).
- `workout_plan_versions` (passa a ser alimentado também pela edição inline), `session_sets`, `rest_prescription_history`.
- RLS, tabelas, cascatas; a identidade Volt; a barra inferior "Início · Treinos · Calendário · Nutrição · Mais" e o "+" global.
