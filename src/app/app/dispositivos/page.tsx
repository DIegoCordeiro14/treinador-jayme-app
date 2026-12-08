'use client';

/**
 * Dispositivos e sincronização (Onda 4, 15 §4.1 — CW-01/CW-02/CW-03).
 * Lê o mesmo que /app/debug/health lê (plugin nativo, runHealthSync, fila offline) e mostra em linguagem simples:
 * relógio via Health Connect (estado, última sincronização, permissões recuperáveis), Strava (conectar/sincronizar/
 * desconectar — também na web), Mi Fitness (instruções), Garmin/Polar/Coros (ainda não) e registros guardados no
 * aparelho aguardando envio. Nenhuma mensagem de infraestrutura chega à tela (CW-09).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CloudOff, Link2, Loader2, RefreshCw, Smartphone, Watch } from 'lucide-react';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { createClient } from '@/lib/supabase/client';
import { CoachEdnHealth, readHealthPermissionState, healthPermissionLabel, type HealthPermissionRecord } from '@/native/health';
import { isNativeShell } from '@/lib/integrations/wearable-hub';
import { runHealthSync } from '@/lib/wearables/health-sync';
import { processEnrichmentQueue } from '@/lib/wearables/enrichment-queue';
import { permissionHint } from '@/lib/wearables/import-runs';
import { flushQueue, QUEUE_EVENT } from '@/lib/offline-queue';
import { loadMultisportColumns } from '@/lib/sports/persist';
import { readPendingCardio, type PendingCardioRow } from '@/components/calendar/activity-ui';

type WatchState = 'web' | 'checking' | 'unavailable' | 'permission' | 'ok' | 'error';
interface StravaState { configured: boolean; connected: boolean; lastSyncAt?: string | null; migrationPending?: boolean }

function Card({ icon: Icon, title, status, children }: { icon: typeof Watch; title: string; status?: { label: string; tone: 'ok' | 'warn' | 'off' | 'danger' }; children: React.ReactNode }) {
  const tone = status?.tone ?? 'off';
  return (
    <section aria-labelledby={`dev-${title}`} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-zinc-800"><Icon className="h-4 w-4 text-zinc-200" aria-hidden /></span>
          <h2 id={`dev-${title}`} className="text-base font-semibold text-zinc-100">{title}</h2>
        </div>
        {status && (
          <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold', tone === 'ok' && 'border-edn-success/40 text-edn-success', tone === 'warn' && 'border-edn-warning/40 text-edn-warning', tone === 'danger' && 'border-edn-danger/40 text-edn-danger', tone === 'off' && 'border-zinc-700 text-zinc-400')}>
            <span className={cn('h-2 w-2 rounded-full', tone === 'ok' && 'bg-edn-success', tone === 'warn' && 'bg-edn-warning', tone === 'danger' && 'bg-edn-danger', tone === 'off' && 'bg-zinc-500')} aria-hidden />{status.label}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

const when = (iso: string | null | undefined) => iso ? `${formatDistanceToNow(parseISO(iso), { addSuffix: true, locale: ptBR })} (${format(parseISO(iso), 'dd/MM HH:mm')})` : 'ainda não sincronizou';

export default function DispositivosPage() {
  const supabase = useMemo(() => createClient(), []);
  const confirm = useConfirm();
  const [userId, setUserId] = useState<string | null>(null);
  const [watch, setWatch] = useState<WatchState>('checking');
  const [missing, setMissing] = useState<string[]>([]);
  const [permRec, setPermRec] = useState<HealthPermissionRecord>({ state: 'unknown', at: null, missing: [] });
  const [lastHealthSync, setLastHealthSync] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncSummary, setSyncSummary] = useState<string | null>(null);
  const [strava, setStrava] = useState<StravaState | null>(null);
  const [stravaBusy, setStravaBusy] = useState<'sync' | 'disconnect' | null>(null);
  const [dupCount, setDupCount] = useState(0);
  const [pending, setPending] = useState<PendingCardioRow[]>([]);
  const [flushing, setFlushing] = useState(false);

  const native = typeof window !== 'undefined' && isNativeShell();

  const checkWatch = useCallback(async () => {
    if (!native) { setWatch('web'); return; }
    setWatch('checking');
    try {
      const avail = await CoachEdnHealth.isAvailable();
      if (!avail.available) { setWatch('unavailable'); return; }
      const perms = await CoachEdnHealth.getHealthPermissionsStatus();
      setPermRec(readHealthPermissionState());
      if (!perms.granted) { setMissing(perms.missing ?? []); setWatch('permission'); return; }
      setMissing([]); setWatch('ok');
    } catch (e) { console.warn('[dispositivos] health', e instanceof Error ? e.message : e); setWatch('error'); }
  }, [native]);

  const loadStrava = useCallback(() => {
    fetch('/api/strava/sync').then((r) => r.ok ? r.json() : null).then((j) => { if (j) setStrava(j); else setStrava({ configured: false, connected: false }); }).catch(() => setStrava({ configured: false, connected: false }));
  }, []);

  const loadDupes = useCallback(async (uid: string) => {
    try {
      const ms = await loadMultisportColumns(supabase, uid, new Date(Date.now() - 60 * 86400000).toISOString());
      if (!ms.ok) { setDupCount(0); return; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setDupCount(ms.rows.filter((r: any) => r?.provenance?.duplicateSuggestion && !r?.provenance?.duplicateReviewed).length);
    } catch { setDupCount(0); }
  }, [supabase]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      const { data: prof } = await supabase.from('profiles').select('last_health_sync_at').eq('id', user.id).maybeSingle();
      setLastHealthSync((prof as { last_health_sync_at?: string | null } | null)?.last_health_sync_at ?? null);
      loadDupes(user.id);
    })();
    checkWatch(); loadStrava();
    const sync = () => setPending(readPendingCardio());
    sync(); window.addEventListener(QUEUE_EVENT, sync); window.addEventListener('online', sync);
    return () => { window.removeEventListener(QUEUE_EVENT, sync); window.removeEventListener('online', sync); };
  }, [supabase, checkWatch, loadStrava, loadDupes]);

  // retorno do OAuth do Strava (?strava=…) — mesmas chaves que o Cardio já trata
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('strava'); if (!q) return;
      const msg: Record<string, string> = { conectado: 'Strava conectado. Toque em "Sincronizar" para importar.', negado: 'Conexão com o Strava cancelada.', erro: 'Não foi possível conectar ao Strava.', migracao_pendente: 'Strava conectou, mas a importação ainda não está disponível nesta versão.', nao_configurado: 'A conexão com o Strava ainda não está disponível neste app.', estado_invalido: 'A conexão com o Strava expirou. Tente de novo.' };
      if (q === 'conectado') toast.success(msg[q]); else toast(msg[q] ?? 'Não foi possível concluir a conexão com o Strava.');
      window.history.replaceState({}, '', window.location.pathname);
    } catch { /* */ }
  }, []);

  async function syncNow() {
    if (!userId) return;
    setSyncBusy(true); setSyncSummary(null);
    try {
      const r = await runHealthSync(supabase, userId);
      if (r.state === 'permission_required') { setWatch('permission'); setSyncSummary('Falta permitir a leitura dos treinos no Health Connect.'); return; }
      if (r.state === 'not_connected') { setWatch('unavailable'); setSyncSummary('O Health Connect não está disponível neste aparelho.'); return; }
      try { await processEnrichmentQueue(supabase, userId); } catch { /* best-effort */ }
      setLastHealthSync(r.lastSyncAt); setWatch('ok');
      const parts = [r.imported ? `${r.imported} nova(s)` : 'nada novo', r.enriched ? `${r.enriched} enriquecida(s)` : '', r.needsClassification ? `${r.needsClassification} a confirmar a modalidade` : ''].filter(Boolean);
      setSyncSummary(`Sincronizado: ${parts.join(', ')}.${r.error ? ' Alguns registros não puderam ser lidos; tente de novo mais tarde.' : ''}`);
      toast.success(r.imported ? `${r.imported} atividade(s) importada(s) do relógio.` : 'Relógio sincronizado. Nada novo.');
    } catch (e) {
      console.warn('[dispositivos] sync', e instanceof Error ? e.message : e);
      setWatch('error'); setSyncSummary('Não conseguimos ler o relógio agora.');
    } finally { setSyncBusy(false); }
  }

  async function openHealthConnect() {
    try {
      const st = await CoachEdnHealth.requestHealthPermissions();
      setPermRec(readHealthPermissionState());
      if (st.granted) { setWatch('ok'); setMissing([]); toast.success('Permissões concedidas. Pode sincronizar.'); }
      else { setMissing(st.missing ?? []); setWatch('permission'); toast('Ainda falta permitir algumas leituras no Health Connect.'); }
    } catch { toast.error('Não foi possível abrir o Health Connect. Abra o app Health Connect › Permissões de apps › Coach EDN.'); }
  }

  async function stravaSync() {
    setStravaBusy('sync');
    try {
      const r = await fetch('/api/strava/sync', { method: 'POST' }); const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(typeof j.error === 'string' && /[áéíóúãõç ]/.test(j.error) ? j.error : 'Não foi possível sincronizar o Strava agora.'); return; }
      toast.success(`Strava: ${j.imported ?? 0} importada(s)${j.suggestedDuplicates ? `, ${j.suggestedDuplicates} parecida(s) a revisar no Cardio` : ''}${j.skipped ? `, ${j.skipped} já existiam` : ''}.`);
      loadStrava(); if (userId) loadDupes(userId);
    } finally { setStravaBusy(null); }
  }

  async function stravaDisconnect() {
    const ok = await confirm({ title: 'Desconectar o Strava?', description: 'O app deixa de importar do Strava. As atividades já importadas continuam no histórico. Você pode conectar de novo quando quiser.', confirmLabel: 'Desconectar', destructive: true });
    if (!ok) return;
    setStravaBusy('disconnect');
    try {
      const r = await fetch('/api/strava/disconnect', { method: 'POST' }); const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(typeof j.error === 'string' && /[áéíóúãõç ]/.test(j.error) ? j.error : 'Não foi possível desconectar agora.'); return; }
      toast.success('Strava desconectado.'); loadStrava();
    } finally { setStravaBusy(null); }
  }

  async function flushNow() {
    setFlushing(true);
    try { const n = await flushQueue(supabase); setPending(readPendingCardio()); toast(n ? `${n} registro(s) enviado(s).` : 'Ainda sem conexão. Os registros continuam guardados.'); }
    finally { setFlushing(false); }
  }

  const watchStatus = watch === 'ok' ? { label: 'Conectado', tone: 'ok' as const } : watch === 'permission' ? { label: 'Falta permissão', tone: 'warn' as const } : watch === 'error' ? { label: 'Erro de leitura', tone: 'danger' as const } : watch === 'checking' ? { label: 'Verificando…', tone: 'off' as const } : { label: watch === 'web' ? 'Só no app Android' : 'Indisponível', tone: 'off' as const };

  return (
    <div className="space-y-4 animate-in fade-in-0 duration-300 pb-6">
      <PageHeader title="Dispositivos e sincronização" subtitle="De onde vêm suas atividades e quando foram lidas pela última vez." back backHref="/app/cardio" />

      <Card icon={Watch} title="Relógio (Health Connect)" status={watchStatus}>
        {watch === 'web' && <p className="text-sm text-zinc-400">Disponível no app Android. No navegador, você pode registrar atividades à mão ou conectar o Strava abaixo.</p>}
        {watch === 'unavailable' && <p className="text-sm text-zinc-400">O Health Connect não está instalado ou não está disponível neste aparelho. Instale o app Health Connect na Play Store e volte aqui.</p>}
        {watch === 'permission' && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-200">Falta permitir a leitura dos treinos no Health Connect.</p>
            {missing.length > 0 && <p className="text-xs text-zinc-500">{permissionHint(missing).replace(/^Permissões do Health Connect incompletas\. /, '')}</p>}
            <Button onClick={openHealthConnect} className="min-h-[44px] bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong">Abrir Health Connect</Button>
          </div>
        )}
        {watch === 'error' && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-200">Não conseguimos ler o relógio agora.</p>
            <Button variant="outline" onClick={checkWatch} className="min-h-[44px] border-zinc-700 text-zinc-200">Tentar de novo</Button>
          </div>
        )}
        {(watch === 'ok' || watch === 'checking') && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-400">Última sincronização: <span className="text-zinc-200">{when(lastHealthSync)}</span></p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={syncNow} disabled={syncBusy || watch !== 'ok'} className="min-h-[44px] gap-2 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong">{syncBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}{syncBusy ? 'Lendo o relógio…' : 'Sincronizar agora'}</Button>
            </div>
            {syncSummary && <p className="text-xs text-zinc-400" role="status">{syncSummary}</p>}
          </div>
        )}
        {native && <p className="text-xs text-zinc-500">Permissão de leitura: <span className="text-zinc-300">{healthPermissionLabel(permRec)}</span>.</p>}
        {native && <p className="text-xs text-zinc-500">O app também lê o relógio sozinho ao abrir, uma vez por dia.</p>}
      </Card>

      <Card icon={Link2} title="Strava" status={!strava ? { label: 'Verificando…', tone: 'off' } : !strava.configured ? { label: 'Indisponível', tone: 'off' } : strava.connected ? { label: 'Conectado', tone: 'ok' } : { label: 'Desconectado', tone: 'off' }}>
        {strava && !strava.configured && <p className="text-sm text-zinc-400">A conexão com o Strava ainda não está disponível neste app.</p>}
        {strava?.configured && !strava.connected && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-400">Importa corridas, pedais, natação e treinos registrados no Strava. Funciona também aqui no navegador.</p>
            {strava.migrationPending && <p className="text-xs text-edn-warning">A importação do Strava está em atualização. Tente mais tarde.</p>}
            <a href="/api/strava/connect?back=dispositivos" className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-edn-primary px-4 text-sm font-bold text-edn-on-primary hover:bg-edn-primary-strong">Conectar ao Strava</a>
          </div>
        )}
        {strava?.connected && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-400">Última sincronização: <span className="text-zinc-200">{when(strava.lastSyncAt)}</span></p>
            {dupCount > 0 && <p className="text-sm text-edn-warning">{dupCount} atividade(s) parecida(s) a revisar. <a href="/app/cardio#parecidas" className="underline underline-offset-2">Ver no Cardio</a></p>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={stravaSync} disabled={!!stravaBusy} className="min-h-[44px] gap-2 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong">{stravaBusy === 'sync' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}Sincronizar</Button>
              <Button variant="outline" onClick={stravaDisconnect} disabled={!!stravaBusy} className="min-h-[44px] border-zinc-700 text-zinc-200">{stravaBusy === 'disconnect' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : 'Desconectar'}</Button>
            </div>
          </div>
        )}
      </Card>

      <Card icon={Smartphone} title="Mi Fitness (Xiaomi)" status={{ label: 'Via Health Connect', tone: watch === 'ok' ? 'ok' : 'off' }}>
        <p className="text-sm text-zinc-400">O relógio Xiaomi chega ao app pelo Health Connect. Não precisa de outra conexão.</p>
        <details className="text-sm text-zinc-300">
          <summary className="min-h-[44px] inline-flex cursor-pointer items-center font-semibold text-edn-primary">Como ativar</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-zinc-400">
            <li>No Mi Fitness, abra Perfil › Configurações › Health Connect e ative o compartilhamento de exercícios e frequência cardíaca.</li>
            <li>No Health Connect, em Permissões de apps › Coach EDN, permita a leitura de exercícios, frequência cardíaca e distância.</li>
            <li>Volte aqui e toque em &quot;Sincronizar agora&quot;. Treinos novos aparecem no Cardio e no Calendário.</li>
          </ol>
        </details>
      </Card>

      <Card icon={Activity} title="Garmin, Polar e Coros" status={{ label: 'Ainda não disponível', tone: 'off' }}>
        <p className="text-sm text-zinc-400">Se o app do relógio enviar ao Health Connect, as atividades já entram pelo bloco &quot;Relógio&quot;. Conexão direta ainda não está disponível.</p>
      </Card>

      <Card icon={CloudOff} title="Registros guardados no aparelho" status={pending.length ? { label: `${pending.length} aguardando envio`, tone: pending.some((p) => p.failed) ? 'danger' : 'warn' } : { label: 'Tudo enviado', tone: 'ok' }}>
        {pending.length === 0 ? <p className="text-sm text-zinc-400">Nada pendente. O que você registra sem internet fica aqui até subir.</p> : (
          <div className="space-y-2">
            <ul className="space-y-1.5">
              {pending.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-zinc-950/40 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-zinc-200">{p.type} · {p.duration_min} min · {format(new Date(p.performed_at), 'dd/MM HH:mm')}</span>
                  <span className={cn('shrink-0 text-xs font-semibold', p.failed ? 'text-edn-danger' : 'text-edn-warning')}>{p.failed ? 'não enviado' : 'aguardando envio'}</span>
                </li>
              ))}
            </ul>
            <Button variant="outline" onClick={flushNow} disabled={flushing} className="min-h-[44px] gap-2 border-zinc-700 text-zinc-200">{flushing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}Tentar enviar agora</Button>
            {pending.some((p) => p.failed) && <p className="text-xs text-zinc-500">Registros marcados como &quot;não enviado&quot; foram recusados pelo servidor. Use o aviso no topo da tela para reenviar ou excluir.</p>}
          </div>
        )}
      </Card>
    </div>
  );
}
