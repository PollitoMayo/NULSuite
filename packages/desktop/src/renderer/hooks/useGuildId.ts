import { useSyncExternalStore } from "react";

const STORAGE_KEY = "nul_guild_id";

/** Servidor de desarrollo. Solo se puede usar con `pnpm dev` (o en un build
 *  con VITE_ALLOW_DEV_GUILD=true), para que una versión de producción nunca
 *  apunte al entorno DEV. */
export const DEV_GUILD_ID = "419723318342582282";
export const DEV_GUILD_ALLOWED =
  import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEV_GUILD === "true";

export function isGuildAllowed(id: string): boolean {
  return DEV_GUILD_ALLOWED || id.trim() !== DEV_GUILD_ID;
}

export function getGuildId(): string {
  const id = localStorage.getItem(STORAGE_KEY) ?? "";
  // Un DEV guardado de antes (p. ej. al probar en desarrollo) no cuenta aquí.
  return isGuildAllowed(id) ? id : "";
}

export function setGuildId(id: string): void {
  const trimmed = id.trim();
  if (!isGuildAllowed(trimmed)) return;
  if (trimmed) localStorage.setItem(STORAGE_KEY, trimmed);
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event("nul:guildid-changed"));
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("nul:guildid-changed", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("nul:guildid-changed", cb);
    window.removeEventListener("storage", cb);
  };
}

/** React hook so components re-render when the guild ID is saved in Ajustes. */
export function useGuildId(): string {
  return useSyncExternalStore(subscribe, getGuildId, () => "");
}
