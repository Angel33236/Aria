import { NextRequest, NextResponse } from "next/server";
import { sendWelcomeEmail } from "@/lib/orders/email";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "No se pudo validar el origen de la solicitud." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.email) {
    return NextResponse.json({ error: "No se pudo validar la cuenta." }, { status: 401 });
  }

  const metadataName = user.user_metadata.display_name;
  const userName = typeof metadataName === "string" && metadataName.trim()
    ? metadataName.trim()
    : user.email.split("@")[0] ?? "amiga de ARIA";
  const result = await sendWelcomeEmail(user.email, userName);
  if (!result.ok) {
    console.error("No se pudo enviar el correo de bienvenida de ARIA.", result.error);
  }

  return NextResponse.json({ sent: result.ok });
}
