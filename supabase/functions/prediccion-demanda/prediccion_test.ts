/// <reference lib="deno.ns" />

import {
  leerPaginado,
  lunesActualLima,
  precioParaModelo,
  rangoVentasConsideradas,
  type RespuestaReposicion,
  semanasPrevias,
  ventasPorSemana,
} from "./datos-mvp.ts";
import parametros from "./modelo.json" with { type: "json" };
import casos from "./paridad_prueba.json" with { type: "json" };
import { filasRegistro, guardarRegistro } from "./registro.ts";
import {
  catalogoModelo,
  ErrorValidacion,
  eventoSemana,
  type ParametrosModelo,
  fueraDeRango,
  predecirDemanda,
  reposicionConRegla,
  semanaIso,
  sugerirReposicion,
  versionModelo,
} from "./modelo.ts";

const modelo = parametros as ParametrosModelo;

function lanzaValidacion(accion: () => unknown, mensaje: string) {
  try {
    accion();
  } catch (error) {
    if (error instanceof ErrorValidacion) return;
    throw error;
  }
  throw new Error(mensaje);
}

Deno.test(
  "reproduce las predicciones de scikit-learn en todas las filas de prueba",
  () => {
    let maxima = 0;
    for (const caso of casos as {
      registro: Record<string, unknown>;
      esperado: number;
    }[]) {
      const resultado = predecirDemanda(caso.registro, modelo);
      const diferencia = Math.abs(
        resultado.unidades_estimadas - Math.round(caso.esperado * 100) / 100,
      );
      maxima = Math.max(maxima, diferencia);
      if (diferencia > 0.011) {
        throw new Error(
          `${resultado.sku} ${resultado.semana}: ${resultado.unidades_estimadas} vs ${caso.esperado}`,
        );
      }
    }
    if ((casos as unknown[]).length < 500)
      throw new Error("El archivo de paridad está incompleto.");
    console.log(
      `Casos: ${(casos as unknown[]).length} · diferencia máxima: ${maxima}`,
    );
  },
);

Deno.test(
  "calcula la reposición con tiempo de entrega y stock de seguridad",
  () => {
    const resultado = predecirDemanda(
      {
        producto_id: "S02",
        talla: "30",
        semana: "2026-11-02",
        precio_lista: 33,
        descuento: 0,
        ventas_ultimas_4_semanas: [0, 4, 1, 6],
        hubo_quiebre_semana_anterior: false,
        stock_actual: 0,
        tiempo_entrega_semanas: 2,
        stock_seguridad: 2,
      },
      modelo,
    );
    const esperado = Math.max(
      0,
      Math.ceil(resultado.unidades_estimadas * 3 + 2 - 0 - 1e-9),
    );
    if (resultado.cobertura_semanas !== 3)
      throw new Error("La cobertura debe ser entrega + 1.");
    if (Math.abs(resultado.reposicion_sugerida - esperado) > 1)
      throw new Error("Reposición incoherente.");
    if (resultado.accion !== "reponer")
      throw new Error("Sin stock debe sugerir reponer.");
  },
);

Deno.test("con stock de sobra sugiere no reponer", () => {
  const resultado = predecirDemanda(
    {
      producto_id: "S02",
      talla: "30",
      semana: "2026-11-02",
      precio_lista: 33,
      ventas_ultimas_4_semanas: [0, 1, 0, 1],
      stock_actual: 500,
    },
    modelo,
  );
  if (
    resultado.reposicion_sugerida !== 0 ||
    resultado.accion !== "stock suficiente"
  ) {
    throw new Error("Con 500 unidades no debe sugerir reponer.");
  }
});

Deno.test("rechaza entradas inválidas con mensajes claros", () => {
  const base = {
    producto_id: "S02",
    talla: "30",
    semana: "2026-11-02",
    precio_lista: 33,
    ventas_ultimas_4_semanas: [0, 4, 1, 6],
    stock_actual: 0,
  };
  lanzaValidacion(
    () => predecirDemanda({ ...base, talla: "99" }, modelo),
    "talla inexistente",
  );
  lanzaValidacion(
    () => predecirDemanda({ ...base, producto_id: "X99" }, modelo),
    "producto inexistente",
  );
  lanzaValidacion(
    () => predecirDemanda({ ...base, semana: "2026-11-03" }, modelo),
    "semana que no es lunes",
  );
  lanzaValidacion(
    () =>
      predecirDemanda({ ...base, ventas_ultimas_4_semanas: [1, 2] }, modelo),
    "historial corto",
  );
  lanzaValidacion(
    () => predecirDemanda({ ...base, descuento: 0.9 }, modelo),
    "descuento fuera de rango",
  );
  lanzaValidacion(
    () => predecirDemanda({ ...base, stock_actual: undefined }, modelo),
    "falta stock",
  );
});

