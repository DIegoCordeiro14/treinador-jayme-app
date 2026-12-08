# 18 — Plano de rollback do Exercise Motion Engine

> Desenho. Padrão herdado de `src/lib/ux-flags.ts` (ondas UX: `NEXT_PUBLIC_UX_WAVE_n`, `DEFAULT_ON`, leitura literal
> de `process.env` porque o Next só substitui o nome escrito por extenso) e de `docs/ux-evolution/31-ROLLBACK-PLAN.md`.

---

## 1. Três níveis de desligamento

| Nível | Mecanismo | Alcance | Tempo para valer | Quem |
|---|---|---|---|---|
| **Global** | `NEXT_PUBLIC_EXERCISE_MOTION=0` (ou ausente) na Vercel + redeploy | Todo o app, todas as telas voltam ao `ExerciseMediaPlayer` atual | Minutos (um deploy) | Dono do produto / quem opera a Vercel |
| **Por exercício** | `update exercises set motion_disabled = true where id = …` | Só aquele exercício volta ao YouTube/texto, mesmo com mídia aprovada | Até 24 h (staleTime da query) ou imediato após recarregar; pode-se invalidar via `updated_at` | Revisor/admin |
| **Por mídia** | `update exercise_media set technical_review_status = 'rejected'` (ou `is_active = false`) | A mídia sai da view aprovada; se o exercício ficar sem mídia, cai no fallback | Idem | Revisor |

Nenhum nível apaga dado: tabela `exercise_media`, bucket e `exercises.youtube_url` permanecem.

---

## 2. A flag

Arquivo proposto: `src/lib/exercise-motion-flag.ts` (ou acrescentar em `ux-flags.ts`, mantendo o padrão):

```ts
/**
 * Fase 24 — Exercise Motion Engine. `NEXT_PUBLIC_EXERCISE_MOTION=0|1`.
 * Nasce DESLIGADA: variável ausente ou vazia = false (diferente das ondas UX já aprovadas).
 * Desligar = definir `0` (ou remover) na Vercel e redeployar, sem voltar código.
 * O nome é escrito literalmente porque o Next.js só substitui `process.env.X` por extenso.
 */
const RAW = process.env.NEXT_PUBLIC_EXERCISE_MOTION;

export function exerciseMotionEnabled(): boolean {
  if (RAW === undefined || RAW === "") return false;          // padrão desligado
  const s = RAW.trim().toLowerCase();
  return s === "1" || s === "true" || s === "on";
}

export const EXERCISE_MOTION = exerciseMotionEnabled();
```

Diferenças deliberadas em relação a `uxWave()`: padrão **false** (não há `DEFAULT_ON`) e lista branca de valores "ligado" (qualquer outra coisa = desligado), para que um valor digitado errado na Vercel nunca ligue a feature por acidente.

Uso único, no wrapper `ExerciseDemo` (08 §3):

```tsx
export function ExerciseDemo(props: ExerciseDemoProps) {
  const useMotion = EXERCISE_MOTION && !props.exercise.motion_disabled && props.approvedMedia.length > 0;
  if (!useMotion) return <ExerciseMediaPlayer url={props.exercise.youtube_url} name={props.exercise.name} compact={props.compact} />;
  return <ExerciseMotionPlayer …/>;
}
```

Com a flag desligada o `import` do `ExerciseMotionPlayer` é dinâmico (`next/dynamic`, `ssr: false`) e **não entra no bundle**; a query de `exercise_media_approved` também não é disparada (`enabled: EXERCISE_MOTION`). Resultado: flag off = zero custo e zero diferença de rede em relação a hoje.

---

## 3. Ordem de ativação (para o rollback ser pequeno)

