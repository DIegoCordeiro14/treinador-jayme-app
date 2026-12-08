# 15 — Plano de testes (bloco 98)

> Desenho. Infra existente: Jest (`ts-jest`, `npm test`), Playwright (`e2e/multisport.spec.ts`, `playwright.config.ts`),
> scripts de verificação em `scripts/`. Nada abaixo foi criado.

---

## 1. Testes unitários (Jest)

Pasta proposta: `src/lib/exercise-motion/__tests__/` e `scripts/exercise-motion/__tests__/`.

| Arquivo | O que cobre | Casos principais |
|---|---|---|
| `pick-demo.test.ts` | `pickDemo(exercise, approvedMedia, flagOn)` (08 §4.3) | flag off → YouTube; sem mídia → YouTube; `motion_disabled` → YouTube; só `poster` aprovado e YouTube existe → YouTube; só `poster` e sem YouTube → poster com rótulo; mp4 aprovado → player |
| `media-select.test.ts` | Escolha de formato e ângulo | prefere mp4 > webm > webp > poster; `canPlayType` vazio pula mp4; `initialAngle` inexistente cai para o primeiro aprovado; ordem estável dos chips |
| `media-url.test.ts` | Validação de URLs | só aceita host do bucket `exercise-media`; rejeita `http:`; exige padrão `v{n}-{sha8}.{ext}`; extensão coerente com `media_type`/`mime_type` |
| `media-metadata.test.ts` | Linha de `exercise_media` → `ExerciseMotionMedia` | `duration_ms` fora de 500–15000 é inválido; `file_size` acima do teto é inválido; `attribution_required` sem `attribution` é inválido; `alt_text` vazio é inválido |
| `coverage-map.test.ts` | Mapeamento exercício → mídias | 134 exercícios do fixture, nenhum id órfão em `exercise_media`; nenhum `checksum` repetido; no máximo 1 aprovado por (exercício, ângulo, tipo) |
| `list-controller.test.ts` | Regra "um loop por vez" | ao ativar B, A recebe `pause` + `release`; histerese de 300 ms ignora oscilação; toque explícito vence visibilidade |
| `reduced-motion.test.ts` | Estado inicial | `matchMedia('(prefers-reduced-motion: reduce)')` → `reduced`; preferência do app idem; `saveData` → sem autoplay |
| `motion-cache.test.ts` | Gerenciador offline (10) | só baixa `offline_allowed`; respeita teto e LRU por prioridade; pausa durante `flushQueue`; não baixa em `cellular` com preferência `wifi`; "desconhecido" não baixa |
| `sw-motion-route.test.ts` | Trecho novo do SW (10 §1) em ambiente simulado | rota do bucket → cache-first; `/api/*` segue network-only; `Range` → `206` fatiado |
| `motion-flag.test.ts` | `exerciseMotionEnabled()` (18) | ausente → false; `"1"`/`"true"`/`"on"` → true; `"0"`/`"false"`/`"off"` → false; espaço/maiúsculas tolerados |

Fixtures: `__fixtures__/exercises.sample.json` (subconjunto real anonimizado de nomes/ids) e `__fixtures__/exercise_media.sample.json`.

---

## 2. Testes de ponta a ponta (Playwright)

Arquivo proposto: `e2e/exercise-motion.spec.ts`. Roda com `NEXT_PUBLIC_EXERCISE_MOTION=1` contra um ambiente com fixtures no banco de testes (ou interceptação de rede via `page.route` para a view `exercise_media_approved` e para o bucket, servindo um mp4 de 2 s do próprio repositório de testes).

