/**
 * Safely schedules fire-and-forget background work (such as Cloudflare Edge Cache writes)
 * using Next.js 16's `after()` or OpenNext's Cloudflare `ctx.waitUntil()` when available,
 * without crashing in `next dev` or Vitest where Cloudflare context is absent.
 */
export function runBackgroundTask(task: Promise<unknown>): void {
  const safeTask = task.catch(() => {});

  try {
    // OpenNext Cloudflare injects globalThis[Symbol.for("__cloudflare-context__")]
    const cfSymbol = Symbol.for("__cloudflare-context__");
    const cfContext = (
      globalThis as unknown as Record<
        symbol,
        { ctx?: { waitUntil?: (p: Promise<unknown>) => void } } | undefined
      >
    )[cfSymbol];

    if (cfContext?.ctx?.waitUntil) {
      cfContext.ctx.waitUntil(safeTask);
      return;
    }
  } catch {
    // Fall through cleanly outside Cloudflare Workers runtime
  }

  void safeTask;
}
