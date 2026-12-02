"use client";

import { useState, type ReactNode } from "react";
import { crearClienteSupabase } from "@/compartido/supabase/cliente";
import { DialogoModal } from "@/compartido/componentes/dialogo-modal";

/**
 * Sugerencia de reposición con el modelo de demanda del APF3.
 * No pide datos: la Edge Function `prediccion-demanda` toma, con la sesión del
 * usuario, las ventas confirmadas de las últimas 4 semanas, el stock, el precio y
 * el stock mínimo de cada producto vinculado al catálogo del modelo.
 */

type Resultado = {
  semana: string;
  evento: string;
  unidades_estimadas: number;
  unidades_estimadas_redondeadas: number;
  cobertura_semanas: number;
  reposicion_sugerida: number;
  accion: "reponer" | "stock suficiente";
  origen: "modelo" | "respaldo";
  motivo_respaldo: MotivoRespaldo | null;
  intervalo: [number, number] | null;
};

type MotivoRespaldo = "error_modelo" | "fuera_de_rango" | "prueba_de_falla";

const MOTIVOS_RESPALDO: Record<MotivoRespaldo, string> = {
  error_modelo: "el modelo falló",
  fuera_de_rango: "estimación fuera de rango",
  prueba_de_falla: "prueba de falla",
};

/** Si el modelo no responde en este tiempo, se avisa y se ofrece la regla manual. */
const TIEMPO_LIMITE_MS = 15_000;

const AVISO_SERVICIO_CAIDO =
  "El modelo de demanda no está disponible en este momento. Mientras tanto, decide con la regla del dueño: promedio de ventas de las últimas 4 semanas × semanas de cobertura + stock mínimo − stock actual.";

type FilaRegistro = {
  id: number;
  creado_en: string;
  sku_modelo: string;
  version_modelo: string;
  origen: "modelo" | "respaldo";
  motivo_respaldo: MotivoRespaldo | null;
  unidades_estimadas: number;
  reposicion_sugerida: number;
  /** Producto del catálogo; null si se eliminó después de la predicción. */
  producto: { nombre: string; sku: string } | null;
};

/** Filas por página en las tablas de la sugerencia y del registro. */
const FILAS_POR_PAGINA = 10;

export type Fila = {
  producto_id: string;
  sku: string;
  nombre: string;
  modelo_producto: string;
  modelo_talla: string;
  ventas_ultimas_4_semanas: number[];
  stock_actual: number;
  stock_seguridad: number;
  hubo_quiebre_semana_anterior: boolean;
  resultado: Resultado | null;
  error: string | null;
};

type Respuesta = {
  semana: string;
  /** Primer y último día de las ventas confirmadas que usa la sugerencia. */
  ventas_desde?: string;
  ventas_hasta?: string;
  modelo: string;
  mae_prueba: number;
  version_modelo: string;
  registro_guardado: boolean;
  productos: Fila[];
  productos_sin_vincular: number;
  productos_con_variantes: number;
};

