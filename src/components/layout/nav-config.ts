// Navegação única do app (V10, Bloco 07). Usada pela barra lateral (desktop) e pelo menu "Mais" (celular).
// Grupos da especificação: visão geral, treinamento, atleta, inteligência, comunidade, conta.
// Rotas e deep links preservados — só a organização e os rótulos mudaram.
import {
  LayoutDashboard, Dumbbell, BookOpen, Calendar, TrendingUp, Bot, User, Trophy, Users, Swords,
  Medal, Flame, Utensils, Rss, RefreshCw, Database, History, HeartPulse, type LucideIcon,
} from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  { label: "Visão geral", items: [{ href: "/app/dashboard", label: "Início", icon: LayoutDashboard }] },
  {
    label: "Treinamento",
    items: [
      { href: "/app/treinos", label: "Treinos", icon: Dumbbell },
      { href: "/app/calendario", label: "Calendário", icon: Calendar },
      { href: "/app/cardio", label: "Cardio", icon: Flame },
      { href: "/app/exercicios", label: "Exercícios", icon: BookOpen },
      { href: "/app/historico", label: "Histórico", icon: History },
    ],
  },
  {
    label: "Atleta",
    items: [
      { href: "/app/evolucao", label: "Evolução", icon: TrendingUp },
      { href: "/app/nutricao", label: "Nutrição", icon: Utensils },
      { href: "/app/condicoes", label: "Condições físicas", icon: HeartPulse },
      { href: "/app/dados", label: "Central de Dados", icon: Database },
    ],
  },
  { label: "Inteligência", items: [{ href: "/app/ia", label: "Coach EDN", icon: Bot }] },
  {
    label: "Comunidade",
    items: [
      { href: "/app/feed", label: "Feed", icon: Rss },
      { href: "/app/ranking", label: "Ranking", icon: Medal },
      { href: "/app/equipes", label: "Equipes", icon: Users },
      { href: "/app/desafios", label: "Desafios", icon: Swords },
      { href: "/app/conquistas", label: "Conquistas", icon: Trophy },
    ],
  },
  {
    label: "Conta",
    items: [
      { href: "/app/perfil", label: "Perfil", icon: User },
      { href: "/app/atualizacoes", label: "Atualizações", icon: RefreshCw },
    ],
  },
];

/** Rota ativa: exata, ou prefixo (exceto o Início, que só vale exato). */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/app/dashboard" && pathname.startsWith(href + "/"));
}
