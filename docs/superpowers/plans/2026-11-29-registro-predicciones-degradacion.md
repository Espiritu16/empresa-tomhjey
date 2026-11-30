# Registro de predicciones y degradación controlada — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registrar cada predicción de reposición en Supabase con versión del modelo y degradar a la regla del dueño cuando el modelo falla, con una prueba de falla visible solo para el administrador.

**Architecture:** Nueva tabla `predicciones_demanda` (RLS: ambos roles leen, nadie inserta desde el cliente). La Edge Function `prediccion-demanda` calcula la versión del modelo, aplica respaldo por producto, inserta el registro con `clientePrivilegiado()` y expone `consulta: "registro"`. El diálogo «Sugerir reposición» muestra respaldo, timeout, prueba de falla y el registro.

**Tech Stack:** Supabase PostgreSQL 17 + pgTAP, Deno Edge Functions, Next.js 16 (React, cliente `functions.invoke`).

**Spec:** `docs/superpowers/specs/2026-11-29-registro-predicciones-degradacion-design.md`

## Global Constraints

- Migración nueva; RLS, policies y grants mínimos en la misma migración; prueba pgTAP en `supabase/tests/`.
- `authenticated` solo `select`; insert únicamente con service role desde la Edge Function.
- `usuario_id` lo fija el servidor con la sesión; `simular_falla` solo para `administrador` (403 si no).
- FACTOR_FUERA_DE_RANGO = 3, TOPE_MINIMO_UNIDADES = 10, TIEMPO_LIMITE_MS = 15000, registro visible = 20 filas.
- Versión = `${entrenado_hasta}+${sha256(modelo.json).slice(0,12)}`.
- `probabilidad` nula; se guarda `intervalo_inferior/superior` = estimación ∓ MAE de prueba (mínimo 0).
- Si el insert del registro falla, la respuesta sigue siendo 200 con `registro_guardado: false`.
- Textos de interfaz en español; «unidades», nunca «u.».

## Review Focus

- Producto sin ventas en 4 semanas con respaldo → promedio 0, reposición = stock mínimo − stock (no NaN). Test en Task 2.
- Vendedor envía `simular_falla: true` → 403 `rol_requerido`, sin registro. Test en Task 3.
- Fallo del insert (service role ausente) no rompe la sugerencia → `registro_guardado: false`. Test en Task 3.
- Respuesta lenta > 15 s → la pantalla muestra el aviso de servicio no disponible y la regla manual, y el botón vuelve a habilitarse. Verificación manual en Task 4.
- Cliente autenticado intenta insertar/borrar en `predicciones_demanda` → rechazado. Test en Task 1.

---

### Task 1: Tabla `predicciones_demanda`

**Files:**

- Create: `supabase/migrations/20261129000000_predicciones_demanda.sql`
- Test: `supabase/tests/predicciones_demanda.test.sql`

**Interfaces:**

- Produces: tabla `public.predicciones_demanda(id bigint identity pk, creado_en timestamptz default now(), usuario_id uuid not null references auth.users, producto_id uuid references public.productos on delete set null, sku_modelo text not null, semana date not null, version_modelo text not null, origen text not null check (origen in ('modelo','respaldo')), motivo_respaldo text check (motivo_respaldo in ('error_modelo','fuera_de_rango','prueba_de_falla')), entrada jsonb not null, salida jsonb not null, unidades_estimadas numeric not null, reposicion_sugerida integer not null, intervalo_inferior numeric, intervalo_superior numeric, probabilidad numeric)`, check `(origen = 'respaldo') = (motivo_respaldo is not null)`, índice por `creado_en desc`.

- [ ] **Step 1:** Escribir el test pgTAP (`plan(5)`), con un usuario vendedor como en `vinculo_modelo_demanda.test.sql`: `has_table`; insert como `postgres` de una fila válida `lives_ok`; como `authenticated` el `select count(*)` ve 1 fila; `throws_ok` de un insert como `authenticated` con código `42501`; `throws_ok` de insert con `origen='respaldo'` sin motivo, código `23514`.
- [ ] **Step 2:** `npm run supabase:test` → falla (tabla inexistente).
- [ ] **Step 3:** Escribir la migración: tabla, `enable row level security`, policy `predicciones_demanda_select` para `authenticated` con `using ((select private.usuario_activo()))`, `grant select ... to authenticated`, sin grants de escritura, comentarios en español.
- [ ] **Step 4:** Aplicar a la base local desechable (`npx supabase migration up --local`) y `npm run supabase:test` → PASS; `npm run supabase:lint` sin errores nuevos.
- [ ] **Step 5:** Commit `feat(prediccion): registrar predicciones de demanda en una tabla con RLS`.

