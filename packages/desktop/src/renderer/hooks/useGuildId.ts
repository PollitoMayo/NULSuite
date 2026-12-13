import { useSyncExternalStore } from "react";

const STORAGE_KEY = "nul_guild_id";

export function getGuildId(): string {
  return localStorage.getItem(STORAGE_KEY) ?? "";
}

export function setGuildId(id: string): void {
  const trimmed = id.trim();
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
