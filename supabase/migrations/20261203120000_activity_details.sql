-- Detalle por actividad: serie de vatios/pulso/cadencia (la rellena el bot de Garmin con la clave de servicio)
-- y el análisis generado por la web (texto de IA + hechos), para no volver a pedirlos cada vez que se abre una sesión.
create table public.activity_details (
  activity_id bigint primary key references public.activities(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  -- {"t":[s...],"power":[W...],"hr":[ppm...],"cadence":[rpm...]} alineadas por índice; null = aún sin descargar.
  series jsonb,
  sample_count integer,
  series_fetched_at timestamp with time zone,
  analysis jsonb,
  updated_at timestamp with time zone not null default now()
);

create index activity_details_user_id_idx on public.activity_details (user_id);

alter table public.activity_details enable row level security;

create policy own_data_activity_details on public.activity_details
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
