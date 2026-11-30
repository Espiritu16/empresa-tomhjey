/**
 * Registro de predicciones (PROY): cada sugerencia de reposición queda guardada con
 * su entrada, salida, versión del modelo y origen (modelo o respaldo), para poder
 * reproducir cualquier resultado mostrado en la demo.
 */

import type { RespuestaReposicion } from "./datos-mvp.ts";

/** Cliente mínimo que necesita el registro (el cliente de Supabase lo cumple). */
export type ClienteRegistro = {
  from(tabla: string): {
    insert(filas: unknown[]): PromiseLike<{ error: unknown }>;
  };
};

/** Filas para `predicciones_demanda`: una por producto que obtuvo una sugerencia. */
export function filasRegistro(
  respuesta: RespuestaReposicion,
  usuarioId: string,
  version: string,
): Record<string, unknown>[] {
  return respuesta.productos.flatMap((fila) => {
    const resultado = fila.resultado;
    if (!resultado) return [];
    return [
      {
        usuario_id: usuarioId,
        producto_id: fila.producto_id,
        sku_modelo: resultado.sku,
        semana: resultado.semana,
        version_modelo: version,
        origen: resultado.origen,
        motivo_respaldo: resultado.motivo_respaldo,
        entrada: fila.entrada,
        salida: resultado,
        unidades_estimadas: resultado.unidades_estimadas,
        reposicion_sugerida: resultado.reposicion_sugerida,
        intervalo_inferior: resultado.intervalo?.[0] ?? null,
        intervalo_superior: resultado.intervalo?.[1] ?? null,
        // Regresión: no hay probabilidad; el intervalo ± MAE la reemplaza.
        probabilidad: null,
      },
    ];
  });
}

/** Guarda las filas; nunca lanza: si falla, devuelve false y la sugerencia sigue. */
export async function guardarRegistro(
  cliente: ClienteRegistro,
  filas: Record<string, unknown>[],
): Promise<boolean> {
  if (filas.length === 0) return true;
  try {
    const { error } = await cliente.from("predicciones_demanda").insert(filas);
    if (error) {
      console.error("No se pudo guardar el registro de predicciones");
      return false;
    }
    return true;
  } catch {
    console.error("No se pudo guardar el registro de predicciones");
    return false;
  }
}
