import { useState, useCallback } from "react";
import type { ApiResponse } from "@nul/shared";

const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? "http://localhost:3000";

export function getToken(): string | null {
  return localStorage.getItem("nul_token");
}

export function setToken(token: string): void {
  localStorage.setItem("nul_token", token);
}

export function clearToken(): void {
  localStorage.removeItem("nul_token");
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = getToken();
  const res = await fetch(`${SERVER_URL}/api${path}`, {
    ...options,
    headers: {
      ...(options.body != null ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const body = (await res.json()) as ApiResponse<T>;
  // Token vencido o inválido. El login tiene su propio 401 ("Credenciales
  // inválidas"), así que ese se deja pasar tal cual.
  if (res.status === 401 && path !== "/auth/login") {
    return { ...body, success: false, error: SESSION_EXPIRED };
  }
  return body;
}

export const SESSION_EXPIRED = "Necesitas volver a iniciar sesión";

export function useApi<T>() {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (path: string, options?: RequestInit) => {
    setLoading(true);
    setError(null);
    try {
      const res = await request<T>(path, options);
      if (res.success && res.data !== undefined) {
        setData(res.data);
      } else {
        setError(res.error ?? "Error desconocido");
      }
      return res;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error de red";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, call };
}

export { request };
