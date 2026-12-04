export const NAV_ITEMS = [
  { key: "hoy", label: "Hoy", href: "/dashboard" },
  { key: "plan", label: "Plan", href: "/dashboard#plan" },
  { key: "fuerza", label: "Fuerza", href: "/fuerza" },
  { key: "movilidad", label: "Movilidad", href: "/movilidad" },
  { key: "cuerpo", label: "Cuerpo", href: "/cuerpo" },
  { key: "progreso", label: "Progreso", href: "/progreso" },
] as const;
export type NavKey = (typeof NAV_ITEMS)[number]["key"];
/** Ajustes va aparte (debajo de la barra lateral; en móvil, desde la cabecera de cada pantalla). */
export const SETTINGS_ITEM = { key: "ajustes", label: "Ajustes", href: "/ajustes" } as const;
