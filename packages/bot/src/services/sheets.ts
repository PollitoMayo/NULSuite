import { google, sheets_v4 } from "googleapis";
import type { SheetData, SheetRow } from "@nul/shared";

const CACHE_TTL_MS = 30_000;
type CacheEntry = { data: SheetData; expires: number };
const cache = new Map<string, CacheEntry>();

let _sheets: sheets_v4.Sheets | null = null;

function getClient(): sheets_v4.Sheets {
  if (_sheets) return _sheets;
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  _sheets = google.sheets({ version: "v4", auth });
  return _sheets;
}

function spreadsheetId(): string {
  const id = process.env.GOOGLE_SPREADSHEET_ID;
  if (!id) throw new Error("GOOGLE_SPREADSHEET_ID is not set");
  return id;
}

export async function getSheetData(sheetName: string): Promise<SheetData> {
  const cached = cache.get(sheetName);
  const now = Date.now();
  if (cached && cached.expires > now) return cached.data;

  const sheets = getClient();
  let values: string[][] | null | undefined;
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: spreadsheetId(),
      range: sheetName,
    });
    values = res.data.values;
  } catch (err) {
    console.error(`[sheets] getSheetData("${sheetName}") failed:`, err);
    const empty: SheetData = { sheetName, headers: [], rows: [] };
    return empty;
  }

  const [headerRow, ...dataRows] = values ?? [];
  const headers: string[] = headerRow ?? [];
  const rows: SheetRow[] = (dataRows ?? []).map((row) => {
    const obj: SheetRow = {};
    headers.forEach((h, i) => { obj[h] = row[i] ?? null; });
    return obj;
  });

  const data: SheetData = { sheetName, headers, rows };
  cache.set(sheetName, { data, expires: now + CACHE_TTL_MS });
  return data;
}

export function invalidateSheetCache(sheetName?: string): void {
  if (sheetName) cache.delete(sheetName);
  else cache.clear();
}
