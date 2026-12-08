'use client';
/**
 * Feed Social EDN — V6.5 Pilar 12
 * Strava dos Naturais: treinos, PRs, conquistas, evolução corporal, desafios.
 * Eventos publicados AUTOMATICAMENTE por triggers no Supabase.
 * Curtidas e comentários 100% persistidos no Supabase (sem localStorage).
 */
import { useEffect, useMemo, useState, useCallback } from 'react';
import { Dumbbell, TrendingUp, Trophy, Star, Zap, Heart, MessageCircle, Users, ChevronRight, Flame, Send, Crown } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, getInitials } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { toast } from 'sonner';

interface FeedComment {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles?: { name: string } | null;
}

interface FeedItem {
  id: string;
  user_id: string;
  type: string;
  data: Record<string, any>;
  created_at: string;
  profiles?: { name: string; avatar_url: string | null };
  likes: number;
  userLiked: boolean;
  commentsCount: number;
  comments: FeedComment[];
  commentsOpen: boolean;
}

interface RankEntry { user_id: string; xp_total: number; name: string; }

const TYPE_CONFIG: Record<string, { icon: React.ReactNode; color: string; bg: string; label: string }> = {
  workout_complete: { icon: <Dumbbell className="h-4 w-4" />, color: 'text-blue-400',   bg: 'bg-blue-400/10',   label: 'Treino concluído' },
  new_pr:          { icon: <TrendingUp className="h-4 w-4" />, color: 'text-green-400', bg: 'bg-green-400/10', label: 'Recorde' },
  achievement:     { icon: <Trophy className="h-4 w-4" />,     color: 'text-yellow-400',bg: 'bg-yellow-400/10',label: 'Conquista' },
  body_update:     { icon: <Star className="h-4 w-4" />,       color: 'text-purple-400',bg: 'bg-purple-400/10',label: 'Evolução corporal' },
  challenge_done:  { icon: <Zap className="h-4 w-4" />,        color: 'text-orange-400',bg: 'bg-orange-400/10',label: 'Desafio concluído' },
  join_team:       { icon: <Users className="h-4 w-4" />,      color: 'text-zinc-400',  bg: 'bg-zinc-400/10',  label: 'Entrou em equipe' },
  streak:          { icon: <Flame className="h-4 w-4" />,      color: 'text-red-400',   bg: 'bg-red-400/10',   label: 'Sequência' },
};

const LIKE_EMOJI = '❤️';

function headlineFor(item: FeedItem): { headline: string; detail: string } {
  const name = item.profiles?.name?.split(' ')[0] ?? 'Atleta';
  const d = item.data ?? {};
  switch (item.type) {
    case 'workout_complete':
      return {
        headline: `${name} concluiu ${d.workout_name ?? 'um treino'}`,
        detail: [d.volume_kg && `Volume: ${Math.round(d.volume_kg).toLocaleString('pt-BR')} kg`, d.duration_min && `${d.duration_min} min`].filter(Boolean).join(' · '),
      };
    case 'new_pr':
      return {
        headline: `${name} bateu um recorde em ${d.exercise_name ?? 'um exercício'}`,
        detail: [d.weight_kg && `${Number(d.weight_kg).toLocaleString('pt-BR')} kg`, d.improvement_pct && `+${d.improvement_pct}%`].filter(Boolean).join(' · '),
      };
    case 'achievement':
      return { headline: `${name} desbloqueou: ${d.icon ?? '🏆'} ${d.title ?? 'Conquista'}`, detail: d.description ?? '' };
    case 'body_update':
      return {
        headline: `${name} registrou evolução corporal`,
        // dado de saúde não vira conteúdo social: só o evento, nunca peso/gordura/músculo
        detail: 'Nova avaliação registrada',
      };
    case 'challenge_done':
      return { headline: `${name} completou o desafio: ${d.challenge_title ?? ''}`, detail: d.xp_reward ? `+${d.xp_reward} XP ganhos` : '' };
    case 'join_team':
      return { headline: `${name} entrou na equipe ${d.team_name ?? ''}`, detail: '' };
    case 'streak':
      return { headline: `${name} está em sequência de ${d.days ?? '?'} dias!`, detail: '🔥 Consistência é o maior diferencial.' };
    default:
      return { headline: `${name} teve atividade`, detail: '' };
  }
}

