// Navegação única do app. Usada pela barra lateral (desktop), pela barra inferior e pelo menu "Mais" (celular).
// Rotas e deep links preservados — só a organização e os rótulos mudam.
//
// UX Evolution Onda 2 (docs/ux-evolution/09 §3): atrás de `uxWave(2)` os grupos passam a ser
// Principal / Acompanhamento / Inteligência / Comunidade / Configurações, cada item ganha `title`
// (cabeçalho do celular e <title>), `bottomBar` e `parent` (botão "‹" voltar). Com a flag desligada,
// a organização V10 (grupos por domínio) continua exatamente como estava.
import { useEffect, useState } from "react";
import { isNative } from "@/native/location";
import { uxWave } from "@/lib/ux-flags";
import {
  LayoutDashboard, Dumbbell, BookOpen, Calendar, TrendingUp, Bot, User, Trophy, Users, Swords,
  Medal, Flame, Utensils, Rss, RefreshCw, Database, History, HeartPulse, Watch, type LucideIcon,
} from "lucide-react";

export type NavPlatform = "web" | "android";
/** `platforms` ausente = aparece em todas. QW-14: itens só do app nativo não aparecem na web. */
export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  platforms?: NavPlatform[];
  /** Título mostrado no cabeçalho do celular e na aba do navegador. Padrão: `label`. */
  title?: string;
  /** Aparece na barra inferior do celular (Onda 2). */
  bottomBar?: boolean;
}
export interface NavGroup { label: string; items: NavItem[] }

/** Organização V10 (vigente com `NEXT_PUBLIC_UX_WAVE_2=0`). */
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
    { href: "/app/atualizacoes", label: "Atualizações", icon: RefreshCw, platforms: ["android"] },
  ] },
];

/**
 * Organização da Onda 2 (09 §1.4 e §2.1). "Exercícios" fica em Acompanhamento até a tela de Treinos
 * ganhar a aba Biblioteca (Onda 3) — nenhuma rota pode ficar sem caminho de menu (09 §5.3).
 * "Dispositivos e sincronização" entra quando a tela existir (Onda 4).
 */
export const NAV_GROUPS_V2: NavGroup[] = [
  { label: "Principal", items: [
    { href: "/app/dashboard", label: "Início", icon: LayoutDashboard, bottomBar: true },
    { href: "/app/treinos", label: "Treinos", icon: Dumbbell, bottomBar: true },
    { href: "/app/calendario", label: "Calendário", icon: Calendar, bottomBar: true },
    { href: "/app/nutricao", label: "Nutrição", icon: Utensils, bottomBar: true },
  ] },
  { label: "Acompanhamento", items: [
    { href: "/app/evolucao", label: "Evolução", icon: TrendingUp },
    { href: "/app/cardio", label: "Cardio e corrida", icon: Flame },
    { href: "/app/historico", label: "Histórico", icon: History, title: "Histórico de treinos" },
    { href: "/app/exercicios", label: "Exercícios", icon: BookOpen, title: "Biblioteca de exercícios" },
    { href: "/app/condicoes", label: "Condições físicas", icon: HeartPulse },
  ] },
  { label: "Inteligência", items: [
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
  { label: "Configurações", items: [
    { href: "/app/perfil", label: "Perfil", icon: User },
    { href: "/app/dispositivos", label: "Dispositivos e sincronização", icon: Watch, title: "Dispositivos" },
    { href: "/app/atualizacoes", label: "Atualizações", icon: RefreshCw, platforms: ["android"] },
  ] },
];

/** Grupos vigentes conforme a flag da Onda 2. */
export function currentNavGroups(): NavGroup[] {
  return uxWave(2) ? NAV_GROUPS_V2 : NAV_GROUPS;
}

/** Itens da barra inferior do celular (Onda 2). */
export const BOTTOM_BAR_ITEMS: NavItem[] = NAV_GROUPS_V2.flatMap((g) => g.items).filter((i) => i.bottomBar);

/** Todos os itens (sem duplicar), para busca global e títulos. */
export function allNavItems(groups: NavGroup[] = currentNavGroups()): NavItem[] {
  const seen = new Set<string>();
  return groups.flatMap((g) => g.items).filter((i) => (seen.has(i.href) ? false : (seen.add(i.href), true)));
}

/**
 * Plataforma atual para a navegação. Começa em "web" (igual ao SSR) e vira "android"
 * depois de montar, quando o shell nativo está presente — evita divergência de hidratação.
 */
export function useNavPlatform(): NavPlatform {
  const [platform, setPlatform] = useState<NavPlatform>("web");
  useEffect(() => { if (isNative()) setPlatform("android"); }, []);
  return platform;
}

/** Grupos filtrados pela plataforma atual; grupos que ficarem vazios somem. A rota continua válida por URL. */
export function navGroupsFor(platform: NavPlatform, groups: NavGroup[] = currentNavGroups()): NavGroup[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.platforms || i.platforms.includes(platform)) }))
    .filter((g) => g.items.length > 0);
}

/** Rota ativa: exata, ou prefixo (exceto o Início, que só vale exato). */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/app/dashboard" && pathname.startsWith(href + "/"));
}

/* ───────────── Títulos e hierarquia (Onda 2, 09 §1.3 e §3) ───────────── */

/** Rotas de detalhe: têm "‹ voltar" e um pai. A ordem importa (prefixos mais longos primeiro). */
const DETAIL_ROUTES: { test: RegExp; title: string; parent: string }[] = [
  { test: /^\/app\/treinos\/importar\/?$/, title: "Importar ficha", parent: "/app/treinos" },
  { test: /^\/app\/treinos\/[^/]+\/executar\/?$/, title: "Treino em execução", parent: "/app/treinos" },
  { test: /^\/app\/treinos\/[^/]+\/?$/, title: "Treino", parent: "/app/treinos" },
  { test: /^\/app\/debug\/health\/?$/, title: "Diagnóstico", parent: "/app/perfil" },
];

/** Título da rota ativa para o cabeçalho (fallback quando a tela não publica o seu com PageHeader). */
export function titleFor(pathname: string): string {
  const d = DETAIL_ROUTES.find((r) => r.test.test(pathname));
  if (d) return d.title;
  const item = allNavItems(NAV_GROUPS_V2).find((i) => isNavActive(pathname, i.href));
  return item?.title ?? item?.label ?? "Coach EDN";
}

/** Rota-pai de uma tela de detalhe (destino do "‹" quando não há histórico). `null` em raiz de aba. */
export function parentOf(pathname: string): string | null {
  return DETAIL_ROUTES.find((r) => r.test.test(pathname))?.parent ?? null;
}

/** Atalhos "g + letra" do desktop (09 §2.2). */
export const GO_SHORTCUTS: Record<string, string> = {
  i: "/app/dashboard",
  t: "/app/treinos",
  c: "/app/calendario",
  n: "/app/nutricao",
};