### Task 2: Versión, rango y regla del dueño en la Edge Function

**Files:**

- Modify: `supabase/functions/prediccion-demanda/modelo.ts`, `supabase/functions/prediccion-demanda/datos-mvp.ts`
- Test: `supabase/functions/prediccion-demanda/prediccion_test.ts`

**Interfaces:**

- Produces en `modelo.ts`:
  - `export async function versionModelo(parametros: ParametrosModelo): Promise<string>` (SHA-256 vía `crypto.subtle` sobre `JSON.stringify(parametros)`).
  - `export function fueraDeRango(estimadas: number, ventas: number[]): boolean` → `estimadas > Math.max(TOPE_MINIMO_UNIDADES, FACTOR_FUERA_DE_RANGO * Math.max(...ventas))` o no finito.
  - `export function reposicionConRegla(registro: { producto_id: string; talla: string; semana: string; ventas_ultimas_4_semanas: number[]; stock_actual: number; stock_seguridad: number; tiempo_entrega_semanas: number }, parametros: ParametrosModelo): ResultadoDemanda` — estimación = promedio de las 4 semanas, misma fórmula de cobertura/reposición que `predecirDemanda`, `modelo: "Regla del dueño (promedio 4 semanas)"`, `evento` = `eventoSemana` de esa semana.
  - `ResultadoDemanda` gana `origen: "modelo" | "respaldo"`, `motivo_respaldo: "error_modelo" | "fuera_de_rango" | "prueba_de_falla" | null`, `intervalo: [number, number]`.
- Produces en `datos-mvp.ts`: `reposicionDesdeMvp(cliente, parametros, opciones?: { simularFalla?: boolean; ahora?: Date })`; cada `FilaReposicion` también guarda `entrada: RegistroDemanda` (lo que recibió el modelo). Se reemplaza el parámetro posicional `ahora` por `opciones.ahora` y se actualizan sus usos en los tests.

- [ ] **Step 1:** Tests nuevos: `versionModelo` devuelve `/^\d{4}-\d{2}-\d{2}\+[0-9a-f]{12}$/` y es estable entre dos llamadas; `fueraDeRango(31, [1,2,10,3])` true y `fueraDeRango(30, [1,2,10,3])` false y `fueraDeRango(9, [0,0,0,0])` false; `reposicionConRegla` con ventas `[2,4,2,4]`, stock 0, stock mínimo 2, tiempo de entrega 2 → `unidades_estimadas` 3, `reposicion_sugerida` 11, `origen` "respaldo"; con ventas `[0,0,0,0]`, stock 1, mínimo 2 → reposición 1; `predecirDemanda` sobre un caso de `paridad_prueba.json` trae `origen` "modelo", `motivo_respaldo` null e intervalo `[max(0, e−MAE), e+MAE]`.
- [ ] **Step 2:** `npm run functions:test` → fallan los nuevos.
- [ ] **Step 3:** Implementar las funciones y el respaldo en `reposicionDesdeMvp`: si `simularFalla` → regla con `prueba_de_falla`; si `predecirDemanda` lanza un error que no es `ErrorValidacion` → regla con `error_modelo`; si `fueraDeRango` → regla con `fuera_de_rango`. `ErrorValidacion` sigue llenando `fila.error` sin respaldo (es dato inválido, no falla del modelo).
- [ ] **Step 4:** `npm run functions:test` y `npm run functions:check` → PASS (incluida la paridad existente).
- [ ] **Step 5:** Commit `feat(prediccion): respaldo con la regla del dueño y versión del modelo`.

### Task 3: Registro, prueba de falla y consulta del registro

**Files:**

- Create: `supabase/functions/prediccion-demanda/registro.ts`
- Modify: `supabase/functions/prediccion-demanda/index.ts`
- Test: `supabase/functions/prediccion-demanda/prediccion_test.ts`

**Interfaces:**

