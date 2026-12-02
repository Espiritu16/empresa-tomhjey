import type { Metadata } from "next";
import { connection } from "next/server";
import { obtenerPerfilActual } from "@/compartido/supabase/perfil-actual";
import {
  cargarVentas,
  normalizarBusquedaVentas,
} from "@/funcionalidades/ventas/consultas";
import { PaginaVentas } from "@/funcionalidades/ventas/pagina-ventas";

export const metadata: Metadata = { title: "Ventas" };
export const instant = false;

export default async function VentasPage({
  searchParams,
}: {
  searchParams: Promise<{ [clave: string]: string | string[] | undefined }>;
}) {
  await connection();
  const busqueda = normalizarBusquedaVentas((await searchParams).buscar);
  const [datos, perfil] = await Promise.all([
    cargarVentas(busqueda),
    obtenerPerfilActual(),
  ]);
  return (
    <PaginaVentas
      busqueda={busqueda}
      limiteAlcanzado={datos.limiteAlcanzado}
      ventas={datos.ventas}
      clientes={datos.clientes}
      productos={datos.productos}
      usuarioId={perfil?.id ?? ""}
      esAdministrador={perfil?.rol === "administrador"}
      errorInicial={datos.error}
    />
  );
}
