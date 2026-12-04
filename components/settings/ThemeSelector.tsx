"use client";

import { useSyncExternalStore } from "react";
import { parseThemePreference, themeAttribute, THEME_OPTIONS, THEME_STORAGE_KEY, type ThemePreference } from "@/lib/theme";

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function read(): ThemePreference {
  try {
    return parseThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "auto";
  }
}

function apply(pref: ThemePreference) {
  try {
    if (pref === "auto") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Sin almacenamiento (modo privado): se aplica solo en esta pestaña.
  }
  const attr = themeAttribute(pref);
  if (attr) document.documentElement.setAttribute("data-theme", attr);
  else document.documentElement.removeAttribute("data-theme");
  listeners.forEach((l) => l());
}

/** Automático / Claro / Oscuro. Se guarda en este dispositivo (localStorage), no en la cuenta. */
export function ThemeSelector() {
  const pref = useSyncExternalStore(subscribe, read, () => "auto" as ThemePreference);
  return (
    <div role="radiogroup" aria-label="Apariencia" className="inline-flex w-full rounded-full bg-fill p-1">
      {THEME_OPTIONS.map((o) => {
        const on = o.value === pref;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => apply(o.value)}
            className={`min-h-11 flex-1 cursor-pointer rounded-full px-3 text-[15px] font-medium transition ${
              on ? "bg-surface text-label shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-label-2 hover:text-label"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