- Consumes: `versionModelo`, `reposicionDesdeMvp(..., { simularFalla })`, `FilaReposicion.entrada`, `clientePrivilegiado`, `exigirAdministrador`.
- Produces en `registro.ts`:
  - `export function filasRegistro(respuesta: RespuestaReposicion, usuarioId: string, version: string): Record<string, unknown>[]` (solo filas con `resultado`; columnas de Task 1).
  - `export async function guardarRegistro(cliente: { from(t: string): { insert(f: unknown[]): PromiseLike<{ error: unknown }> } }, filas: Record<string, unknown>[]): Promise<boolean>` (false si hay error o excepción; nunca lanza).
- `RespuestaReposicion` gana `version_modelo: string` y `registro_guardado: boolean`.
- `index.ts`: `consulta: "reposicion"` acepta `simular_falla?: boolean` (si true y no admin → `exigirAdministrador` lanza 403); `consulta: "registro"` devuelve `{ filas }` con las últimas 20 por `creado_en desc` leídas con `sesion.cliente` (RLS).

- [ ] **Step 1:** Tests: `filasRegistro` omite filas sin resultado y copia `version_modelo`, `usuario_id`, `origen`, `motivo_respaldo`, `probabilidad: null`; `guardarRegistro` con un cliente falso que devuelve `{ error: "x" }` → false, y con uno que lanza → false, y con `{ error: null }` → true.
- [ ] **Step 2:** `npm run functions:test` → fallan.
- [ ] **Step 3:** Implementar `registro.ts` y el cableado en `index.ts`. `clientePrivilegiado()` se obtiene dentro de un `try` para que su ausencia dé `registro_guardado: false`.
- [ ] **Step 4:** `npm run functions:test` y `npm run functions:check` → PASS. Con Supabase local y `npm run supabase:functions:serve`: con sesión de vendedor, `simular_falla: true` → 403; con administrador → 200, todos los productos `origen: "respaldo"` y filas nuevas en `predicciones_demanda`; `consulta: "registro"` devuelve ≤ 20 filas.
- [ ] **Step 5:** Commit `feat(prediccion): guardar cada predicción y prueba de falla para administrador`.

### Task 4: Pantalla «Sugerir reposición»

**Files:**

- Modify: `src/funcionalidades/inventario/sugerencia-reposicion.tsx`, `src/funcionalidades/inventario/pagina-inventario.tsx` (pasar `esAdministrador={puedeAjustar}`)

**Interfaces:**

- Consumes: respuesta de Task 3 (`version_modelo`, `registro_guardado`, `resultado.origen`, `resultado.motivo_respaldo`, `consulta: "registro"`).
- Produces: `SugerenciaReposicion({ onReponer, esAdministrador }: { onReponer?: …; esAdministrador?: boolean })`.

- [ ] **Step 1:** Llamada con límite: `Promise.race` entre `functions.invoke` y un temporizador de 15000 ms. Si vence o el error no trae `detalle` de un 4xx, mostrar aviso: «El modelo de demanda no está disponible en este momento. Mientras tanto, decide con la regla del dueño: promedio de ventas de las últimas 4 semanas × semanas de cobertura + stock mínimo − stock actual.» y el botón «Volver a calcular» habilitado.
- [ ] **Step 2:** Filas con `origen === "respaldo"`: etiqueta «Respaldo: regla del dueño» y motivo en texto («el modelo falló», «estimación fuera de rango», «prueba de falla»). Encabezado muestra «Versión del modelo {version_modelo}»; si `registro_guardado === false`, aviso «La sugerencia no quedó registrada.». Reemplazar «u.» por «unidades».
- [ ] **Step 3:** Si `esAdministrador`: casilla «Probar respaldo (simula que el modelo falla)» que envía `simular_falla: true` en el siguiente cálculo.
- [ ] **Step 4:** Botón «Ver registro» que pide `consulta: "registro"` y lista fecha y hora, producto (`sku_modelo`), estimación, sugerencia, origen y versión.
- [ ] **Step 5:** `npm run lint`, `npm run typecheck`, `npm run format:check` (solo archivos tocados) → sin errores. Verificar en el navegador local: cálculo normal, prueba de falla como admin, «Ver registro», y el aviso de no disponible deteniendo el servidor de funciones.
- [ ] **Step 6:** Commit `feat(inventario): mostrar respaldo, prueba de falla y registro de predicciones`.

### Task 5: Verificación final

- [ ] `npm run build`, `npm run supabase:test`, `npm run functions:test`, `npm run functions:check`, y `npm run test:e2e` si el stack local está arriba.
- [ ] Revisar el diff completo. No desplegar: migración remota y deploy de la función requieren autorización explícita del usuario.
