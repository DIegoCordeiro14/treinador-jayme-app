'use client';

/**
 * Revisão de duplicidade (Onda 4, CW-06): lista "Atividades parecidas" com o par lado a lado e as decisões
 * "É a mesma (juntar)" / "São diferentes". Usa a sugestão que o sync do Strava já grava em
 * `provenance.duplicateSuggestion` (score L0/L1/L2 preservado). Juntar = a importada vai para a lixeira
 * (restaurável) e a fonte fica registrada na atividade mantida; "diferentes" = a sugestão é marcada como revisada.
 */
import { useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { softDeleteCardio } from '@/lib/cardio/delete-actions';
import { originLabel } from '@/components/calendar/activity-ui';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;
interface Row { id: string; type: string; performed_at: string | null; created_at: string; duration_min: number; distance_km: number | null; source_provider?: string | null; source_transport?: string | null; external_id?: string | null; gps_track?: { coordinates: { lat: number; lng: number }[] } | null }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface Ms { provenance?: any }
interface Prov { duplicateSuggestion?: { sessionId: string; score: number } | null; duplicateReviewed?: string | null }

export function DuplicateReview({ supabase, userId, sessions, msById, onChanged }: { supabase: SB; userId: string; sessions: Row[]; msById: Record<string, Ms | undefined>; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const pairs = useMemo(() => {
    const byId = new Map(sessions.map((s) => [s.id, s]));
    const out: { imported: Row; kept: Row; score: number }[] = [];
    for (const s of sessions) {
      const prov = msById[s.id]?.provenance as Prov | null | undefined;
      const sug = prov?.duplicateSuggestion;
      if (!sug || prov?.duplicateReviewed) continue;
      const kept = byId.get(sug.sessionId);
      if (!kept) continue;
      out.push({ imported: s, kept, score: sug.score });
    }
    return out;
  }, [sessions, msById]);
  if (pairs.length === 0) return null;

  async function markReviewed(id: string, decision: 'same' | 'distinct') {
    const prov = (msById[id]?.provenance ?? {}) as Record<string, unknown>;
    await supabase.from('cardio_sessions').update({ provenance: { ...prov, duplicateReviewed: decision, duplicateReviewedAt: new Date().toISOString() } }).eq('id', id).eq('user_id', userId);
  }
  async function same(p: { imported: Row; kept: Row }) {
    setBusy(p.imported.id);
    try {
      await markReviewed(p.imported.id, 'same');
      // a fonte importada passa a apontar para a atividade mantida (um gasto, uma carga); a cópia vai para a lixeira
      try { await supabase.from('cardio_session_sources').insert({ user_id: userId, session_id: p.kept.id, provider: p.imported.source_provider ?? 'strava', transport: p.imported.source_transport ?? 'strava', external_id: p.imported.external_id ?? null }); } catch { /* fonte opcional */ }
      const ok = await softDeleteCardio(supabase, userId, p.imported, 'duplicate');
      if (!ok) { toast.error('Não foi possível juntar agora. Tente de novo.'); return; }
      toast.success('Juntadas: ficou uma só atividade. A cópia está em "Atividades excluídas".');
      onChanged();
    } finally { setBusy(null); }
  }
  async function distinct(p: { imported: Row }) {
    setBusy(p.imported.id);
    try { await markReviewed(p.imported.id, 'distinct'); toast('Mantidas como atividades diferentes.'); onChanged(); }
    finally { setBusy(null); }
  }
  const line = (r: Row) => `${format(new Date(r.performed_at || r.created_at), "dd/MM HH:mm", { locale: ptBR })} · ${r.duration_min} min${r.distance_km ? ` · ${r.distance_km.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km` : ''}`;

  return (
    <section id="parecidas" aria-labelledby="dup-title" className="rounded-xl border border-edn-warning/30 bg-edn-warning/5 p-4 space-y-3">
      <div>
        <h2 id="dup-title" className="text-sm font-semibold text-zinc-100">Atividades parecidas a revisar ({pairs.length})</h2>
        <p className="text-xs text-zinc-400">Chegaram de fontes diferentes no mesmo horário. Só você decide se são a mesma; nada é juntado sozinho.</p>
      </div>
      <ul className="space-y-3">
        {pairs.map((p) => (
          <li key={p.imported.id} className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-zinc-700 p-2.5"><p className="text-zinc-500">{originLabel(p.kept.source_provider, p.kept.source_transport)}</p><p className="mt-0.5 font-semibold text-zinc-100">{p.kept.type}</p><p className="text-zinc-400">{line(p.kept)}</p></div>
              <div className="rounded-lg border border-dashed border-zinc-700 p-2.5"><p className="text-zinc-500">{originLabel(p.imported.source_provider, p.imported.source_transport)}</p><p className="mt-0.5 font-semibold text-zinc-100">{p.imported.type}</p><p className="text-zinc-400">{line(p.imported)}</p></div>
            </div>
            <p className="text-xs text-zinc-500">Compatibilidade {Math.round(p.score * 100)} %.</p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy === p.imported.id} onClick={() => distinct(p)} className="min-h-[44px] flex-1 border-zinc-700 text-zinc-200">São diferentes</Button>
              <Button disabled={busy === p.imported.id} onClick={() => same(p)} className="min-h-[44px] flex-1 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong">{busy === p.imported.id ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : <><Check className="mr-1 h-4 w-4" aria-hidden />É a mesma (juntar)</>}</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default DuplicateReview;