Deno.test("calendario: semana ISO y fechas comerciales", () => {
  const fecha = (texto: string) => new Date(`${texto}T00:00:00Z`);
  if (semanaIso(fecha("2025-12-29")) !== 1)
    throw new Error("29-12-2025 es semana ISO 1.");
  if (semanaIso(fecha("2026-11-02")) !== 45)
    throw new Error("02-11-2026 es semana ISO 45.");
  if (eventoSemana(fecha("2026-12-14"), "Short", "Adulto") !== "Navidad")
    throw new Error("Navidad");
  if (
    eventoSemana(fecha("2026-06-15"), "Pantalón", "Adulto") !== "Día del Padre"
  )
    throw new Error("Día del Padre");
  if (eventoSemana(fecha("2026-06-15"), "Short", "Adulto") !== "Ninguno")
    throw new Error("Día del Padre solo pantalón adulto");
});

Deno.test(
  "el catálogo expone los 18 productos con nombre, tallas y precio",
  () => {
    const catalogo = catalogoModelo(modelo);
    if (catalogo.productos.length !== 18)
      throw new Error("Deben ser 18 productos.");
    const short = catalogo.productos.find((p) => p.producto_id === "S02");
    if (
      !short ||
      short.nombre !== "Short jean" ||
      !short.tallas.includes("30") ||
      short.precio_lista !== 33
    ) {
      throw new Error("El catálogo no trae los datos del Short jean.");
    }
    if (catalogo.modelo !== modelo.nombre_modelo)
      throw new Error("Debe informar el modelo.");
  },
);

Deno.test("toma el lunes de la semana en hora de Lima", () => {
  // Lunes 16-11-2026 a las 02:00 UTC todavía es domingo 15 en Lima.
  if (lunesActualLima(new Date("2026-11-16T02:00:00Z")) !== "2026-11-09") {
    throw new Error(
      "Antes de medianoche en Lima sigue siendo la semana anterior.",
    );
  }
  if (lunesActualLima(new Date("2026-11-16T06:00:00Z")) !== "2026-11-16") {
    throw new Error("El lunes en Lima empieza una semana nueva.");
  }
  if (lunesActualLima(new Date("2026-11-21T15:00:00Z")) !== "2026-11-16") {
    throw new Error("El sábado pertenece a la semana del lunes 16.");
  }
});

Deno.test("suma las ventas confirmadas por semana de lunes a domingo", () => {
  const semanas = semanasPrevias("2026-11-16").map((d) => d.toISOString());
  if (
    semanas[0] !== "2026-10-19T05:00:00.000Z" ||
    semanas[3] !== "2026-11-09T05:00:00.000Z"
  ) {
    throw new Error("Las 4 semanas previas deben empezar a las 00:00 de Lima.");
  }
  const ventas = ventasPorSemana(
    [
      { cantidad: 2, confirmado_en: "2026-10-19T05:00:00Z" }, // inicio semana 1
      { cantidad: 1, confirmado_en: "2026-10-26T04:59:59Z" }, // domingo 25 en Lima: semana 1
      { cantidad: 3, confirmado_en: "2026-11-02T15:00:00Z" }, // semana 3
      { cantidad: 4, confirmado_en: "2026-11-15T20:00:00Z" }, // domingo 15: semana 4
      { cantidad: 9, confirmado_en: "2026-11-16T15:00:00Z" }, // semana actual: no cuenta
      { cantidad: 9, confirmado_en: "2026-10-18T15:00:00Z" }, // antes de la ventana
    ],
    "2026-11-16",
  );
  if (ventas.join(",") !== "3,0,3,4") {
    throw new Error(`Ventas por semana incorrectas: ${ventas.join(",")}`);
  }
});

Deno.test(
  "usa el precio de la ficha solo si es comparable al del catálogo",
  () => {
    if (precioParaModelo(42, 40) !== 42)
      throw new Error("42 frente a 40 es comparable.");
    if (precioParaModelo(89.9, 45) !== 45)
      throw new Error("89.90 frente a 45 debe usar el catálogo.");
    if (precioParaModelo(null, 30) !== 30)
      throw new Error("Sin precio usa el catálogo.");
  },
);

Deno.test("leerPaginado junta todas las páginas de 1000 filas", async () => {
  const total = 2345;
  const pedidos: [number, number][] = [];
  const { data, error } = await leerPaginado<number>((desde, hasta) => {
    pedidos.push([desde, hasta]);
    const fin = Math.min(hasta, total - 1);
    const filas = [];
    for (let i = desde; i <= fin; i++) filas.push(i);
    return Promise.resolve({ data: filas, error: null });
  });
  if (error || data.length !== total || data[total - 1] !== total - 1) {
    throw new Error(`Se esperaban ${total} filas y llegaron ${data.length}`);
  }
  if (pedidos.length !== 3 || pedidos[2][0] !== 2000) {
    throw new Error(`Páginas inesperadas: ${JSON.stringify(pedidos)}`);
  }
});

