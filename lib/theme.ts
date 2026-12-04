/** Preferencia de tema: "auto" sigue al sistema (prefers-color-scheme); "light"/"dark" la fuerzan. */
export type ThemePreference = "auto" | "light" | "dark";

export const THEME_STORAGE_KEY = "me-theme";
export const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "auto", label: "Automático" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

/** Normaliza lo leído de localStorage: cualquier valor desconocido es "auto". */
export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" ? value : "auto";
}

/** Valor del atributo data-theme de <html> (null = sin atributo: manda el sistema). */
export function themeAttribute(pref: ThemePreference): "light" | "dark" | null {
  return pref === "auto" ? null : pref;
}

/**
 * Script en línea para <head>: aplica la preferencia guardada ANTES de pintar (sin parpadeo).
 * Se mantiene mínimo y sin dependencias; si localStorage falla (modo privado), se queda en Automático.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;
