import { redirect } from "next/navigation";
import { CheckoutClient } from "@/components/CheckoutClient";
import { getPublicBusinessSettings } from "@/lib/catalog-server";
import { isMissingAuthSession } from "@/lib/supabase/auth-errors";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError && !isMissingAuthSession(userError)) {
    throw new Error(`No se pudo validar la sesión para tramitar el pedido: ${userError.message}`);
  }
  if (!user) redirect("/iniciar-sesion?next=%2Fcheckout");
  if (!user.email) redirect("/mi-cuenta");

  const [profileResult, privateResult, addressesResult, zonesResult, settingsResult, business] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.from("profile_private").select("last_name,phone").eq("id", user.id).maybeSingle(),
    supabase.from("shipping_addresses").select("id,recipient_name,address_line1,address_line2,postal_code,city,province,country,delivery_instructions,is_default").eq("user_id", user.id).order("is_default", { ascending: false }).order("updated_at", { ascending: false }),
    supabase.from("shipping_zones").select("id,name,country,province,postal_prefixes,fee").eq("is_active", true).order("name"),
    supabase.from("shipping_settings").select("default_fee,free_shipping_threshold").eq("id", 1).maybeSingle(),
    getPublicBusinessSettings(),
  ]);
  if (profileResult.error) throw new Error(`No se pudo cargar tu nombre: ${profileResult.error.message}`);
  if (privateResult.error) throw new Error(`No se pudo cargar tu teléfono: ${privateResult.error.message}`);
  if (addressesResult.error) throw new Error(`No se pudieron cargar tus direcciones: ${addressesResult.error.message}`);
  if (zonesResult.error) throw new Error(`No se pudieron cargar las zonas de envío: ${zonesResult.error.message}`);
  if (settingsResult.error) throw new Error(`No se pudo consultar la configuración de envíos: ${settingsResult.error.message}`);

  const profileName = [
    profileResult.data?.display_name ?? String(user.user_metadata.display_name ?? ""),
    privateResult.data?.last_name ?? String(user.user_metadata.last_name ?? ""),
  ].filter(Boolean).join(" ");

  return (
    <CheckoutClient
      profile={{
        name: profileName,
        email: user.email,
        phone: privateResult.data?.phone ?? String(user.user_metadata.phone ?? ""),
      }}
      addresses={addressesResult.data ?? []}
      zones={(zonesResult.data ?? []).map((zone) => ({
        ...zone,
        fee: zone.fee === null ? null : Number(zone.fee),
      }))}
      shippingSettings={{
        default_fee: settingsResult.data?.default_fee == null ? null : Number(settingsResult.data.default_fee),
        free_shipping_threshold: settingsResult.data?.free_shipping_threshold == null ? null : Number(settingsResult.data.free_shipping_threshold),
      }}
      instagramUrl={business.instagram_url}
    />
  );
}
