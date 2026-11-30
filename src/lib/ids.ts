/** Scenario ids look like "S1", "S2", … — shared by the server and the editable grids. */

const suffix = (id: string) => Number(id.replace(/\D/g, "")) || 0;

export function nextScenarioId(ids: readonly string[]): string {
  return `S${ids.reduce((max, id) => Math.max(max, suffix(id)), 0) + 1}`;
}

/** Keeps ids stable where possible, replacing blanks and duplicates with fresh ones. */
export function ensureUniqueIds(ids: readonly string[]): string[] {
  const used = new Set<string>();
  let max = ids.reduce((m, id) => Math.max(m, suffix(id)), 0);
  return ids.map((raw) => {
    const id = raw.trim();
    if (id && !used.has(id)) {
      used.add(id);
      return id;
    }
    let next: string;
    do next = `S${++max}`;
    while (used.has(next));
    used.add(next);
    return next;
  });
}
