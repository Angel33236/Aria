"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { authErrorMessage } from "@/lib/auth-errors";
import type { Profile } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/client";

export function PublicProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("profiles")
          .select("id,display_name,photo_url,cover_url,bio,specialty,profile_color,visible_publicly")
          .eq("visible_publicly", true);
        if (error) throw error;

        const publicProfiles = await Promise.all((data ?? []).map(async (profile) => {
          let photo = profile.photo_url ?? "/img/logo.jpeg";
          if (photo && !photo.startsWith("/") && !/^https?:\/\//i.test(photo)) {
            const { data: signed, error: signedError } = await supabase.storage
              .from("profile-media")
              .createSignedUrl(photo, 3600);
            if (signedError) throw signedError;
            photo = signed.signedUrl;
          }
          return {
            id: profile.id,
            name: profile.display_name,
            photo,
            cover: profile.cover_url ?? "/img/fundas.jpeg",
            bio: profile.bio ?? "",
            specialty: profile.specialty ?? "",
            color: profile.profile_color,
            accessEmail: "",
            visible: true,
          };
        }));
        if (active) {
          setProfiles(publicProfiles);
          setMessage("");
        }
      } catch (error) {
        if (active) {
          setProfiles([]);
          setMessage(authErrorMessage(error, "No se pudieron cargar los perfiles públicos."));
        }
      }
    };

    void load();
    return () => { active = false; };
  }, []);

  return profiles.length
    ? <div className="maker-grid">{profiles.map((profile) => <article className="maker-card" key={profile.id}><div className="maker-cover" style={{ backgroundColor: profile.color }}><Image src={profile.photo} alt={profile.name} fill sizes="(max-width: 700px) 100vw, 33vw" unoptimized /></div><span className="eyebrow">{profile.specialty}</span><h3>{profile.name}</h3><p>{profile.bio}</p></article>)}</div>
    : <div className="empty-state"><span>✦</span><h2>Pronto conocerás a las creadoras</h2><p>{message || "Los perfiles públicos aparecerán aquí cuando sus propietarias decidan publicarlos."}</p></div>;
}
