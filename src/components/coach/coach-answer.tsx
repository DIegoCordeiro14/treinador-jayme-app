'use client';

// UX Onda 6 (17 CO-02): a resposta do Coach em três partes — Resumo → Recomendação → Ações (cartões),
// com a explicação ("Por quê") recolhida. O prompt pede essa estrutura; aqui ela é RENDERIZADA.
// Se a resposta não vier estruturada (resposta curta, agente antigo, cache), cai no Markdown de sempre.
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MarkdownText } from '@/components/ai/markdown-text';
import { ActionProposals, type CoachProposal } from '@/components/ai/action-proposals';

type SectionKey = 'resumo' | 'recomendacao' | 'porque' | 'acoes' | 'outro';

// Aceita o título sozinho na linha ("**Resumo**", "## Recomendação") ou com o texto na mesma linha ("**Resumo:** …").
const HEAD = /^\s*(?:#{1,4}\s*)?\**\s*(resumo|recomenda[çc][aã]o|por\s*qu[eê]|porqu[eê]|explica[çc][aã]o|a[çc][õo]es)\s*\**\s*:?\s*\**\s*(.*)$/i;
const PENDING_NOTE = /\n*\*\*\d+ altera[çc][aã]o(?:[õo]es)? aguardam?\s+sua confirma[çc][aã]o\*\*[^\n]*\n(?:- [^\n]*\n?)*/i;

function keyOf(h: string): SectionKey {
  const s = h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (s.startsWith('resumo')) return 'resumo';
  if (s.startsWith('recomenda')) return 'recomendacao';
  if (s.startsWith('acoes')) return 'acoes';
  return 'porque';
}

/** Separa o Markdown nas seções pedidas pelo prompt. `null` quando a estrutura não está lá. */
export function parseCoachSections(content: string): Record<SectionKey, string> | null {
  const out: Record<SectionKey, string> = { resumo: '', recomendacao: '', porque: '', acoes: '', outro: '' };
  let cur: SectionKey = 'outro';
  let found = 0;
  for (const line of content.split('\n')) {
    const m = line.match(HEAD);
    if (m) { cur = keyOf(m[1]); found++; if (m[2]?.trim()) out[cur] += (out[cur] ? '\n' : '') + m[2].trim(); continue; }
    out[cur] += (out[cur] ? '\n' : '') + line;
  }
  if (found < 2 || !out.resumo.trim() || !out.recomendacao.trim()) return null;
  return out;
}

export function CoachAnswer({ content, proposals, structured }: { content: string; proposals: CoachProposal[]; structured: boolean }) {
  const [openWhy, setOpenWhy] = useState(false);
  // Com cartões na tela, a nota textual "N alterações aguardam…" é redundante.
  const text = proposals.length ? content.replace(PENDING_NOTE, '').trimEnd() : content;
  const sections = structured ? parseCoachSections(text) : null;

  if (!sections) {
    return (
      <>
        <MarkdownText content={text} />
        <ActionProposals proposals={proposals} />
      </>
    );
  }

  const noAction = /nenhuma a[çc][aã]o necess[áa]ria/i.test(sections.recomendacao + sections.acoes);
  return (
    <div className="space-y-3">
      {sections.outro.trim() && <MarkdownText content={sections.outro.trim()} />}
      <section aria-label="Resumo">
        <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">Resumo</p>
        <MarkdownText content={sections.resumo.trim()} />
      </section>
      <section aria-label="Recomendação">
        <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">Recomendação</p>
        <MarkdownText content={sections.recomendacao.trim()} />
      </section>
      {proposals.length > 0 ? (
        <ActionProposals proposals={proposals} />
      ) : (
        <p className="text-xs text-zinc-500">{noAction ? 'Nenhuma ação necessária agora.' : (sections.acoes.trim() ? sections.acoes.trim() : 'Nenhuma ação proposta — nada foi alterado.')}</p>
      )}
      {sections.porque.trim() && (
        <div>
          <button type="button" onClick={() => setOpenWhy((v) => !v)} aria-expanded={openWhy}
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-edn-primary">
            Por quê <ChevronDown className={cn('h-4 w-4 transition-transform', openWhy && 'rotate-180')} aria-hidden="true" />
          </button>
          {openWhy && <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3"><MarkdownText content={sections.porque.trim()} /></div>}
        </div>
      )}
    </div>
  );
}
