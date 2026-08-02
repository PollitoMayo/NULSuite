export interface SuperClassData {
  id:    string;
  name:  string;
  icon:  string;
  color: string;
}

function rv(row: Record<string, unknown>, key: string): string {
  const found = Object.keys(row).find(k => k.toLowerCase() === key.toLowerCase());
  const v = found ? row[found] : "";
  if (!v || typeof v === "object") return "";
  return String(v);
}

export function parseSuperClassData(row: Record<string, unknown>): SuperClassData {
  return {
    id:    rv(row, "id"),
    name:  rv(row, "name"),
    icon:  rv(row, "icon"),
    color: rv(row, "color"),
  };
}
