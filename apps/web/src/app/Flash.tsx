/** Displays `?error=` / `?ok=` messages set by server actions. */
export function Flash({ error, ok }: { error?: string; ok?: string }) {
  return (
    <>
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      {ok && (
        <div className="alert success" role="status">
          <code>{ok}</code>
        </div>
      )}
    </>
  );
}
