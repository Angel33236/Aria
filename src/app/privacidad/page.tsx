import Link from "next/link";

export const metadata = { title: "Privacidad · ARIA Costura Artesanal" };

export default function PrivacyPage() {
  return (
    <main className="privacy-page">
      <span className="eyebrow">ARIA Costura Artesanal</span>
      <h1>Privacidad en solicitudes de pedido</h1>
      <p>Usaremos los datos de contacto y entrega que nos facilites únicamente para revisar y gestionar tu solicitud, responderte y, si procede, preparar el pedido. Enviar el formulario no supone un pago ni confirma un pedido.</p>
      <h2>Datos y destinatarios</h2>
      <p>La información de la solicitud se guarda en la base de datos de ARIA y solo pueden consultarla las personas autorizadas. Para enviar avisos por correo se utilizará el proveedor transaccional configurado por ARIA. No se venden tus datos.</p>
      <h2>Acceso y derechos</h2>
      <p>Puedes solicitar acceso, rectificación o eliminación de tus datos escribiendo a <a href="mailto:aria.costuraa@gmail.com">aria.costuraa@gmail.com</a>. Los datos se conservarán durante el tiempo necesario para gestionar la solicitud y atender las obligaciones aplicables.</p>
      <p className="privacy-notice">Antes de publicar esta web, ARIA debe completar la identidad y los datos legales del responsable del tratamiento y confirmar los plazos definitivos de conservación.</p>
      <Link className="button button-outline" href="/solicitar-pedido">Volver a la solicitud</Link>
    </main>
  );
}
