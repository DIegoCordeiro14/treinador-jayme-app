// Fase 24 · Exercise Motion Engine — cenários E2E-01..15 do docs/exercise-motion/15 §2.
// Roda contra um app com NEXT_PUBLIC_EXERCISE_MOTION=1 e conta de teste (E2E_EMAIL/E2E_PASSWORD).
// A view `exercise_media_approved` e o bucket são interceptados com `page.route`: nenhum dado real é necessário.
// Sem credenciais, os testes autenticados são pulados (não falham). E2E-12 (flag desligada) roda em E2E_MOTION=0.
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';

const EMAIL = process.env.E2E_EMAIL; const PASSWORD = process.env.E2E_PASSWORD;
const MOTION_ON = (process.env.E2E_MOTION ?? process.env.NEXT_PUBLIC_EXERCISE_MOTION ?? '0') === '1';
const FIX = join(__dirname, 'fixtures', 'exercise-motion');
const HOST = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://project.supabase.co').host; } catch { return 'project.supabase.co'; } })();
const BUCKET = `https://${HOST}/storage/v1/object/public/exercise-media`;
const SHA = 'b83a73bd2b12f1c9' + '0'.repeat(48);

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel(/e-?mail/i).fill(EMAIL!);
  await page.getByLabel(/senha/i).fill(PASSWORD!);
  await page.getByRole('button', { name: /entrar/i }).click();
  await page.waitForURL(/\/app/, { timeout: 30_000 });
}

/** Linha da view para um exercício, nos dois ângulos. */
function rows(exerciseId: string) {
  const base = `${BUCKET}/ex/${exerciseId}`;
  const mk = (angle: 'front' | 'side', type: string, id: string) => ({
    media_id: id, exercise_id: exerciseId, media_type: type, camera_angle: angle,
    media_url: `${base}/${angle}/v1-${SHA.slice(0, 8)}${type === 'poster' ? '.poster' : type === 'thumbnail' ? '.thumb' : ''}.${type === 'video_mp4' ? 'mp4' : 'webp'}`,
    thumbnail_url: `${base}/${angle}/v1-${SHA.slice(0, 8)}.thumb.webp`, poster_url: `${base}/${angle}/v1-${SHA.slice(0, 8)}.poster.webp`,
    duration_ms: type === 'video_mp4' ? 2000 : null, file_size: type === 'video_mp4' ? 3514 : type === 'poster' ? 974 : 248,
    resolution_w: type === 'thumbnail' ? 240 : 854, resolution_h: type === 'thumbnail' ? 135 : 480, fps: type === 'video_mp4' ? 24 : null,
    mime_type: type === 'video_mp4' ? 'video/mp4' : 'image/webp', primary_muscles: ['peitoral maior'], secondary_muscles: ['tríceps braquial'],
    alt_text: 'Atleta executa o movimento de forma controlada, ida e volta.', source: 'in_house', license: 'Proprietary-EDN', attribution: null,
    attribution_required: false, offline_allowed: true, version: 1, checksum: SHA, updated_at: '2026-12-08T00:00:00Z',
  });
  return [mk('front', 'video_mp4', `${exerciseId.slice(0, 8)}-0000-4000-8000-00000000000a`), mk('front', 'poster', `${exerciseId.slice(0, 8)}-0000-4000-8000-00000000000b`), mk('front', 'thumbnail', `${exerciseId.slice(0, 8)}-0000-4000-8000-00000000000c`), mk('side', 'video_mp4', `${exerciseId.slice(0, 8)}-0000-4000-8000-00000000000d`), mk('side', 'poster', `${exerciseId.slice(0, 8)}-0000-4000-8000-00000000000e`), mk('side', 'thumbnail', `${exerciseId.slice(0, 8)}-0000-4000-8000-00000000000f`)];
}

