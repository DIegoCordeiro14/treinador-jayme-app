'use client';

// Coach EDN (APEX V14 · J37): cabeçalho com contexto real, chat em altura cheia, sugestões em chips,
// barra de entrada com anexo/enviar; no desktop, coluna com Conversas e Decisões recentes.
import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Bot, Send, Plus, Trash2, RefreshCw, X, History, Paperclip, CloudOff, FileText, MessageSquare, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/confirm-dialog';
import type { AIMessage } from '@/lib/ai-coach';
import { detectAgent, AGENT_CONFIGS, type AgentType } from '@/lib/ai-coach/agents';
import { uxWave } from '@/lib/ux-flags';
import { CoachAnswer } from '@/components/coach/coach-answer';
import { MarkdownText } from '@/components/ai/markdown-text';
import { type CoachProposal } from '@/components/ai/action-proposals';
import { getJSON } from '@/lib/ui/fetch-cache';

const QUICK_PROMPTS = [
  { label: 'Analisar meu treino', prompt: 'Analise meu histórico de treino recente e diga o que posso melhorar segundo a metodologia EDN.' },
  { label: 'Progressão travada', prompt: 'Minha progressão travou. Como devo proceder segundo a EDN?' },
  { label: 'Preciso fazer deload?', prompt: 'Como sei quando preciso fazer um deload? Quais sinais devo observar?' },
  { label: 'Minha meta calórica está certa?', prompt: 'Minha meta calórica e de proteína estão adequadas ao meu objetivo atual?' },
  { label: 'Reorganizar minha semana', prompt: 'Me ajude a reorganizar minha semana de treinos considerando minha rotina e recuperação.' },
  { label: 'RIR na prática', prompt: 'Como aplicar o sistema RIR no dia a dia? Dê exemplos práticos.' },
];

type Conv = { id: string; created_at: string; updated_at?: string; messages: AIMessage[] };
// CO-01: `/app/ia?contexto=<tela>&ask=<pergunta>` — a pergunta vem pré-preenchida e NÃO é enviada sozinha.
const CONTEXT_LABEL: Record<string, string> = { treino: 'Treino', treinos: 'Treino', cardio: 'Cardio', calendario: 'Calendário', evolucao: 'Evolução', nutricao: 'Nutrição', inicio: 'Início', dashboard: 'Início', dados: 'Central de Dados', recuperacao: 'Recuperação' };
// CO-04: especialistas que o atleta pode escolher de propósito; "Automático" deixa o roteador decidir.
const SPECIALISTS: AgentType[] = ['treinador', 'nutricionista', 'analista', 'performance', 'recovery', 'periodizacao'];
type Decision = { id: string; domain: string | null; decision: string; reason: string | null; created_at: string };

const fmtDate = (iso: string) => {
  const d = new Date(iso); const today = new Date();
  const diff = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  return diff === 0 ? 'hoje' : diff === 1 ? 'ontem' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};
const convTitle = (c: Conv, n = 42) => {
  const t = c.messages.find((m) => m.role === 'user')?.content ?? 'Conversa';
  return t.length > n ? t.slice(0, n) + '…' : t;
};

