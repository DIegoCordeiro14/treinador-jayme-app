import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Sidebar } from "@/components/layout/sidebar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { ApkUpdateBanner } from "@/components/edn/apk-update-banner";
import { FirstLaunchPermissions } from "@/components/edn/first-launch-permissions";
import { OfflineQueueFlusher } from "@/components/edn/offline-queue-flusher";
import { ActiveSessionBar } from "@/components/layout/active-session-bar";
import type { Profile } from "@/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return (
    <div className="min-h-screen bg-zinc-950">
      {/* Desktop Sidebar */}
      <Sidebar profile={profile as Profile | null} />

      {/* Mobile: Header + Drawer + BottomNav (state shared) */}
      <MobileNav profile={profile as Profile | null} />

      {/* OTA do shell nativo (só aparece dentro do APK) */}
      <ApkUpdateBanner />

      {/* Primeiro uso: solicita todas as permissões (só no APK nativo) */}
      <FirstLaunchPermissions />

      {/* Reenvio automático de registros salvos offline */}
      <OfflineQueueFlusher />

      {/* Main content */}
      <main className="md:ml-[76px] lg:ml-60 min-h-screen pb-[calc(9rem+env(safe-area-inset-bottom,0px))] md:pb-0">
        {/* V10 Bloco 07: largura útil maior em telas largas (antes fixa em 1024 px) */}
        <div className="max-w-5xl xl:max-w-6xl 2xl:max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-8">
          {children}
          <ActiveSessionBar />
        </div>
      </main>
    </div>
  );
}
