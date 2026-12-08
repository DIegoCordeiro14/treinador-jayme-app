'use client';

// Exames de imagem (APEX V14 · M-21 / J36). Guarda raio-X, ressonância etc. junto do laudo.
// SEM interpretação automática: o app não lê nem analisa imagens médicas. Restrições vêm só dos laudos
// confirmados pelo atleta (fluxo de Condições).
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Bone, Upload, Loader2, Trash2, ZoomIn, ZoomOut, RotateCw, Contrast, X, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { createClient } from '@/lib/supabase/client';
import { REGION_LABEL, type BodyRegion } from '@/lib/edn/condition-mapping';

interface Exam { id: string; exam_type: string; body_region: string | null; exam_date: string | null; file_path: string; file_name: string | null; mime_type: string | null; report_document_id: string | null; notes: string | null }
const TYPES: [string, string][] = [['raio_x', 'Raio-X'], ['ressonancia', 'Ressonância'], ['tomografia', 'Tomografia'], ['ultrassom', 'Ultrassom'], ['outro', 'Outro']];
const REGIONS: BodyRegion[] = ['shoulder', 'elbow', 'wrist', 'spine', 'hip', 'knee', 'ankle', 'foot', 'other'];
const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? t;

export function MedicalExams() {
  const supabase = useMemo(() => createClient(), []);
  const confirm = useConfirm();
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [docs, setDocs] = useState<{ id: string; file_name: string | null; created_at: string }[]>([]);
  const [form, setForm] = useState({ exam_type: 'raio_x', body_region: 'knee', exam_date: '', report_document_id: '' });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<{ url: string; exam: Exam } | null>(null);
  const [zoom, setZoom] = useState(1); const [rot, setRot] = useState(0); const [hiCon, setHiCon] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('medical_exams').select('id, exam_type, body_region, exam_date, file_path, file_name, mime_type, report_document_id, notes').order('exam_date', { ascending: false, nullsFirst: false });
    if (error) { if (error.code === '42P01' || /does not exist|schema cache/i.test(error.message)) setUnavailable(true); setExams([]); return; }
    setExams((data ?? []) as Exam[]);
    const { data: d } = await supabase.from('physical_condition_documents').select('id, file_name, created_at').order('created_at', { ascending: false }).limit(30);
    setDocs((d ?? []) as typeof docs);
  }, [supabase]);
  useEffect(() => { load(); }, [load]);

  async function upload() {
    if (!file || busy) return;
    const ok = /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || file.type === 'application/pdf' || file.type === 'application/dicom';
    if (!ok) { toast.error('Envie JPG, PNG, WEBP, PDF ou DICOM.'); return; }
    if (file.size > 25 * 1024 * 1024) { toast.error('Arquivo acima de 25 MB.'); return; }
    let consent: string | null = null; try { consent = localStorage.getItem('edn-doc-consent'); } catch { /* */ }
    if (!consent && !(await confirm({ title: 'Guardar exame de saúde?', description: 'Ele fica guardado de forma privada na sua conta (LGPD). O Coach EDN não lê nem interpreta a imagem.', confirmLabel: 'Guardar exame' }))) return;
    try { localStorage.setItem('edn-doc-consent', new Date().toISOString()); } catch { /* */ }
    setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
      const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from('medical-exams').upload(path, file, { contentType: file.type });
      if (up.error) { toast.error('Não foi possível enviar o arquivo.'); return; }
      const { error } = await supabase.from('medical_exams').insert({ user_id: user.id, exam_type: form.exam_type, body_region: form.body_region, exam_date: form.exam_date || null, report_document_id: form.report_document_id || null, file_path: path, file_name: file.name, mime_type: file.type });
      if (error) { await supabase.storage.from('medical-exams').remove([path]); toast.error('Não foi possível salvar o exame.'); return; }
      toast.success('Exame guardado'); setFile(null); load();
    } finally { setBusy(false); }
  }

  async function open(e: Exam) {
    const { data, error } = await supabase.storage.from('medical-exams').createSignedUrl(e.file_path, 120);
    if (error || !data?.signedUrl) { toast.error('Não foi possível abrir o exame.'); return; }
    if (!(e.mime_type ?? '').startsWith('image/')) { window.open(data.signedUrl, '_blank', 'noopener'); return; }
    setZoom(1); setRot(0); setHiCon(false); setViewer({ url: data.signedUrl, exam: e });
  }

  async function remove(e: Exam) {
    if (!(await confirm({ title: 'Excluir este exame?', description: 'O arquivo será apagado da sua conta. Não dá para desfazer.', confirmLabel: 'Excluir exame', destructive: true }))) return;
    await supabase.storage.from('medical-exams').remove([e.file_path]);
    const { error } = await supabase.from('medical_exams').delete().eq('id', e.id);
    if (error) { toast.error('Não foi possível excluir'); return; }
    toast('Exame excluído'); load();
  }

  async function linkReport(e: Exam, docId: string) {
    const { error } = await supabase.from('medical_exams').update({ report_document_id: docId || null }).eq('id', e.id);
    if (error) { toast.error('Não foi possível associar'); return; }
    toast.success(docId ? 'Laudo associado' : 'Associação removida'); load();
  }

  if (exams === null) return null;
  return (
    <section aria-label="Exames de imagem" className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <Bone className="h-4 w-4 text-edn-recovery" aria-hidden="true" />
        <p className="text-sm font-semibold text-zinc-100">Exames de imagem</p>
      </div>
      <p className="text-[12px] text-zinc-400">Guarde raio-X, ressonância e outros exames junto do laudo. <b className="text-zinc-300">O app não interpreta imagens médicas</b> — restrições vêm só dos laudos que você confirma.</p>
      {unavailable ? (
        <p className="rounded-lg border border-zinc-800 px-3 py-2 text-xs text-zinc-500">Exames de imagem em ativação.</p>
      ) : (
        <>
          {exams.length > 0 && (
            <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
              {exams.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[52px]">
                  <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                    <p className="text-sm font-semibold text-zinc-100">{typeLabel(e.exam_type)} · {REGION_LABEL[e.body_region as BodyRegion] ?? e.body_region ?? '—'}</p>
                    <p className="text-[11px] text-zinc-500">{e.exam_date ? e.exam_date.split('-').reverse().join('/') : 'sem data'} · {e.report_document_id ? 'laudo associado' : 'sem laudo'}</p>
                  </div>
                  <select aria-label="Associar laudo" value={e.report_document_id ?? ''} onChange={(ev) => linkReport(e, ev.target.value)} className="h-9 max-w-[160px] rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-200">
                    <option value="">Sem laudo</option>
                    {docs.map((d) => <option key={d.id} value={d.id}>{d.file_name ?? 'Laudo'} · {new Date(d.created_at).toLocaleDateString('pt-BR')}</option>)}
                  </select>
                  <button type="button" onClick={() => open(e)} className="min-h-[36px] rounded-lg border border-zinc-700 px-3 text-xs font-semibold text-zinc-200">Ver</button>
                  <button type="button" onClick={() => remove(e)} aria-label="Excluir exame" className="p-2 text-zinc-500 hover:text-edn-danger"><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label className="text-[11px] text-zinc-400">Tipo
              <select value={form.exam_type} onChange={(e) => setForm({ ...form, exam_type: e.target.value })} className="mt-1 h-10 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-sm text-zinc-100">{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
            <label className="text-[11px] text-zinc-400">Região
              <select value={form.body_region} onChange={(e) => setForm({ ...form, body_region: e.target.value })} className="mt-1 h-10 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-sm text-zinc-100">{REGIONS.map((r) => <option key={r} value={r}>{REGION_LABEL[r]}</option>)}</select>
            </label>
            <label className="text-[11px] text-zinc-400">Data do exame
              <input type="date" max={new Date().toISOString().slice(0, 10)} value={form.exam_date} onChange={(e) => setForm({ ...form, exam_date: e.target.value })} className="mt-1 h-10 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-sm text-zinc-100" />
            </label>
            <label className="text-[11px] text-zinc-400">Laudo (opcional)
              <select value={form.report_document_id} onChange={(e) => setForm({ ...form, report_document_id: e.target.value })} className="mt-1 h-10 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-sm text-zinc-100"><option value="">Nenhum</option>{docs.map((d) => <option key={d.id} value={d.id}>{d.file_name ?? 'Laudo'}</option>)}</select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 px-3 text-sm font-semibold text-zinc-200">
              <Upload className="h-4 w-4" aria-hidden="true" />{file ? file.name.slice(0, 24) : 'Escolher arquivo'}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.dcm" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <button type="button" disabled={!file || busy} onClick={upload} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-edn-primary px-4 text-sm font-bold text-edn-on-primary disabled:opacity-50">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Guardar exame
            </button>
          </div>
        </>
      )}

      {/* Visualizador em tela cheia: Radix Dialog (foco preso, Esc fecha, fundo inerte). Não é folha
          inferior — a imagem precisa da tela toda para zoom e rotação. */}
      <DialogPrimitive.Root open={!!viewer} onOpenChange={(o) => { if (!o) setViewer(null); }}>
        {viewer && (
        <DialogPrimitive.Portal>
        <DialogPrimitive.Content className="fixed inset-0 z-[80] flex flex-col bg-black/95 focus:outline-none" aria-describedby={undefined}>
          <div className="flex items-center gap-2 p-3 pt-[calc(env(safe-area-inset-top,0px)+12px)]">
            <DialogPrimitive.Title className="flex-1 truncate text-sm font-semibold text-zinc-100">{typeLabel(viewer.exam.exam_type)} · {REGION_LABEL[viewer.exam.body_region as BodyRegion] ?? ''}</DialogPrimitive.Title>
            <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Ampliar" className="p-2.5 text-zinc-200"><ZoomIn className="h-5 w-5" /></button>
            <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Reduzir" className="p-2.5 text-zinc-200"><ZoomOut className="h-5 w-5" /></button>
            <button type="button" onClick={() => setRot((r) => (r + 90) % 360)} aria-label="Girar" className="p-2.5 text-zinc-200"><RotateCw className="h-5 w-5" /></button>
            <button type="button" onClick={() => setHiCon((v) => !v)} aria-pressed={hiCon} aria-label="Contraste" className="p-2.5 text-zinc-200"><Contrast className="h-5 w-5" /></button>
            <button type="button" onClick={() => setViewer(null)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center text-zinc-200"><X className="h-5 w-5" /></button>
          </div>
          <div className="flex-1 overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewer.url} alt={`Exame: ${typeLabel(viewer.exam.exam_type)}`} className="mx-auto max-w-none origin-center transition-transform" style={{ transform: `scale(${zoom}) rotate(${rot}deg)`, filter: hiCon ? 'contrast(1.6) brightness(1.1)' : undefined, maxHeight: zoom === 1 ? '80vh' : undefined }} />
          </div>
          <p className="flex items-center justify-center gap-1.5 p-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] text-xs text-zinc-400"><Link2 className="h-3.5 w-3.5" aria-hidden="true" />Visualização apenas — sem interpretação automática.</p>
        </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
        )}
      </DialogPrimitive.Root>
    </section>
  );
}
