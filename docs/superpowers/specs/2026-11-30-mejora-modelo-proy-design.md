# Corrección y mejora del modelo de demanda (PROY, Paso 2)

Fecha: 2026-11-30 · Estado: aprobado por el usuario

## Intención

La consigna del Proyecto Final exige (Paso 2a) corregir el modelo de APF3 según la
retroalimentación, re-verificar en código los siete criterios de coherencia y
validar el modelo contra al menos 30 registros reales; y (Paso 2b) ejecutar al
menos una línea de mejora y comparar APF3 entregado → APF3 corregido → PROY con la
misma partición, el mismo preprocesamiento y `random_state` fijo.

La retroalimentación de APF3 (18.70/20) no encontró errores de pipeline; sus
observaciones son de trazabilidad y robustez: conteo «52 semanas × SKU», 4 910 vs
4 964 líneas cargadas al MVP, brecha validación − entrenamiento negativa (probar
validación en Navidad), intervalo de confianza de la mejora, Excel de entrada del
generador no entregado y visto bueno del SVR (ya otorgado por el docente).

## Objetivos

1. Notebook nuevo `ml/PROY_TD_Grupo1_ML_Mejora.ipynb`; el de APF3 y su enlace de
   Colab no se modifican. Usa los mismos CSV, la misma partición 34/7/7 semanas y
   SEMILLA = 42, y corre en Colab con la misma celda de arranque.
2. Ficha de coherencia: los 7 criterios (escala del negocio; rangos y unidades;
   consistencia lógica y temporal; relaciones plausibles; señal ni nula ni perfecta;
   coherencia con el Contrato de Datos; mezcla real + simulado) evaluados en código,
   con tabla Cumple/No cumple y la evidencia numérica de cada uno.
3. Tabla de corrección de APF3: una fila por observación del reporte → corrección
   aplicada → evidencia (celda o métrica).
4. Validación con registros reales: 32 casos producto-semana (80 ventas reales sin
   talla). El modelo final predice cada talla con su contexto del dataset y se suma
   por producto; si la semana tiene menos de 6 días hábiles con registro, la
   predicción se escala por días/6. Se reporta caso por caso, sin usarlo para elegir
   modelo. Los reales no entrenan.
5. Línea de mejora (a) + (b): variables nuevas justificadas por el negocio —
   `media_8` (promedio de hasta 8 semanas previas, mínimo 4 para no perder filas),
   `tendencia` (venta_lag1 − venta_lag4) y `venta_producto_lag1` (venta de la semana
   anterior sumando todas las tallas del producto) — con SVR lineal y Ridge
   reajustados por validación cruzada temporal solo sobre entrenamiento y espacio de
   búsqueda declarado.
6. Tabla comparativa: Dummy, regla del dueño, ingenuo, APF3 entregado (métricas
   reportadas), APF3 corregido (SVR reentrenado con el mismo pipeline) y los modelos
   PROY. Selección por MAE de validación; prueba usada una sola vez.
7. Bootstrap pareado (10 000 remuestreos, semilla 42) del ΔMAE del elegido frente a
   la regla del dueño y frente al APF3 corregido, con IC95.
8. Robustez: pliegue con validación en las semanas de Navidad, solo informativo.
9. Decisión argumentada: si PROY no mejora al APF3 corregido, se conserva el SVR.
10. Exportar el modelo elegido (`modelo/modelo_demanda_proy.joblib`) con versión y
    una predicción de ejemplo.

## No objetivos

- No se despliega un modelo nuevo en la Edge Function en este paso; si gana PROY,
  su integración (nuevas variables en `modelo.ts`/`predecir.py`) es un plan aparte.
- No se cambia el dataset ni la partición; la extensión de noviembre no entra.
- No se usa clustering (bonificación opcional, fuera de este alcance).

## Enfoques considerados

- **Elegido: variables nuevas + reajuste con SVR y Ridge (líneas a + b).** Atiende el
  sesgo y las negativas sin salir de los algoritmos de U3 y mantiene un modelo
  lineal exportable.
- Regresión de Poisson: descartada por no estar en la fila de regresión de U3.
- Gradient Boosting con pérdida Poisson: está en U3, pero exigiría exportar árboles a
  la Edge Function; ya fue evaluado en APF3 sin ganar en validación.

## Decisiones dejadas al implementador

- Organización de celdas y nombres internos.
- Formato visual de las tablas.