| ID | Cenário | Passos | Asserções |
|---|---|---|---|
| E2E-01 | Player toca em loop nos detalhes | abrir detalhes de exercício com mídia | `video` visível, `muted`, `loop`, `paused === false` em ≤ 3 s; `currentTime` volta a < 0,3 s depois de `duration` |
| E2E-02 | Pausa e retoma | toque no vídeo; toque de novo | `paused` alterna; botão com `aria-label` correto; sem rede extra na retomada |
| E2E-03 | Velocidade 0,5× | clicar `[0,5×]` | `playbackRate === 0.5`; persiste após recarregar; some em fallback WebP |
| E2E-04 | Troca de ângulo | clicar `Lado` | `src` muda para URL do ângulo; estado (tocando) mantido; chip `aria-pressed` |
| E2E-05 | Independência do timer | iniciar execução, concluir série (descanso 60 s), player em `full` tocando; forçar `error` no vídeo via `page.route` abortando a mídia; abrir e fechar tela cheia | timer continua; desvio ≤ 50 ms após 30 s (comparar `Date.now()` com valor exibido); "Concluir série" responde ≤ 100 ms |
| E2E-06 | Reduced motion | `page.emulateMedia({ reducedMotion: 'reduce' })` | nenhum `video` com `autoplay`; poster + botão "Tocar animação"; após toque, toca |
| E2E-07 | Um loop por vez na biblioteca | rolar o grid | `document.querySelectorAll('video[src]').length ≤ 1` em todos os passos de rolagem |
| E2E-08 | Fallback sem mídia aprovada | exercício do fixture sem `exercise_media` | renderiza `ExerciseMediaPlayer` atual (capa do YouTube ou texto "em produção"); nenhum elemento do novo player |
| E2E-09 | Falha de rede → estado visual | `page.route` da mídia responde 500 | poster + "Animação indisponível agora" + "Tentar de novo"; sem erro no console não tratado; séries continuam clicáveis |
| E2E-10 | Offline sem cache | `context.setOffline(true)` antes de abrir | "Não disponível offline"; instruções em texto visíveis; registrar série enfileira (fila offline) normalmente |
| E2E-11 | Offline com cache | baixar "treino de hoje" online; `setOffline(true)`; abrir execução | vídeo toca a partir do Cache Storage (sem requisição de rede) |
| E2E-12 | Flag desligada | `NEXT_PUBLIC_EXERCISE_MOTION=0` | nenhuma referência ao novo player em nenhuma das 12 telas; snapshot igual ao baseline atual |
| E2E-13 | Acessibilidade | `axe` na tela de detalhes e execução | 0 violações sérias; foco por teclado percorre tocar → velocidade → ângulos → tela cheia; `Esc` fecha |
| E2E-14 | Técnica avançada | exercício com drop set | mesma `src` de vídeo; faixa `contextNote` presente com ícone |
| E2E-15 | Timer de descanso + próximo | concluir série | thumb do próximo visível; nenhum `video` tocando; "Ver demonstração" abre sheet e o timer segue |

Desktop e mobile (`devices['Pixel 7']`) para E2E-01, 03, 05, 07, 13.

---

## 3. Script de verificação de cobertura

Proposta: `scripts/exercise-motion/check-coverage.ts` (TypeScript, executado com `tsx`/`ts-node`; usa `SUPABASE_URL` + chave de leitura do ambiente de CI). **Falha (exit 1)** quando a flag estiver ligada no ambiente avaliado e existir exercício ativo sem mídia validada **nas condições em que o produto exigir cobertura total**. Enquanto a estratégia for "fallback por exercício" (08 §4.3), o script roda em modo `--report` (exit 0) e só bloqueia em `--strict`.

