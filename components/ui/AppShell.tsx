import type { ReactNode } from "react";
import { SideBar } from "./SideBar";
import { TabBar } from "./TabBar";
import type { NavKey } from "./nav-items";

/**
 * Esqueleto de todas las pantallas con sesión.
 * - Escritorio (≥ 820 px): barra lateral de vidrio a la izquierda y resplandores de fondo muy tenues.
 * - Móvil (< 820 px): sin barra lateral (nunca se apila encima del contenido) y barra de pestañas flotante abajo.
 * `active = null` marca Ajustes.
 */
export function AppShell({ active, children }: { active: NavKey | null; children: ReactNode }) {
  return (
    <div className="relative flex-1 overflow-x-clip">
      <div aria-hidden="true" className="hidden min-[820px]:block">
        <div className="ambient-glow -right-[120px] -top-[160px] h-[620px] w-[620px]" style={{ background: "radial-gradient(circle, var(--glow-1), transparent 66%)" }} />
        <div className="ambient-glow -left-[200px] top-[760px] h-[600px] w-[600px]" style={{ background: "radial-gradient(circle, var(--glow-2), transparent 66%)" }} />
      </div>
      <div className="relative mx-auto flex w-full max-w-[1360px] gap-6 min-[820px]:p-6">
        <SideBar active={active} />
        <main className="pb-safe min-w-0 flex-1 px-4 pt-[calc(env(safe-area-inset-top)+12px)] min-[820px]:px-0 min-[820px]:pb-16 min-[820px]:pt-1">
          {children}
        </main>
      </div>
      <TabBar active={active} />
    </div>
  );
}
