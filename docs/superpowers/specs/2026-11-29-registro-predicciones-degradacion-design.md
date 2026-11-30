# Registro de predicciones y degradación controlada del modelo de demanda

Fecha: 2026-11-29 · Estado: aprobado por el usuario (opción A)

## Intención

La consigna del Proyecto Final (PROY) exige, para el modelo integrado al MVP:

- registrar cada predicción con entrada, salida, probabilidad, versión del modelo y
  fecha y hora (Paso 2b «Modelo servido» y componente «Integración ML»);
- un registro consultable durante la demo («Persistencia»);
- degradación controlada: qué ve el usuario y qué decisión se toma si el modelo no
  responde, tarda o devuelve un valor fuera de rango; demostrarlo en vivo es nivel
  Excelente del Indicador 3.

Hoy la Edge Function `prediccion-demanda` no guarda nada, no identifica la versión
del modelo y, si falla, la pantalla solo muestra un error.

## Objetivos

1. Tabla `predicciones_demanda` con una fila por producto en cada cálculo de
   reposición: entrada, salida, versión del modelo, origen (`modelo` | `respaldo`),
   motivo del respaldo, intervalo (± MAE), usuario y fecha.
2. Versión del modelo: `entrenado_hasta` + los primeros 12 caracteres del SHA-256 de los parámetros de `modelo.json` serializados con `JSON.stringify`,
   calculada una vez por proceso.
3. Respaldo por producto en el servidor: si el modelo lanza un error interno o su
   estimación queda fuera de rango, la sugerencia se calcula con la regla del dueño
   (promedio de las 4 semanas previas) con la misma fórmula de reposición, y se
   marca como «respaldo» con su motivo.
4. Fuera de rango: estimación mayor que `max(TOPE_MINIMO, FACTOR × mejor semana de
las últimas 4)`. Constantes con nombre en el código (FACTOR = 3, TOPE_MINIMO = 10).
5. Prueba de falla (opción A): solo el administrador puede enviar
   `simular_falla: true`; el servidor trata el modelo como caído para todos los
   productos, usa el respaldo y lo registra con motivo `prueba_de_falla`.
6. Servicio caído completo: si la función no responde en 15 s o responde con error
   5xx o de red, la pantalla explica que el modelo no está disponible y muestra la
   regla manual (promedio de 4 semanas × semanas de cobertura + stock mínimo −
   stock) para decidir mientras tanto.
7. «Ver registro» en el diálogo: últimas 20 predicciones con fecha, producto,
   estimación, sugerencia, origen y versión.
8. Probabilidad: es regresión, así que no hay probabilidad; se registra un
   intervalo de ± MAE de prueba y el campo `probabilidad` queda nulo y documentado.

## No objetivos

- No se cambia el modelo ni `modelo.json` (eso es el ciclo de mejora del Paso 2b).
- No se registran las llamadas `catalogo` ni la predicción suelta por JSON (solo
  la consulta `reposicion`, que es el flujo de negocio).
- No se calcula el respaldo en el navegador cuando la función está caída: se muestra
  la regla manual, porque el navegador no tiene los datos agregados.

## Restricciones

- Nueva migración con RLS en la misma migración. Ambos roles leen (información
  compartida del equipo). `authenticated` no tiene insert/update/delete: escribe
  solo la Edge Function con `clientePrivilegiado()` (service role, solo servidor).
- `usuario_id` lo pone el servidor a partir de la sesión, nunca el cliente.
- `simular_falla` se ignora con 403 si el usuario no es administrador.
- Si falla el insert del registro, la sugerencia igual se devuelve (el registro no
  bloquea la operación), pero la respuesta indica `registro_guardado: false`.
- Textos de interfaz en español; «unidades» en lugar de «u.».

## Enfoques considerados

- **A (elegido): interruptor «Probar respaldo» solo para administrador.**
  Demostración controlada y repetible; queda registrada como prueba.
- B: apagar la Edge Function en Supabase durante la demo. Más real, pero riesgoso
  en vivo y no deja registro.

## Decisiones dejadas al implementador

- Nombres internos de funciones y estructura de los tests.
- Forma exacta del listado «Ver registro» dentro del diálogo existente.
