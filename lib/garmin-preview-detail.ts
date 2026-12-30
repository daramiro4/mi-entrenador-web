/** "30 s" para pasos de menos de un minuto (los arranques de la Z2), "5 min" / "2,5 min" para el resto. */
export function formatStepMinutes(minutes: number): string {
  if (minutes < 1) return `${Math.round(minutes * 60)} s`;
  const rounded = Math.round(minutes * 10) / 10;
  return `${String(rounded).replace(".", ",")} min`;
}
