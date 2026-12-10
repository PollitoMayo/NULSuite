export function rollDice(faces: number, count = 1): { rolls: number[]; total: number } {
  const rolls: number[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const r = Math.floor(Math.random() * faces) + 1;
    rolls.push(r);
    total += r;
  }
  return { rolls, total };
}

export function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

/** Parses conditions like ">=15", "<8", "=20" and tests a value against them. */
export function passesCondition(value: number, conditionRaw: string): boolean {
  if (!conditionRaw) return true;
  const s = conditionRaw.trim().replace(/"/g, "");
  const m = s.match(/^(>=|<=|!=|>|<|=)\s*(\d+)$/);
  if (!m) return true;
  const n = parseInt(m[2], 10);
  switch (m[1]) {
    case ">=": return value >= n;
    case "<=": return value <= n;
    case ">":  return value > n;
    case "<":  return value < n;
    case "=":  return value === n;
    case "!=": return value !== n;
  }
  return true;
}
