"use client";

import { useEffect } from "react";

const PATCHED_FLAG = "__qonceptoVtPatched";

type PatchedDocument = Document & {
  [PATCHED_FLAG]?: boolean;
};

function isBenignViewTransitionAbort(err: unknown): boolean {
  return (
    err instanceof DOMException &&
    err.name === "InvalidStateError" &&
    err.message.startsWith("Transition was aborted because of invalid state")
  );
}

/**
 * Normalizes Chromium's View Transition `InvalidStateError` aborts
 * (e.g. "Document hidden", "Viewport size changed") so React 19's
 * `customizeViewTransitionError` suppresses `ready` aborts and harmless
 * mid-flight `finished` aborts never trigger Next.js Runtime error overlays.
 */
export function ViewTransitionGuard() {
  useEffect(() => {
    const doc = document as PatchedDocument;
    if (doc[PATCHED_FLAG] || typeof doc.startViewTransition !== "function") {
      return;
    }

    const nativeStartViewTransition = doc.startViewTransition.bind(doc);

    doc.startViewTransition = ((
      callbackOrOptions: Parameters<Document["startViewTransition"]>[0]
    ) => {
      const transition = nativeStartViewTransition(callbackOrOptions);

      // Mark underlying promises as handled to prevent raw browser unhandledrejection
      // events when Chromium aborts a transition before callers read them.
      void transition.ready.catch(() => {});
      void transition.finished.catch(() => {});

      return new Proxy(transition, {
        get(target, prop) {
          if (prop === "ready") {
            return target.ready.catch((err: unknown) => {
              if (isBenignViewTransitionAbort(err)) {
                throw new DOMException(
                  "Transition was aborted because of invalid state",
                  "InvalidStateError"
                );
              }
              throw err;
            });
          }

          if (prop === "finished") {
            return target.finished.catch((err: unknown) => {
              if (isBenignViewTransitionAbort(err)) {
                return undefined;
              }
              throw err;
            });
          }

          const value = Reflect.get(target, prop, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    }) as Document["startViewTransition"];

    doc[PATCHED_FLAG] = true;
  }, []);

  return null;
}
