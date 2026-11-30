begin;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('11000000-0000-4000-8000-000000000094', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vendedor-registro@test.local', '', now(), '{"nombre":"Vendedor registro"}', now(), now());

select has_table('public', 'predicciones_demanda', 'existe la tabla de registro de predicciones');

select lives_ok(
  $$insert into public.predicciones_demanda
      (usuario_id, sku_modelo, semana, version_modelo, origen, entrada, salida, unidades_estimadas, reposicion_sugerida, intervalo_inferior, intervalo_superior)
    values ('11000000-0000-4000-8000-000000000094', 'S02-30', '2026-11-23', '2026-11-01+abcdef012345', 'modelo', '{}', '{}', 2.78, 11, 1.37, 4.19)$$,
  'el servidor puede registrar una predicción'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000094', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is(
  (select count(*)::int from public.predicciones_demanda where version_modelo = '2026-11-01+abcdef012345'),
  1,
  'un usuario autenticado consulta el registro del equipo'
);

select throws_ok(
  $$insert into public.predicciones_demanda
      (usuario_id, sku_modelo, semana, version_modelo, origen, entrada, salida, unidades_estimadas, reposicion_sugerida)
    values ('11000000-0000-4000-8000-000000000094', 'S02-30', '2026-11-23', 'falsa', 'modelo', '{}', '{}', 99, 99)$$,
  '42501', null, 'el navegador no puede insertar registros'
);

select throws_ok(
  $$update public.predicciones_demanda set reposicion_sugerida = 0$$,
  '42501', null, 'el navegador no puede modificar registros'
);

select throws_ok(
  $$delete from public.predicciones_demanda$$,
  '42501', null, 'el navegador no puede borrar registros'
);

reset role;
select throws_ok(
  $$insert into public.predicciones_demanda
      (usuario_id, sku_modelo, semana, version_modelo, origen, entrada, salida, unidades_estimadas, reposicion_sugerida)
    values ('11000000-0000-4000-8000-000000000094', 'S02-30', '2026-11-23', 'v', 'respaldo', '{}', '{}', 3, 11)$$,
  '23514', null, 'un respaldo exige su motivo'
);

select * from finish();
rollback;
