import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ProfileEditor } from "@/components/ProfileEditor";

export default function ProfilePage() { return <main className="profile-page"><Link className="back-link" href="/admin"><ArrowLeft size={16} /> Volver al panel</Link><ProfileEditor /></main>; }
