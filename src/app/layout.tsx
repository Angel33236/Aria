import type { Metadata } from "next";
import "./globals.css";
import "./update.css";
import "./catalog.css";
import "./redesign.css";
import "./features.css";
import "./auth.css";
import "./session.css";
import "./account.css";
import "./admin-manager.css";
import "./orders.css";
import "./cart.css";
import "./checkout.css";
import "./storefront-customization.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { CartProvider } from "@/components/CartProvider";
import { AuthProvider } from "@/components/AuthProvider";
import { getPublicFabrics, getPublicProducts } from "@/lib/catalog-server";

export const metadata: Metadata = { title: "ARIA · Costura artesanal", description: "Creaciones textiles hechas con cariño." };

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [products, fabrics] = await Promise.all([getPublicProducts(), getPublicFabrics()]);
  return (
    <html lang="es">
      <body style={{ "--font-serif": "Georgia", "--font-sans": "Arial" } as React.CSSProperties}>
        <AuthProvider>
          <CartProvider products={products} fabrics={fabrics}>
            <Header />
            {children}
            <Footer />
          </CartProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
