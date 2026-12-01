// Navegação única do app (V10, Bloco 07). Usada pela barra lateral (desktop) e pelo menu "Mais" (celular).
// Grupos por domínio (APEX V14): hoje, treino, endurance, nutrição, corpo, saúde, coach e dados, comunidade, conta.
// Rotas e deep links preservados — só a organização e os rótulos mudaram.
import {
  LayoutDashboard, Dumbbell, BookOpen, Calendar, TrendingUp, Bot, User, Trophy, Users, Swords,
  Medal, Flame, Utensils, Rss, RefreshCw, Database, History, HeartPulse, type LucideIcon,
} from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  { label: "Hoje", items: [
    { href: "/app/dashboard", label: "Início", icon: LayoutDashboard },
    { href: "/app/calendario", label: "Calendário", icon: Calendar },
  ] },
  { label: "Treino", items: [
    { href: "/app/treinos", label: "Treinos", icon: Dumbbell },
    { href: "/app/exercicios", label: "Exercícios", icon: BookOpen },
    { href: "/app/historico", label: "Histórico", icon: History },
  ] },
  { label: "Endurance", items: [{ href: "/app/cardio", label: "Cardio", icon: Flame }] },
  { label: "Nutrição", items: [{ href: "/app/nutricao", label: "Nutrição", icon: Utensils }] },
  { label: "Corpo e evolução", items: [{ href: "/app/evolucao", label: "Evolução", icon: TrendingUp }] },
  { label: "Saúde", items: [{ href: "/app/condicoes", label: "Condições físicas", icon: HeartPulse }] },
  { label: "Coach e dados", items: [
    { href: "/app/ia", label: "Coach EDN", icon: Bot },
    { href: "/app/dados", label: "Central de Dados", icon: Database },
  ] },
  { label: "Comunidade", items: [
    { href: "/app/feed", label: "Feed", icon: Rss },
    { href: "/app/ranking", label: "Ranking", icon: Medal },
    { href: "/app/equipes", label: "Equipes", icon: Users },
    { href: "/app/desafios", label: "Desafios", icon: Swords },
    { href: "/app/conquistas", label: "Conquistas", icon: Trophy },
  ] },
  { label: "Conta", items: [
    { href: "/app/perfil", label: "Perfil", icon: User },
    { href: "/app/atualizacoes", label: "Atualizações", icon: RefreshCw },
  ] },
];

/** Rota ativa: exata, ou prefixo (exceto o Início, que só vale exato). */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/app/dashboard" && pathname.startsWith(href + "/"));
}
