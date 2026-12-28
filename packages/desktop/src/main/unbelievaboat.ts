import { app, ipcMain, safeStorage } from "electron";
import { existsSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import log from "electron-log/main";

/** Respuesta al renderer, con la misma forma que las del server. */
export type UbResult<T> =
  | { success: true; data: T }
  /** `noToken`: no hay token guardado (el panel lo dice aparte). */
  | { success: false; error: string; noToken?: boolean };

export interface UbItem { itemId: string; name: string; emoji: string; quantity: number }
export interface UbUser { cash: number; bank: number; total: number; items: UbItem[] }

const API = "https://unbelievaboat.com/api/v1";
/** Tope de páginas de inventario (100 items c/u) para no gastar el límite. */
const MAX_INVENTORY_PAGES = 10;
/** Tiempo máximo por request a UnbelievaBoat. */
const REQUEST_TIMEOUT_MS = 8000;
const SNOWFLAKE = /^\d{17,20}$/;

/** El token se guarda cifrado con el llavero del sistema (safeStorage), solo
 *  en este computador. El renderer nunca lo recibe: solo sabe si existe. */
const tokenFile = () => join(app.getPath("userData"), "unbelievaboat-token.bin");

function readToken(): string | null {
  const file = tokenFile();
  if (!existsSync(file) || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(readFileSync(file)) || null;
  } catch {
    return null;
  }
}

class UbError extends Error {}

async function ubGet<T>(path: string, token: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      headers: { Authorization: token, Accept: "application/json" },
      signal:  AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new UbError(
      err instanceof Error && err.name === "TimeoutError"
        ? "UnbelievaBoat no respondió a tiempo."
        : "No se pudo conectar con UnbelievaBoat.",
    );
  }
  if (res.ok) return (await res.json()) as T;

  const body = (await res.json().catch(() => ({}))) as { message?: string; retry_after?: number };
  // El detalle (status, ruta y mensaje de UnbelievaBoat) va al log: 401 es
  // token inválido; 403 suele ser un permiso que falta en ese servidor.
  const detail = `${res.status} en ${path.split("?")[0]}${body.message ? ` — "${body.message}"` : ""}`;
  if (res.status === 401) {
    throw new UbError(`UnbelievaBoat rechazó el token (${detail}).`);
  }
  if (res.status === 403) {
    throw new UbError(`UnbelievaBoat negó el permiso (${detail}).`);
  }
  if (res.status === 404) {
    // Un servidor donde la aplicación no está autorizada también da 404
    // ("Unknown guild"), no 401.
    throw new UbError(
      /guild/i.test(body.message ?? "")
        ? "UnbelievaBoat no reconoce este servidor. Autoriza la aplicación en él."
        : "Esta persona no tiene datos en UnbelievaBoat.",
    );
  }
  if (res.status === 429) {
    const secs = Math.ceil((body.retry_after ?? 1000) / 1000);
    throw new UbError(`UnbelievaBoat está limitando las consultas. Intenta de nuevo en ${secs} s.`);
  }
  throw new UbError(`UnbelievaBoat respondió ${res.status}${body.message ? `: ${body.message}` : ""}.`);
}

interface UbInventoryPage {
  total_pages: number;
  items: { item_id: string; name: string; quantity: number; emoji_unicode?: string | null }[];
}

async function getUser(guildId: string, discordId: string): Promise<UbResult<UbUser>> {
  const token = readToken();
  if (!token) return { success: false, error: "Falta el token de UnbelievaBoat. Agrégalo en Ajustes.", noToken: true };
  if (!SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(discordId)) {
    return { success: false, error: "El Guild ID y el Discord ID deben ser IDs de Discord válidos." };
  }
  try {
    const base = `/guilds/${guildId}/users/${discordId}`;
    const balance = await ubGet<{ cash: number; bank: number; total: number }>(base, token);
    const items: UbItem[] = [];
    for (let page = 1; page <= MAX_INVENTORY_PAGES; page++) {
      const inv = await ubGet<UbInventoryPage>(`${base}/inventory?limit=100&page=${page}`, token);
      for (const it of inv.items ?? []) {
        items.push({ itemId: it.item_id, name: it.name, emoji: it.emoji_unicode ?? "", quantity: it.quantity });
      }
      if (page >= (inv.total_pages ?? 1)) break;
    }
    return { success: true, data: { cash: balance.cash, bank: balance.bank, total: balance.total, items } };
  } catch (err) {
    // El panel muestra "no se encontró nada"; el detalle queda en el log.
    log.warn(`[UnbelievaBoat] Consulta falló (guild ${guildId}, user ${discordId}):`, err instanceof Error ? err.message : err);
    return { success: false, error: err instanceof UbError ? err.message : "Error al consultar UnbelievaBoat." };
  }
}

export function registerUnbelievaBoatIpc(): void {
  ipcMain.handle("ub:has-token", () => readToken() !== null);

  ipcMain.handle("ub:set-token", (_e, token: unknown): UbResult<null> => {
    const value = typeof token === "string" ? token.trim() : "";
    if (!value) {
      rmSync(tokenFile(), { force: true });
      return { success: true, data: null };
    }
    if (!safeStorage.isEncryptionAvailable()) {
      return { success: false, error: "Este computador no permite guardar el token cifrado." };
    }
    writeFileSync(tokenFile(), safeStorage.encryptString(value));
    return { success: true, data: null };
  });

  ipcMain.handle("ub:get-user", (_e, guildId: unknown, discordId: unknown) =>
    getUser(String(guildId ?? ""), String(discordId ?? "")),
  );
}
