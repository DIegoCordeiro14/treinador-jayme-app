'use client';
import { CoachEdnHealth } from '@/native/health';
import { checkHealthPermission, healthPermissionLabel } from '@/native/health/permission-state';

import { useEffect, useState } from 'react';
import { MapPin, Bell, HeartPulse, DownloadCloud, ShieldCheck, Settings2, Check } from 'lucide-react';
import { uxWave } from '@/lib/ux-flags';
import { BottomSheet } from '@/components/ui/bottom-sheet';

function cap(): any | null {
  if (typeof window === 'undefined') return null;
  return (window as any).Capacitor ?? null;
}
export function isNativeShell(): boolean {
  const c = cap();
  return !!c && typeof c.isNativePlatform === 'function' && c.isNativePlatform();
}
function plugins(): any {
  const c = cap();
  return (c && c.Plugins) || {};
}

/* ───────────────────── Permissões em contexto (UX Onda 7 · 18 §2.2, O-04) ─────────────────────
 * Cada permissão é pedida no momento do uso (corrida → GPS; relógio → Health Connect; lembrete →
 * notificações) e pode ser reconcedida pelo painel abaixo. Nada aqui é definitivo. */

export type PermState = 'granted' | 'denied' | 'prompt' | 'unavailable';

export async function checkLocationPermission(): Promise<PermState> {
  if (!isNativeShell()) return 'unavailable';
  try { const s = await plugins().Geolocation?.checkPermissions?.(); return (s?.location as PermState) ?? 'prompt'; } catch { return 'prompt'; }
}
export async function requestLocationPermission(): Promise<PermState> {
  if (!isNativeShell()) return 'unavailable';
  try { const s = await plugins().Geolocation?.requestPermissions?.({ permissions: ['location'] }); return (s?.location as PermState) ?? 'denied'; } catch { return 'denied'; }
}
export async function checkNotificationPermission(): Promise<PermState> {
  if (!isNativeShell()) return 'unavailable';
  try { const s = await plugins().LocalNotifications?.checkPermissions?.(); return s?.display === 'granted' ? 'granted' : s?.display === 'denied' ? 'denied' : 'prompt'; } catch { return 'prompt'; }
}
export async function requestNotificationPermission(): Promise<PermState> {
  if (!isNativeShell()) return 'unavailable';
  try { const s = await plugins().LocalNotifications?.requestPermissions?.(); return s?.display === 'granted' ? 'granted' : 'denied'; } catch { return 'denied'; }
}
export async function requestHealthPermission(): Promise<PermState> {
  if (!isNativeShell()) return 'unavailable';
  let ok = false;
  try {
    await plugins().HealthPlugin?.requestHealthPermissions?.({
      permissions: ['READ_STEPS', 'READ_ACTIVE_CALORIES', 'READ_TOTAL_CALORIES', 'READ_DISTANCE', 'READ_HEART_RATE', 'READ_WORKOUTS'],
    });
  } catch { /* plugin ausente */ }
  try { const r: any = await CoachEdnHealth.requestHealthPermissions(); ok = r?.granted !== false; } catch { ok = false; }
  return ok ? 'granted' : 'denied';
}
/** Health Connect: o plugin não tem `check` sem diálogo; usamos o último resultado gravado no aparelho. */
export async function checkHealthPermissionState(): Promise<PermState> {
  if (!isNativeShell()) return 'unavailable';
  const rec = await checkHealthPermission();
  return rec.state === 'granted' ? 'granted' : rec.state === 'denied' ? 'denied' : 'prompt';
}
/** Abre as configurações do app no Android (quando a permissão foi negada de forma permanente). */
export async function openAppSettings(): Promise<boolean> {
  if (!isNativeShell()) return false;
  try {
    const P = plugins();
    if (P.NativeSettings?.openAndroid) { await P.NativeSettings.openAndroid({ option: 'application_details' }); return true; }
    if (P.App?.openSettings) { await P.App.openSettings(); return true; }
    if (P.CoachEdnHealth?.openAppSettings) { await P.CoachEdnHealth.openAppSettings(); return true; }
  } catch { /* sem plugin */ }
  return false;
}

/* ───────────────────── Painel "Dispositivos e permissões" (Perfil) ───────────────────── */

interface PermRow { key: 'location' | 'notifications' | 'health'; icon: React.ReactNode; title: string; why: string; check: () => Promise<PermState>; request: () => Promise<PermState> }

