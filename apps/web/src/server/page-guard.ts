import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "./errors";

/**
 * For server components: access errors render the 404 page instead of crashing with a 500.
 * Forbidden and missing resources both look like 404 so project existence is not leaked.
 */
export async function guard<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
}
