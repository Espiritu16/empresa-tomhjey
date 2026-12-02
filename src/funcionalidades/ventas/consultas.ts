import { crearClienteSupabaseServidor } from "@/compartido/supabase/servidor";

export type ProductoVenta = {
  productoId: string;
  combinacionId: string | null;
  sku: string;
  codigoBarras: string | null;
  descripcion: string;
  precio: number;
  unidadMedida: string;
};

export type LineaVenta = {
  id: string;
  productoId: string;
  combinacionId: string | null;
  descripcion: string;
  sku: string;
  unidadMedida: string;
  cantidad: number;
  precioUnitario: number;
  total: number;
};

export type Venta = {
  id: string;
  clienteId: string | null;
  clienteNombre: string | null;
  clienteTipoDocumento: string | null;
  clienteNumeroDocumento: string | null;
  estado: string;
  moneda: "PEN" | "USD";
  subtotal: number;
  igv: number;
  total: number;
  creadoEn: string;
  confirmadoEn: string | null;
  creadoPor: string;
  tipoComprobante: "factura" | "boleta" | null;
  /** `simulada`: historial del dataset APF3; no emite comprobante. */
  origen: "registrada" | "simulada";
  comprobanteId: string | null;
  estadoComprobante: string | null;
  enlacePdf: string | null;
  lineas: LineaVenta[];
};

export type ClienteVenta = {
  id: string;
  nombre: string;
  documento: string | null;
  tipoDocumento: string | null;
};

// Las líneas y el comprobante viajan embebidos en cada venta: así solo se leen los
// de las ventas listadas y no chocan con el máximo de filas de la API.
const COLUMNAS_VENTA =
  "id, cliente_id, cliente_nombre, cliente_tipo_documento, cliente_numero_documento, estado, moneda, subtotal, igv, total, creado_en, confirmado_en, creado_por, tipo_comprobante, origen, lineas_venta(id, venta_id, producto_id, combinacion_id, descripcion_congelada, sku_congelado, unidad_medida, cantidad, precio_unitario, total), comprobantes(id, estado, enlace_pdf)";

type ComprobanteEmbebido = {
  id: string;
  estado: string;
  enlace_pdf: string | null;
};

/** Ventas que se listan como máximo, con o sin búsqueda. */
export const MAXIMO_VENTAS_LISTADAS = 200;
const LARGO_MAXIMO_BUSQUEDA = 80;

/**
 * Texto de búsqueda de ventas tomado de la URL. Quita los caracteres que tienen
 * significado en los filtros de PostgREST para que no alteren la consulta.
 */
