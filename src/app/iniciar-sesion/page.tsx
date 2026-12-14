import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ password?: string; next?: string }> }) { const params = await searchParams; return <main className="auth-page"><div className="auth-card"><span className="brand-script">Aria</span><span className="eyebrow">Tu espacio personal</span><h1>Qué alegría<br /><em>verte de nuevo.</em></h1><p>Accede a tu cuenta para guardar tus creaciones favoritas y consultar tus encargos.</p>{params.password === "actualizada" && <p className="auth-message" role="status">Contraseña actualizada. Ya puedes iniciar sesión.</p>}<AuthForm mode="login" nextPath={params.next} /><Link className="back-link" href="/">Volver a la web</Link></div></main>; }