// --- Registro y degradación controlada (PROY) ---

const entradaS02 = {
  producto_id: "S02",
  talla: "30",
  semana: "2026-11-02",
  precio_lista: 33,
  descuento: 0,
  ventas_ultimas_4_semanas: [2, 4, 2, 4],
  hubo_quiebre_semana_anterior: false,
  stock_actual: 0,
  tiempo_entrega_semanas: 2,
  stock_seguridad: 2,
};

Deno.test(
  "la versión del modelo combina fecha de entrenamiento y hash",
  async () => {
    const version = await versionModelo(modelo);
    if (!/^\d{4}-\d{2}-\d{2}\+[0-9a-f]{12}$/.test(version))
      throw new Error(`Versión con formato inesperado: ${version}`);
    if (version !== (await versionModelo(modelo)))
      throw new Error("La versión debe ser estable.");
    if (!version.startsWith(modelo.entrenado_hasta))
      throw new Error("La versión debe empezar por la fecha de entrenamiento.");
  },
);

Deno.test("detecta estimaciones fuera de rango", () => {
  if (!fueraDeRango(31, [1, 2, 10, 3])) throw new Error("31 > 3 × 10");
  if (fueraDeRango(30, [1, 2, 10, 3])) throw new Error("30 no supera 3 × 10");
  if (fueraDeRango(9, [0, 0, 0, 0])) throw new Error("Tope mínimo de 10");
  if (!fueraDeRango(11, [0, 0, 0, 0]))
    throw new Error("11 supera el tope mínimo");
  if (!fueraDeRango(Number.NaN, [1, 1, 1, 1]))
    throw new Error("NaN es fuera de rango");
});

Deno.test("la regla del dueño repone con el promedio de 4 semanas", () => {
  const r = reposicionConRegla(
    { ...entradaS02, motivo: "prueba_de_falla" },
    modelo,
  );
  if (r.unidades_estimadas !== 3)
    throw new Error(`Promedio: ${r.unidades_estimadas}`);
  if (r.reposicion_sugerida !== 11)
    throw new Error(`Reposición: ${r.reposicion_sugerida}`);
  if (r.origen !== "respaldo" || r.motivo_respaldo !== "prueba_de_falla")
    throw new Error("Debe marcarse como respaldo con su motivo.");
  if (r.cobertura_semanas !== 3) throw new Error("Cobertura = entrega + 1.");
  if (r.intervalo !== null)
    throw new Error("La regla no tiene intervalo: el ± MAE es del modelo.");
});

Deno.test("la regla del dueño sin ventas repone hasta el stock mínimo", () => {
  const r = reposicionConRegla(
    {
      ...entradaS02,
      ventas_ultimas_4_semanas: [0, 0, 0, 0],
      stock_actual: 1,
      motivo: "error_modelo",
    },
    modelo,
  );
  if (r.unidades_estimadas !== 0 || r.reposicion_sugerida !== 1)
    throw new Error(
      `Esperado 0 y 1, obtenido ${r.unidades_estimadas} y ${r.reposicion_sugerida}`,
    );
});

Deno.test("la predicción del modelo trae origen e intervalo ± MAE", () => {
  const r = predecirDemanda(entradaS02, modelo);
  const mae = modelo.metricas_prueba.MAE;
  if (r.origen !== "modelo" || r.motivo_respaldo !== null)
    throw new Error("Origen debe ser modelo.");
  const inferior =
    Math.round(Math.max(0, r.unidades_estimadas - mae) * 100) / 100;
  const superior = Math.round((r.unidades_estimadas + mae) * 100) / 100;
  if (r.intervalo?.[0] !== inferior || r.intervalo?.[1] !== superior)
    throw new Error(`Intervalo ${r.intervalo} vs [${inferior}, ${superior}]`);
});

Deno.test("sugerirReposicion usa el respaldo cuando se simula la falla", () => {
  const r = sugerirReposicion(entradaS02, modelo, true);
  if (r.origen !== "respaldo" || r.motivo_respaldo !== "prueba_de_falla")
    throw new Error("Debe usar la regla con motivo prueba_de_falla.");
});

Deno.test(
  "sugerirReposicion usa el respaldo si el modelo falla internamente",
  () => {
    const roto = { ...modelo, pesos: modelo.pesos.slice(1) };
    const r = sugerirReposicion(entradaS02, roto, false);
    if (r.origen !== "respaldo" || r.motivo_respaldo !== "error_modelo")
      throw new Error("Debe usar la regla con motivo error_modelo.");
  },
);