export function normalizarBusquedaVentas(valor: unknown): string {
  if (typeof valor !== "string") return "";
  return valor
    .replace(/[,()*%_\\:"'.]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LARGO_MAXIMO_BUSQUEDA);
}

/** Filtro por nombre o documento del cliente, tal como quedó registrado en la venta. */
function filtroBusquedaVentas(busqueda: string): string {
  return `cliente_nombre.ilike.*${busqueda}*,cliente_numero_documento.ilike.*${busqueda}*`;
}

export async function cargarVentas(busquedaSinNormalizar?: string) {
  const supabase = await crearClienteSupabaseServidor();
  const busqueda = normalizarBusquedaVentas(busquedaSinNormalizar);
  let consultaRecientes = supabase
    .from("ventas")
    .select(COLUMNAS_VENTA)
    .order("creado_en", { ascending: false })
    .limit(MAXIMO_VENTAS_LISTADAS);
  // Los borradores pendientes siempre se muestran, aunque sean antiguos.
  let consultaBorradores = supabase
    .from("ventas")
    .select(COLUMNAS_VENTA)
    .eq("estado", "borrador")
    .order("creado_en", { ascending: false });
  // La búsqueda se hace en la base: así encuentra ventas más antiguas que las listadas.
  if (busqueda) {
    consultaRecientes = consultaRecientes.or(filtroBusquedaVentas(busqueda));
    consultaBorradores = consultaBorradores.or(filtroBusquedaVentas(busqueda));
  }
  const [
    recientes,
    borradores,
    clientes,
    productos,
    combinaciones,
    valores,
    opciones,
  ] = await Promise.all([
    consultaRecientes,
    consultaBorradores,
    supabase
      .from("clientes")
      .select("id, nombre, tipo_documento, numero_documento")
      .eq("activo", true)
      .order("nombre"),
    supabase
      .from("productos")
      .select(
        "id, sku, codigo_barras, nombre, unidad_medida, usa_combinaciones, precio, activo",
      )
      .eq("activo", true)
      .order("nombre"),
    supabase
      .from("combinaciones")
      .select(
        "id, producto_id, sku, precio, activa, valor_opcion_1_id, valor_opcion_2_id",
      )
      .eq("activa", true),
    supabase.from("valores_opcion").select("id, valor, opcion_id"),
    supabase.from("opciones_producto").select("id, nombre"),
  ]);

  if (
    [
      recientes,
      borradores,
      clientes,
      productos,
      combinaciones,
      valores,
      opciones,
    ].some((r) => r.error)
  ) {
    return {
      ventas: [],
      clientes: [],
      productos: [],
      limiteAlcanzado: false,
      error: "No se pudo cargar la información de ventas.",
    };
  }

  const ventasPorId = new Map(
    [...(borradores.data ?? []), ...(recientes.data ?? [])].map((venta) => [
      venta.id,
      venta,
    ]),
  );
  const ventas = [...ventasPorId.values()].sort((a, b) =>
    b.creado_en.localeCompare(a.creado_en),
  );

  const valorPorId = new Map((valores.data ?? []).map((v) => [v.id, v]));
  const opcionPorId = new Map(
    (opciones.data ?? []).map((o) => [o.id, o.nombre]),
  );
  const catalogo: ProductoVenta[] = [];
  for (const producto of productos.data ?? []) {
    if (!producto.usa_combinaciones && producto.precio !== null) {
      catalogo.push({
        productoId: producto.id,
        combinacionId: null,
        sku: producto.sku,
        codigoBarras: producto.codigo_barras,
        descripcion: producto.nombre,
        precio: Number(producto.precio),
        unidadMedida: producto.unidad_medida,
      });
      continue;
    }
    for (const combinacion of (combinaciones.data ?? []).filter(
      (c) => c.producto_id === producto.id,
    )) {
      const detalle = [
        combinacion.valor_opcion_1_id,
        combinacion.valor_opcion_2_id,
      ]
        .filter((id): id is string => Boolean(id))
        .map((id) => {
          const valor = valorPorId.get(id);
          return `${opcionPorId.get(valor?.opcion_id ?? "") ?? ""} ${valor?.valor ?? ""}`.trim();
        });
      catalogo.push({
        productoId: producto.id,
        combinacionId: combinacion.id,
        sku: combinacion.sku,
        codigoBarras: producto.codigo_barras,
        descripcion: `${producto.nombre} ${detalle.join(" ")}`.trim(),
        precio: Number(combinacion.precio),
        unidadMedida: producto.unidad_medida,
      });
    }
  }

  return {
    ventas: ventas.map((venta) => {
      const embebido = venta.comprobantes as
        ComprobanteEmbebido | ComprobanteEmbebido[] | null;
      const comprobante = Array.isArray(embebido) ? embebido[0] : embebido;
      return {
        id: venta.id,
        clienteId: venta.cliente_id,
        clienteNombre: venta.cliente_nombre,
        clienteTipoDocumento: venta.cliente_tipo_documento,
        clienteNumeroDocumento: venta.cliente_numero_documento,
        estado: venta.estado,
        moneda: venta.moneda,
        subtotal: Number(venta.subtotal),
        igv: Number(venta.igv),
        total: Number(venta.total),
        creadoEn: venta.creado_en,
        confirmadoEn: venta.confirmado_en,
        creadoPor: venta.creado_por,
        tipoComprobante:
          venta.tipo_comprobante === "factura" ||
          venta.tipo_comprobante === "boleta"
            ? venta.tipo_comprobante
            : null,
        origen: venta.origen === "simulada" ? "simulada" : "registrada",
        comprobanteId: comprobante?.id ?? null,
        estadoComprobante: comprobante?.estado ?? null,
        enlacePdf: comprobante?.enlace_pdf ?? null,
        lineas: (venta.lineas_venta ?? []).map((linea) => ({
          id: linea.id,
          productoId: linea.producto_id,
          combinacionId: linea.combinacion_id,
          descripcion: linea.descripcion_congelada,
          sku: linea.sku_congelado,
          unidadMedida: linea.unidad_medida,
          cantidad: Number(linea.cantidad),
          precioUnitario: Number(linea.precio_unitario),
          total: Number(linea.total),
        })),
      };
    }) as Venta[],
    clientes: (clientes.data ?? []).map((cliente) => ({
      id: cliente.id,
      nombre: cliente.nombre,
      documento: cliente.numero_documento,
      tipoDocumento: cliente.tipo_documento,
    })) as ClienteVenta[],
    productos: catalogo,
    // Si llegó al máximo, puede haber más ventas que no se listan.
    limiteAlcanzado: (recientes.data ?? []).length >= MAXIMO_VENTAS_LISTADAS,
    error: null,
  };
}
