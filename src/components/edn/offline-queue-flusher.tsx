'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CloudOff, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { startQueueAutoFlush, queueSize, QUEUE_EVENT } from '@/lib/offline-queue';

// Monta-se uma vez no layout. Reenvia automaticamente qualquer treino/registro
// que tenha sido salvo offline assim que a conexão voltar, e mostra ao atleta
// quando está sem internet ou com registros aguardando envio (V10 — offline).
export function OfflineQueueFlusher() {
  const supabase = useMemo(() => createClient(), []);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const stop = startQueueAutoFlush(supabase, (n) => {
      toast.success(n === 1 ? 'Registro pendente enviado ✓' : `${n} registros pendentes enviados ✓`);
    });
    return stop;
  }, [supabase]);

  useEffect(() => {
    const sync = () => { setOnline(navigator.onLine !== false); setPending(queueSize()); };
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

  if (online && pending === 0) return null;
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