```ts
// scripts/exercise-motion/check-coverage.ts — ESBOÇO
import { createClient } from '@supabase/supabase-js';

type Mode = 'report' | 'strict';

interface Args { mode: Mode; minCoverage: number; requireAngles: string[]; }

function parseArgs(argv: string[]): Args {
  const strict = argv.includes('--strict');
  const min = Number((argv.find((a) => a.startsWith('--min=')) ?? '--min=0').slice(6));
  const angles = (argv.find((a) => a.startsWith('--angles=')) ?? '--angles=front').slice(9).split(',');
  return { mode: strict ? 'strict' : 'report', minCoverage: min, requireAngles: angles };
}

async function main() {
  const { mode, minCoverage, requireAngles } = parseArgs(process.argv.slice(2));
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY!);

  // 1. exercícios ativos (públicos + personalizados usados em plano ativo)
  const { data: exercises, error: e1 } = await sb.from('exercises').select('id,name,youtube_url,motion_disabled');
  if (e1) throw e1;

  // 2. mídias válidas (view já filtra approved+approved+is_active)
  const { data: media, error: e2 } = await sb
    .from('exercise_media_approved')
    .select('exercise_id,media_type,camera_angle,media_url,checksum,file_size,alt_text,offline_allowed');
  if (e2) throw e2;

  // 3. integridade de cada mídia válida (URL versionada, checksum, alt_text)
  const badMedia = media.filter((m) =>
    !/\/v\d+-[0-9a-f]{8}\.(mp4|webm|webp)$/.test(m.media_url) || !/^[0-9a-f]{64}$/.test(m.checksum) || !m.alt_text?.trim());

  // 4. cobertura: exercício tem pelo menos 1 video_mp4 por ângulo exigido + poster + thumb
  const byEx = new Map<string, typeof media>();
  for (const m of media) byEx.set(m.exercise_id, [...(byEx.get(m.exercise_id) ?? []), m]);
  const covered = exercises.filter((ex) => {
    const ms = byEx.get(ex.id) ?? [];
    const hasPoster = ms.some((m) => m.media_type === 'poster') && ms.some((m) => m.media_type === 'thumbnail');
    return hasPoster && requireAngles.every((a) => ms.some((m) => m.media_type === 'video_mp4' && m.camera_angle === a));
  });
  const uncovered = exercises.filter((ex) => !covered.includes(ex));
  const uncoveredWithoutFallback = uncovered.filter((ex) => !ex.youtube_url); // nem YouTube: só texto

  const pct = (covered.length / exercises.length) * 100;
  const report = {
    total: exercises.length, covered: covered.length, coverage_pct: Number(pct.toFixed(1)),
    uncovered: uncovered.map((e) => ({ id: e.id, name: e.name, fallback: e.youtube_url ? 'youtube' : 'texto' })),
    bad_media: badMedia, orphan_media: media.filter((m) => !exercises.some((e) => e.id === m.exercise_id)),
    disabled: exercises.filter((e) => e.motion_disabled).map((e) => e.name),
  };
  console.log(JSON.stringify(report, null, 2));

  // 5. regras de falha
  const failures: string[] = [];
  if (badMedia.length) failures.push(`${badMedia.length} mídia(s) aprovada(s) com URL/checksum/alt_text inválidos`);
  if (report.orphan_media.length) failures.push(`${report.orphan_media.length} mídia(s) sem exercício`);
  if (mode === 'strict') {
    if (uncovered.length) failures.push(`${uncovered.length} exercício(s) ativo(s) sem mídia validada`);
  } else if (pct < minCoverage) {
    failures.push(`cobertura ${pct.toFixed(1)} % abaixo do mínimo ${minCoverage} %`);
  }
  if (failures.length) { console.error('check-coverage FALHOU:\n- ' + failures.join('\n- ')); process.exit(1); }
}

main().catch((err) => { console.error(err); process.exit(1); });
```

Uso previsto no CI:
- Sempre: `check-coverage.ts --min=0` (integridade de mídia aprovada; nunca deixa URL inválida chegar ao app).
- Quando o produto decidir cobertura mínima para ligar a flag em produção: `--min=80 --angles=front,side`.
- `--strict` fica reservado para um futuro em que o fallback YouTube seja desligado.

Também proposto: `scripts/exercise-motion/check-no-youtube-regression.ts` — confirma que nenhuma migração alterou `exercises.youtube_url`/`gif_url` em relação ao snapshot (`docs/apex-v14/06-EXERCISE-MEDIA-COVERAGE.csv` + limpeza M-08).

---

## 4. Matriz de regressão (manual + automatizada)