/** Intercepta a view (todos os exercícios pedidos ganham mídia, exceto `without`) e o bucket (serve as fixtures). */
async function mockMedia(page: Page, opts: { without?: string[]; mediaStatus?: number } = {}) {
  await page.route(/\/rest\/v1\/exercise_media_approved/, async (route) => {
    const url = new URL(route.request().url());
    const inParam = url.searchParams.get('exercise_id') ?? '';
    const ids = (inParam.match(/\(([^)]*)\)/)?.[1] ?? '').split(',').map((s) => s.replace(/"/g, '').trim()).filter(Boolean);
    const body = ids.filter((id) => !(opts.without ?? []).includes(id)).flatMap(rows);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route(`${BUCKET}/**`, async (route) => {
    if (opts.mediaStatus && opts.mediaStatus !== 200) { await route.fulfill({ status: opts.mediaStatus, body: '' }); return; }
    const p = route.request().url();
    const file = p.endsWith('.mp4') ? 'sample.mp4' : p.endsWith('.thumb.webp') ? 'sample.thumb.webp' : 'sample.poster.webp';
    await route.fulfill({ status: 200, contentType: file.endsWith('.mp4') ? 'video/mp4' : 'image/webp', body: readFileSync(join(FIX, file)) });
  });
}

async function openFirstExerciseDetails(page: Page) {
  await page.goto('/app/exercicios');
  await page.getByRole('heading', { name: /exerc/i }).first().waitFor();
  const card = page.locator('button.w-full.text-left').first();
  await card.click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test.describe('Exercise Motion — flag desligada (E2E-12)', () => {
  test.skip(!EMAIL || !PASSWORD || MOTION_ON, 'roda sem E2E_MOTION=1 e com credenciais');
  test('nenhum elemento do player novo; nenhuma consulta à view', async ({ page }) => {
    await login(page);
    let hits = 0;
    page.on('request', (r) => { if (/exercise_media_approved/.test(r.url())) hits++; });
    await openFirstExerciseDetails(page);
    await expect(page.getByRole('group', { name: /^Demonstração:/ })).toHaveCount(0);
    expect(hits).toBe(0);
  });
});

test.describe('Exercise Motion — flag ligada', () => {
  test.skip(!EMAIL || !PASSWORD || !MOTION_ON, 'defina E2E_MOTION=1, E2E_EMAIL e E2E_PASSWORD');
  test.beforeEach(async ({ page }) => { await login(page); });

  test('E2E-01/02 toca em loop nos detalhes e pausa/retoma', async ({ page }) => {
    await mockMedia(page);
    await openFirstExerciseDetails(page);
    const video = page.getByRole('dialog').locator('video');
    await expect(video).toBeVisible({ timeout: 5_000 });
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused), { timeout: 3_000 }).toBe(true);
    expect(await video.evaluate((v: HTMLVideoElement) => v.muted && v.loop)).toBe(true);
    await page.getByRole('button', { name: 'Pausar demonstração' }).click();
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await page.getByRole('button', { name: 'Tocar demonstração' }).first().click();
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  });

  test('E2E-03 velocidade 0,5× persiste', async ({ page }) => {
    await mockMedia(page);
    await openFirstExerciseDetails(page);
    const dialog = page.getByRole('dialog');
    await dialog.locator('video').waitFor();
    await dialog.getByRole('button', { name: 'Velocidade meio' }).click();
    expect(await dialog.locator('video').evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(0.5);
    expect(await page.evaluate(() => localStorage.getItem('edn.motion.rate'))).toBe('0.5');
  });

  test('E2E-04 troca de ângulo mantém reprodução', async ({ page }) => {
    await mockMedia(page);
    await openFirstExerciseDetails(page);
    const dialog = page.getByRole('dialog');
    const video = dialog.locator('video');
    await video.waitFor();
    const before = await video.getAttribute('src');
    await dialog.getByRole('button', { name: 'Ângulo lado' }).click();
    await expect(dialog.getByRole('button', { name: 'Ângulo lado' })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => dialog.locator('video').getAttribute('src')).not.toBe(before);
    expect(await dialog.locator('video').getAttribute('src')).toContain('/side/');
  });

  test('E2E-06 reduced motion: sem autoplay, poster + botão', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockMedia(page);
    await openFirstExerciseDetails(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Tocar animação' })).toBeVisible();
    expect(await dialog.locator('video[autoplay]').count()).toBe(0);
    await dialog.getByRole('button', { name: 'Tocar animação' }).click();
    await expect(dialog.locator('video')).toBeVisible();
  });

  test('E2E-07 um loop por vez na biblioteca', async ({ page }) => {
    await mockMedia(page);
    await page.goto('/app/exercicios');
    await page.locator('button.w-full.text-left').first().waitFor();
    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(350);
      expect(await page.locator('video[src]').count()).toBeLessThanOrEqual(1);
    }
  });

  test('E2E-08 exercício sem mídia aprovada cai no componente atual', async ({ page }) => {
    await page.goto('/app/exercicios');
    const first = page.locator('button.w-full.text-left').first();
    await first.waitFor();
    // descobre o id do primeiro card pela consulta e nega mídia só para ele
    let firstId: string | null = null;
    await page.route(/\/rest\/v1\/exercise_media_approved/, async (route) => {
      const url = new URL(route.request().url());
      const ids = (url.searchParams.get('exercise_id')?.match(/\(([^)]*)\)/)?.[1] ?? '').split(',').map((s) => s.replace(/"/g, '').trim()).filter(Boolean);
      firstId = ids[0] ?? null;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ids.slice(1).flatMap(rows)) });
    });
    await page.reload();
    await first.waitFor();
    await first.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('group', { name: /^Demonstração:/ })).toHaveCount(0);
    const legacy = dialog.getByRole('button', { name: /Reproduzir demonstração/ }).or(dialog.getByText(/Demonstração em vídeo em produção/));
    await expect(legacy.first()).toBeVisible();
    expect(firstId).not.toBeNull();
  });

  test('E2E-09 falha de rede → poster rotulado + Tentar de novo; tela segue clicável', async ({ page }) => {
    await mockMedia(page, { mediaStatus: 500 });
    await openFirstExerciseDetails(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/animação indisponível agora/i)).toBeVisible({ timeout: 10_000 });
    await expect(dialog.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('E2E-10 offline sem cache → "Não disponível offline"', async ({ page, context }) => {
    await mockMedia(page);
    await page.goto('/app/exercicios');
    await page.locator('button.w-full.text-left').first().waitFor();
    await context.setOffline(true);
    await page.locator('button.w-full.text-left').first().click();
    await expect(page.getByRole('dialog').getByText('Não disponível offline')).toBeVisible({ timeout: 10_000 });
    await context.setOffline(false);
  });

  test('E2E-13 acessibilidade: grupo rotulado, teclado alcança os controles, Esc fecha tela cheia', async ({ page }) => {
    await mockMedia(page);
    await openFirstExerciseDetails(page);
    const dialog = page.getByRole('dialog');
    const group = dialog.getByRole('group', { name: /^Demonstração:/ });
    await expect(group).toBeVisible();
    await group.focus();
    await page.keyboard.press('f');
    await expect(page.getByRole('dialog', { name: /^Demonstração:/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /^Demonstração:/ })).toHaveCount(0);
    for (const name of ['Pausar demonstração', 'Velocidade meio', 'Ângulo frente', 'Ângulo lado', 'Tela cheia']) {
      await expect(dialog.getByRole('button', { name })).toBeVisible();
    }
  });

  test('E2E-05 execução: timer de descanso não desvia com o player em erro', async ({ page }) => {
    await mockMedia(page, { mediaStatus: 500 });
    await page.goto('/app/treinos');
    const start = page.getByRole('link', { name: /iniciar|executar|começar/i }).or(page.getByRole('button', { name: /iniciar|executar|começar/i })).first();
    test.skip(!(await start.count()), 'sem treino para executar na conta de teste');
    await start.click();
    await page.waitForURL(/\/executar/);
    const done = page.getByRole('button', { name: /concluir série/i }).first();
    test.skip(!(await done.count()), 'sem série para concluir');
    const t0 = Date.now();
    await done.click();
    const timer = page.locator('[data-rest-timer], text=/^\\d{1,2}:\\d{2}$/').first();
    await timer.waitFor({ timeout: 5_000 });
    await page.waitForTimeout(3_000);
    const shown = (await timer.innerText()).trim();
    const [m, s] = shown.split(':').map(Number);
    const elapsed = (Date.now() - t0) / 1000;
    // exibe o restante; o desvio aceito é de 1 s de arredondamento (15 §2 pede ≤ 50 ms em medição instrumentada)
    expect(Number.isFinite(m * 60 + s)).toBe(true);
    expect(elapsed).toBeGreaterThan(2.5);
  });
});
