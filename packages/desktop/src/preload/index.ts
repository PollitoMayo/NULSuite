import { contextBridge, ipcRenderer } from "electron";
import type { UbResult, UbUser } from "../main/unbelievaboat";

contextBridge.exposeInMainWorld("api", {
  getVersion: () => ipcRenderer.invoke("get-version"),
  onUpdateAvailable: (cb: (version: string) => void) =>
    ipcRenderer.on("update-available", (_e, version) => cb(version)),
  onUpdateDownloaded: (cb: () => void) =>
    ipcRenderer.on("update-downloaded", () => cb()),
  downloadUpdate: () => ipcRenderer.invoke("download-update"),
  installUpdate:  () => ipcRenderer.invoke("install-update"),
  unbelievaboat: {
    hasToken: () => ipcRenderer.invoke("ub:has-token"),
    setToken: (token: string | null) => ipcRenderer.invoke("ub:set-token", token),
    getUser:  (guildId: string, discordId: string) => ipcRenderer.invoke("ub:get-user", guildId, discordId),
  },
});

declare global {
  interface Window {
    api: {
      getVersion: () => Promise<string>;
      onUpdateAvailable: (cb: (version: string) => void) => void;
      onUpdateDownloaded: (cb: () => void) => void;
      downloadUpdate: () => Promise<void>;
      installUpdate:  () => Promise<void>;
      /** El token vive cifrado en el proceso principal; aquí solo se puede
       *  saber si existe, reemplazarlo o borrarlo (null). */
      unbelievaboat: {
        hasToken: () => Promise<boolean>;
        setToken: (token: string | null) => Promise<UbResult<null>>;
        getUser:  (guildId: string, discordId: string) => Promise<UbResult<UbUser>>;
      };
    };
  }
}
