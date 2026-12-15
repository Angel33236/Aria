"use client";

import { useRef, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Props = {
  kind: "customer" | "order";
  id: string;
  confirmation: string;
  disabled?: boolean;
  onDeleted: () => void;
};

export function AdminDeleteButton({ kind, id, confirmation, disabled, onDeleted }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const customer = kind === "customer";
  const label = customer ? "Eliminar usuario" : "Eliminar pedido";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled || !confirmation || value.trim() !== confirmation) return;
    setBusy(true);
    setError("");
    let removedFiles = false;
    try {
      const client = createClient();
      const args = { p_id: id, p_confirmation: value.trim() };
      if (customer) {
        const removeAccount = async (): Promise<string[]> => {
          const { data, error } = await client.rpc("admin_delete_customer", args);
          if (error) throw error;
          if (!Array.isArray(data) || data.some(path => typeof path !== "string" || !path.startsWith(id + "/"))) {
            throw new Error("No se pudo verificar el resultado.");
          }
          return data;
        };
        const paths = await removeAccount();
        if (paths.length) {
          for (let i = 0; i < paths.length; i += 100) {
            const { error } = await client.storage.from("profile-media").remove(paths.slice(i, i + 100));
            if (error) throw error;
            removedFiles = true;
          }
          if ((await removeAccount()).length) throw new Error("Quedan archivos del perfil.");
        }
      } else {
        const { data, error } = await client.rpc("admin_delete_order", args);
        if (error) throw error;
        if (data !== true) throw new Error("No se pudo verificar el resultado.");
      }
      dialog.current?.close();
      onDeleted();
    } catch (reason) {
      const detail = reason && typeof reason === "object" && "code" in reason && reason.code === "P0001"
        && "message" in reason && typeof reason.message === "string" ? reason.message
        : "No se pudo confirmar la eliminación. Actualiza la lista antes de volver a intentarlo.";
      setError((removedFiles ? "Se inició el borrado de las fotos. " : "") + detail);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className="admin-delete" type="button" disabled={disabled || !confirmation} onClick={() => {
      setError("");
      setValue("");
      dialog.current?.showModal();
    }}><Trash2 size={15} />{label}</button>
    <dialog className="admin-delete-dialog" ref={dialog} aria-label={label} onCancel={event => {
      if (busy) event.preventDefault();
    }}>
      <form onSubmit={submit}>
        <h2>{label}</h2>
        <p>{customer
          ? "Se borrarán el acceso, las fotos, el perfil, las direcciones y el carrito. Se conservarán los pedidos con sus datos de contacto."
          : "Se borrarán los artículos del pedido, su historial, notas y avisos. Los movimientos de inventario se conservarán. Para mantener el historial, usa Archivar."}</p>
        <strong>Esta acción no se puede deshacer.</strong>
        <label>Escribe <b>{confirmation}</b> para confirmar
          <input required autoComplete="off" spellCheck={false} value={value} disabled={busy} onChange={event => setValue(event.target.value)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div>
          <button type="button" className="button button-outline" disabled={busy} onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="submit" className="button" disabled={busy || disabled || value.trim() !== confirmation}>{busy ? "Eliminando…" : label}</button>
        </div>
      </form>
    </dialog>
  </>;
}
