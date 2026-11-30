# Corrección y mejora del modelo (PROY) — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Notebook `ml/PROY_TD_Grupo1_ML_Mejora.ipynb` que corrige y mejora el modelo de APF3 según la consigna del PROY, reproducible de inicio a fin.

**Architecture:** Notebook nuevo que reutiliza los CSV de `ml/datos/`, la partición y el preprocesamiento del notebook de APF3 (copiados, no importados) y agrega ficha de coherencia, casos reales, variables nuevas, comparación, bootstrap y exportación. Cada sección termina con `assert` que fijan los resultados esperados: son las pruebas del notebook.

**Tech Stack:** Python 3.14, pandas 3.1.1, scikit-learn 1.9.1, numpy 2.5.4, nbconvert para ejecución limpia.

**Spec:** `docs/superpowers/specs/2026-11-30-mejora-modelo-proy-design.md`

## Global Constraints

- SEMILLA = 42 en todo; misma partición que APF3: 2 754 / 567 / 567 filas (34/7/7 semanas).
- No modificar `ml/APF3_TD_Grupo1_ML_Innovacion.ipynb` ni los CSV de `ml/datos/`.
- Primera celda de código: arranque de Colab igual al de APF3 (clona el repo público y entra a `ml/`).
- Textos en español; «unidades», nunca «u.».
- La prueba se usa una sola vez, después de elegir por MAE de validación.

## Review Focus

- Variables nuevas no deben filtrar el futuro: todas usan solo semanas previas (`shift(1)`). Assert en Task 2.
- `media_8` no debe eliminar filas: el conteo de filas modeladas sigue en 3 888. Assert en Task 2.
- Semana real parcial (14/09, 3 días) escalada por días/6. Assert en Task 3.
- El APF3 corregido debe reproducir el SVR entregado (MAE validación 1.371, prueba 1.406 ± 0.001). Assert en Task 2.
- Ejecución limpia en Colab sin archivos locales extra. Verificación en Task 4.

---

### Task 1: Ficha de coherencia y tabla de corrección

**Files:** Create `ml/PROY_TD_Grupo1_ML_Mejora.ipynb` (generado con un script de construcción en el scratchpad; el script no se versiona).

- [ ] Secciones 0–3: portada, arranque Colab, imports, carga de datos y reconciliación de conteos (4 228 filas = Σ semanas activas por SKU; 52 × 85 = 4 420 − 192 por lanzamientos; 4 964 líneas en CSV simulados) con `assert`.
- [ ] Ficha de coherencia: DataFrame de 7 filas (criterio, métrica, umbral, resultado, veredicto) y `assert (ficha.veredicto == "Cumple").all()`.
- [ ] Tabla de corrección de APF3 (observación → corrección → evidencia) con las 7 observaciones del reporte.
- [ ] Ejecutar con nbconvert → 0 errores.

### Task 2: APF3 corregido, variables nuevas y comparación

- [ ] `crear_variables` de APF3 + `media_8`, `tendencia`, `venta_producto_lag1`; asserts: filas modeladas = 3 888, sin nulos, `media_8` de la semana t no depende de t (comparación con recálculo sobre datos truncados).
- [ ] Partición idéntica (asserts de tamaños); APF3 corregido = SVR(C=0.1, ε=0.1) con variables APF3; assert MAE val ≈ 1.371 y MAE prueba ≈ 1.406.
- [ ] GridSearchCV temporal para «SVM lineal PROY» y «Ridge PROY» con variables nuevas; espacio de búsqueda declarado en una tabla.
- [ ] Tabla de validación → elegido por MAE; luego tabla de prueba única: Dummy, ingenuo, regla, APF3 entregado (métricas reportadas, fijas), APF3 corregido, modelos PROY.
- [ ] Bootstrap pareado ΔMAE (elegido vs regla y vs APF3 corregido), IC95; pliegue de Navidad informativo; decisión argumentada en markdown generada a partir de los números.

### Task 3: Casos reales y exportación

- [ ] Casos reales: 32 producto-semana; escala días/6; tabla caso por caso (real, predicho, error, acierta si |error| ≤ max(2, 30 % del real)); asserts: 32 casos, factor 0.5 en la semana del 14/09.
- [ ] Exportar `modelo/modelo_demanda_proy.joblib` con versión (fecha + SHA-256 de los parámetros), variables y métricas; predicción de ejemplo S02-30.

### Task 4: Verificación

- [ ] Ejecución limpia con nbconvert en venv con `requirements.txt` → 0 errores; asserts pasan.
- [ ] Revisar diff; sin commits ni push sin confirmación del usuario.
