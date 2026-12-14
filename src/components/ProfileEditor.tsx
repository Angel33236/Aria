"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Eye, EyeOff, ImagePlus, LoaderCircle, LogOut, Save } from "lucide-react";
import { authErrorMessage } from "@/lib/auth-errors";
import { initialProfiles } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth-context";

type EditorProfile = {
  id: string;
  email: string;
  name: string;
  lastName: string;
  phone: string;
  personalInfo: string;
  photo: string;
  photoPath: string;
  cover: string;
  coverPath: string;
  bio: string;
  specialty: string;
  color: string;
  visible: boolean;
};

const fallback = initialProfiles[0]!;

async function signedMediaUrl(supabase: ReturnType<typeof createClient>, path: string) {
  if (/^https?:\/\//i.test(path) || path.startsWith("/")) return path;
  const { data, error } = await supabase.storage.from("profile-media").createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export function ProfileEditor() {
  const router = useRouter();
  const { refreshProfile, signOut } = useAuth();
  const [profile, setProfile] = useState<EditorProfile>({
    id: "",
    email: "",
    name: "",
    lastName: "",
    phone: "",
    personalInfo: "",
    photo: "",
    photoPath: "",
    cover: fallback.cover,
    coverPath: "",
    bio: "",
    specialty: "",
    color: fallback.color,
    visible: false,
  });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoToDelete, setPhotoToDelete] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!user) throw new Error("Tu sesión ha caducado. Inicia sesión de nuevo.");

        const [profileResult, privateResult] = await Promise.all([
          supabase
          .from("profiles")
          .select("id,display_name,photo_url,cover_url,bio,specialty,profile_color,visible_publicly")
          .eq("id", user.id)
          .maybeSingle(),
          supabase
            .from("profile_private")
            .select("last_name,phone,personal_info")
            .eq("id", user.id)
            .maybeSingle(),
        ]);
        if (profileResult.error) throw profileResult.error;
        if (privateResult.error) throw privateResult.error;

        const data = profileResult.data;
        const privateData = privateResult.data;
        const photoPath = data?.photo_url ?? "";
        const coverPath = data?.cover_url ?? "";
        const photo = photoPath ? await signedMediaUrl(supabase, photoPath) : "";
        const cover = coverPath ? await signedMediaUrl(supabase, coverPath) : fallback.cover;
        if (!active) return;
        setProfile({
          id: user.id,
          email: user.email ?? "",
          name: data?.display_name ?? String(user.user_metadata.display_name ?? ""),
          lastName: privateData?.last_name ?? String(user.user_metadata.last_name ?? ""),
          phone: privateData?.phone ?? String(user.user_metadata.phone ?? ""),
          personalInfo: privateData?.personal_info ?? "",
          photo,
          photoPath,
          cover,
          coverPath,
          bio: data?.bio ?? "",
          specialty: data?.specialty ?? "",
          color: data?.profile_color ?? fallback.color,
          visible: data?.visible_publicly ?? false,
        });
      } catch (error) {
        if (active) setMessage(authErrorMessage(error, "No se pudo cargar tu perfil."));
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, []);

  const update = (changes: Partial<EditorProfile>) => {
    setProfile((current) => ({ ...current, ...changes }));
  };

  const selectImage = (field: "photo" | "cover") => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setMessage("La imagen debe ser válida y pesar menos de 5 MB.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      update({ [field]: String(reader.result) });
      if (field === "photo") {
        setPhotoFile(file);
        setRemovePhoto(false);
        setPhotoToDelete("");
      } else {
        setCoverFile(file);
      }
    };
    reader.onerror = () => setMessage("No se pudo leer el archivo de imagen.");
    reader.readAsDataURL(file);
  };

  const upload = async (file: File, userId: string, kind: "photo" | "cover") => {
    const supabase = createClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${userId}/${kind}-${Date.now()}-${safeName}`;
    const { error } = await supabase.storage
      .from("profile-media")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    const { data, error: signedError } = await supabase.storage.from("profile-media").createSignedUrl(path, 3600);
    if (signedError) throw signedError;
    return { path, url: data.signedUrl };
  };

  const removeStoredPhoto = async (pathOrUrl: string, userId = profile.id) => {
    if (!pathOrUrl) return;
    const marker = "/profile-media/";
    const markerIndex = pathOrUrl.indexOf(marker);
    const path = markerIndex >= 0
      ? decodeURIComponent(pathOrUrl.slice(markerIndex + marker.length))
      : pathOrUrl;
    if (!path.startsWith(`${userId}/`)) {
      throw new Error("No se eliminó la imagen porque no pertenece a tu carpeta.");
    }
    const { error } = await createClient().storage.from("profile-media").remove([path]);
    if (error) throw error;
  };

  const save = async () => {
    if (saving) return;
    if (!profile.name.trim()) {
      setMessage("El nombre es obligatorio.");
      return;
    }
    setSaving(true);
    setMessage("");
    let uploadedPhoto: { path: string; url: string } | null = null;
    let uploadedCover: { path: string; url: string } | null = null;
    let profileWritten = false;
    let safeToCleanUploads = true;
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado. Vuelve a iniciar sesión.");

      const previousPhoto = photoToDelete || profile.photoPath;
      const previousCover = profile.coverPath;
      uploadedPhoto = photoFile ? await upload(photoFile, user.id, "photo") : null;
      uploadedCover = coverFile ? await upload(coverFile, user.id, "cover") : null;
      const displayName = profile.name.trim();
      const lastName = profile.lastName.trim();
      const phone = profile.phone.trim();
      const personalInfo = profile.personalInfo.trim();
      const bio = profile.bio.trim();
      const specialty = profile.specialty.trim();
      const photoPath = uploadedPhoto?.path ?? (removePhoto ? null : profile.photoPath || null);
      const coverPath = (uploadedCover?.path ?? profile.coverPath) || null;
      const photo = uploadedPhoto?.url ?? (removePhoto ? "" : profile.photo);
      const cover = uploadedCover?.url ?? profile.cover;

      safeToCleanUploads = false;
      const { error } = await supabase.rpc("save_own_profile", {
        p_display_name: displayName,
        p_last_name: lastName,
        p_phone: phone,
        p_personal_info: personalInfo,
        p_photo_url: photoPath,
        p_cover_url: coverPath,
        p_bio: bio,
        p_specialty: specialty,
        p_profile_color: profile.color,
        p_visible_publicly: profile.visible,
      });
      safeToCleanUploads = Boolean(error);
      if (error) throw error;
      profileWritten = true;

      const [savedProfile, savedPrivate] = await Promise.all([
        supabase.from("profiles")
          .select("display_name,photo_url,cover_url,bio,specialty,profile_color,visible_publicly")
          .eq("id", user.id)
          .maybeSingle(),
        supabase.from("profile_private")
          .select("last_name,phone,personal_info")
          .eq("id", user.id)
          .maybeSingle(),
      ]);
      if (savedProfile.error) throw savedProfile.error;
      if (savedPrivate.error) throw savedPrivate.error;
      const publicData = savedProfile.data;
      const privateData = savedPrivate.data;
      if (!publicData || !privateData
        || publicData.display_name !== displayName
        || publicData.photo_url !== photoPath
        || publicData.cover_url !== coverPath
        || publicData.bio !== bio
        || publicData.specialty !== specialty
        || publicData.profile_color !== profile.color
        || publicData.visible_publicly !== profile.visible
        || privateData.last_name !== lastName
        || privateData.phone !== phone
        || privateData.personal_info !== personalInfo) {
        throw new Error("Supabase no confirmó que todos los cambios del perfil se hayan guardado.");
      }

      update({
        photo,
        photoPath: photoPath ?? "",
        cover,
        coverPath: coverPath ?? "",
      });
      setPhotoFile(null);
      setCoverFile(null);
      setRemovePhoto(false);
      setPhotoToDelete("");
      await refreshProfile();

      try {
        if ((photoFile || removePhoto) && previousPhoto) await removeStoredPhoto(previousPhoto);
        if (coverFile && previousCover) await removeStoredPhoto(previousCover);
        setMessage("Perfil guardado correctamente.");
      } catch (error) {
        setMessage(`Perfil guardado, pero no se pudo eliminar una imagen anterior. ${authErrorMessage(error, "Comprueba los permisos del almacenamiento.")}`);
      }
    } catch (error) {
      let cleanupMessage = "";
      if (!profileWritten && safeToCleanUploads && (uploadedPhoto || uploadedCover)) {
        const uploadedPaths = [uploadedPhoto?.path, uploadedCover?.path].filter((path): path is string => Boolean(path));
        try {
          const { error: cleanupError } = await createClient().storage.from("profile-media").remove(uploadedPaths);
          if (cleanupError) throw cleanupError;
        } catch (cleanupError) {
          console.error(
            "No se pudieron limpiar imágenes subidas tras fallar el guardado del perfil.",
            cleanupError instanceof Error ? cleanupError.message : cleanupError,
          );
          cleanupMessage = " Tampoco se pudo limpiar una imagen nueva; inténtalo más tarde.";
        }
      }
      setMessage(`${authErrorMessage(error, "No se pudo guardar el perfil.")}${cleanupMessage}`);
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (changingPassword) return;
    if (newPassword.length < 8) {
      setPasswordMessage("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage("Las contraseñas no coinciden.");
      return;
    }

    setChangingPassword(true);
    setPasswordMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
      router.replace("/iniciar-sesion?password=actualizada");
    } catch (error) {
      setPasswordMessage(authErrorMessage(error, "No se pudo cambiar la contraseña."));
    } finally {
      setChangingPassword(false);
    }
  };

  const logout = async () => {
    setMessage("");
    try {
      await signOut();
      router.replace("/iniciar-sesion");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cerrar la sesión."));
    }
  };

  if (loading) {
    return <div className="profile-loading"><LoaderCircle className="spin" size={22} /> Cargando tu perfil…</div>;
  }

  return (
    <div className="profile-editor">
      <section className="profile-form" id="datos-personales">
        <div className="profile-form-head">
          <div><span className="eyebrow">Mi perfil</span><h2>{profile.name || "Tu cuenta"}</h2></div>
          <button className="button" type="button" onClick={() => void save()} disabled={saving}>
            {saving ? <LoaderCircle className="spin" size={16} /> : message.includes("correctamente") ? <Check size={16} /> : <Save size={16} />}
            {saving ? "Guardando…" : message.includes("correctamente") ? "Guardado" : "Guardar cambios"}
          </button>
        </div>

        <div className="cover-upload" style={{ backgroundImage: `linear-gradient(90deg, ${profile.color}cc, transparent), url(${profile.cover})` }}>
          <label className="upload-pill">
            <ImagePlus size={15} /> Cambiar portada
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={selectImage("cover")} />
          </label>
        </div>

        <div className="profile-form-grid">
          <div className="avatar-upload">
            <div className="profile-avatar" style={{ backgroundColor: profile.color, backgroundImage: profile.photo ? `url(${profile.photo})` : undefined }}>
              {!profile.photo && (profile.name.slice(0, 1) || "?")}
            </div>
            <label className="upload-link">
              Cambiar foto
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={selectImage("photo")} />
            </label>
            {profile.photo && (
              <button
                className="text-link"
                type="button"
                onClick={() => {
                  update({ photo: "" });
                  setPhotoToDelete(profile.photoPath || profile.photo);
                  setPhotoFile(null);
                  setRemovePhoto(true);
                }}
              >
                Eliminar foto
              </button>
            )}
          </div>
          <div className="field-stack">
            <label>Nombre<input value={profile.name} onChange={(event) => update({ name: event.target.value })} maxLength={80} required /></label>
            <label>Apellidos<input value={profile.lastName} onChange={(event) => update({ lastName: event.target.value })} maxLength={120} /></label>
            <label>Correo electrónico<input value={profile.email} readOnly disabled /></label>
            <label>Teléfono<input type="tel" value={profile.phone} onChange={(event) => update({ phone: event.target.value })} maxLength={30} autoComplete="tel" /></label>
            <label>Información personal<textarea rows={3} value={profile.personalInfo} onChange={(event) => update({ personalInfo: event.target.value })} maxLength={1000} /></label>
            <label>Especialidad<input value={profile.specialty} onChange={(event) => update({ specialty: event.target.value })} maxLength={100} /></label>
            <label>Biografía<textarea rows={3} value={profile.bio} onChange={(event) => update({ bio: event.target.value })} maxLength={500} /></label>
          </div>
        </div>

        <div className="profile-options">
          <label>
            Color de perfil
            <div className="color-options">
              {["#dfa9bb", "#cbbce4", "#b9d1c5", "#ddbb80"].map((color) => (
                <button type="button" aria-label={`Elegir color ${color}`} className={profile.color === color ? "selected" : ""} key={color} style={{ backgroundColor: color }} onClick={() => update({ color })} />
              ))}
            </div>
          </label>
          <label className="visibility-toggle">
            <input type="checkbox" checked={profile.visible} onChange={(event) => update({ visible: event.target.checked })} />
            <span><b>Mostrar en «Sobre nosotras»</b><small>Solo se publican el nombre, la foto, la biografía y la especialidad.</small></span>
          </label>
        </div>

        {message && <p className={message.startsWith("Perfil guardado") ? "auth-message" : "profile-error"} role="status" aria-live="polite">{message}</p>}
        <p className="local-save-note">Las imágenes se almacenan en Supabase Storage y tu información en tu perfil privado.</p>
      </section>

      <section className="profile-form" id="seguridad-cuenta">
        <div className="profile-form-head"><div><span className="eyebrow">Seguridad</span><h2>Cambiar contraseña</h2></div></div>
        <form className="field-stack" onSubmit={changePassword}>
          <label>
            Nueva contraseña
            <span className="password-field">
              <input type={passwordVisible ? "text" : "password"} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} autoComplete="new-password" required />
              <button className="password-toggle" type="button" aria-label={passwordVisible ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setPasswordVisible((visible) => !visible)}>
                {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          <label>Confirmar contraseña<input type={passwordVisible ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required /></label>
          <button className="button" type="submit" disabled={changingPassword}>
            {changingPassword ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}
            {changingPassword ? "Actualizando…" : "Actualizar contraseña"}
          </button>
        </form>
        {passwordMessage && <p className="profile-error" role="status" aria-live="polite">{passwordMessage}</p>}
        <button className="account-logout" type="button" onClick={() => void logout()}><LogOut size={15} /> Cerrar sesión</button>
      </section>
    </div>
  );
}
