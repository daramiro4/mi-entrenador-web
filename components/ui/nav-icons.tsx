import { Activity, CalendarDays, Dumbbell, HeartPulse, LineChart, PersonStanding, Settings } from "lucide-react";
import type { NavKey } from "./nav-items";

export const NAV_ICONS: Record<NavKey | "ajustes", typeof Activity> = {
  hoy: Activity,
  plan: CalendarDays,
  fuerza: Dumbbell,
  movilidad: PersonStanding,
  cuerpo: HeartPulse,
  progreso: LineChart,
  ajustes: Settings,
};
