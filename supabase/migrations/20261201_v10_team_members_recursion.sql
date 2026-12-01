-- Coach EDN — corrige "infinite recursion detected in policy for relation team_members" (tela Equipes: erro 500).
-- A política "Team members can view membership" de team_members consulta a própria team_members, e a política
-- de SELECT de teams consulta team_members → recursão. Ela é redundante: "team_members_select"
-- (authenticated, using true) já libera a leitura para usuários logados. Idempotente.
drop policy if exists "Team members can view membership" on public.team_members;
-- Verificação (como usuário logado): select count(*) from team_members;  -- sem erro 42P17
