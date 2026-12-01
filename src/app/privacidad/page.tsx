import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Aviso de privacidad" };

// Datos del titular del banco de datos y del canal para solicitudes ARCO.
const DATOS_AVISO = {
  titular: "José Joel Escobal Quisquiche",
  nombreComercial: "Tomhjey Jeans",
  ruc: "10473656774",
  domicilio:
    "Av. Bauzate y Meza 1532 Int. C 20 Galerías Shaddai, La Victoria, Lima",
  recibeArco: "la vendedora de la tienda",
  canalArco: "WhatsApp al 948-653-247",
  conservacionPredicciones: "12 meses",
  actualizacion: "01/12/2026",
};

export default function AvisoPrivacidad() {
  return (
    <main className="privacidad">
      <header className="privacidad__cabecera">
        <Link aria-label="Tomhjey, inicio" className="marca" href="/">
          <span aria-hidden="true" className="marca__simbolo">
            T
          </span>
          <span>Tomhjey</span>
        </Link>
        <Link className="privacidad__volver" href="/acceso">
          Volver al acceso
        </Link>
      </header>

      <article className="privacidad__contenido">
        <p className="rotulo">PROTECCIÓN DE DATOS PERSONALES</p>
        <h1>Aviso de privacidad</h1>
        <p className="privacidad__fecha">
          Última actualización: {DATOS_AVISO.actualizacion}
        </p>

        <section>
          <h2>Titular del banco de datos</h2>
          <p>
            {DATOS_AVISO.titular}, persona natural con negocio que opera con el
            nombre comercial {DATOS_AVISO.nombreComercial}, con RUC{" "}
            {DATOS_AVISO.ruc} y domicilio en {DATOS_AVISO.domicilio}, es el
            titular del banco de datos y responsable del tratamiento de los
            datos personales registrados en este sistema, conforme a la Ley N.°
            29733, Ley de Protección de Datos Personales, y su reglamento.
          </p>
        </section>

        <section>
          <h2>Datos que tratamos</h2>
          <ul>
            <li>
              <strong>Clientes:</strong> tipo y número de documento (DNI, RUC,
              carné de extranjería o pasaporte), nombre o razón social,
              teléfono, correo electrónico, dirección e historial de compras.
            </li>
            <li>
              <strong>Personal de la empresa:</strong> nombre, correo
              electrónico, rol y registro de las operaciones realizadas en el
              panel, incluidas las sugerencias de reposición que solicita.
            </li>
          </ul>
        </section>

        <section>
          <h2>Finalidades</h2>
          <ul>
            <li>Registrar ventas y emitir facturas y boletas electrónicas.</li>
            <li>Cumplir obligaciones tributarias ante SUNAT.</li>
            <li>Gestionar la relación comercial y el historial de clientes.</li>
            <li>
              Controlar el acceso del personal al panel y la trazabilidad de sus
              operaciones.
            </li>
          </ul>
          <p>No usamos los datos con fines publicitarios.</p>
        </section>

        <section>
          <h2>Destinatarios y encargados</h2>
          <ul>
            <li>
              <strong>SUNAT y NubeFacT:</strong> para la emisión y validación de
              comprobantes electrónicos y la consulta de DNI o RUC.
            </li>
            <li>
              <strong>Supabase:</strong> alojamiento de la base de datos y
              autenticación.
            </li>
            <li>
              <strong>Cloudflare:</strong> alojamiento y entrega de la
              aplicación web.
            </li>
            <li>
              <strong>OpenAI:</strong> proveedor del asistente de IA; recibe
              solo la información mínima necesaria para responder las consultas
              del personal.
            </li>
          </ul>
          <p>
            Supabase, Cloudflare y OpenAI pueden almacenar o procesar datos
            fuera del Perú, por lo que su uso implica un flujo transfronterizo
            de datos personales.
          </p>
        </section>

        <section>
          <h2>Conservación</h2>
          <ul>
            <li>
              <strong>Ventas y comprobantes electrónicos:</strong> durante los
              plazos exigidos por la normativa tributaria vigente.
            </li>
            <li>
              <strong>Registro de sugerencias de reposición:</strong>{" "}
              {DATOS_AVISO.conservacionPredicciones}; luego se agrega o se
              elimina.
            </li>
            <li>
              <strong>Cuentas del personal:</strong> mientras la persona trabaje
              en la empresa.
            </li>
          </ul>
        </section>

        <section>
          <h2>Derechos ARCO</h2>
          <p>
            Puedes ejercer tus derechos de acceso, rectificación, cancelación y
            oposición, así como revocar tu consentimiento cuando el tratamiento
            se base en él. Escríbenos por {DATOS_AVISO.canalArco}, indicando tu
            nombre, una copia de tu documento de identidad, el derecho que
            deseas ejercer y, de ser el caso, los datos afectados.
          </p>
          <p>
            Recibe las solicitudes {DATOS_AVISO.recibeArco}, quien las deriva al
            titular del banco de datos, que las resuelve. La copia del documento
            de identidad se usa solo para verificar tu identidad y se elimina
            una vez atendida la solicitud. Responderemos dentro de los plazos
            establecidos por la Ley N.° 29733 y su reglamento.
          </p>
          <p>
            Si consideras que no se atendió tu solicitud, puedes presentar un
            reclamo ante la Autoridad Nacional de Protección de Datos Personales
            del Ministerio de Justicia y Derechos Humanos.
          </p>
        </section>
      </article>
    </main>
  );
}
