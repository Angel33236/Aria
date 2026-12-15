import { ProfileEditor } from "@/components/ProfileEditor";
import { MyOrders } from "@/components/MyOrders";
import { ShippingAddressManager } from "@/components/ShippingAddressManager";

export default function AccountPage() {
  return (
    <main className="profile-page">
      <div className="profile-shell">
        <div className="account-intro">
          <div>
            <span className="eyebrow">Tu espacio ARIA</span>
            <h1>Mi cuenta</h1>
          </div>
          <p>Gestiona tus datos, direcciones y solicitudes desde un mismo lugar.</p>
        </div>
        <nav className="account-navigation" aria-label="Secciones de tu cuenta">
          <a href="#datos-personales">Datos personales</a>
          <a href="#seguridad-cuenta">Seguridad</a>
          <a href="#direcciones">Direcciones</a>
          <a href="#mis-pedidos">Mis pedidos</a>
        </nav>
        <ProfileEditor />
        <ShippingAddressManager />
        <MyOrders />
      </div>
    </main>
  );
}
