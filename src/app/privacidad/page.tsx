import Link from "next/link";

export const metadata = { title: "Política de privacidad · ARIA Costura Artesanal" };

export default function PrivacyPage() {
  const owner = process.env.ARIA_LEGAL_NAME?.trim();
  const address = process.env.ARIA_LEGAL_ADDRESS?.trim();
  return (
    <main className="privacy-page">
      <span className="eyebrow">ARIA Costura Artesanal</span>
      <h1>Política de privacidad</h1>
      <p>Esta política explica qué información usamos cuando creas una cuenta, nos escribes o solicitas una pieza de ARIA.</p>
      <h2>Quién trata tus datos</h2>
      <p>{owner ? owner + ", titular de ARIA Costura Artesanal" : "ARIA Costura Artesanal"} gestiona tus datos. {address && <>Dirección de contacto: {address}. </>}Puedes escribirnos a <a href="mailto:aria.costuraa@gmail.com">aria.costuraa@gmail.com</a>. Respondemos a las consultas en menos de 24 horas.</p>
      <h2>Qué información necesitamos y para qué</h2>
      <ul>
        <li><strong>Cuenta.</strong> Usamos tu nombre, correo y datos de sesión para darte acceso, verificar tu dirección y recuperar la contraseña. La foto de perfil y las direcciones guardadas son opcionales.</li>
        <li><strong>Pedidos.</strong> Usamos tus datos de contacto y entrega, las piezas, telas y personalizaciones elegidas, los importes y el seguimiento para preparar el encargo y mantenerte al día. Si eliges Instagram, podemos usar tu nombre de usuario para responderte allí.</li>
        <li><strong>Consultas.</strong> Usamos los datos que nos das por correo o Instagram para responderte y, si nos lo pides, registrar el encargo en el taller.</li>
      </ul>
      <p>El tratamiento necesario para gestionar tu cuenta y tu encargo se basa en la prestación del servicio y en las medidas previas a contratar que solicites. Sin los datos obligatorios no podremos tramitarlo. Cumplimos las obligaciones legales de facturación y conservación. Por interés legítimo protegemos el acceso al servicio y registramos incidencias de envío de avisos.</p>
      <h2>Quién puede recibir la información</h2>
      <p>El personal autorizado de ARIA gestiona los encargos. Usamos Supabase para el acceso, los archivos y la base de datos, y Brevo para los avisos de pedidos. Los proveedores de alojamiento y transporte reciben los datos necesarios para su servicio. Si usas Instagram, también se aplica la <a href="https://privacycenter.instagram.com/policy/">política de Meta</a>.</p>
      <p>Si un proveedor trata datos fuera del Espacio Económico Europeo, puedes pedirnos información sobre el destino y las garantías aplicables. No vendemos datos ni tomamos decisiones automatizadas con efectos jurídicos sobre ti.</p>
      <h2>Cuánto tiempo los conservamos</h2>
      <p>Conservamos los datos de cuenta mientras la mantengas abierta y los de las consultas mientras sea necesario para atenderlas. Los datos del pedido se usan durante su gestión y, después, durante los plazos exigidos por las obligaciones legales o necesarios para atender reclamaciones. El tiempo de respuesta de 24 horas no es un plazo de borrado.</p>
      <h2>Cómo ejercer tus derechos</h2>
      <p>Escribe a <a href="mailto:aria.costuraa@gmail.com">aria.costuraa@gmail.com</a> para solicitar acceso, rectificación, supresión, limitación del tratamiento, oposición o portabilidad cuando corresponda. Podemos pedirte información para verificar tu identidad. También puedes presentar una reclamación ante la <a href="https://www.aepd.es/">Agencia Española de Protección de Datos</a>.</p>
      <Link className="button button-outline" href="/carrito">Volver al carrito</Link>
    </main>
  );
}
