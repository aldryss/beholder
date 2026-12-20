"use client";

import { useMemo, useState, useTransition } from "react";
import { extractPlaceholders, extractTags, graphemeLength, runQa, type QaIssue } from "@/lib/qa";
import { reviewAction, saveTranslationAction, updateContextAction } from "../../../actions";

interface Row {
  id: string;
  key: string;
  sourceText: string;
  description: string | null;
  maxLength: number | null;
  screenshotKey: string | null;
  translation: { text: string; status: "DRAFT" | "NEEDS_REVIEW" | "APPROVED"; stale: boolean } | null;
}

const STATUS_LABEL = { DRAFT: "draft", NEEDS_REVIEW: "to review", APPROVED: "approved" } as const;

export function Editor({
  slug,
  locale,
  row,
  canReview,
  canManage,
  backPath,
}: {
  slug: string;
  locale: string;
  row: Row;
  canReview: boolean;
  canManage: boolean;
  backPath: string;
}) {
  const [text, setText] = useState(row.translation?.text ?? "");
  const [savedText, setSavedText] = useState(row.translation?.text ?? null);
  const [status, setStatus] = useState(row.translation?.status ?? null);
  const [stale, setStale] = useState(row.translation?.stale ?? false);
  const [serverIssues, setServerIssues] = useState<QaIssue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [editContext, setEditContext] = useState(false);

  // Same QA module as the server: instant feedback, the server re-checks on save.
  const liveIssues = useMemo(
    () => (text === "" ? [] : runQa({ source: row.sourceText, translation: text, maxLength: row.maxLength })),
    [text, row.sourceText, row.maxLength],
  );
  const issues = serverIssues ?? liveIssues;
  const placeholders = useMemo(() => [...new Set([...extractPlaceholders(row.sourceText), ...extractTags(row.sourceText)])], [row.sourceText]);
  const dirty = text !== (savedText ?? "");
  const blocked = liveIssues.some((i) => i.severity === "error");

  const save = () =>
    startTransition(async () => {
      setError(null);
      const res = await saveTranslationAction(slug, row.id, locale, text);
      if ("error" in res) return setError(res.error);
      setServerIssues(res.saved ? null : res.issues);
      if (res.saved) {
        setSavedText(text);
        setStatus(res.status ?? null);
        setStale(false);
      }
    });

  const review = (decision: "approve" | "reject") =>
    startTransition(async () => {
      setError(null);
      const res = await reviewAction(slug, row.id, locale, decision);
      if (res.error) return setError(res.error);
      setStatus(res.status as typeof status);
      if (decision === "approve") setStale(false);
    });

  return (
    <div className="string">
      <div>
        <div className="row small" style={{ justifyContent: "space-between" }}>
          <code>{row.key}</code>
          {row.maxLength != null && <span className="muted">max {row.maxLength} chars</span>}
        </div>
        <div className="source" lang="und">
          {row.sourceText}
        </div>
        {row.description && <p className="small muted">{row.description}</p>}
        {placeholders.length > 0 && <p className="small muted">Keep: {placeholders.map((p) => <code key={p}>{p} </code>)}</p>}
        {row.screenshotKey && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/projects/${slug}/screenshots/${row.screenshotKey}`} alt={`Where "${row.key}" appears in game`} loading="lazy" />
        )}
        {canManage && (
          <button type="button" className="secondary small" style={{ marginTop: 8, padding: "2px 8px" }} onClick={() => setEditContext((v) => !v)}>
            {editContext ? "Close" : "Edit context"}
          </button>
        )}
        {editContext && (
          <form action={updateContextAction.bind(null, slug, row.id, backPath)} encType="multipart/form-data">
            <label>Description</label>
            <textarea name="description" defaultValue={row.description ?? ""} maxLength={2000} />
            <label>Max characters</label>
            <input name="maxLength" type="number" min={1} defaultValue={row.maxLength ?? ""} />
            <label>Screenshot (PNG/JPEG/WebP, 2 MB)</label>
            <input name="screenshot" type="file" accept="image/png,image/jpeg,image/webp" />
            <button type="submit" style={{ marginTop: 8 }}>
              Save context
            </button>
          </form>
        )}
      </div>
      <div>
        <div className="row small" style={{ justifyContent: "space-between" }}>
          <span>
            {status && <span className={`badge ${status === "APPROVED" ? "approved" : status === "NEEDS_REVIEW" ? "review" : ""}`}>{STATUS_LABEL[status]}</span>}{" "}
            {stale && <span className="badge stale">source changed</span>}
          </span>
          <span className={row.maxLength != null && graphemeLength(text) > row.maxLength ? "badge stale" : "muted"}>
            {graphemeLength(text)}
            {row.maxLength != null ? `/${row.maxLength}` : ""}
          </span>
        </div>
        <textarea
          aria-label={`Translation for ${row.key}`}
          lang={locale}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setServerIssues(null);
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !blocked && dirty) save();
          }}
        />
        {issues.length > 0 && (
          <ul className="issues">
            {issues.map((i) => (
              <li key={i.code} className={i.severity}>
                {i.severity === "error" ? "✖" : "⚠"} {i.message}
              </li>
            ))}
          </ul>
        )}
        {error && <div className="alert error">{error}</div>}
        <div className="row" style={{ marginTop: 8 }}>
          <button type="button" onClick={save} disabled={pending || blocked || !dirty || text === ""}>
            Save
          </button>
          {canReview && savedText !== null && !dirty && (
            <>
              {(status !== "APPROVED" || stale) && (
                <button type="button" className="secondary" onClick={() => review("approve")} disabled={pending}>
                  Approve
                </button>
              )}
              {status !== "DRAFT" && (
                <button type="button" className="danger" onClick={() => review("reject")} disabled={pending}>
                  Send back
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
