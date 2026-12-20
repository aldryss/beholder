export type Role = "OWNER" | "MANAGER" | "REVIEWER" | "TRANSLATOR";

export type Action =
  | "billing"
  | "deleteProject"
  | "manageProject" // import/export, locales, invites, key context
  | "manageTokens"
  | "translate"
  | "review"
  | "view";

const MATRIX: Record<Action, Role[]> = {
  billing: ["OWNER"],
  deleteProject: ["OWNER"],
  manageProject: ["OWNER", "MANAGER"],
  manageTokens: ["OWNER", "MANAGER"],
  translate: ["OWNER", "MANAGER", "REVIEWER", "TRANSLATOR"],
  review: ["OWNER", "MANAGER", "REVIEWER"],
  view: ["OWNER", "MANAGER", "REVIEWER", "TRANSLATOR"],
};

export function can(role: Role, action: Action): boolean {
  return MATRIX[action].includes(role);
}

/** Locale restriction only applies to reviewers and translators. Empty list = all locales. */
export function canWorkOnLocale(member: { role: Role; locales: string[] }, locale: string): boolean {
  if (member.role === "OWNER" || member.role === "MANAGER") return true;
  return member.locales.length === 0 || member.locales.includes(locale);
}

/**
 * Status after a plain save (not an explicit approval).
 * Any save goes to NEEDS_REVIEW, except when a reviewer (or above) edits an APPROVED translation:
 * it stays APPROVED because reviewers are trusted to correct.
 */
export function statusAfterSave(
  role: Role,
  previous: "DRAFT" | "NEEDS_REVIEW" | "APPROVED" | null,
): "NEEDS_REVIEW" | "APPROVED" {
  if (previous === "APPROVED" && can(role, "review")) return "APPROVED";
  return "NEEDS_REVIEW";
}
