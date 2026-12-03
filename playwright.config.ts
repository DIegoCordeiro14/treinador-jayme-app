import { defineConfig, devices } from '@playwright/test';

/**
 * Testes de tela do calendário esportivo unificado (docs/multisport-intelligence/19 §4).
 * Rodar contra um app em execução: E2E_BASE_URL (default http://localhost:3000), E2E_EMAIL e E2E_PASSWORD de uma
 * conta de teste. Sem credenciais, os testes que exigem login são pulados (não falham).
 *   npm run e2e:multisport
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', trace: 'retain-on-failure' },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'], viewport: { width: 412, height: 915 } } },
    { name: 'web', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