| Área | Caso | Flag off | Flag on, exercício sem mídia | Flag on, com mídia | Automatizado |
|---|---|---|---|---|---|
| Biblioteca | Abrir, filtrar, favoritar | igual ao baseline | igual ao baseline no card | mini ativo único | E2E-07, E2E-12 |
| Detalhes | Dialog/rota, instruções | baseline | baseline | player F | E2E-01..04 |
| Execução | Registrar 3 séries, descanso, próximo | baseline | baseline | compacto + séries | E2E-05, E2E-15 |
| Execução | Teclado numérico abre/fecha (Android) | — | — | player recolhe e volta | manual (aparelho) |
| Substituição | Trocar exercício e voltar | baseline | baseline | mini único na sheet | manual + unit list-controller |
| Timer de descanso | Precisão, +15/-15, pular | baseline | baseline | inalterado | E2E-05 |
| Técnica avançada | Drop set, rest-pause | baseline | baseline | contextNote | E2E-14 |
| Tela cheia | Entrar/sair, botão voltar Android | — | — | sem sair da execução | manual (aparelho) |
| Offline | Registrar série offline, flush ao voltar | baseline | baseline | estado explícito + flush normal | E2E-10, E2E-11 |
| Gerenciamento offline | Baixar, pausar, remover, limpar | — | — | contadores batem com Cache Storage | unit motion-cache + manual |
| Multisport/GPS | Sessão com GPS 10 min | baseline | baseline | sem download/pré-carga | manual (aparelho) |
| Health Connect | Sync após treino | baseline | baseline | inalterado | manual |
| Acessibilidade | TalkBack, teclado, reduced motion | baseline | baseline | rótulos PT-BR; sem autoplay em reduced | E2E-06, E2E-13 |
| Performance | Orçamentos de 13 | baseline | baseline | dentro dos tetos | protocolo 13 §4 |
| Rollback | Desligar flag e redeploy | — | volta ao baseline em todas as telas | idem | E2E-12 |

Critério de saída da fase de implementação: todos os E2E verdes em desktop e Pixel 7 emulado; matriz manual executada nos três aparelhos de 13 §4.1; `check-coverage.ts --min=0` verde.

---

## 5. Resultados da etapa 2 (2026-12-08)

Implementado e executado neste repositório (flag `NEXT_PUBLIC_EXERCISE_MOTION` desligada em produção):

| Suíte | Arquivo | Casos | Resultado |
|---|---|---|---|
| Flag | `src/lib/exercise-motion/__tests__/motion-flag.test.ts` | ausente/vazia → off; lista branca; valores errados → off | verde |
| URL de mídia | `media-url.test.ts` | https, host, bucket, padrão `v{n}-{sha8}`, extensão × tipo, checksum, rota do SW | verde |
| Metadados | `media-metadata.test.ts` | duração, tamanho, atribuição, alt_text, poster/thumb obrigatórios, agrupamento descarta inválidas | verde |
| Seleção | `media-select.test.ts` | mp4 > webm > webp > poster; `canPlayType`; cadeia após falha; ângulo inicial; thumb | verde |
| Fallback | `pick-demo.test.ts` | flag off; sem mídia; `motion_disabled`; só poster com/sem YouTube; mp4 | verde |
| Reduced motion | `reduced-motion.test.ts` | media query, preferência do app, `saveData`, `autoplay={false}` | verde |
| Um loop por vez | `list-controller.test.ts` | ativar B pausa A; histerese 300 ms; toque vence visibilidade; remoção | verde |
| Cache offline | `motion-cache.test.ts` | só `offline_allowed`; teto + LRU por prioridade; pausa em flush/GPS; Wi-Fi/celular/desconhecido; quota | verde |
| Rota do SW | `sw-motion-route.test.ts` | `Range` → 206/416; texto do `sw.js` contém cache, prefixo e regras `/api`, `/app` | verde |
| Contrato do wrapper | `exercise-demo-contract.test.ts` | import dinâmico; `pickDemo`; thumb sem mídia = nada; query só com flag | verde |
| Scripts | `scripts/exercise-motion/__tests__/lib.test.ts` | cobertura, falhas, sidecar, fila de revisão, SQL de aprovação | verde |

`npm test`: 12 suítes, 95 testes, 0 falhas (inclui a suíte pré-existente de progressão).

**Playwright** (`e2e/exercise-motion.spec.ts`, `npm run e2e:motion`): E2E-01, 02, 03, 04, 05 (parcial: exige treino na conta de teste), 06, 07, 08, 09, 10, 12 e 13 escritos com interceptação da view `exercise_media_approved` e do bucket (fixtures sintéticas em `e2e/fixtures/exercise-motion/`, mp4 de 2 s gerado com ffmpeg, 3,5 KB). **Não executados**: exigem `E2E_EMAIL`/`E2E_PASSWORD` e um ambiente com `NEXT_PUBLIC_EXERCISE_MOTION=1`. E2E-11 (offline com cache), E2E-14 (técnica avançada) e E2E-15 (descanso + próximo) ficam para a próxima rodada, quando houver mídia aprovada real.

**Não medido** (depende de aparelho e de mídia real): protocolo de performance do doc 13, matriz manual §4, TalkBack.
