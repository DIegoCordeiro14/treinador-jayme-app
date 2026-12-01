// src/lib/native/notifications.ts — notificações locais no app Android (Capacitor LocalNotifications).
// APEX V14 · M-07: as preferências do Perfil passam a ter entrega real. No navegador tudo vira no-op.
// O plugin é instalado pelo CI do APK (@capacitor/local-notifications); aqui só usamos o global do Capacitor.

/* eslint-disable @typescript-eslint/no-explicit-any */
const REST_ID = 7001;
const TRAINING_REMINDER_ID = 7100;

function plugin(): any | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as any).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap?.Plugins?.LocalNotifications ?? null;
}

export function nativeNotificationsAvailable(): boolean {
  return !!plugin();
}

async function ensurePermission(p: any): Promise<boolean> {
  try {
    const st = await p.checkPermissions();
    if (st?.display === 'granted') return true;
    const req = await p.requestPermissions();
    return req?.display === 'granted';
  } catch { return false; }
}

/** Agenda o aviso de fim do descanso para `endAt` (epoch ms). */
export async function scheduleRestEnd(endAt: number, nextLabel?: string | null): Promise<void> {
  const p = plugin();
  if (!p || endAt <= Date.now() + 1000) return;
  if (!(await ensurePermission(p))) return;
  try {
    await p.cancel({ notifications: [{ id: REST_ID }] });
    await p.schedule({ notifications: [{ id: REST_ID, title: 'Descanso concluído', body: nextLabel ? `A seguir: ${nextLabel}` : 'Hora da próxima série.', schedule: { at: new Date(endAt), allowWhileIdle: true } }] });
  } catch { /* plugin ausente/negado: o timer na tela continua valendo */ }
}

export async function cancelRestEnd(): Promise<void> {
  const p = plugin();
  if (!p) return;
  try { await p.cancel({ notifications: [{ id: REST_ID }] }); } catch { /* */ }
}

/** Lembrete diário de treino (preferência "Lembrete de treino" do Perfil). */
export async function setTrainingReminder(enabled: boolean, hour = 18, minute = 0): Promise<void> {
  const p = plugin();
  if (!p) return;
  try {
    await p.cancel({ notifications: [{ id: TRAINING_REMINDER_ID }] });
    if (!enabled || !(await ensurePermission(p))) return;
    await p.schedule({ notifications: [{ id: TRAINING_REMINDER_ID, title: 'Coach EDN', body: 'Hora do treino de hoje. Seu plano está pronto.', schedule: { on: { hour, minute }, allowWhileIdle: true } }] });
  } catch { /* */ }
}
