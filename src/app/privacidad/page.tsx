import type { Metadata } from "next";
export const metadata: Metadata = { title: "Privacidad" };
export default function Page() {
  return (
    <div className="narrow prose">
      <h1>Qué pasa con tus datos</h1>
      <h2>Lo que se publica</h2><p>Tu primer nombre, el barrio, lo que necesitan, para cuántas personas y el detalle que escribas. En el mapa la ubicación se mueve hasta unos 250 metros. Si escribes un teléfono, una cédula o un correo en el detalle, lo ocultamos.</p>
      <h2>Lo que solo ven las instituciones aprobadas</h2><p>Tu nombre completo, celular, calle, ubicación exacta y si hay personas que necesitan atención especial. Cada vez que una institución abre tus datos queda registrado.</p>
      <h2>Las fotos</h2><p>Les quitamos la ubicación y los datos del teléfono. Se muestran al público solo cuando una institución las revisa.</p>
      <h2>Si ofreces ayuda</h2><p>Tu nombre, celular y mensaje los ven la persona que pidió la ayuda y la institución que la tenga a cargo.</p>
      <h2>Cuánto los guardamos</h2><p>Sesenta días después de cerrar la ayuda borramos nombre, celular, calle, fotos y ofertas. Quedan cifras sin nombres para saber qué hizo falta y dónde. Un pedido sin movimiento se cierra a los 21 días.</p>
      <h2>Cómo medimos el uso</h2><p>Contamos visitas y pasos del formulario sin guardar tu dirección de internet ni seguirte entre visitas. Para frenar abusos usamos una huella que cambia cada día.</p>
      <h2>Tus opciones</h2><p>Desde Mis ayudas puedes cerrar tu pedido cuando quieras. El mapa carga sus imágenes de OpenStreetMap, que recibe tu dirección de internet al abrirlo.</p>
    </div>
  );
}
