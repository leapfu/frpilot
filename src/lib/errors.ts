/** Normalize unknown thrown values into a user-visible message. */
export function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
