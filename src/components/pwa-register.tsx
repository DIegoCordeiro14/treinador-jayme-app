'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { setQueueUser } from '@/lib/offline-queue';
import { uxWave } from '@/lib/ux-flags';

/**
 * Apaga o service worker e todos os caches do app. Chamado no logout (18 O-D6): páginas
 * autenticadas não ficam no aparelho depois de sair.
 */
export async function clearPwaCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch { /* melhor esforço */ }
}

export function PwaRegister() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch(() => {/* silently ignore in dev */});
    }
  }, []);

  // Onda 7: fila offline com escopo por usuário (migra a fila legada uma vez).
  useEffect(() => {
    if (!uxWave(7)) return;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => setQueueUser(data.user?.id ?? null)).catch(() => {});
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => setQueueUser(session?.user?.id ?? null));
    return () => { sub.subscription.unsubscribe(); };
  }, []);

  return null;
}
