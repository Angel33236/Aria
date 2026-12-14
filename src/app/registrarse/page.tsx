import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) { const params = await searchParams; return <main className="auth-page"><div className="auth-card"><span className="brand-script">Aria</span><span className="eyebrow">Crear una cuenta</span><h1>Tu rincón<br /><em>de ARIA.</em></h1><p>Regístrate para guardar tus preferencias y tener tus encargos siempre a mano.</p><AuthForm mode="register" nextPath={params.next} /><Link className="back-link" href="/">Volver a la web</Link></div></main>; }
