import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { EstadoE2E } from "./configuracion/preparar";

let administrador: EstadoE2E["administrador"];

test.beforeAll(async () => {
  const rutaEstado = process.env.EMPRESA_TOMHJEY_E2E_ESTADO;
  if (!rutaEstado)
    throw new Error("Falta el estado temporal de las pruebas E2E.");
  const estado = JSON.parse(await readFile(rutaEstado, "utf8")) as EstadoE2E;
  administrador = estado.administrador;
});

test("muestra el stock actual y permite definir el nuevo stock con motivo", async ({
  page,
}) => {
  await iniciarSesion(page, administrador);
  const sku = `E2E-${randomUUID().slice(0, 8)}`;
  await page.goto("/panel/productos");
  await page.getByRole("button", { name: "Nuevo producto" }).click();
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Nombre del producto").fill(`Producto ${sku}`);
  await page.getByLabel("Precio unitario").fill("10");
  await page.getByLabel("Existencias iniciales").fill("5");
  await page.getByRole("button", { name: "Guardar producto" }).click();

  await page.goto("/panel/inventario");
  const ajuste = page.getByRole("button", { name: "Registrar ajuste" });
  await expect(ajuste).toBeVisible({ timeout: 1000 });
  await ajuste.click();
  await page.getByLabel("Producto o combinación").selectOption({
    label: `${sku} — Producto ${sku}`,
  });
  const stockActual = page.getByLabel("Stock actual");
  const stockNuevo = page.getByLabel("Nuevo stock");
  await expect(stockActual).toHaveValue("5");
  await expect(stockNuevo).toHaveValue("");
  const cajaStockActual = await stockActual.boundingBox();
  const cajaStockNuevo = await stockNuevo.boundingBox();
  expect(cajaStockActual).not.toBeNull();
  expect(cajaStockNuevo).not.toBeNull();
  expect(Math.abs(cajaStockActual!.y - cajaStockNuevo!.y)).toBeLessThan(2);
  await stockNuevo.fill("3");
  await page.getByLabel("Motivo del ajuste").fill("");
  await page.getByRole("button", { name: "Guardar ajuste" }).click();
  await expect(page.getByLabel("Motivo del ajuste")).toHaveJSProperty(
    "validity.valueMissing",
    true,
  );

  await page.getByLabel("Motivo del ajuste").fill("Conteo de almacén");
  await page.getByRole("button", { name: "Guardar ajuste" }).click();
  await expect(
    page
      .getByRole("table")
      .first()
      .getByRole("row", { name: new RegExp(sku) }),
  ).toContainText("3 NIU");
  await expect(page.getByText("Conteo de almacén")).toBeVisible();
});

test("registra una entrada de mercadería que suma al stock", async ({
  page,
}) => {
  await iniciarSesion(page, administrador);
  const sku = `E2E-${randomUUID().slice(0, 8)}`;
  await page.goto("/panel/productos");
  await page.getByRole("button", { name: "Nuevo producto" }).click();
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Nombre del producto").fill(`Producto ${sku}`);
  await page.getByLabel("Precio unitario").fill("10");
  await page.getByLabel("Existencias iniciales").fill("5");
  await page.getByRole("button", { name: "Guardar producto" }).click();

  await page.goto("/panel/inventario");
  await page.getByRole("button", { name: "Registrar entrada" }).click();
  await page.getByLabel("Producto de la entrada").selectOption({
    label: `${sku} — Producto ${sku}`,
  });
  await page.getByLabel("Unidades que entran").fill("7");
  await expect(page.getByLabel("Stock después de la entrada")).toHaveValue(
    "12",
  );
  await expect(page.getByLabel("Motivo de la entrada")).toHaveValue(
    "Compra a proveedor",
  );
  await page.getByRole("button", { name: "Guardar entrada" }).click();

  await expect(
    page
      .getByRole("table")
      .first()
      .getByRole("row", { name: new RegExp(sku) }),
  ).toContainText("12 NIU");
  const movimiento = page
    .getByRole("row", { name: /Compra a proveedor/ })
    .first();
  await expect(movimiento).toContainText("Entrada");
});