function formatearLunes(fecha: string): string {
  return new Intl.DateTimeFormat("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${fecha}T12:00:00`));
}

function formatearDia(fecha: string): string {
  return new Intl.DateTimeFormat("es-PE", {
    day: "numeric",
    month: "long",
  }).format(new Date(`${fecha}T12:00:00`));
}

function formatearNumero(valor: number): string {
  return new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(
    valor,
  );
}

function formatearFechaHora(fecha: string): string {
  return new Intl.DateTimeFormat("es-PE", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(fecha));
}

/**
 * Un rechazo del servidor (4xx con detalle) se muestra tal cual. Sin respuesta,
 * tiempo agotado o error 5xx significan que el servicio del modelo no está disponible.
 */
async function leerError(error: {
  message: string;
  context?: unknown;
}): Promise<string> {
  if (error.context instanceof Response && error.context.status < 500) {
    try {
      const cuerpo = (await error.context.clone().json()) as {
        detalle?: string;
      };
      if (cuerpo.detalle) return cuerpo.detalle;
    } catch {
      // Respuesta sin JSON: se trata como servicio no disponible.
    }
  }
  return AVISO_SERVICIO_CAIDO;
}

/**
 * Llama a la Edge Function con un tiempo límite. Al vencer, la petición se cancela
 * (así no se registra una sugerencia que el usuario nunca vio) y vuelve como error de red.
 */
function invocarModelo<T>(cuerpo: Record<string, unknown>) {
  return crearClienteSupabase().functions.invoke<T>("prediccion-demanda", {
    body: cuerpo,
    timeout: TIEMPO_LIMITE_MS,
  });
}

type Propiedades = {
  /** Si se indica, cada fila por reponer ofrece abrir el ajuste ya precargado. */
  onReponer?: (fila: Fila, semana: string) => void;
  /** Solo el administrador puede forzar la prueba de falla del modelo. */
  esAdministrador?: boolean;
};

export function SugerenciaReposicion({
  onReponer,
  esAdministrador = false,
}: Propiedades) {
  const [abierto, setAbierto] = useState(false);
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [simularFalla, setSimularFalla] = useState(false);
  const [registro, setRegistro] = useState<FilaRegistro[] | null>(null);
  const [cargandoRegistro, setCargandoRegistro] = useState(false);
  const [errorRegistro, setErrorRegistro] = useState<string | null>(null);

  async function calcular() {
    setCargando(true);
    setError(null);
    const { data, error: errorFuncion } = await invocarModelo<Respuesta>({
      consulta: "reposicion",
      ...(esAdministrador && simularFalla ? { simular_falla: true } : {}),
    });
    setCargando(false);
    if (errorFuncion || !Array.isArray(data?.productos)) {
      setError(
        errorFuncion
          ? await leerError(errorFuncion)
          : "El modelo no devolvió sugerencias.",
      );
      return;
    }
    setRespuesta(data);
    if (registro) void verRegistro();
  }

  async function verRegistro() {
    setCargandoRegistro(true);
    setErrorRegistro(null);
    const { data, error: errorFuncion } = await invocarModelo<{
      filas: FilaRegistro[];
    }>({ consulta: "registro" });
    setCargandoRegistro(false);
    if (errorFuncion || !Array.isArray(data?.filas)) {
      setErrorRegistro(
        errorFuncion
          ? await leerError(errorFuncion)
          : "No se pudo leer el registro.",
      );
      return;
    }
    setRegistro(data.filas);
  }

  function abrir() {
    setAbierto(true);
    void calcular();
  }

  const porReponer =
    respuesta?.productos.filter((fila) => fila.resultado?.accion === "reponer")
      .length ?? 0;

  return (
    <>
      <button
        className="modulo-operativo__boton-secundario"
        onClick={abrir}
        type="button"
      >
        Sugerir reposición
      </button>
      <DialogoModal
        abierto={abierto}
        ancho="amplio"
        onCerrar={() => setAbierto(false)}
        titulo="Sugerir reposición"
      >
        <div className="sugerencia-reposicion">
          {respuesta?.ventas_hasta && respuesta.ventas_desde ? (
            <p className="sugerencia-reposicion__corte">
              <strong>
                Ventas consideradas hasta:{" "}
                {formatearLunes(respuesta.ventas_hasta)}
              </strong>{" "}
              (desde el {formatearDia(respuesta.ventas_desde)}). Las ventas de
              esta semana entran en la sugerencia del próximo lunes.
            </p>
          ) : null}
          {respuesta ? (
            <p className="sugerencia-reposicion__ayuda">
              Semana del {formatearLunes(respuesta.semana)}. Se calculó con las
              ventas confirmadas de las 4 semanas anteriores, el stock actual y
              el stock mínimo de cada producto. Modelo {respuesta.modelo}, error
              medio de ±{respuesta.mae_prueba} unidades por semana. Versión del
              modelo {respuesta.version_modelo}. Es una sugerencia: la decisión
              de compra es tuya.
            </p>
          ) : (
            <p className="sugerencia-reposicion__ayuda" role="status">
              {cargando
                ? "Calculando con las ventas registradas…"
                : "Calcula cuánto conviene pedir de cada producto vinculado al modelo de demanda."}
            </p>
          )}

          {error ? (
            <p
              className="modulo-operativo__aviso modulo-operativo__aviso--error"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          {respuesta && !respuesta.registro_guardado ? (
            <p className="modulo-operativo__aviso" role="status">
              La sugerencia no quedó registrada.
            </p>
          ) : null}

          {respuesta && respuesta.productos.length === 0 ? (
            <div className="modulo-operativo__vacio" role="status">
              <strong>Aún no hay productos vinculados al modelo</strong>
              <span>
                El modelo conoce el catálogo de pantalones y shorts de Tomhjey
                Jeans. Para ver la sugerencia, en Productos crea o edita un
                producto de ese catálogo (un producto por talla) y elige su
                «Vínculo con el modelo de demanda».
              </span>
              <MotivosSinVinculo respuesta={respuesta} />
            </div>
          ) : null}

          {respuesta && respuesta.productos.length > 0 ? (
            <>
              <p className="sugerencia-reposicion__resumen">
                <strong>{porReponer}</strong>{" "}
                {porReponer === 1
                  ? "producto conviene reponer"
                  : "productos conviene reponer"}{" "}
                de {respuesta.productos.length} vinculados.
              </p>
              <MotivosSinVinculo respuesta={respuesta} />
              <TablaPaginada
                etiqueta="la sugerencia"
                filas={respuesta.productos}
                textoDe={(fila) =>
                  `${fila.nombre} ${fila.sku} ${fila.modelo_producto} ${fila.modelo_talla}`
                }
              >
                {(visibles) => (
                  <div className="modulo-operativo__tabla-contenedor">
                    <table
                      aria-label="Sugerencia de reposición"
                      className="modulo-operativo__tabla"
                    >
                      <thead>
                        <tr>
                          <th scope="col">Producto</th>
                          <th scope="col">Ventas últimas 4 semanas</th>
                          <th scope="col">Stock</th>
                          <th scope="col">Se estima vender</th>
                          <th scope="col">Sugerencia</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibles.map((fila) => (
                          <tr key={fila.producto_id}>
                            <td data-etiqueta="Producto" data-principal>
                              <strong>{fila.nombre}</strong>
                              <small className="modulo-operativo__detalle">
                                {fila.sku} · modelo {fila.modelo_producto} talla{" "}
                                {fila.modelo_talla}
                              </small>
                            </td>
                            <td data-etiqueta="Ventas últimas 4 semanas">
                              <span className="celda-con-detalle">
                                {fila.ventas_ultimas_4_semanas
                                  .map(formatearNumero)
                                  .join(" · ")}
                                {fila.hubo_quiebre_semana_anterior ? (
                                  <small className="modulo-operativo__detalle">
                                    Se agotó la semana pasada
                                  </small>
                                ) : null}
                              </span>
                            </td>
                            <td data-etiqueta="Stock">
                              <span className="celda-con-detalle">
                                {formatearNumero(fila.stock_actual)}
                                <small className="modulo-operativo__detalle">
                                  mínimo {formatearNumero(fila.stock_seguridad)}
                                </small>
                              </span>
                            </td>
                            <td data-etiqueta="Se estima vender">
                              {fila.resultado
                                ? `${formatearNumero(Math.round(fila.resultado.unidades_estimadas * 10) / 10)} unidades`
                                : "—"}
                            </td>
                            <td data-etiqueta="Sugerencia">
                              {fila.resultado?.origen === "respaldo" ? (
                                <small className="sugerencia-reposicion__respaldo">
                                  Respaldo: regla del dueño (
                                  {fila.resultado.motivo_respaldo
                                    ? MOTIVOS_RESPALDO[
                                        fila.resultado.motivo_respaldo
                                      ]
                                    : "sin modelo"}
                                  )
                                </small>
                              ) : null}
                              {fila.resultado ? (
                                fila.resultado.accion === "reponer" ? (
                                  <span className="sugerencia-reposicion__accion">
                                    <span className="estado estado--duda">
                                      Pedir {fila.resultado.reposicion_sugerida}{" "}
                                      unidades
                                    </span>
                                    {onReponer ? (
                                      <button
                                        aria-label={`Reponer ${fila.nombre}`}
                                        className="modulo-operativo__boton-secundario sugerencia-reposicion__reponer"
                                        onClick={() => {
                                          setAbierto(false);
                                          onReponer(fila, respuesta.semana);
                                        }}
                                        type="button"
                                      >
                                        Reponer
                                      </button>
                                    ) : null}
                                  </span>
                                ) : (
                                  <span className="estado estado--bien">
                                    Stock suficiente
                                  </span>
                                )
                              ) : (
                                <span className="estado estado--peligro">
                                  {fila.error ?? "Sin cálculo"}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </TablaPaginada>
            </>
          ) : null}

          {registro ? <RegistroPredicciones filas={registro} /> : null}
          {errorRegistro ? (
            <p
              className="modulo-operativo__aviso modulo-operativo__aviso--error"
              role="alert"
            >
              {errorRegistro}
            </p>
          ) : null}

          {esAdministrador ? (
            <label className="sugerencia-reposicion__prueba">
              <input
                checked={simularFalla}
                onChange={(evento) => setSimularFalla(evento.target.checked)}
                type="checkbox"
              />
              <span>
                Probar respaldo (simula que el modelo falla y usa la regla del
                dueño)
              </span>
            </label>
          ) : null}

          <div className="modulo-operativo__acciones modulo-operativo__acciones--dialogo">
            <button
              className="modulo-operativo__boton-secundario"
              onClick={() => setAbierto(false)}
              type="button"
            >
              Cerrar
            </button>
            <button
              className="modulo-operativo__boton-secundario"
              disabled={cargandoRegistro}
              onClick={() => void verRegistro()}
              type="button"
            >
              {cargandoRegistro ? "Cargando registro…" : "Ver registro"}
            </button>
            <button
              className="boton-principal"
              disabled={cargando}
              onClick={() => void calcular()}
              type="button"
            >
              {cargando ? "Calculando…" : "Volver a calcular"}
            </button>
          </div>
        </div>
      </DialogoModal>
    </>
  );
}

/** Explica por qué algunos productos no aparecen en la sugerencia. */
function MotivosSinVinculo({ respuesta }: { respuesta: Respuesta }) {
  const sinVincular = respuesta.productos_sin_vincular;
  const conVariantes = respuesta.productos_con_variantes;
  if (!sinVincular && !conVariantes) return null;
  return (
    <ul className="sugerencia-reposicion__motivos">
      {sinVincular ? (
        <li>
          {sinVincular === 1
            ? "1 producto no tiene vínculo: si es del catálogo de pantalones y shorts, edítalo en Productos y elige su vínculo."
            : `${sinVincular} productos no tienen vínculo: si son del catálogo de pantalones y shorts, edítalos en Productos y elige su vínculo.`}
        </li>
      ) : null}
      {conVariantes ? (
        <li>
          {conVariantes === 1
            ? "1 producto tiene variantes de talla o color y todavía no se puede vincular; por ahora el vínculo es para productos simples."
            : `${conVariantes} productos tienen variantes de talla o color y todavía no se pueden vincular; por ahora el vínculo es para productos simples.`}
        </li>
      ) : null}
    </ul>
  );
}

/** Últimas predicciones guardadas: permite reproducir lo mostrado en la demo. */
function RegistroPredicciones({ filas }: { filas: FilaRegistro[] }) {
  if (filas.length === 0) {
    return (
      <p className="sugerencia-reposicion__ayuda" role="status">
        Todavía no hay predicciones registradas.
      </p>
    );
  }
  return (
    <section className="sugerencia-reposicion__tabla">
      <h3 className="sugerencia-reposicion__subtitulo">
        Registro de predicciones
      </h3>
      <TablaPaginada
        etiqueta="el registro"
        filas={filas}
        textoDe={(fila) =>
          `${fila.producto?.nombre ?? ""} ${fila.producto?.sku ?? ""} ${fila.sku_modelo}`
        }
      >
        {(visibles) => (
          <div className="modulo-operativo__tabla-contenedor">
            <table
              aria-label="Registro de predicciones"
              className="modulo-operativo__tabla"
            >
              <thead>
                <tr>
                  <th scope="col">Fecha y hora</th>
                  <th scope="col">Producto</th>
                  <th scope="col">Se estima vender</th>
                  <th scope="col">Sugerencia</th>
                  <th scope="col">Origen</th>
                  <th scope="col">Versión</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((fila) => (
                  <tr key={fila.id}>
                    <td data-etiqueta="Fecha y hora" data-principal>
                      {formatearFechaHora(fila.creado_en)}
                    </td>
                    <td data-etiqueta="Producto">
                      <ProductoRegistro fila={fila} />
                    </td>
                    <td data-etiqueta="Se estima vender">
                      {formatearNumero(Number(fila.unidades_estimadas))}{" "}
                      unidades
                    </td>
                    <td data-etiqueta="Sugerencia">
                      Pedir {fila.reposicion_sugerida} unidades
                    </td>
                    <td data-etiqueta="Origen">
                      {fila.origen === "respaldo"
                        ? `Respaldo (${fila.motivo_respaldo ? MOTIVOS_RESPALDO[fila.motivo_respaldo] : "sin modelo"})`
                        : "Modelo"}
                    </td>
                    <td data-etiqueta="Versión">{fila.version_modelo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TablaPaginada>
    </section>
  );
}

/** Nombre, SKU, modelo y talla del producto de una predicción guardada. */
function ProductoRegistro({ fila }: { fila: FilaRegistro }) {
  // sku_modelo es «modelo-talla», por ejemplo «P01-32».
  const separador = fila.sku_modelo.lastIndexOf("-");
  const modelo = fila.sku_modelo.slice(0, separador);
  const talla = fila.sku_modelo.slice(separador + 1);
  return (
    <span className="celda-con-detalle">
      <strong>{fila.producto?.nombre ?? "Producto eliminado"}</strong>
      <small className="modulo-operativo__detalle">
        {fila.producto ? `${fila.producto.sku} · ` : ""}modelo {modelo} talla{" "}
        {talla}
      </small>
    </span>
  );
}

/** Minúsculas y sin tildes, para que «pantalon» encuentre «Pantalón». */
function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Buscador por producto y páginas de FILAS_POR_PAGINA filas para una tabla. */
function TablaPaginada<T>({
  etiqueta,
  filas,
  textoDe,
  children,
}: {
  etiqueta: string;
  filas: T[];
  textoDe: (fila: T) => string;
  children: (visibles: T[]) => ReactNode;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(1);
  const termino = normalizar(busqueda.trim());
  const filtradas = termino
    ? filas.filter((fila) => normalizar(textoDe(fila)).includes(termino))
    : filas;
  const totalPaginas = Math.max(
    1,
    Math.ceil(filtradas.length / FILAS_POR_PAGINA),
  );
  // Si los datos cambian y quedan menos páginas, se muestra la última.
  const actual = Math.min(pagina, totalPaginas);
  const visibles = filtradas.slice(
    (actual - 1) * FILAS_POR_PAGINA,
    actual * FILAS_POR_PAGINA,
  );
  return (
    <div className="sugerencia-reposicion__tabla">
      <label className="campo">
        <span className="sr-only">Buscar en {etiqueta}</span>
        <input
          aria-label={`Buscar en ${etiqueta}`}
          className="modulo-operativo__busqueda"
          onChange={(evento) => {
            setBusqueda(evento.target.value);
            setPagina(1);
          }}
          placeholder="Buscar por producto, SKU, modelo o talla"
          type="search"
          value={busqueda}
        />
      </label>
      {visibles.length > 0 ? (
        children(visibles)
      ) : (
        <p className="sugerencia-reposicion__ayuda" role="status">
          Ningún producto coincide con «{busqueda}».
        </p>
      )}
      {totalPaginas > 1 ? (
        <nav
          aria-label={`Páginas de ${etiqueta}`}
          className="sugerencia-reposicion__paginas"
        >
          <button
            className="modulo-operativo__boton-secundario"
            disabled={actual === 1}
            onClick={() => setPagina(actual - 1)}
            type="button"
          >
            Anterior
          </button>
          <span>
            Página {actual} de {totalPaginas} · {filtradas.length}{" "}
            {filtradas.length === 1 ? "fila" : "filas"}
          </span>
          <button
            className="modulo-operativo__boton-secundario"
            disabled={actual === totalPaginas}
            onClick={() => setPagina(actual + 1)}
            type="button"
          >
            Siguiente
          </button>
        </nav>
      ) : null}
    </div>
  );
}
