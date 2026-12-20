/**
 * A localized entry as exchanged with files.
 * `texts` maps a locale code to its text. Single-locale formats only ever fill one locale.
 */
export interface LocalizedEntry {
  key: string;
  description?: string;
  texts: Record<string, string>;
}

export type FormatId = "json-flat" | "json-nested" | "po" | "csv-godot" | "csv-unity";

export interface FormatAdapter {
  id: FormatId;
  label: string;
  /** Multi-locale formats carry several languages in one file (CSV). */
  multiLocale: boolean;
  extensions: string[];
  contentType: string;
  /**
   * @param content file content, BOM already stripped
   * @param defaultLocale locale assigned to texts for single-locale formats
   */
  parse(content: string, defaultLocale: string): LocalizedEntry[];
  /**
   * @param locales locales to write. Single-locale formats use `locales[0]`.
   */
  serialize(entries: LocalizedEntry[], locales: string[]): string;
}

export class FormatError extends Error {
  constructor(
    message: string,
    public readonly line?: number,
  ) {
    super(line ? `${message} (line ${line})` : message);
    this.name = "FormatError";
  }
}