1. Deploy do código com a flag **ausente** (off). Confirmar baseline idêntico (E2E-12).
2. Migração `exercise_media` + view + coluna `motion_disabled` (todas aditivas; `youtube_url` intacto).
3. Ingestão e revisão de um primeiro lote (ex.: os 8 exercícios do protótipo + os 10 mais prescritos).
4. Ligar a flag em **preview** (ambiente de staging da Vercel) e rodar a matriz de 15 §4.
5. Ligar em produção. Como o fallback é por exercício, não existe "cobertura mínima" técnica para ligar; a cobertura mínima é decisão de produto (sugestão: ≥ 50 % dos exercícios prescritos em planos ativos, para a experiência não parecer aleatória).
6. Monitorar 7 dias: `motion_failed`, `motion_dropped_pct`, reclamações. Qualquer sinal de regressão em timer/séries → nível Global imediato.

---

## 4. Procedimentos

### 4.1 Rollback global (minutos)

1. Vercel → Project → Settings → Environment Variables → `NEXT_PUBLIC_EXERCISE_MOTION` = `0` (Production).
2. Redeploy do último commit (sem `git revert`).
3. Verificar `/app/exercicios` e uma execução: capa do YouTube/“em produção” como antes.
4. O service worker continua servindo o cache de mídia se alguém pedir, mas ninguém pede: nenhuma limpeza necessária. Opcional: incrementar `MOTION_CACHE` para liberar espaço nos aparelhos no próximo `activate`.

### 4.2 Rollback por exercício (sem deploy)

```sql
-- (proposta; executar só pelo revisor, com nota)
update public.exercises set motion_disabled = true where id = '<uuid>';
```

Registrar o motivo em `exercise_media.technical_notes` da mídia envolvida. Reverter com `false`.

### 4.3 Rollback por mídia (versão nova ruim)

```sql
update public.exercise_media set technical_review_status = 'rejected', technical_notes = 'v2: loop com salto'
 where media_id = '<uuid v2>';
-- reativar a anterior, se ainda aprovada:
update public.exercise_media set is_active = true, superseded_by = null where media_id = '<uuid v1>';
```

### 4.4 Rollback do esquema (último recurso)

Bloco "Rollback" em `PROPOSAL_exercise_media.sql`: `drop view`, `drop table`, `drop type`, `alter table exercises drop column motion_disabled`. Só depois do rollback global, com a flag off há pelo menos um deploy. O bucket pode ficar.

---

## 5. Dados preservados em qualquer cenário

| Dado | Rollback global | Por exercício | Por mídia | Esquema |
|---|---|---|---|---|
| `exercises.youtube_url` / `gif_url` | intacto | intacto | intacto | intacto |
| Séries, treinos, planos, histórico | intactos (o player nunca escreve neles) | idem | idem | idem |
| `exercise_media` e revisões | intactos | intactos | linha marcada, não apagada | perdidos (por isso é último recurso; exportar antes com `copy … to csv`) |
| Objetos no bucket | intactos | intactos | intactos | intactos |
| Cache de mídia no aparelho | fica até LRU/limpeza | fica | fica (URL antiga some do manifesto → limpeza) | fica |
| Preferências do usuário (velocidade, Wi-Fi, teto) | ficam em `localStorage`, ignoradas | ficam | ficam | ficam |

---

## 6. Sinais que disparam rollback

| Sinal | Nível |
|---|---|
| Timer de descanso/sessão com desvio reportado ou medido > 50 ms correlacionado ao player | Global |
| Regressão em registro de séries, fila offline, GPS ou Health Connect após o deploy | Global |
| Bateria/aquecimento acima dos limites de 13 §4.4 em aparelho fraco | Global, ou modo "poster + tocar" por classe de aparelho se já implementado |
| Mídia mostrando exercício/variante errado | Por mídia (imediato) + por exercício enquanto não houver substituta |
| Taxa de `motion_failed` > 5 % em uma mídia por 7 dias | Por mídia |
| Dúvida de licença sobre uma fonte | Por mídia (todas da fonte) + `offline_allowed = false` |