export default function FeedPage() {
  const supabase = useMemo(() => createClient(), []);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [ranking, setRanking] = useState<RankEntry[]>([]);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const PAGE_SIZE = 15;

  const loadFeed = useCallback(async (reset = false) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    setMyUserId(user.id);

    const offset = reset ? 0 : page * PAGE_SIZE;

    const { data: items } = await supabase
      .from('activity_feed')
      .select('id, user_id, type, data, created_at, profiles:profile_cards(name, avatar_url)')
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (!items) { setLoading(false); return; }

    // Curtidas e comentários — persistidos no Supabase
    const ids = items.map(i => i.id);
    const [{ data: reactions }, { data: commentRows }] = await Promise.all([
      ids.length ? supabase.from('activity_reactions').select('activity_id, user_id').in('activity_id', ids) : Promise.resolve({ data: [] as any[] }),
      ids.length ? supabase.from('activity_comments').select('id, activity_id, user_id, content, created_at, profiles:profile_cards(name)').in('activity_id', ids).order('created_at', { ascending: true }) : Promise.resolve({ data: [] as any[] }),
    ]);

    const likesById = new Map<string, { count: number; mine: boolean }>();
    (reactions ?? []).forEach((r: any) => {
      const e = likesById.get(r.activity_id) ?? { count: 0, mine: false };
      e.count += 1;
      if (r.user_id === user.id) e.mine = true;
      likesById.set(r.activity_id, e);
    });

    const commentsById = new Map<string, FeedComment[]>();
    (commentRows ?? []).forEach((c: any) => {
      const list = commentsById.get(c.activity_id) ?? [];
      list.push({ ...c, profiles: Array.isArray(c.profiles) ? c.profiles[0] : c.profiles });
      commentsById.set(c.activity_id, list);
    });

    const feedWithMeta = items.map(item => {
      const lk = likesById.get(item.id) ?? { count: 0, mine: false };
      const cm = commentsById.get(item.id) ?? [];
      return {
        ...item,
        profiles: Array.isArray(item.profiles) ? item.profiles[0] : item.profiles,
        likes: lk.count,
        userLiked: lk.mine,
        commentsCount: cm.length,
        comments: cm,
        commentsOpen: false,
      };
    }) as FeedItem[];

    if (reset) { setFeed(feedWithMeta); setPage(1); }
    else { setFeed(prev => [...prev, ...feedWithMeta]); setPage(p => p + 1); }
    setHasMore(items.length === PAGE_SIZE);
    setLoading(false);
  }, [page, supabase]);

  const loadRanking = useCallback(async () => {
    const { data } = await supabase
      .from('user_xp')
      .select('user_id, xp_total, profiles:profile_cards(name)')
      .order('xp_total', { ascending: false })
      .limit(3);
    if (data) {
      setRanking(data.map((r: any) => ({
        user_id: r.user_id,
        xp_total: r.xp_total ?? 0,
        name: (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles)?.name?.split(' ')[0] ?? 'Atleta',
      })));
    }
  }, [supabase]);

  useEffect(() => { loadFeed(true); loadRanking(); }, []);

  // ── Curtir / descurtir — Supabase (activity_reactions) ─────────────────────
  async function handleLike(itemId: string) {
    if (!myUserId) return;
    const item = feed.find(i => i.id === itemId);
    if (!item) return;

    // Otimista
    setFeed(prev => prev.map(i => i.id === itemId
      ? { ...i, userLiked: !i.userLiked, likes: Math.max(0, i.likes + (i.userLiked ? -1 : 1)) }
      : i));

    if (item.userLiked) {
      const { error } = await supabase.from('activity_reactions').delete().eq('activity_id', itemId).eq('user_id', myUserId);
      if (error) { toast.error('Não foi possível remover a curtida'); loadFeed(true); }
    } else {
      const { error } = await supabase.from('activity_reactions').insert({ activity_id: itemId, user_id: myUserId, emoji: LIKE_EMOJI });
      if (error) { toast.error('Não foi possível curtir'); loadFeed(true); }
    }
  }

  // ── Comentários — Supabase (activity_comments) ─────────────────────────────
  function toggleComments(itemId: string) {
    setFeed(prev => prev.map(i => i.id === itemId ? { ...i, commentsOpen: !i.commentsOpen } : i));
  }

  async function submitComment(itemId: string) {
    if (!myUserId) return;
    const content = (commentDrafts[itemId] ?? '').trim();
    if (!content) return;
    const { data, error } = await supabase
      .from('activity_comments')
      .insert({ activity_id: itemId, user_id: myUserId, content })
      .select('id, user_id, content, created_at')
      .single();
    if (error || !data) { toast.error('Não foi possível comentar'); return; }
    setCommentDrafts(p => ({ ...p, [itemId]: '' }));
    setFeed(prev => prev.map(i => i.id === itemId
      ? { ...i, comments: [...i.comments, { ...data, profiles: { name: 'Você' } }], commentsCount: i.commentsCount + 1, commentsOpen: true }
      : i));
  }

  const aside = (
    <aside className="space-y-3" aria-label="Resumo da comunidade">
      {ranking.length > 0 && (
        <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Crown className="h-4 w-4 text-amber-400" aria-hidden="true" /> Mais XP na comunidade
            </h2>
            <Link href="/app/ranking" className="inline-flex min-h-[44px] items-center gap-0.5 text-xs text-zinc-400 hover:text-zinc-200">
              Ranking <ChevronRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
          <ol className="space-y-1.5">
            {ranking.map((r, i) => (
              <li key={r.user_id} className="flex items-center gap-3 rounded-lg border border-zinc-800 px-3 py-2">
                <span className="w-6 text-sm font-bold text-zinc-400">{i + 1}º</span>
                <span className={cn('min-w-0 flex-1 truncate text-sm', r.user_id === myUserId ? 'font-semibold text-edn-primary' : 'text-zinc-200')}>{r.user_id === myUserId ? 'Você' : r.name}</span>
                <span className="text-xs tabular-nums text-zinc-400">{r.xp_total.toLocaleString('pt-BR')} XP</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {feed.length > 0 && (
        <section className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-center" aria-label="Nas publicações carregadas">
          {[
            { label: 'Publicações', value: feed.length },
            { label: 'Recordes', value: feed.filter(f => f.type === 'new_pr').length },
            { label: 'Conquistas', value: feed.filter(f => f.type === 'achievement').length },
          ].map(s => (
            <div key={s.label}>
              <p className="text-lg font-bold tabular-nums text-zinc-100">{s.value}</p>
              <p className="text-[11px] text-zinc-400">{s.label}</p>
            </div>
          ))}
        </section>
      )}
    </aside>
  );

  return (
    <div className="space-y-4 animate-in fade-in-0 duration-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Feed</h1>
          <p className="mt-0.5 text-sm text-zinc-400">Treinos, recordes e conquistas da comunidade, publicados automaticamente.</p>
        </div>
        <Button asChild variant="outline" className="min-h-[44px] shrink-0 gap-1.5">
          <Link href="/app/equipes" className="inline-flex flex-row items-center whitespace-nowrap"><Users className="h-4 w-4" aria-hidden="true" /> Equipes</Link>
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,720px)_minmax(0,1fr)]">
        <div className="min-w-0">
          {loading ? (
            <div className="space-y-3" aria-busy="true">
              {[...Array(4)].map((_, i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-zinc-800" />)}
            </div>
          ) : feed.length === 0 ? (
            <section className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-10 text-center" aria-label="Feed vazio">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300" aria-hidden="true"><Users className="h-6 w-6" /></span>
              <p className="mt-3 font-semibold text-zinc-100">Nada no feed ainda</p>
              <p className="mt-1 text-sm text-zinc-400">Entre numa equipe para ver os treinos, recordes e conquistas dos colegas. Os seus treinos também aparecem aqui.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button asChild className="min-h-[44px] gap-1.5"><Link href="/app/equipes"><Users className="h-4 w-4" aria-hidden="true" />Ver equipes</Link></Button>
                <Button asChild variant="outline" className="min-h-[44px] gap-1.5"><Link href="/app/treinos"><Dumbbell className="h-4 w-4" aria-hidden="true" />Treinos</Link></Button>
              </div>
            </section>
          ) : (
            <ul className="space-y-3" aria-label="Publicações">
              {feed.map(item => {
                const cfg = TYPE_CONFIG[item.type] ?? TYPE_CONFIG.workout_complete;
                const { headline, detail } = headlineFor(item);
                const first = item.profiles?.name?.split(' ')[0] ?? 'Atleta';
                const isMe = item.user_id === myUserId;
                const action = headline.startsWith(first + ' ') ? headline.slice(first.length + 1) : headline;
                const timeAgo = formatDistanceToNow(parseISO(item.created_at), { locale: ptBR, addSuffix: true });
                return (
                  <li key={item.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                    <div className="flex items-start gap-3">
                      <Avatar className="h-9 w-9 shrink-0">
                        <AvatarImage src={item.profiles?.avatar_url ?? undefined} alt="" />
                        <AvatarFallback className={cn('text-xs', cfg.bg, cfg.color)}>{getInitials(item.profiles?.name ?? 'Atleta')}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-snug text-zinc-100">
                          <b className={cn('font-semibold', isMe && 'text-edn-primary')}>{isMe ? 'Você' : first}</b> <span className="text-zinc-300">{action}</span>
                        </p>
                        {detail && <p className="mt-0.5 text-xs text-zinc-400">{detail}</p>}
                        <p className="mt-0.5 text-[11px] text-zinc-500">{timeAgo}</p>
                      </div>
                      <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', cfg.bg, cfg.color)}>
                        <span aria-hidden="true">{cfg.icon}</span><span className="hidden sm:inline">{cfg.label}</span><span className="sr-only sm:hidden">{cfg.label}</span>
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleLike(item.id)}
                        aria-pressed={item.userLiked}
                        aria-label={`Curtir (${item.likes})`}
                        className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors', item.userLiked ? 'border-red-400/40 bg-red-400/10 text-red-400' : 'border-zinc-700 text-zinc-300 hover:text-red-400')}
                      >
                        <Heart className={cn('h-4 w-4', item.userLiked && 'fill-current')} aria-hidden="true" />{item.likes}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleComments(item.id)}
                        aria-expanded={item.commentsOpen}
                        aria-label={`Comentários (${item.commentsCount})`}
                        className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors', item.commentsOpen ? 'border-blue-400/40 bg-blue-400/10 text-blue-400' : 'border-zinc-700 text-zinc-300 hover:text-blue-400')}
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />{item.commentsCount}
                      </button>
                    </div>

                    {item.commentsOpen && (
                      <div className="mt-3 space-y-2.5 border-t border-zinc-800 pt-3">
                        {item.comments.length === 0 && <p className="text-xs text-zinc-400">Nenhum comentário ainda.</p>}
                        {item.comments.map(c => (
                          <p key={c.id} className="break-words text-sm leading-relaxed text-zinc-300">
                            <b className="font-semibold text-zinc-100">{c.user_id === myUserId ? 'Você' : (c.profiles?.name?.split(' ')[0] ?? 'Atleta')}</b> {c.content}
                          </p>
                        ))}
                        <div className="flex items-center gap-2 pt-1">
                          <label htmlFor={`cm-${item.id}`} className="sr-only">Escrever comentário</label>
                          <input
                            id={`cm-${item.id}`}
                            value={commentDrafts[item.id] ?? ''}
                            onChange={e => setCommentDrafts(p => ({ ...p, [item.id]: e.target.value }))}
                            onKeyDown={e => { if (e.key === 'Enter') submitComment(item.id); }}
                            placeholder="Comentar…"
                            className="h-11 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary"
                          />
                          <Button type="button" onClick={() => submitComment(item.id)} disabled={!(commentDrafts[item.id] ?? '').trim()} className="min-h-[44px] shrink-0 gap-1.5">
                            <Send className="h-4 w-4" aria-hidden="true" />Enviar
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!loading && feed.length > 0 && hasMore && (
            <Button type="button" variant="ghost" onClick={() => loadFeed(false)} className="mt-3 min-h-[44px] w-full gap-1">
              Carregar mais <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        {aside}
      </div>
    </div>
  );
}
