'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CloudOff, RefreshCw, AlertTriangle, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { startQueueAutoFlush, queueSize, failedTxs, retryFailed, discardTx, flushQueue, QUEUE_EVENT, type QueuedTx } from '@/lib/offline-queue';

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
    const stop = startQueueAutoFlush(supabase, (n) => {
      toast.success(n === 1 ? 'Registro pendente enviado ✓' : `${n} registros pendentes enviados ✓`);
    });
    return stop;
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
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 text-left font-semibold text-edn-danger-soft min-h-[32px]">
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
            <button type="button" onClick={() => { retryFailed(); flushQueue(supabase).catch(() => {}); }} className="w-full rounded-lg bg-edn-primary py-2 font-bold text-edn-on-primary min-h-[40px]">Tentar enviar de novo</button>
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
