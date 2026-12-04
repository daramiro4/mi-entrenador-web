import Link from "next/link";
import { NAV_ITEMS, SETTINGS_ITEM, type NavKey } from "./nav-items";
import { NAV_ICONS } from "./nav-icons";

function BrandMark() {
  // Mismo gesto que el icono de la app: arco de 270° abierto por abajo.
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M5.6 18.4A9 9 0 1 1 18.4 18.4" />
    </svg>
  );
}

/** Barra lateral de vidrio (escritorio, ≥ 820 px). Ajustes queda aparte, bajo un separador. */
export function SideBar({ active }: { active: NavKey | null }) {
  const settingsOn = active === null;
  const SettingsIcon = NAV_ICONS.ajustes;
  return (
    <nav
      aria-label="Principal"
      className="glass-card sticky top-6 hidden w-[232px] shrink-0 flex-col gap-1 self-start !px-3 !py-5 min-[820px]:flex"
    >
      <Link href="/dashboard" className="flex items-center gap-2.5 px-3 pb-[18px] pt-1 text-[17px] font-semibold tracking-[-0.022em]">
        <BrandMark />
        Mi Entrenador
      </Link>
      {NAV_ITEMS.map((it) => {
        const Icon = NAV_ICONS[it.key];
        const on = it.key === active;
        return (
          <Link
            key={it.key}
            href={it.href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-[14px] px-3 text-[15px] font-medium ${
              on ? "bg-fill text-accent" : "text-label hover:bg-fill"
            }`}
          >
            <Icon size={22} strokeWidth={1.8} aria-hidden="true" />
            {it.label}
          </Link>
        );
      })}
      <div className="mx-3 my-3 h-px bg-separator" aria-hidden="true" />
      <Link
        href={SETTINGS_ITEM.href}
        aria-current={settingsOn ? "page" : undefined}
        className={`flex min-h-11 items-center gap-3 rounded-[14px] px-3 text-[15px] font-medium ${
          settingsOn ? "bg-fill text-accent" : "text-label-2 hover:bg-fill hover:text-label"
        }`}
      >
        <SettingsIcon size={22} strokeWidth={1.8} aria-hidden="true" />
        {SETTINGS_ITEM.label}
      </Link>
    </nav>
  );
}
