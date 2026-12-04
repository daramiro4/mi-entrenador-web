import { SyncGarminButton } from "./SyncGarminButton";

/**
 * Cabecera de Hoy. Móvil: fecha en una línea y sincronizar solo con icono (44 px), sin saludo grande.
 * Escritorio: fecha pequeña, saludo de 28 px y "Actualizar desde Garmin" como secundario.
 */
export function TodayHeader({ dateLabel, greeting }: { dateLabel: string; greeting: string }) {
  return (
    <>
      <header className="mb-3 flex min-h-11 items-center justify-between px-1 min-[820px]:hidden">
        <h1 className="text-[15px] font-semibold tracking-[-0.01em] first-letter:uppercase">{dateLabel}</h1>
        <SyncGarminButton icon />
      </header>
      <header className="mb-4 hidden flex-wrap items-end justify-between gap-3 px-1 pb-2 pt-1 min-[820px]:flex">
        <div>
          <p className="text-[13px] font-medium text-label-2 first-letter:uppercase">{dateLabel}</p>
          <h1 className="title-lg mt-0.5">{greeting}</h1>
        </div>
        <SyncGarminButton compact />
      </header>
    </>
  );
}
