/** What went wrong, short enough for a log line or a stored status (docs/operations.md "Logs"). */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);
