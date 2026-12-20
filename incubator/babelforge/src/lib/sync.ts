/**
 * Pure planning of a source re-import. The database layer applies the plan in a transaction.
 */
export interface ExistingKey {
  id: string;
  key: string;
  sourceText: string;
  description: string | null;
  archived: boolean;
}

export interface IncomingKey {
  key: string;
  sourceText: string;
  description?: string;
}

export interface SyncPlan {
  create: Array<IncomingKey & { position: number }>;
  /** Source text changed: version bump, translations become stale. */
  updateText: Array<{ id: string; key: string; sourceText: string; position: number; unarchive: boolean }>;
  /** Only metadata (description, position) or archive state changed: no version bump. */
  updateMeta: Array<{ id: string; description?: string; position: number; unarchive: boolean }>;
  archive: Array<{ id: string; key: string }>;
  unchanged: number;
}

export interface SyncOptions {
  archiveMissing: boolean;
}

export function planSync(existing: ExistingKey[], incoming: IncomingKey[], opts: SyncOptions): SyncPlan {
  const byKey = new Map(existing.map((k) => [k.key, k]));
  const seen = new Set<string>();
  const plan: SyncPlan = { create: [], updateText: [], updateMeta: [], archive: [], unchanged: 0 };

  incoming.forEach((inc, position) => {
    if (seen.has(inc.key)) throw new Error(`Duplicate key "${inc.key}" in imported file`);
    seen.add(inc.key);
    const cur = byKey.get(inc.key);
    if (!cur) {
      plan.create.push({ ...inc, position });
      return;
    }
    const unarchive = cur.archived;
    if (cur.sourceText !== inc.sourceText) {
      plan.updateText.push({ id: cur.id, key: cur.key, sourceText: inc.sourceText, position, unarchive });
      if (inc.description !== undefined && inc.description !== cur.description) {
        plan.updateMeta.push({ id: cur.id, description: inc.description, position, unarchive });
      }
      return;
    }
    const descChanged = inc.description !== undefined && inc.description !== cur.description;
    if (descChanged || unarchive) {
      plan.updateMeta.push({ id: cur.id, ...(descChanged ? { description: inc.description } : {}), position, unarchive });
    } else {
      plan.unchanged++;
    }
  });

  if (opts.archiveMissing) {
    for (const k of existing) {
      if (!k.archived && !seen.has(k.key)) plan.archive.push({ id: k.id, key: k.key });
    }
  }
  return plan;
}

/** Number of active keys after the plan is applied. Used for plan limit checks. */
export function activeKeyCountAfter(existing: ExistingKey[], plan: SyncPlan): number {
  const active = existing.filter((k) => !k.archived).length;
  const unarchived = new Set([...plan.updateText, ...plan.updateMeta].filter((u) => u.unarchive).map((u) => u.id)).size;
  return active + plan.create.length + unarchived - plan.archive.length;
}
