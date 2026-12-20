import { ZodError } from "zod";
import { AppError } from "./errors";

/** Convert a thrown error into a JSON HTTP response. Unknown errors are logged, not leaked. */
export function errorResponse(e: unknown): Response {
  if (e instanceof AppError) {
    return Response.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return Response.json({ error: { code: "VALIDATION", message: e.issues.map((i) => i.message).join("; ") } }, { status: 422 });
  }
  console.error(e);
  return Response.json({ error: { code: "INTERNAL", message: "Internal error" } }, { status: 500 });
}

/** Human-readable message for form errors. */
export function errorMessage(e: unknown): string | null {
  if (e instanceof AppError) return e.message;
  if (e instanceof ZodError) return e.issues.map((i) => i.message).join("; ");
  return null;
}