export function PermissionsPanel({ className }: { className?: string }) {
  const [states, setStates] = useState<Record<string, PermState>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const native = isNativeShell();

  const rows: PermRow[] = [
    { key: 'location', icon: <MapPin className="h-5 w-5 text-edn-primary" aria-hidden />, title: 'Localização (GPS)', why: 'Só para medir suas corridas, inclusive com a tela apagada.', check: checkLocationPermission, request: requestLocationPermission },
    { key: 'notifications', icon: <Bell className="h-5 w-5 text-edn-primary" aria-hidden />, title: 'Notificações', why: 'Lembrete de treino e fim do descanso.', check: checkNotificationPermission, request: requestNotificationPermission },
    { key: 'health', icon: <HeartPulse className="h-5 w-5 text-edn-danger" aria-hidden />, title: 'Health Connect (relógio)', why: 'Ler batimentos, passos e treinos do relógio.', check: checkHealthPermissionState, request: requestHealthPermission },
  ];

  useEffect(() => {
    if (!native) return;
    Promise.all(rows.map(async (r) => [r.key, await r.check()] as const)).then((es) => setStates(Object.fromEntries(es)));
  }, [native]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!native) {
    return <p className={className ?? 'text-xs text-zinc-500'}>As permissões do aparelho (GPS, notificações, relógio) aparecem aqui no app Android.</p>;
  }

  const label = (key: PermRow['key'], s?: PermState) => {
    if (key === 'health' && s !== 'unavailable') return healthPermissionLabel(); // "Permitida em 08/12" / "Negada em 08/12"
    return s === 'granted' ? 'Permitida' : s === 'denied' ? 'Negada' : 'Ainda não pedida';
  };

  return (
    <ul className={className ?? 'divide-y divide-zinc-800'}>
      {rows.map((r) => {
        const s = states[r.key];
        return (
          <li key={r.key} className="flex items-start gap-3 py-3">
            <span className="mt-0.5 shrink-0">{r.icon}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-zinc-100">{r.title}</p>
              <p className="text-xs text-zinc-500">{r.why}</p>
              <p className="mt-0.5 text-xs text-zinc-400">
                {s === 'granted' ? <Check className="mr-1 inline h-3.5 w-3.5 text-edn-success" aria-hidden /> : null}
                {label(r.key, s)}
              </p>
            </div>
            {s !== 'granted' && (
              <div className="flex shrink-0 flex-col gap-1">
                <button type="button" disabled={busy === r.key} onClick={async () => { setBusy(r.key); const n = await r.request(); setStates((p) => ({ ...p, [r.key]: n })); setBusy(null); }}
                  className="min-h-[44px] rounded-full bg-edn-primary px-4 text-xs font-bold text-edn-on-primary disabled:opacity-60">
                  {busy === r.key ? 'Pedindo…' : 'Permitir'}
                </button>
                {s === 'denied' && (
                  <button type="button" onClick={() => openAppSettings()} className="inline-flex min-h-[44px] items-center justify-center gap-1 text-xs text-zinc-300 underline underline-offset-2">
                    <Settings2 className="h-3.5 w-3.5" aria-hidden /> Abrir configurações
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ───────────────────── Tela antiga "Permitir tudo" (só com a Onda 7 desligada) ───────────────────── */

export function FirstLaunchPermissions() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isNativeShell()) return;
    // Onda 7: permissões passam a ser pedidas em contexto; a tela única não aparece mais.
    if (uxWave(7)) return;
    try { if (localStorage.getItem('edn_perms_done') === '1') return; } catch (e) { void e; }
    setShow(true);
  }, []);

  if (!show) return null;

  async function grantAll() {
    setBusy(true);
    await requestLocationPermission();
    await requestNotificationPermission();
    await requestHealthPermission();
    try { localStorage.setItem('edn_perms_done', '1'); } catch (e) { void e; }
    setBusy(false);
    setShow(false);
  }

  function later() {
    try { localStorage.setItem('edn_perms_done', '1'); } catch (e) { void e; }
    setShow(false);
  }

  const items = [
    { icon: <MapPin className="h-5 w-5 text-edn-primary" aria-hidden />, t: 'Localização (GPS)', d: 'Para rastrear suas corridas com precisão, inclusive em segundo plano.' },
    { icon: <Bell className="h-5 w-5 text-edn-primary" aria-hidden />, t: 'Notificações', d: 'Para manter a corrida ativa em primeiro plano e avisar atualizações.' },
    { icon: <HeartPulse className="h-5 w-5 text-edn-danger" aria-hidden />, t: 'Saúde / Health Connect', d: 'Para ler batimentos, passos e calorias do seu relógio.' },
    { icon: <DownloadCloud className="h-5 w-5 text-edn-success" aria-hidden />, t: 'Instalar atualizações', d: 'Para baixar e instalar novas versões do app por conta própria (OTA). O Android pedirá "permitir desta fonte" na primeira atualização.' },
  ];

  return (
    <BottomSheet
      open={show}
      onOpenChange={(o) => { if (!o) later(); }}
      title="Permissões do Coach EDN"
      description="Para o app funcionar por completo, precisamos das permissões abaixo. Você pode ajustá-las depois nas configurações do Android."
      footer={
        <div className="space-y-2">
          <button type="button" onClick={grantAll} disabled={busy} className="w-full min-h-[52px] rounded-2xl bg-edn-primary hover:bg-edn-primary-strong disabled:opacity-60 text-edn-on-primary font-black text-lg">{busy ? 'Solicitando…' : 'Permitir tudo'}</button>
          <button type="button" onClick={later} className="w-full min-h-[44px] rounded-2xl text-zinc-400 font-semibold hover:bg-zinc-900">Agora não</button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-edn-primary"><ShieldCheck className="h-5 w-5" aria-hidden /><span className="text-xs font-bold uppercase tracking-wider">Só o necessário</span></div>
        {items.map((it) => (
          <div key={it.t} className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3.5">
            <div className="shrink-0 mt-0.5">{it.icon}</div>
            <div><p className="text-sm font-semibold text-zinc-100">{it.t}</p><p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">{it.d}</p></div>
          </div>
        ))}
      </div>
    </BottomSheet>
  );
}