test("la sugerencia de reposición usa el respaldo en la prueba de falla y queda registrada", async ({
  page,
}) => {
  await iniciarSesion(page, administrador);
  const sku = `E2E-${randomUUID().slice(0, 8)}`;
  await page.goto("/panel/productos");
  await page.getByRole("button", { name: "Nuevo producto" }).click();
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Nombre del producto").fill(`Short ${sku}`);
  await page.getByLabel("Precio unitario").fill("33");
  await page.getByLabel("Existencias iniciales").fill("0");
  await page
    .getByLabel("Vínculo con el modelo de demanda")
    .selectOption("S02|30");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.getByText(`Short ${sku}`).first()).toBeVisible();

  await page.goto("/panel/inventario");
  await page.getByRole("button", { name: "Sugerir reposición" }).click();
  const dialogo = page.getByRole("dialog");
  // La tabla va por páginas: el buscador lleva al producto de la prueba.
  await dialogo.getByLabel("Buscar en la sugerencia").fill(sku);
  const fila = dialogo.getByRole("row", { name: new RegExp(sku) });
  await expect(fila).toBeVisible({ timeout: 20_000 });
  await expect(fila).not.toContainText("Respaldo");
  await expect(dialogo).toContainText("Versión del modelo");
  await expect(dialogo).toContainText(
    /Ventas consideradas hasta: \w+, \d{1,2} de \w+/,
  );

  await dialogo.getByRole("checkbox", { name: /Probar respaldo/ }).check();
  await dialogo.getByRole("button", { name: "Volver a calcular" }).click();
  await expect(fila).toContainText("Respaldo: regla del dueño", {
    timeout: 20_000,
  });
  await expect(fila).toContainText("prueba de falla");
  await expect(fila).not.toContainText(" u.");

  await dialogo.getByRole("button", { name: "Ver registro" }).click();
  const registro = dialogo.getByRole("table", {
    name: "Registro de predicciones",
  });
  await dialogo.getByLabel("Buscar en el registro").fill(sku);
  const filaRegistro = registro.getByRole("row", { name: new RegExp(sku) });
  await expect(filaRegistro.first()).toContainText("Respaldo");
  // Nombre completo: nombre, SKU, modelo y talla del producto.
  await expect(filaRegistro.first()).toContainText(`Short ${sku}`);
  await expect(filaRegistro.first()).toContainText("modelo S02 talla 30");
});

test("si el modelo tarda más de 15 s, avisa con la regla manual y cancela la llamada", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await iniciarSesion(page, administrador);
  await page.goto("/panel/inventario");
  await page.route("**/functions/v1/prediccion-demanda", async (ruta) => {
    await new Promise((resolver) => setTimeout(resolver, 18_000));
    await ruta.continue().catch(() => undefined);
  });
  const cancelada = page.waitForEvent("requestfailed", {
    predicate: (peticion) => peticion.url().includes("prediccion-demanda"),
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Sugerir reposición" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByRole("alert")).toContainText(
    "El modelo de demanda no está disponible",
    { timeout: 17_000 },
  );
  await expect(dialogo).toContainText("regla del dueño");
  await expect(
    dialogo.getByRole("button", { name: "Volver a calcular" }),
  ).toBeEnabled();
  // El tiempo límite debe cancelar la petición para no registrar una sugerencia que nadie vio.
  await cancelada;
});

async function iniciarSesion(
  page: Page,
  usuario: EstadoE2E["administrador"],
): Promise<void> {
  await page.goto("/acceso");
  await page.getByLabel("Correo electrónico").fill(usuario.correo);
  await page.getByRole("textbox", { name: "Contraseña" }).fill(usuario.clave);
  await page.getByRole("button", { name: "Ingresar al panel" }).click();
  await expect(page).toHaveURL(/\/panel$/);
}
