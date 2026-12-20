import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomToken } from "./crypto";

/**
 * Storage abstraction for screenshots. The MVP ships a local-disk driver;
 * production uses an S3-compatible driver implementing the same interface.
 */
export interface Storage {
  put(data: Buffer, ext: string): Promise<string>;
  get(key: string): Promise<Buffer | null>;
}

const KEY_PATTERN = /^[A-Za-z0-9_-]+\.(png|jpg|webp)$/;

/** Storage directory resolved at runtime (not bundled). Keys are validated against KEY_PATTERN. */
const storageDir = () => path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.STORAGE_DIR ?? "storage");

export const localStorage: Storage = {
  async put(data, ext) {
    const dir = storageDir();
    await mkdir(dir, { recursive: true });
    const key = `${randomToken("", 16)}.${ext}`;
    await writeFile(path.join(/* turbopackIgnore: true */ dir, key), data);
    return key;
  },
  async get(key) {
    if (!KEY_PATTERN.test(key)) return null;
    try {
      return await readFile(path.join(/* turbopackIgnore: true */ storageDir(), key));
    } catch {
      return null;
    }
  },
};

/** Detect image type from magic bytes rather than trusting the client's MIME type. */
export function sniffImage(data: Buffer): "png" | "jpg" | "webp" | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
  if (data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
}
