-- Registro de cada predicción del modelo de demanda (PROY).
-- Guarda entrada, salida, versión del modelo y si se usó el respaldo (regla del
-- dueño) para poder reproducir cualquier resultado mostrado en la demo.
-- Solo escribe la Edge Function prediccion-demanda con service role; ambos roles leen.
create table public.predicciones_demanda (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  usuario_id uuid not null references auth.users (id),
  producto_id uuid references public.productos (id) on delete set null,
  sku_modelo text not null,
  semana date not null,
  version_modelo text not null,
  origen text not null
    constraint predicciones_demanda_origen check (origen in ('modelo', 'respaldo')),
  motivo_respaldo text
    constraint predicciones_demanda_motivo
      check (motivo_respaldo in ('error_modelo', 'fuera_de_rango', 'prueba_de_falla')),
  entrada jsonb not null,
  salida jsonb not null,
  unidades_estimadas numeric not null,
  reposicion_sugerida integer not null,
  intervalo_inferior numeric,
  intervalo_superior numeric,
  -- El modelo es de regresión: no produce probabilidad; se registra el intervalo ± MAE.
  probabilidad numeric,
  constraint predicciones_demanda_respaldo_con_motivo
    check ((origen = 'respaldo') = (motivo_respaldo is not null))
);

comment on table public.predicciones_demanda is
  'Registro de predicciones del modelo de demanda: entrada, salida, versión y respaldo.';
comment on column public.predicciones_demanda.version_modelo is
  'Fecha de entrenamiento + primeros 12 caracteres del SHA-256 de los parámetros del modelo serializados (JSON.stringify de modelo.json).';
comment on column public.predicciones_demanda.probabilidad is
  'Siempre nula: el modelo es de regresión; ver intervalo_inferior/superior.';

create index predicciones_demanda_creado_en on public.predicciones_demanda (creado_en desc);
create index predicciones_demanda_usuario on public.predicciones_demanda (usuario_id);
create index predicciones_demanda_producto on public.predicciones_demanda (producto_id);

alter table public.predicciones_demanda enable row level security;

-- Información compartida del equipo: ambos roles activos consultan el registro.
create policy predicciones_demanda_select
  on public.predicciones_demanda for select to authenticated
  using ((select private.usuario_activo()));

revoke all on public.predicciones_demanda from anon, authenticated;
grant select on public.predicciones_demanda to authenticated;