Deno.test(
  "sugerirReposicion usa el respaldo si la estimación es fuera de rango",
  () => {
    const desbocado = { ...modelo, intercepto: modelo.intercepto + 1000 };
    const r = sugerirReposicion(entradaS02, desbocado, false);
    if (r.origen !== "respaldo" || r.motivo_respaldo !== "fuera_de_rango")
      throw new Error("Debe usar la regla con motivo fuera_de_rango.");
    if (r.unidades_estimadas !== 3)
      throw new Error("La regla usa el promedio.");
  },
);

Deno.test(
  "sugerirReposicion mantiene el error de validación (dato inválido)",
  () => {
    lanzaValidacion(
      () => sugerirReposicion({ ...entradaS02, talla: "99" }, modelo, false),
      "Una talla inválida no debe caer al respaldo.",
    );
  },
);

// --- Registro de predicciones ---

function respuestaDePrueba(): RespuestaReposicion {
  const resultado = predecirDemanda(entradaS02, modelo);
  return {
    semana: "2026-11-02",
    ventas_desde: "2026-10-05",
    ventas_hasta: "2026-11-01",
    modelo: modelo.nombre_modelo,
    mae_prueba: modelo.metricas_prueba.MAE,
    version_modelo: "v",
    registro_guardado: false,
    productos_sin_vincular: 0,
    productos_con_variantes: 0,
    productos: [
      {
        producto_id: "p1",
        sku: "S02-30",
        nombre: "Short",
        modelo_producto: "S02",
        modelo_talla: "30",
        ventas_ultimas_4_semanas: [2, 4, 2, 4],
        stock_actual: 0,
        stock_seguridad: 2,
        hubo_quiebre_semana_anterior: false,
        entrada: entradaS02,
        resultado,
        error: null,
      },
      {
        producto_id: "p2",
        sku: "X",
        nombre: "Sin cálculo",
        modelo_producto: "S02",
        modelo_talla: "99",
        ventas_ultimas_4_semanas: [0, 0, 0, 0],
        stock_actual: 0,
        stock_seguridad: 0,
        hubo_quiebre_semana_anterior: false,
        entrada: {},
        resultado: null,
        error: "La talla 99 no existe para S02",
      },
    ],
  };
}

Deno.test("filasRegistro arma una fila por producto con resultado", () => {
  const filas = filasRegistro(
    respuestaDePrueba(),
    "usuario-1",
    "2026-11-01+abc",
  );
  if (filas.length !== 1) throw new Error(`Filas: ${filas.length}`);
  const f = filas[0];
  if (
    f.usuario_id !== "usuario-1" ||
    f.version_modelo !== "2026-11-01+abc" ||
    f.producto_id !== "p1" ||
    f.sku_modelo !== "S02-30" ||
    f.semana !== "2026-11-02" ||
    f.origen !== "modelo" ||
    f.motivo_respaldo !== null ||
    f.probabilidad !== null ||
    typeof f.unidades_estimadas !== "number" ||
    typeof f.reposicion_sugerida !== "number" ||
    f.intervalo_inferior === undefined ||
    f.entrada !== entradaS02
  ) {
    throw new Error(`Fila inesperada: ${JSON.stringify(f)}`);
  }
});

Deno.test("guardarRegistro informa si se pudo guardar sin lanzar", async () => {
  const cliente = (resultado: () => Promise<{ error: unknown }>) => ({
    from: () => ({ insert: () => resultado() }),
  });
  if (
    !(await guardarRegistro(
      cliente(async () => ({ error: null })),
      [{}],
    ))
  )
    throw new Error("Sin error debe devolver true.");
  if (
    await guardarRegistro(
      cliente(async () => ({ error: "x" })),
      [{}],
    )
  )
    throw new Error("Con error debe devolver false.");
  if (
    await guardarRegistro(
      cliente(() => Promise.reject(new Error("caído"))),
      [{}],
    )
  )
    throw new Error("Si lanza debe devolver false.");
  if (
    !(await guardarRegistro(
      cliente(async () => ({ error: "x" })),
      [],
    ))
  )
    throw new Error("Sin filas no hay nada que guardar: true.");
});

Deno.test(
  "el rango de ventas consideradas son las 4 semanas previas al lunes",
  () => {
    const r = rangoVentasConsideradas("2026-11-30");
    if (r.desde !== "2026-11-02" || r.hasta !== "2026-11-29")
      throw new Error(`Rango inesperado: ${JSON.stringify(r)}`);
    const cambioDeMes = rangoVentasConsideradas("2026-12-07");
    if (
      cambioDeMes.desde !== "2026-11-09" ||
      cambioDeMes.hasta !== "2026-12-06"
    )
      throw new Error(`Rango inesperado: ${JSON.stringify(cambioDeMes)}`);
  },
);
