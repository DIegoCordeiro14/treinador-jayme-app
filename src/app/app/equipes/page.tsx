'use client';

import { useEffect, useState } from 'react';
import { Users, Plus, LogIn, Copy, Check, Crown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { cn, getInitials } from '@/lib/utils';

interface Team {
  id: string;
  name: string;
  description: string;
  invite_code: string;
  max_members: number;
  total_xp: number;
  is_public: boolean;
  created_by: string;
  member_count?: number;
  is_member?: boolean;
}

interface Member { user_id: string; role: string | null; name: string; avatar_url: string | null }

const fmt = (n: number) => (n ?? 0).toLocaleString('pt-BR');
const ROLE_LABEL: Record<string, string> = { owner: 'administrador', admin: 'administrador', member: 'membro' };

export default function EquipesPage() {
  const supabase = createClient();
  const confirm = useConfirm();
  const [teams, setTeams] = useState<Team[]>([]);
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [members, setMembers] = useState<Record<string, Member[]>>({});
  const [myId, setMyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '' });
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    setMyId(user.id);

    const [{ data: publicTeams }, { data: myMemberships }] = await Promise.all([
      supabase.from('teams').select('*, team_members(count)').eq('is_public', true).order('total_xp', { ascending: false }).limit(20),
      supabase.from('team_members').select('team_id').eq('user_id', user.id),
    ]);

    const myTeamIds = new Set((myMemberships ?? []).map((m: { team_id: string }) => m.team_id));
    const mapTeam = (t: Record<string, unknown>) => ({
      ...t,
      member_count: (t.team_members as { count: number }[])?.[0]?.count ?? 0,
      is_member: myTeamIds.has(t.id as string),
    }) as Team;
    const mapped = (publicTeams ?? []).map(mapTeam);

    // equipes privadas em que estou também entram em "Minhas equipes"
    let mine = mapped.filter((t) => t.is_member);
    const missing = Array.from(myTeamIds).filter((id) => !mine.some((t) => t.id === id));
    if (missing.length) {
      const { data: extra } = await supabase.from('teams').select('*, team_members(count)').in('id', missing);
      mine = [...mine, ...(extra ?? []).map(mapTeam)];
    }

    setTeams(mapped);
    setMyTeams(mine);
    setLoading(false);

    // membros das minhas equipes (se a política permitir a leitura; senão fica só a contagem)
    if (mine.length) {
      const { data: mem } = await supabase.from('team_members').select('team_id, user_id, role').in('team_id', mine.map((t) => t.id));
      const ids = Array.from(new Set((mem ?? []).map((m: { user_id: string }) => m.user_id)));
      const { data: cards } = ids.length ? await supabase.from('profile_cards').select('id, name, avatar_url').in('id', ids) : { data: [] };
      const byId = new Map((cards ?? []).map((c: { id: string; name: string; avatar_url: string | null }) => [c.id, c]));
      const grouped: Record<string, Member[]> = {};
      for (const m of (mem ?? []) as { team_id: string; user_id: string; role: string | null }[]) {
        const c = byId.get(m.user_id);
        (grouped[m.team_id] ??= []).push({ user_id: m.user_id, role: m.role, name: c?.name ?? 'Atleta', avatar_url: c?.avatar_url ?? null });
      }
      setMembers(grouped);
    }
  }

  async function createTeam() {
    if (!createForm.name.trim() || creating) return; // O-D10: sem duplo envio
    setCreating(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: team, error } = await supabase
        .from('teams')
        .insert({ name: createForm.name, description: createForm.description, created_by: user.id })
        .select()
        .single();

      if (error) { console.error('[equipes] create', error); toast.error('Não foi possível criar a equipe. Tente de novo.'); return; }

      // entra como dono
      const { error: memErr } = await supabase.from('team_members').insert({ team_id: team.id, user_id: user.id, role: 'owner' });
      if (memErr) { console.error('[equipes] owner', memErr); toast.error('A equipe foi criada, mas não deu para registrar você como administrador. Entre com o código.'); }
      else toast.success('Equipe criada');
      setShowCreate(false);
      setCreateForm({ name: '', description: '' });
      load();
    } finally { setCreating(false); }
  }

  async function joinTeam(teamId: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('team_members').insert({ team_id: teamId, user_id: user.id });
    if (error) { toast.error('Não foi possível entrar na equipe'); return; }
    toast.success('Você entrou na equipe');
    load();
  }

  async function joinByCode() {
    if (!joinCode.trim()) return;
    const { data: team } = await supabase.from('teams').select('id').eq('invite_code', joinCode.trim()).single();
    if (!team) { toast.error('Código inválido'); return; }
    await joinTeam(team.id);
    setShowJoin(false);
    setJoinCode('');
  }

  async function leaveTeam(teamId: string) {
    if (!(await confirm({ title: 'Sair desta equipe?', description: 'Você deixa de aparecer no ranking e no feed dela. Dá para entrar de novo com o código da equipe.', confirmLabel: 'Sair da equipe', destructive: true }))) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    // O-D10: o único administrador não sai deixando a equipe sem dono.
    const team = members[teamId] ?? [];
    const admins = team.filter((m) => m.role === 'owner' || m.role === 'admin');
    if (admins.length === 1 && admins[0].user_id === user.id && team.length > 1) {
      toast.error('Você é o único administrador. Passe a administração para outra pessoa antes de sair.');
      return;
    }
    const { error } = await supabase.from('team_members').delete().eq('team_id', teamId).eq('user_id', user.id);
    if (error) { console.error('[equipes] leave', error); toast.error('Não foi possível sair da equipe. Tente de novo.'); return; }
    toast.success('Você saiu da equipe');
    load();
  }

  function copyCode(code: string) {
    navigator.clipboard.writeText(code).then(() => toast.success('Código copiado')).catch(() => toast.error('Não foi possível copiar'));
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  }

  const others = teams.filter((t) => !t.is_member);

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Equipes</h1>
          <p className="mt-0.5 text-sm text-zinc-400">Treine junto: XP somado, feed e desafios da equipe.</p>
        </div>
        {myTeams.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowJoin(true)} className="min-h-[44px] gap-1.5">
              <LogIn className="h-4 w-4" aria-hidden="true" /> Entrar com código
            </Button>
            <Button variant="ghost" onClick={() => setShowCreate(true)} className="min-h-[44px] gap-1.5">
              <Plus className="h-4 w-4" aria-hidden="true" /> Criar equipe
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]" aria-busy="true">
          <div className="h-48 animate-pulse rounded-xl bg-zinc-800" />
          <div className="h-48 animate-pulse rounded-xl bg-zinc-800" />
        </div>
      ) : myTeams.length === 0 ? (
        <section className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-10 text-center" aria-label="Sem equipe">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300" aria-hidden="true"><Users className="h-6 w-6" /></span>
          <p className="mt-3 font-semibold text-zinc-100">Você ainda não está em uma equipe</p>
          <p className="mt-1 text-sm text-zinc-400">Crie uma equipe ou entre com um código de convite.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={() => setShowCreate(true)} className="min-h-[44px] gap-1.5"><Plus className="h-4 w-4" aria-hidden="true" /> Criar equipe</Button>
            <Button variant="outline" onClick={() => setShowJoin(true)} className="min-h-[44px] gap-1.5"><LogIn className="h-4 w-4" aria-hidden="true" /> Entrar com código</Button>
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          {myTeams.map((team) => {
            const list = members[team.id] ?? [];
            const copied = copiedCode === team.invite_code;
            return (
              <div key={team.id} className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
                <section aria-label={`Equipe ${team.name}`} className="rounded-xl border border-edn-primary/30 bg-zinc-900 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-zinc-100">{team.name}</h2>
                      {team.description && <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{team.description}</p>}
                    </div>
                    <span className="shrink-0 rounded-full border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-300">
                      {team.member_count ?? 0} {team.member_count === 1 ? 'membro' : 'membros'}
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-bold tabular-nums text-zinc-100">{fmt(team.total_xp)} <span className="text-sm font-medium text-zinc-400">XP</span></p>
                  <p className="text-xs text-zinc-400">XP da equipe</p>
                  {list.length > 0 && (
                    <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800" aria-label="Membros">
                      {list.slice(0, 8).map((m) => {
                        const me = m.user_id === myId;
                        return (
                          <li key={m.user_id} className="flex min-h-[48px] items-center gap-3 py-2">
                            <Avatar className="h-8 w-8 shrink-0">
                              <AvatarImage src={m.avatar_url ?? undefined} alt="" />
                              <AvatarFallback className="bg-zinc-700 text-xs text-zinc-300">{getInitials(m.name)}</AvatarFallback>
                            </Avatar>
                            <span className={cn('min-w-0 flex-1 truncate text-sm', me ? 'font-semibold text-edn-primary' : 'text-zinc-100')}>{me ? 'Você' : m.name}</span>
                            <span className="flex items-center gap-1 text-xs text-zinc-400">
                              {(m.role === 'owner' || m.role === 'admin') && <Crown className="h-3 w-3 text-amber-400" aria-hidden="true" />}
                              {ROLE_LABEL[m.role ?? 'member'] ?? 'membro'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="mt-3 flex justify-end">
                    <Button variant="ghost" onClick={() => leaveTeam(team.id)} className="min-h-[44px] text-red-400 hover:bg-red-600/10 hover:text-red-300">Sair da equipe</Button>
                  </div>
                </section>
                <section aria-label="Convite" className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <h2 className="text-sm font-semibold text-zinc-100">Convite</h2>
                  <p className="mt-1 text-xs text-zinc-400">Compartilhe o código para alguém entrar na equipe.</p>
                  <p className="mt-3 break-all font-mono text-2xl font-extrabold tracking-[0.12em] text-zinc-100">{team.invite_code}</p>
                  <Button variant="outline" onClick={() => copyCode(team.invite_code)} className="mt-3 min-h-[44px] gap-1.5" aria-label={`Copiar código ${team.invite_code}`}>
                    {copied ? <Check className="h-4 w-4 text-green-400" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                    {copied ? 'Copiado' : 'Copiar código'}
                  </Button>
                </section>
              </div>
            );
          })}
        </div>
      )}

      {/* Equipes públicas */}
      {!loading && others.length > 0 && (
        <details className="rounded-xl border border-zinc-800 bg-zinc-900" open={myTeams.length === 0}>
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-zinc-200">
            <Users className="h-4 w-4 text-zinc-400" aria-hidden="true" /> Equipes públicas
            <span className="ml-auto text-xs font-normal text-zinc-400">{others.length}</span>
          </summary>
          <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
            {others.map((team) => (
              <li key={team.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-base font-bold text-zinc-200" aria-hidden="true">{team.name[0]?.toUpperCase() ?? '?'}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-zinc-100">{team.name}</p>
                  <p className="text-xs text-zinc-400">{team.member_count ?? 0} {team.member_count === 1 ? 'membro' : 'membros'} · {fmt(team.total_xp)} XP</p>
                </div>
                <Button size="sm" onClick={() => joinTeam(team.id)} className="min-h-[44px] shrink-0" aria-label={`Entrar na equipe ${team.name}`}>Entrar</Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Criar */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md border-zinc-800 bg-zinc-900 text-zinc-100">
          <DialogHeader><DialogTitle>Criar equipe</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="team-name">Nome da equipe</Label>
              <input id="team-name" value={createForm.name} onChange={(e) => setCreateForm(f => ({ ...f, name: e.target.value }))} placeholder="Ex.: Naturais do Rio" className="flex h-11 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-desc">Descrição (opcional)</Label>
              <textarea id="team-desc" value={createForm.description} onChange={(e) => setCreateForm(f => ({ ...f, description: e.target.value }))} placeholder="Descreva sua equipe…" rows={2} className="flex w-full resize-none rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary" />
            </div>
            <Button className="min-h-[44px] w-full" onClick={createTeam} disabled={!createForm.name.trim()} loading={creating}>Criar equipe</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Entrar com código */}
      <Dialog open={showJoin} onOpenChange={setShowJoin}>
        <DialogContent className="max-w-sm border-zinc-800 bg-zinc-900 text-zinc-100">
          <DialogHeader><DialogTitle>Entrar com código</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            <Label htmlFor="join-code" className="sr-only">Código de convite</Label>
            <input id="join-code" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Código de convite (8 caracteres)" className="flex h-11 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-center font-mono text-sm tracking-widest text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary" maxLength={8} autoComplete="off" />
            <Button className="min-h-[44px] w-full" onClick={joinByCode} disabled={!joinCode.trim()}>Entrar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
