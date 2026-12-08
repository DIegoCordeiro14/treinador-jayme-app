'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CloudOff, RefreshCw, AlertTriangle, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { startQueueAutoFlush, queueSize, failedTxs, retryFailed, discardTx, flushQueue, QUEUE_EVENT, type QueuedTx } from '@/lib/offline-queue';
import { pendingCardioIds } from '@/components/calendar/activity-ui';

/**
 * CW-08 / C-09 (aprovado em 29 §0): depois que a fila sobe, as atividades que acabaram de ser enviadas passam
 * pela reconciliação com a agenda (POST /api/activities), igual ao registro feito com rede.
 * A fila é lida antes e depois do flush: o que estava em `cardio_sessions` e saiu da fila foi enviado.
 */
let snapshot = new Set<string>();
function takeSnapshot() { try { snapshot = pendingCardioIds(); } catch { snapshot = new Set(); } }
async function reconcileFlushed() {
  const still = pendingCardioIds();
  const sent = [...snapshot].filter((id) => !still.has(id));
  snapshot = still;
  for (const id of sent) {
    try { await fetch('/api/activities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activityId: id, table: 'cardio_sessions' }) }); } catch { /* best-effort: o motor roda de novo na próxima leitura */ }
  }
  if (sent.length) { try { window.dispatchEvent(new CustomEvent('athlete-event', { detail: { type: 'ActivityLogged' } })); } catch { /* */ } }
}

// Monta-se uma vez no layout. Reenvia automaticamente o que foi salvo offline e mostra
// ao atleta quando está sem internet, com pendentes, ou com registros RECUSADOS pelo
// servidor — que nunca são descartados em silêncio (APEX V14 · M-06).
export function OfflineQueueFlusher() {
  const supabase = useMemo(() => createClient(), []);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState<QueuedTx[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    takeSnapshot();
    const stop = startQueueAutoFlush(supabase, (n) => {
      toast.success(n === 1 ? 'Registro pendente enviado ✓' : `${n} registros pendentes enviados ✓`);
      void reconcileFlushed();
    });
    // a fila cresce enquanto offline: a foto precisa acompanhar
    const onQueue = () => { if (navigator.onLine === false) takeSnapshot(); else { const cur = pendingCardioIds(); for (const id of cur) snapshot.add(id); } };
    window.addEventListener(QUEUE_EVENT, onQueue);
    return () => { stop(); window.removeEventListener(QUEUE_EVENT, onQueue); };
  }, [supabase]);

  useEffect(() => {
    const sync = () => { setOnline(navigator.onLine !== false); setPending(queueSize()); setFailed(failedTxs()); };
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    window.addEventListener(QUEUE_EVENT, sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
      window.removeEventListener(QUEUE_EVENT, sync);
    };
  }, []);

  if (online && pending === 0 && failed.length === 0) return null;

  if (online && pending === 0 && failed.length > 0) {
    return (
      <div role="alert" className="fixed left-1/2 -translate-x-1/2 z-[60] w-[min(440px,calc(100vw-32px))] rounded-2xl border border-edn-danger/40 bg-zinc-950/95 p-3 text-[12px] shadow-lg" style={{ top: 'calc(var(--safe-area-top, 0px) + 64px)' }}>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 text-left font-semibold text-edn-danger-soft min-h-[44px]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {failed.length === 1 ? '1 registro não pôde ser enviado' : `${failed.length} registros não puderam ser enviados`}
          <span className="ml-auto text-zinc-400">{open ? 'ocultar' : 'ver'}</span>
        </button>
        {open && (
          <div className="mt-2 space-y-2">
            {failed.map((t) => (
              <div key={t.id} className="flex items-center gap-2 rounded-lg bg-zinc-900 px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-zinc-100">{t.label ?? 'Registro'} · {new Date(t.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
                  <p className="truncate text-zinc-500" title={t.error ?? undefined}>Não foi possível salvar este registro. Tente enviar de novo ou exclua.</p>
                </div>
                <button type="button" onClick={() => { discardTx(t.id); toast('Registro excluído'); }} aria-label={`Excluir ${t.label ?? 'registro'}`} className="p-2 text-zinc-400 hover:text-edn-danger"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => { retryFailed(); takeSnapshot(); flushQueue(supabase).then((n) => { if (n > 0) void reconcileFlushed(); }).catch(() => {}); }} className="w-full rounded-lg bg-edn-primary py-2 font-bold text-edn-on-primary min-h-[44px]">Tentar enviar de novo</button>
          </div>
        )}
      </div>
    );
  }

  const msg = !online
    ? pending > 0
      ? `Sem conexão · ${pending} ${pending === 1 ? 'registro salvo' : 'registros salvos'} no aparelho`
      : 'Sem conexão · o que você registrar fica salvo no aparelho'
    : `Enviando ${pending} ${pending === 1 ? 'registro pendente' : 'registros pendentes'}…`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 rounded-full border border-edn-warning/40 bg-zinc-950/95 px-3.5 py-2 text-[12px] font-medium text-edn-warning shadow-lg max-w-[calc(100vw-32px)]"
      style={{ top: 'calc(var(--safe-area-top, 0px) + 64px)' }}
    >
      {online ? <RefreshCw className="h-3.5 w-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" /> : <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span className="truncate">{msg}</span>
    </div>
  );
}
