/** Canonicalise a BCP 47 tag (`pt_br` → `pt-BR`). Returns null when invalid. */
export function canonicalLocale(input: string): string | null {
  try {
    const [tag] = Intl.getCanonicalLocales(input.trim().replace(/_/g, "-"));
    return tag ?? null;
  } catch {
    return null;
  }
}

export function localeLabel(code: string, displayLocale = "en"): string {
  try {
    return new Intl.DisplayNames([displayLocale], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "project"
  );
}
