/// <reference lib="deno.ns" />

import {
  autenticar,
  clientePrivilegiado,
  ErrorHttp,
  exigirAdministrador,
  exigirObjetoJson,
  preflight,
  responderJson,
  respuestaError,
} from "../_shared/http.ts";
import { reposicionDesdeMvp } from "./datos-mvp.ts";
import { filasRegistro, guardarRegistro } from "./registro.ts";
import parametros from "./modelo.json" with { type: "json" };
import {
  catalogoModelo,
  ErrorValidacion,
  type ParametrosModelo,
  predecirDemanda,
} from "./modelo.ts";

const modelo = parametros as ParametrosModelo;
const FILAS_REGISTRO_VISIBLES = 100;

async function atender(request: Request): Promise<Response> {
  const cors = preflight(request);
  if (cors) return cors;
  try {
    // Administrador y vendedor pueden consultar la sugerencia de reposición.
    const sesion = await autenticar(request);
    const cuerpo = exigirObjetoJson(await request.json().catch(() => null));
    if (cuerpo.consulta === "catalogo") {
      return responderJson(catalogoModelo(modelo));
    }
    if (cuerpo.consulta === "reposicion") {
      // La prueba de falla (degradación controlada en la demo) es solo del administrador.
      const simularFalla = cuerpo.simular_falla === true;
      if (simularFalla) exigirAdministrador(sesion);
      // Usa el cliente con la sesión del usuario: las políticas RLS siguen aplicando.
      const respuesta = await reposicionDesdeMvp(sesion.cliente, modelo, {
        simularFalla,
      });
      // Solo el servidor escribe el registro (service role); si falla, la sugerencia sigue.
      let cliente;
      try {
        cliente = clientePrivilegiado();
      } catch {
        cliente = null;
      }
      respuesta.registro_guardado = cliente
        ? await guardarRegistro(
            cliente,
            filasRegistro(
              respuesta,
              sesion.usuarioId,
              respuesta.version_modelo,
            ),
          )
        : false;
      return responderJson(respuesta);
    }
    if (cuerpo.consulta === "registro") {
      const { data, error } = await sesion.cliente
        .from("predicciones_demanda")
        .select(
          "id, creado_en, sku_modelo, semana, version_modelo, origen, motivo_respaldo, unidades_estimadas, reposicion_sugerida, intervalo_inferior, intervalo_superior, producto:productos (nombre, sku)",
        )
        .order("creado_en", { ascending: false })
        .order("id", { ascending: false })
        .limit(FILAS_REGISTRO_VISIBLES);
      if (error) throw new Error("No se pudo leer el registro.");
      return responderJson({ filas: data ?? [] });
    }
    try {
      return responderJson(predecirDemanda(cuerpo, modelo));
    } catch (error) {
      if (error instanceof ErrorValidacion) {
        throw new ErrorHttp(error.message, 400, "entrada_invalida");
      }
      throw error;
    }
  } catch (error) {
    return respuestaError(error);
  }
}

Deno.serve(atender);
