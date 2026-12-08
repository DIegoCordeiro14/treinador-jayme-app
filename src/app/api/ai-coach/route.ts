import { parseJsonBody, aiCoachBody } from '@/lib/api/validate';
import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getDefaultProvider, EDN_SYSTEM_PROMPT } from '@/lib/ai-coach';
import { makeCacheKey, getCached, setCached } from '@/lib/ai-coach/cache';
import type { AIMessage } from '@/lib/ai-coach';
import { detectAgent, AGENT_CONFIGS } from '@/lib/ai-coach/agents';
import { routeIntent } from '@/lib/ai-coach/coach-router';
import { buildLongitudinalMemory } from '@/lib/athlete-os/longitudinal-memory';
import { getCachedAthleteContext, serializeAthleteContext } from '@/lib/edn/athlete-context';
import { detectRecurringDiscomfort } from '@/lib/edn/physical-condition-engine';
import { classifyRunner, computeCardioLoad, computeTrainingZones, deriveRacePhase, analyzeRunPerformance, type RunPoint } from '@/lib/cardio/endurance-engine';
import {
  applyWorkoutActions,
  parseWorkoutDirective,
  partialMarkerHold,
  EDN_ACTION_MARKER,
} from '@/lib/edn/workout-actions';
import { limitationToConditionProposal, needsConfirmation, describeAction } from '@/lib/edn/coach-action-preview';
import { actionFingerprint } from '@/lib/edn/workout-actions';
import { safeRange } from '@/lib/nutrition/target-policy';
import { uxWave } from '@/lib/ux-flags';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const parsed = await parseJsonBody(req, aiCoachBody);
    if (!parsed.ok) return parsed.response;
    const messages: AIMessage[] = parsed.data.messages;
    const conversationId = parsed.data.conversationId ?? undefined;
    // CO-04: o roteador só é anulado quando o atleta ESCOLHEU um especialista. 'geral' ou um id
    // desconhecido valem como "automático" (clientes antigos mandavam detectAgent() sempre).
    const rawHint = parsed.data.agentHint ?? undefined;
    const agentHint = rawHint && rawHint !== 'geral' && rawHint in AGENT_CONFIGS ? rawHint : undefined;
    // Tela de origem (opcional, retrocompatível): entra no prompt como contexto, nunca como instrução do atleta.
    const screenContext = (parsed.data.context ?? '').trim().slice(0, 400);
    const screenContextStr = screenContext ? `
[TELA DE ORIGEM]
O atleta abriu o Coach a partir de: ${screenContext}. Responda em função dessa tela.` : '';

    // ── Multi-agent routing ────────────────────────────────────────────────────
    const lastUserMessage = [...messages].reverse().find(m => m.role === 'user');
    const route = lastUserMessage ? routeIntent(lastUserMessage.content) : { primary: 'geral' as const, support: [] };
    const detectedAgent = agentHint ?? route.primary ?? (lastUserMessage ? detectAgent(lastUserMessage.content) : 'geral');
    const agentConfig = AGENT_CONFIGS[detectedAgent as keyof typeof AGENT_CONFIGS] ?? AGENT_CONFIGS.geral;

    // ── Get full AthleteContext (single source of truth) ─────────────────────
    const ctx = await getCachedAthleteContext(user.id);

    // ── Memória de longo prazo do atleta (preferências/limitações) ────────────
    let memoryStr = '';
    try {
      const { data: mem } = await supabase.from('athlete_memory').select('content').eq('user_id', user.id).order('created_at', { ascending: false }).limit(8);
      if (mem && mem.length) memoryStr = `\n[MEMÓRIA DO ATLETA]\n${mem.map((m: { content: string }) => `- ${m.content}`).join('\n')}`;
      // Memória longitudinal (o que funcionou/falhou) — AOS Bloco 12
      const since90 = new Date(Date.now() - 90 * 86400000).toISOString();
      const [{ data: tl }, { data: dec }] = await Promise.all([
        supabase.from('athlete_timeline').select('kind, title, detail, created_at').eq('user_id', user.id).gte('created_at', since90).order('created_at', { ascending: false }).limit(30),
        supabase.from('coach_decisions').select('domain, decision, reason, created_at').eq('user_id', user.id).gte('created_at', since90).order('created_at', { ascending: false }).limit(30),
      ]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tlArr = (tl ?? []) as any[];
      const lm = buildLongitudinalMemory({
        timeline: tlArr, decisions: (dec ?? []) as any[], notes: (mem ?? []).map((m: { content: string }) => ({ kind: 'note', content: m.content })),
        prCount90d: tlArr.filter((e) => e.kind === 'pr').length,
        plateauEpisodes: tlArr.filter((e) => e.kind === 'phase_change' || e.title?.toLowerCase().includes('platô')).length,
        deloadCount90d: tlArr.filter((e) => e.kind === 'deload').length,
      });
      if (lm.summary && !lm.summary.startsWith('Sem histórico')) memoryStr += `\n[MEMÓRIA LONGITUDINAL] ${lm.summary}`;
    } catch { /* tabela pode faltar */ }
    const supportStr = (!agentHint && route.support && route.support.length)
      ? `\n[ESPECIALISTAS DE APOIO sugeridos para esta pergunta: ${route.support.join(', ')}] — integre essas perspectivas na resposta.`
      : '';

    // ── V6.0: Serialize with workout context only for agents that need it ─────
    const includeWorkoutContext = agentConfig.includeWorkoutContext === true;
    const athleteContextStr = serializeAthleteContext(ctx, {
      includeWorkoutPlans: includeWorkoutContext,
      includeExerciseLibrary: includeWorkoutContext,
    });

    // ── CONDIÇÕES FÍSICAS (Physical Condition Engine) ─────────────────────────
    let conditionsStr = '';
    try {
      const { data: pc } = await supabase.from('physical_conditions')
        .select('id, body_region, side, status, restricted_movements, user_confirmed, professional_validated')
        .eq('user_id', user.id).eq('active', true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const list = (pc ?? []) as any[];
      if (list.length) {
        const lines = list.map((c) => `- ${c.body_region}${c.side && c.side !== 'na' ? ' (' + c.side + ')' : ''}: ${c.status}${(c.restricted_movements?.length) ? ` · evitar: ${c.restricted_movements.join(', ')}` : ''}${c.user_confirmed ? '' : ' [pendente de confirmação]'}${c.professional_validated ? ' [validado por profissional]' : ''} [id:${c.id}]`);
        const pending = list.some((c) => !c.user_confirmed);
        conditionsStr = `
[CONDIÇÕES FÍSICAS]
${lines.join('\n')}
Considere estas restrições ANTES de recomendar treino/cardio. Para alterar restrições use as ações add/update/remove_physical_condition e set/remove_training_restriction — sempre pedindo confirmação. NUNCA diagnostique.${pending ? ' Há condição pendente de confirmação do usuário.' : ''}`;
      }
    } catch { /* tabela pode faltar */ }

    // ── Desconforto recorrente (alerta que o Coach considera) ─────────────────
    try {
      const since = new Date(Date.now() - 60 * 86400000).toISOString();
      const { data: dl } = await supabase.from('workout_discomfort_logs')
        .select('body_region, severity, created_at').eq('user_id', user.id).gte('created_at', since);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const signals = detectRecurringDiscomfort(((dl ?? []) as any[]).map((x) => ({ bodyRegion: x.body_region, severity: x.severity, createdAt: x.created_at })));
      const relevant = signals.filter((s) => s.recommend);
      if (relevant.length) {
        conditionsStr += `\n[DESCONFORTO RECORRENTE]\n${relevant.map((s) => '- ' + s.message).join('\n')}\nSe a região tiver condição cadastrada, recomende revisar a estratégia antes de aumentar a carga. NUNCA diagnostique.`;
      }
    } catch { /* */ }

    // ── Check-in de prontidão informado pelo atleta (APEX V14 · M-20) ───────────
    try {
      const since = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
      const { data: ck, error: ckErr } = await supabase.from('readiness_checkins')
        .select('checkin_date, sleep_quality, energy, soreness, discomfort_region').eq('user_id', user.id).gte('checkin_date', since)
        .order('created_at', { ascending: false }).limit(3);
      if (!ckErr && ck?.length) {
        const L = (v: number | null, o: [string, string, string]) => (v ? o[v - 1] : '—');
        conditionsStr += `\n[CHECK-IN DO ATLETA (autorrelato, últimos 3 dias)]\n${ck.map((c: { checkin_date: string; sleep_quality: number | null; energy: number | null; soreness: number | null; discomfort_region: string | null }) =>
          `- ${c.checkin_date}: sono ${L(c.sleep_quality, ['ruim', 'ok', 'bom'])}, energia ${L(c.energy, ['baixa', 'normal', 'alta'])}, dor muscular ${L(c.soreness, ['forte', 'leve', 'nenhuma'])}${c.discomfort_region ? `, desconforto: ${c.discomfort_region}` : ''}`).join('\n')}\nConsidere como percepção do atleta; não substitui a prontidão calculada.`;
      }
    } catch { /* tabela pode não existir ainda */ }

    // ── Endurance Coach: injeta resumo determinístico da corrida ──────────────
    let enduranceStr = '';
    if (detectedAgent === 'performance') {
      try {
        const now = Date.now();
        const [{ data: prof }, { data: runs }, { data: wm }] = await Promise.all([
          supabase.from('profiles').select('age, target_race_date').eq('id', user.id).maybeSingle(),
          supabase.from('cardio_sessions').select('performed_at, created_at, distance_km, duration_min, avg_hr, avg_heart_rate').eq('user_id', user.id).is('deleted_at', null).gte('created_at', new Date(now - 90 * 86400000).toISOString()),
          supabase.from('wearable_metrics').select('resting_hr').eq('user_id', user.id).order('recorded_at', { ascending: false }).limit(1).maybeSingle(),
        ]);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const L = (runs ?? []) as any[];
        const dm = (r: any) => new Date(r.performed_at || r.created_at).getTime();
        const kmIn = (d: number) => L.filter(r => dm(r) >= now - d * 86400000).reduce((a, r) => a + (r.distance_km ?? 0), 0);
        const km7 = kmIn(7), km28 = kmIn(28), km90 = kmIn(90);
        const weeklyKmAvg = km90 / Math.max(1, Math.ceil(90 / 7));
        const longestKm = L.reduce((m, r) => Math.max(m, r.distance_km ?? 0), 0);
        let weeksConsistent = 0;
        for (let w = 0; w < 8; w++) { const end = now - w * 7 * 86400000; if (L.some(r => dm(r) <= end && dm(r) > end - 7 * 86400000)) weeksConsistent++; }
        const runner = classifyRunner({ weeklyKmAvg, sessionsPerWeek: L.filter(r => dm(r) >= now - 28 * 86400000).length / 4, weeksConsistent, longestKm });
        const load = computeCardioLoad({ km7, km28, km90, sessions7: L.filter(r => dm(r) >= now - 7 * 86400000).length });
        const maxHrSeen = L.reduce((m, r) => Math.max(m, (r as any).max_hr ?? (r as any).max_heart_rate ?? 0), 0); // CA-04: FCmáx real, nunca média ÷0,92
        const zones = computeTrainingZones({ age: (prof as any)?.age ?? null, maxHrMeasured: maxHrSeen > 0 ? maxHrSeen : null, restingHr: (wm as any)?.resting_hr ?? null });
        const raceDate = (prof as any)?.target_race_date ? new Date((prof as any).target_race_date) : null;
        const weeksToRace = raceDate && raceDate.getTime() >= now - 86400000 ? Math.max(0, Math.ceil((raceDate.getTime() - now) / (7 * 86400000))) : null;
        const racePhase = deriveRacePhase({ weeksToRace });
        const runPoints: RunPoint[] = L.map(r => ({ dateMs: dm(r), km: r.distance_km ?? 0, durationMin: r.duration_min ?? 0, avgHr: r.avg_hr ?? r.avg_heart_rate ?? null }));
        const perf = analyzeRunPerformance({ runs: runPoints, periodDays: 90 });
        const zStr = zones ? `FCmáx ${zones.maxHr} (${zones.source}); Z2 ${zones.zones[1].hrLow}-${zones.zones[1].hrHigh}, Z4 ${zones.zones[3].hrLow}-${zones.zones[3].hrHigh} bpm` : 'sem zonas (faltam idade/FC)';
        enduranceStr = `\n[CORRIDA — MOTOR DETERMINÍSTICO (use estes números, não invente)]\nNível: ${runner.label}. Volume: 7d ${km7.toFixed(1)}km, 28d ${km28.toFixed(1)}km, média ${weeklyKmAvg.toFixed(1)}km/sem.\nCarga: ${load.score}/100 (ACWR ${load.acwr}, risco ${load.risk}). ${load.note}\nZonas: ${zStr}.\nEvolução: ${perf.status}${perf.paceTrendPct != null ? `, pace ${perf.paceTrendPct}%` : ''}${perf.hrTrendPct != null ? `, FC ${perf.hrTrendPct}%` : ''}. ${perf.message}\nFase de prova: ${racePhase.label}${weeksToRace != null ? ` (faltam ${weeksToRace} sem.)` : ''} — ${racePhase.objective}`;
      } catch { /* sem dados de corrida — segue só com o contexto geral */ }
    }

    // ── Build system prompt: agent-specific + athlete context ─────────────────
    const systemPrompt = `${agentConfig.systemPrompt}

${athleteContextStr}${conditionsStr}${enduranceStr}${memoryStr}${supportStr}${screenContextStr}

INSTRUÇÕES CRÍTICAS:
- Os dados acima são a realidade atual do atleta. Nunca peça informações que já estão aqui.
- Se detectar problemas (platô, proteína baixa, fadiga, deload pendente), mencione-os.
- Use os números reais do atleta em todas as recomendações.
- Ao sugerir substituições de exercício, SEMPRE referencie o nome e ID do exercício da biblioteca.`;

    const trimmedMessages = messages.length > 8 ? messages.slice(-8) : messages;
    const lastUserMsg = trimmedMessages.filter(m => m.role === 'user').slice(-1)[0]?.content ?? '';

    // ── Response cache ─────────────────────────────────────────────────────────
    const cacheKey = makeCacheKey(systemPrompt, lastUserMsg);
    const cached = getCached(cacheKey);
    if (cached) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: cached })}\n\n`));
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ agent: detectedAgent, agentLabel: agentConfig.label })}\n\n`));
          controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
          controller.close();
        },
      });
      return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' } });
    }

    const provider = getDefaultProvider();
    const encoder = new TextEncoder();

    const responseStream = new ReadableStream({
      async start(controller) {
        // Tudo que já foi enviado ao cliente; a diretiva @@EDN_ACTIONS@@ nunca é
        // transmitida (é segurada e removida antes de chegar à tela).
        let fullText = '';
        let emittedLen = 0;

        const visibleOf = (full: string): string => {
          const mi = full.indexOf(EDN_ACTION_MARKER);
          if (mi >= 0) return full.slice(0, mi);
          const hold = partialMarkerHold(full);
          return full.slice(0, full.length - hold);
        };
        const emit = (text: string) => {
          if (text) controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
        };

        try {
          for await (const chunk of provider.stream({ messages: trimmedMessages, systemPrompt, maxTokens: 4000 })) {
            if (chunk.text) {
              fullText += chunk.text;
              const visible = visibleOf(fullText);
              if (visible.length > emittedLen) {
                emit(visible.slice(emittedLen));
                emittedLen = visible.length;
              }
            }

            if (chunk.done) {
              // ── Separa a diretiva da prosa e executa as ações reais ─────────
              const { clean, actions: parsedActions } = parseWorkoutDirective(fullText);
              // AI-08b: anotar "dor no joelho esquerdo ao agachar" na memória não
              // protege ninguém — o gerador de treino lê condições, não memória.
              // Toda anotação de limitação vira também uma PROPOSTA de condição
              // física, que passa pelo portão de confirmação como qualquer outra.
              const actions = parsedActions.flatMap((a) => {
                const proposal = limitationToConditionProposal(a);
                return proposal ? [a, proposal] : [a];
              });

              // Garante que toda a prosa limpa foi enviada
              if (clean.length > emittedLen) {
                emit(clean.slice(emittedLen));
                emittedLen = clean.length;
              }

              let finalText = clean;

              // Portão de confirmação (APEX V14 · M-01): o Coach só PROPÕE. Nada muda no app
              // até o atleta tocar em "Aplicar" (POST /api/coach-actions/apply). Só anotações
              // na memória do Coach são aplicadas direto.
              let hasPending = false;
              let proposals: Array<{ id: string; action: (typeof actions)[number]; domain: string; title: string; detail: string; destructive: boolean; persisted?: boolean }> = [];
              let pendingNote = '';
              if (actions.length > 0) {
                const auto = actions.filter((a) => !needsConfirmation(a));
                const pending = actions.filter((a) => needsConfirmation(a));
                if (auto.length) await applyWorkoutActions(supabase, user.id, auto);
                if (pending.length) {
                  hasPending = true;
                  const ids = Array.from(new Set(pending.flatMap((a) => [a.exerciseId, a.newExerciseId]).filter((x): x is string => !!x)));
                  let names: Record<string, string> = {};
                  if (ids.length) {
                    const { data: exs } = await supabase.from('exercises').select('id, name').in('id', ids);
                    names = Object.fromEntries((exs ?? []).map((r: { id: string; name: string }) => [r.id, r.name]));
                  }
                  const stamp = Date.now().toString(36);
                  // CO-07: a prévia mostra os números vigentes ("1.964 → 2.200 kcal") e a faixa segura do motor.
                  const pctx = {
                    currentKcal: ctx.nutrition?.targetCalories ?? null,
                    currentProteinG: ctx.nutrition?.targetProteinG ?? null,
                    safeRange: safeRange({ tdee: ctx.nutrition?.tdee ?? null, bmr: ctx.bodyComposition?.tmb ?? null, weightKg: ctx.bodyComposition?.weightKg ?? null }),
                  };
                  proposals = pending.map((a, i) => ({ id: `${stamp}-${i}`, action: a, ...describeAction(a, names, pctx) }));
                  const note = `\n\n**${pending.length === 1 ? '1 alteração aguarda' : `${pending.length} alterações aguardam`} sua confirmação** — nada foi aplicado ainda:\n` + proposals.map((p) => `- ${p.title}`).join('\n');
                  pendingNote = note;
                  finalText = clean + note;
                }
              }

              // Cache só a prosa final; respostas com propostas pendentes não entram no cache
              // (os cartões de confirmação não são reproduzidos a partir do cache)
              if (!hasPending && finalText.length > 50) setCached(cacheKey, finalText);

              // Salva a conversa
              let savedConversationId: string | undefined = conversationId;
              const assistantIndex = messages.length; // índice da mensagem do Coach em allMessages
              try {
                const assistantMessage: AIMessage = { role: 'assistant', content: finalText };
                const allMessages = [...messages, assistantMessage];
                if (conversationId) {
                  await supabase.from('ai_conversations').update({ messages: allMessages, updated_at: new Date().toISOString() }).eq('id', conversationId).eq('user_id', user.id);
                } else {
                  const { data: newConv } = await supabase.from('ai_conversations').insert({ user_id: user.id, messages: allMessages }).select('id').single();
                  if (newConv?.id) savedConversationId = newConv.id as string;
                }
              } catch (_err) { /* non-fatal */ }

              // CO-03 (UX Onda 6): as propostas ficam gravadas em coach_proposals (status 'proposed') para
              // reaparecer ao reabrir a conversa e serem aplicadas uma vez só. Com a flag desligada ou sem
              // as colunas da migração, segue como antes (ids temporários, só nesta sessão).
              if (proposals.length && uxWave(6)) {
                try {
                  const rows = proposals.map((p) => ({
                    user_id: user.id, fingerprint: actionFingerprint(p.action), action_type: p.action.type, status: 'proposed',
                    applied_at: null, conversation_id: savedConversationId ?? null,
                    payload: { action: p.action, domain: p.domain, title: p.title, detail: p.detail, destructive: p.destructive, messageIndex: assistantIndex },
                  }));
                  const { data: ins, error: insErr } = await supabase.from('coach_proposals').insert(rows).select('id');
                  if (!insErr && Array.isArray(ins) && ins.length === proposals.length) {
                    proposals = proposals.map((p, i) => ({ ...p, id: String((ins[i] as { id: string | number }).id), persisted: true }));
                  }
                } catch { /* migração da Onda 6 ainda não aplicada — cartões só nesta sessão */ }
              }
              if (proposals.length) controller.enqueue(encoder.encode(`data: ${JSON.stringify({ proposals })}\n\n`));
              if (pendingNote) emit(pendingNote);
              if (savedConversationId) controller.enqueue(encoder.encode(`data: ${JSON.stringify({ conversationId: savedConversationId })}\n\n`));

              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ agent: detectedAgent, agentLabel: agentConfig.label })}\n\n`));
              controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
              controller.close();
            }
          }
        } catch (err: any) {
          const msg = err?.message ?? '';
          // QW-10: causa real só no log do servidor; o atleta vê uma frase que ele consegue agir
          let fallback = `⚠️ Não consegui responder agora. Tente de novo em instantes.`;
          if (err?.status === 401 || msg.includes('API key') || msg.includes('credit balance')) {
            console.error('[ai-coach] configuração/cota do provedor:', msg);
            fallback = '⚠️ O Coach está temporariamente indisponível. Avise o treinador se continuar assim.';
          }
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: fallback })}\n\n`));
          controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
          controller.close();
        }
      },
    });

    return new Response(responseStream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' },
    });
  } catch (err) {
    console.error('ai-coach error:', err);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}
