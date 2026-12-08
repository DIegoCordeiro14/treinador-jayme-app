"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/states";

/** error.tsx padrão das rotas de /app (Onda 1). Nunca mostra a mensagem técnica ao usuário. */
export function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[route-error]", error);
  }, [error]);
  return (
    <div className="py-10">
      <ErrorState
        title="Não foi possível abrir esta tela"
        description="Algo deu errado do nosso lado. Tente de novo; se continuar, saia e entre novamente."
        onRetry={reset}
        detail={error.digest ? `ref ${error.digest}` : undefined}
      />
    </div>
  );
}
