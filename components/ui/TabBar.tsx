import Link from "next/link";
import { NAV_ITEMS, type NavKey } from "./nav-items";
import { NAV_ICONS } from "./nav-icons";

/** Barra de pestañas inferior flotante de vidrio: solo por debajo de 820 px (en escritorio manda la barra lateral). */
export function TabBar({ active }: { active: NavKey | null }) {
  return (
    <nav
      aria-label="Secciones"
      className="glass-bar fixed inset-x-3 z-30 flex h-[68px] items-center justify-around rounded-[34px] px-1.5 min-[820px]:hidden"
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
    >
      {NAV_ITEMS.map((it) => {
        const Icon = NAV_ICONS[it.key];
        const on = it.key === active;
        return (
          <Link
            key={it.key}
            href={it.href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-[52px] min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[26px] text-[10.5px] font-medium tracking-normal ${
              on ? "bg-fill text-accent" : "text-label"
            }`}
          >
            <Icon size={23} strokeWidth={1.8} aria-hidden="true" />
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
