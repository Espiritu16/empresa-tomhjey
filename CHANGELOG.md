# CHANGELOG · Empresa Tomhjey

Cambios del MVP y del modelo de demanda entre los avances del curso Innovación y
Transformación Digital. Cada entrada remite a su commit en
<https://github.com/Espiritu16/empresa-tomhjey>.

## PROY · Proyecto Final (después de APF3, 19 al 29 de noviembre de 2026)

### Modelo de demanda

- **Notebook `ml/PROY_TD_Grupo1_ML_Mejora.ipynb`** (`071ceae`):
  - ficha de coherencia con los 7 criterios en código;
  - tabla de corrección de APF3 y reconciliación de conteos;
  - línea de mejora con variables de negocio y reajuste del SVM lineal (SVR) y Ridge;
  - comparación APF3 entregado → corregido → PROY con bootstrap y prueba de Navidad;
  - validación con 32 casos reales.

  Las variables nuevas empatan en validación, así que se conserva el SVM lineal (SVR) de APF3,
  que ya está desplegado.

- **Cifras de impacto en código** (`577afc2`): la sección 6.5 del notebook PROY
  calcula el error absoluto total y las unidades estimadas de más y de menos
  frente a la regla del dueño.
- **Ejecución en Google Colab** desde el repositorio público, con la misma celda
  de arranque en los dos notebooks (`b3115d9`, `6521959`).

### MVP

- **Registro de predicciones** (`0c2eeb3`):
  - la tabla nueva `predicciones_demanda` (con RLS) guarda la entrada, la salida,
    la versión del modelo, el origen (modelo o respaldo), el usuario y la fecha de
    cada sugerencia;
  - solo escribe la Edge Function, del lado del servidor.
- **Degradación controlada** (`0c2eeb3`):
  - si el modelo falla o su estimación queda fuera de rango (más de 3 veces la
    mejor de las 4 semanas previas, con un mínimo de 10 unidades), la sugerencia
    se calcula con la regla del dueño (promedio de 4 semanas) y se marca como
    «Respaldo»;
  - si el servicio no responde en 15 s, la llamada se cancela y la pantalla
    muestra la regla manual para decidir.
- **Prueba de falla para la demo** (`0c2eeb3`): casilla «Probar respaldo»
  visible solo para el administrador; si un vendedor intenta forzarla, la
  función responde 403.
- **«Ver registro»** (`0c2eeb3`): muestra las predicciones guardadas con su
  versión.
- **Tablas por páginas con buscador**: la sugerencia y el registro muestran 10
  filas por página y se filtran por producto, SKU, modelo o talla; el registro
  trae las últimas 100 predicciones. Recomendación de prioridad media de la
  tabla de validación con la MiPYME.
- **Nombre completo en el registro**: cada predicción muestra el nombre del
  producto, su SKU, el modelo y la talla en lugar del código del modelo.
  Recomendación de prioridad media.
- **Usabilidad** (`0c2eeb3`): la sugerencia muestra la versión del modelo y dice
  «unidades» en lugar de «u.».
- **Fecha de corte de las ventas** (`6a89676`): «Sugerir reposición» muestra
  «Ventas consideradas hasta: …» (las 4 semanas completas anteriores al lunes) y
  aclara que las ventas de la semana en curso entran en la sugerencia del
  próximo lunes. Recomendación de prioridad alta de la tabla de validación con la
  MiPYME.
- **Aviso de privacidad** (`a46e6c8`, PR #1): página pública `/privacidad` con el
  titular del banco de datos, los datos tratados, las finalidades, la
  conservación y el procedimiento ARCO (Ley N.° 29733), enlazada desde el acceso,
  la activación de cuenta y el formulario de clientes.
- **Buscador en Ventas** (`84f2780`):
  - filtra por nombre o número de documento del cliente;
  - busca en la base, así que también encuentra ventas anteriores a las 200 más
    recientes que se listan;
  - la búsqueda queda en la dirección (`?buscar=`);
  - avisa cuando la lista llegó al máximo.
- **Buscadores más anchos en PC** en Inventario, Productos, Clientes y Ventas:
  muestran el texto de ayuda completo; en el celular siguen ocupando toda la
  fila.

### Correcciones y pruebas

- Los buscadores de la barra seguían midiendo unos 208 px en PC tras `84f2780`:
  su ancho era un porcentaje de una etiqueta que se ajusta a su contenido. Ahora
  la barra les reserva hasta 28rem y se encogen sin desbordarse en pantallas
  angostas.
- La limpieza de las pruebas E2E borra el registro de predicciones de sus
  cuentas temporales; antes no podía eliminar esas cuentas (`0c2eeb3`).
- Pruebas nuevas:
  - pgTAP de la tabla y sus permisos;
  - Deno del respaldo, la versión y el registro;
  - E2E de la prueba de falla y de la respuesta lenta.

## APF3 · Machine Learning (después de APF2, 11 al 18 de noviembre de 2026)

### Modelo de demanda

- Modelo de demanda semanal por SKU con líneas base y modelos de U3 (`331252a`);
  se agregan SVM lineal y KNN a la comparación (`a0a6528`).
- El modelo se despliega como la Edge Function `prediccion-demanda`, con prueba de
  paridad frente a scikit-learn en las 567 filas de prueba (`60e0608`).

### MVP

- **Sugerencia de reposición en Inventario** con el modelo de demanda
  (`ce33c0c`):
  - en una segunda versión toma sola las ventas confirmadas, el stock y el stock
    mínimo de cada producto vinculado (`1fddd1c`);
  - explica por qué un producto no aparece (`a9bb07a`).
- **«Reponer» desde la sugerencia:** abre la entrada con las unidades sugeridas
  (`ae05ef9`, `ea8b1f7`).
- **Entradas de mercadería:** movimiento «entrada» con su RPC, auditoría y
  pruebas (`ea8b1f7`).
- **Historial simulado rotulado:** `ventas.origen` distingue las ventas
  registradas de las simuladas, y un trigger impide emitir comprobantes de las
  simuladas (`124fdb0`).
- **Rediseño del panel** (`9f50fc6`, `b81ba42`):
  - tablero de Inicio;
  - código de barras con cámara o pistola lectora;
  - modo oscuro;
  - tablas como tarjetas en el celular.
- **Seguridad:** actualización a Next.js 16.4.6 por vulnerabilidades de la 16.4.0
  (`9f50fc6`).

## APF2 · MVP (6 al 14 de octubre de 2026)

- **Primera versión del MVP:**
  - backend en Supabase con RLS;
  - roles de administrador y vendedor;
  - ventas, productos, inventario, clientes y reportes;
  - facturas y boletas electrónicas con NubeFacT;
  - asistente IA;
  - pruebas E2E (`78143ca` a `982badb`).
- Las ventas y reportes se comparten con todo el equipo (`d5e4301`).