function ConversationList({ conversations, activeId, onOpen, onDelete, onNew, onClear }: {
  conversations: Conv[]; activeId: string | null; onOpen: (c: Conv) => void; onDelete: (id: string) => void; onNew: () => void; onClear: () => void;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-100">Conversas</h2>
        <button type="button" onClick={onNew} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-edn-primary px-3 text-xs font-bold text-edn-on-primary">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />Nova
        </button>
      </div>
      {conversations.length === 0 ? (
        <p className="py-4 text-center text-xs text-zinc-500">Nenhuma conversa ainda</p>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {conversations.map((c) => (
            <li key={c.id} className="flex items-center gap-1">
              <button type="button" onClick={() => onOpen(c)} aria-current={activeId === c.id ? 'true' : undefined}
                className={cn('flex min-h-[48px] min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 text-left', activeId === c.id ? 'text-edn-primary' : 'text-zinc-300 hover:bg-zinc-800/60')}>
                <MessageSquare className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{convTitle(c)}</span>
                  <span className="block text-[11px] text-zinc-500">{fmtDate(c.updated_at ?? c.created_at)}</span>
                </span>
              </button>
              <button type="button" onClick={() => onDelete(c.id)} aria-label={`Excluir conversa ${convTitle(c, 30)}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-edn-danger/10 hover:text-edn-danger">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {conversations.length > 0 && (
        <button type="button" onClick={onClear} className="mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-edn-danger/40 text-xs font-semibold text-edn-danger hover:bg-edn-danger/10">
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Limpar histórico
        </button>
      )}
    </>
  );
}

export default function IAPage() {
  const supabase = createClient();
  const confirm = useConfirm();
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  // propostas de ação do Coach por índice de mensagem (portão de confirmação · APEX V14 M-01)
  const [proposalsByMsg, setProposalsByMsg] = useState<Record<number, CoachProposal[]>>({});
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<Conv[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [ctx, setCtx] = useState<{ plan: string | null; conditions: number; memory: number } | null>(null);
  const [online, setOnline] = useState(true);
  const [failedAsk, setFailedAsk] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const searchParams = useSearchParams();
  const askSentRef = useRef(false);
  const router = useRouter();
  // CO-04: só vai `agentHint` quando o atleta escolheu um especialista (null = roteador decide).
  const [specialist, setSpecialist] = useState<AgentType | null>(null);
  // CO-01: tela de origem (chip no cabeçalho) quando o Coach foi aberto de dentro de outra tela.
  const [contextLabel, setContextLabel] = useState<string | null>(null);
  const wave6 = uxWave(6);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [central, setCentral] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [brief, setBrief] = useState<any>(null);
  const fichaRef = useRef<HTMLInputElement>(null);
  const [importingFicha, setImportingFicha] = useState(false);

  async function importFicha(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast.error('Imagem muito grande (máx. 8 MB).'); return; }
    setImportingFicha(true);
    try {
      const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = rej; r.readAsDataURL(file); });
      const resp = await fetch('/api/extract-workout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: b64, mediaType: file.type || 'image/jpeg' }) });
      const data = await resp.json();
      if (!resp.ok || !data?.plan) { toast.error(data?.error ?? 'Não consegui ler a ficha.'); return; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const days = (data.plan.days ?? []).map((d: any) => `${d.name}: ${(d.exercises ?? []).map((x: any) => `${x.name} ${x.sets ?? '?'}x${x.repsMin ?? '?'}-${x.repsMax ?? '?'}`).join('; ')}`).join('\n');
      const diag = data.plan.diagnosis ? `\nProblemas: ${(data.plan.diagnosis.problems ?? []).join('; ')}` : '';
      sendMessage(`Importei minha ficha atual. Analise (pontos fortes/problemas), proponha melhorias mantendo o que funciona e, se eu confirmar, aplique como plano:\n${days}${diag}`);
    } catch { toast.error('Falha ao importar a ficha.'); }
    finally { setImportingFicha(false); }
  }

  useEffect(() => {
    loadConversations();
    loadContext();
    getJSON('/api/athlete-360').then(d => { if (d && !d.error) setCentral(d); }).catch(() => {});
    getJSON('/api/daily-briefing').then(d => { if (d && !d.error) setBrief(d); }).catch(() => {});
    const upd = () => setOnline(navigator.onLine);
    upd();
    window.addEventListener('online', upd); window.addEventListener('offline', upd);
    return () => { window.removeEventListener('online', upd); window.removeEventListener('offline', upd); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prompt pré-preenchido vindo de outra tela (?ask=...).
  // Onda 6 (CO-01 / DCo-3): só preenche a caixa — o atleta vê e toca enviar; a query sai da URL
  // para não reenviar ao recarregar. Flag desligada: envia uma vez, como antes.
  useEffect(() => {
    const ask = searchParams.get('ask');
    const contexto = searchParams.get('contexto');
    if (wave6) {
      if (contexto) setContextLabel(CONTEXT_LABEL[contexto.toLowerCase()] ?? contexto.slice(0, 24));
      if ((ask || contexto) && !askSentRef.current) {
        askSentRef.current = true;
        if (ask) { setInput(ask); setTimeout(() => textareaRef.current?.focus(), 50); }
        router.replace('/app/ia');
      }
      return;
    }
    if (ask && !askSentRef.current) {
      askSentRef.current = true;
      sendMessage(ask);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    const el = scrollRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  async function loadConversations() {
    const { data } = await supabase
      .from('ai_conversations')
      .select('id, created_at, updated_at, messages')
      .order('updated_at', { ascending: false })
      .limit(10);
    if (data) setConversations(data as Conv[]);
  }

  // Contexto que o Coach usa — só o que o app consegue afirmar (plano ativo, condições, memória).
  async function loadContext() {
    const [plan, cond, mem, dec] = await Promise.all([
      supabase.from('workout_plans').select('name').eq('is_active', true).limit(1).maybeSingle(),
      supabase.from('physical_conditions').select('id', { count: 'exact', head: true }).eq('active', true),
      supabase.from('athlete_memory').select('id', { count: 'exact', head: true }),
      supabase.from('coach_decisions').select('id, domain, decision, reason, created_at').order('created_at', { ascending: false }).limit(4),
    ]);
    setCtx({ plan: (plan.data as { name?: string } | null)?.name ?? null, conditions: cond.count ?? 0, memory: mem.count ?? 0 });
    if (!dec.error && dec.data) setDecisions(dec.data as Decision[]);
  }

  async function sendMessage(content: string) {
    if (!content.trim() || isLoading) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) { setOnline(false); return; }

    const userMessage: AIMessage = { role: 'user', content };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setFailedAsk(null);
    setIsLoading(true);

    try {
      const response = await fetch('/api/ai-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newMessages, conversationId, agentHint: wave6 ? (specialist ?? undefined) : detectAgent(content) }),
      });

      if (!response.ok) throw new Error('Falha ao conectar com o treinador');

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let assistantText = '';

      setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

      let streamDone = false;
      while (!streamDone) {
        const { value, done } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6).trim();
            if (data === '[DONE]') { streamDone = true; break; }
            try {
              const parsed = JSON.parse(data);
              if (parsed.error) throw new Error(parsed.error);
              if (Array.isArray(parsed.proposals)) {
                const idx = newMessages.length; // índice da mensagem do Coach que está chegando
                setProposalsByMsg((prev) => ({ ...prev, [idx]: parsed.proposals as CoachProposal[] }));
              }
              // A conversa gravada no servidor: sem isto cada envio abria uma conversa nova
              // e os cartões persistidos (CO-03) não achariam a conversa ao reabrir.
              if (typeof parsed.conversationId === 'string') setConversationId(parsed.conversationId);
              if (parsed.text) {
                assistantText += parsed.text;
                setMessages((prev) => {
                  const updated = [...prev];
                  updated[updated.length - 1] = { role: 'assistant', content: assistantText };
                  return updated;
                });
              }
            } catch (parseErr: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
              if (parseErr?.message && parseErr.message !== 'Stream failed') continue;
              if (parseErr?.message === 'Stream failed') throw parseErr;
            }
          }
        }
      }

      await loadConversations();
    } catch {
      // a pergunta fica guardada para "Tentar de novo"
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        const trimmed = last?.role === 'assistant' && !last.content ? prev.slice(0, -1) : prev;
        return trimmed[trimmed.length - 1]?.role === 'user' ? trimmed.slice(0, -1) : trimmed;
      });
      setFailedAsk(content);
    } finally {
      setIsLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  }

  function loadConversation(conv: Conv) {
    setConversationId(conv.id);
    setMessages(conv.messages);
    setProposalsByMsg({});
    setFailedAsk(null);
    setShowHistory(false);
    if (wave6) void rehydrateProposals(conv.id);
  }

  // CO-03: os cartões de ação voltam do banco com o status gravado (aplicada/recusada/aguardando).
  async function rehydrateProposals(convId: string) {
    try {
      const r = await fetch(`/api/coach-actions/proposals?conversationId=${encodeURIComponent(convId)}`);
      if (!r.ok) return;
      const d = await r.json();
      const list: Array<CoachProposal & { messageIndex: number | null }> = Array.isArray(d?.proposals) ? d.proposals : [];
      if (!list.length) return;
      const byMsg: Record<number, CoachProposal[]> = {};
      list.forEach((p) => {
        const idx = p.messageIndex ?? -1;
        if (idx < 0) return;
        (byMsg[idx] ??= []).push({ id: p.id, action: p.action, domain: p.domain, title: p.title, detail: p.detail, destructive: p.destructive, persisted: true, status: p.status });
      });
      setProposalsByMsg(byMsg);
    } catch { /* sem rede: os cartões voltam na próxima abertura */ }
  }

  function newConversation() {
    setConversationId(null);
    setMessages([]);
    setProposalsByMsg({});
    setFailedAsk(null);
    setShowHistory(false);
  }

  async function deleteConversation(id: string) {
    await supabase.from('ai_conversations').delete().eq('id', id);
    if (conversationId === id) newConversation();
    await loadConversations();
    toast.success('Conversa excluída');
  }

  async function clearAllHistory() {
    if (!(await confirm({ title: 'Apagar todas as conversas com o Coach?', description: 'Todo o histórico de conversas será apagado. Não dá para desfazer.', confirmLabel: 'Apagar tudo', destructive: true }))) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from('ai_conversations').delete().eq('user_id', user.id);
    newConversation();
    setConversations([]);
    toast.success('Histórico limpo');
  }

  const listProps = { conversations, activeId: conversationId, onOpen: loadConversation, onDelete: deleteConversation, onNew: newConversation, onClear: clearAllHistory };
  const chip = 'inline-flex items-center rounded-full border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-300';

  return (
    <div className="flex h-[calc(100dvh-11.5rem)] min-h-[420px] gap-4 md:h-[calc(100dvh-4rem)]">
      {/* Chat */}
      <section aria-label="Conversa com o Coach EDN" className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
        <header className="shrink-0 border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-edn-primary/15 text-edn-primary"><Bot className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-bold text-zinc-100">Coach EDN</h1>
              <p className="truncate text-[11px] text-zinc-500">{wave6 ? 'O Coach lê seus dados; os cálculos são do app' : 'Interpreta seus dados; os números vêm dos motores EDN'}</p>
            </div>
            <button type="button" onClick={() => setShowHistory(true)} className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-xs font-semibold text-zinc-200 lg:hidden">
              <History className="h-4 w-4" aria-hidden="true" />Conversas
            </button>
            <button type="button" onClick={newConversation} className="hidden min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-xs font-semibold text-zinc-200 lg:inline-flex">
              <Plus className="h-4 w-4" aria-hidden="true" />Nova conversa
            </button>
          </div>
          {ctx && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Contexto usado pelo Coach">
              {contextLabel && <span className={cn(chip, 'border-edn-primary/50 text-edn-primary')}>Veio de: {contextLabel}</span>}
              {wave6 && (
                <label className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                  <span className="sr-only">Especialista</span>
                  <select value={specialist ?? ''} onChange={(e) => setSpecialist((e.target.value || null) as AgentType | null)} aria-label="Escolher especialista (opcional)"
                    className="min-h-[32px] rounded-full border border-zinc-700 bg-zinc-950 px-2.5 text-[11px] text-zinc-300 focus:outline-none focus:ring-2 focus:ring-edn-primary">
                    <option value="">Especialista: automático</option>
                    {SPECIALISTS.map((id) => <option key={id} value={id}>{AGENT_CONFIGS[id].label}</option>)}
                  </select>
                </label>
              )}
              <span className={chip}>{ctx.plan ? `Plano ativo: ${ctx.plan.length > 28 ? ctx.plan.slice(0, 28) + '…' : ctx.plan}` : 'Sem plano ativo'}</span>
              {ctx.conditions > 0 && <span className={chip}>{ctx.conditions === 1 ? '1 restrição' : `${ctx.conditions} restrições`}</span>}
              {ctx.memory > 0 && <span className={chip}>{ctx.memory === 1 ? '1 nota na memória' : `${ctx.memory} notas na memória`}</span>}
            </div>
          )}
        </header>

        {/* Mensagens */}
        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {!online && (
            <div role="status" className="flex gap-3 rounded-xl border border-edn-warning/40 bg-edn-warning/10 p-3">
              <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-edn-warning" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-zinc-100">Coach precisa de internet</p>
                <p className="text-xs text-zinc-400">Sem conexão, as respostas da IA não funcionam. Treino, registros e números dos motores continuam disponíveis.</p>
              </div>
            </div>
          )}

          {messages.length === 0 && (
            <div className="mx-auto w-full max-w-xl space-y-3 py-2">
              <p className="text-sm text-zinc-400">Pergunte sobre treino, progressão, deload, nutrição ou cardio. O Coach usa o seu histórico e só altera algo no app depois que você confirmar.</p>
              {brief && (brief.greeting || brief.alert || brief.todayAction) && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
                  {brief.greeting && <p className="text-sm font-semibold text-zinc-100">{brief.greeting}</p>}
                  {brief.alert && <MarkdownText content={String(brief.alert)} className="mt-1 text-xs text-edn-warning" />}
                  {brief.todayAction && <MarkdownText content={String(brief.todayAction)} className="mt-1 text-xs text-zinc-300" />}
                </div>
              )}
              {central?.edn360 && (
                <button type="button" onClick={() => sendMessage(`Meu EDN 360 está em ${central.edn360.overall}/100 e o principal limitador é ${central.edn360.limiterLabel}. ${central.edn360.nextAction} Pode analisar e aplicar se fizer sentido?`)}
                  className="w-full rounded-xl border border-edn-primary/30 bg-edn-primary/10 p-3 text-left hover:bg-edn-primary/15">
                  <p className="text-xs font-bold text-edn-primary">Principal limitador: {central.edn360.limiterLabel} · EDN 360 {central.edn360.overall}/100</p>
                  <p className="mt-0.5 text-xs text-zinc-300">{central.edn360.nextAction}</p>
                </button>
              )}
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {[...(central?.notifications ?? []).slice(0, 2), ...(central?.alerts ?? []).slice(0, 2)].map((n: any, i: number) => (
                <button key={i} type="button" onClick={() => n.ask && sendMessage(n.ask)}
                  className={cn('w-full rounded-xl border p-3 text-left', n.severity === 'critico' ? 'border-edn-danger/40 bg-edn-danger/10' : n.severity === 'positivo' ? 'border-edn-success/30 bg-edn-success/10' : 'border-zinc-800 bg-zinc-950/40 hover:bg-zinc-800/60')}>
                  <p className="text-xs font-bold text-zinc-100">{n.title}</p>
                  <p className="mt-0.5 text-xs text-zinc-400">{n.body ?? n.reason} {n.action && <span className="text-zinc-300">{n.action}</span>}</p>
                </button>
              ))}
            </div>
          )}

          {messages.map((msg, i) => (
            msg.role === 'user' ? (
              <div key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-edn-primary px-4 py-2.5 text-sm text-edn-on-primary">
                <span className="whitespace-pre-wrap break-words">{msg.content}</span>
              </div>
            ) : (
              <div key={i} className="max-w-[92%] rounded-2xl rounded-bl-sm border border-zinc-800 bg-zinc-950/50 px-4 py-3 text-sm leading-relaxed text-zinc-100">
                {msg.content ? (
                  <CoachAnswer content={msg.content} proposals={proposalsByMsg[i] ?? []} structured={wave6} />
                ) : (
                  <div className="flex items-center gap-1 py-1" aria-label="Coach respondendo" title="pensando com seus dados">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-edn-primary" style={{ animationDelay: '0ms' }} />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-edn-primary" style={{ animationDelay: '150ms' }} />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-edn-primary" style={{ animationDelay: '300ms' }} />
                  </div>
                )}
              </div>
            )
          ))}

          {failedAsk && (
            <div role="alert" className="rounded-xl border border-edn-danger/40 bg-edn-danger/10 p-3">
              <p className="text-sm font-semibold text-zinc-100">Não consegui responder agora</p>
              <p className="text-xs text-zinc-400">Sua pergunta está guardada. Tente de novo em instantes.</p>
              <button type="button" onClick={() => sendMessage(failedAsk)} className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-edn-primary px-3 text-xs font-bold text-edn-on-primary">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Tentar de novo
              </button>
            </div>
          )}
        </div>

        {/* Sugestões + entrada */}
        <div className="shrink-0 border-t border-zinc-800 px-3 pb-3 pt-2">
          {messages.length === 0 && (
            <div className="-mx-3 mb-2 flex gap-2 overflow-x-auto px-3 pb-1" aria-label="Sugestões de pergunta">
              {QUICK_PROMPTS.map((qp) => (
                <button key={qp.label} type="button" onClick={() => sendMessage(qp.prompt)} disabled={!online || isLoading}
                  className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border border-zinc-700 px-3 text-xs text-zinc-200 hover:border-edn-primary/60 disabled:opacity-50">
                  {qp.label}
                </button>
              ))}
              <Link href="/app/treinos/importar" className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border border-zinc-700 px-3 text-xs text-zinc-200 hover:border-edn-primary/60">
                Importar ficha de treino
              </Link>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={fichaRef} type="file" accept="image/*,application/pdf" onChange={importFicha} className="hidden" />
            <button type="button" onClick={() => fichaRef.current?.click()} disabled={importingFicha || isLoading || !online} aria-label="Anexar ficha ou foto" title="Anexar ficha (foto ou PDF)"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-700 text-zinc-300 disabled:opacity-50">
              {importingFicha ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Paperclip className="h-4 w-4" aria-hidden="true" />}
            </button>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Mensagem para o Coach EDN"
              placeholder="Pergunte sobre treino, nutrição, cardio…"
              rows={1}
              disabled={isLoading || !online}
              className="max-h-32 min-h-[44px] min-w-0 flex-1 resize-none overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-edn-primary disabled:opacity-50"
            />
            <button type="button" onClick={() => sendMessage(input)} aria-label="Enviar mensagem" disabled={!input.trim() || isLoading || !online}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-edn-primary text-edn-on-primary disabled:opacity-50">
              {isLoading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </section>

      {/* Coluna lateral (desktop) */}
      <aside className="hidden w-72 shrink-0 flex-col gap-4 overflow-y-auto lg:flex" aria-label="Conversas e decisões">
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3">
          <ConversationList {...listProps} />
        </div>
        {decisions.length > 0 && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3">
            <h2 className="text-sm font-semibold text-zinc-100">Decisões recentes</h2>
            <ul className="mt-2 space-y-2.5">
              {decisions.map((d) => (
                <li key={d.id} className="flex gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-edn-success" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs text-zinc-200">{d.decision}</p>
                    <p className="text-[11px] text-zinc-500">{fmtDate(d.created_at)}{d.domain ? ` · ${d.domain}` : ''}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Link href="/app/evolucao" className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-zinc-700 text-sm font-semibold text-zinc-200 hover:bg-zinc-800/60">
          <FileText className="h-4 w-4" aria-hidden="true" />Relatório semanal (em Evolução)
        </Link>
      </aside>

      {/* Conversas (mobile/tablet) */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden" role="dialog" aria-modal="true" aria-label="Conversas">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowHistory(false)} aria-hidden="true" />
          <div className="relative max-h-[80dvh] space-y-2 overflow-y-auto rounded-t-2xl border-t border-zinc-800 bg-zinc-900 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex justify-end">
              <button type="button" onClick={() => setShowHistory(false)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <ConversationList {...listProps} />
            <Link href="/app/evolucao" className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 text-sm font-semibold text-zinc-200">
              <FileText className="h-4 w-4" aria-hidden="true" />Relatório semanal (em Evolução)
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
