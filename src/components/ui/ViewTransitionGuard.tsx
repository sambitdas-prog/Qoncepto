"use client";

import { useEffect } from "react";

const PATCHED_FLAG = "__qonceptoVtPatched";

type PatchedDocument = Document & {
  [PATCHED_FLAG]?: boolean;
};

/**
 * Normalizes Chromium's updated View Transition `InvalidStateError` messages
 * (e.g. "Transition was aborted because of invalid state. Document hidden")
 * to the exact message React 19's `customizeViewTransitionError` suppresses,
 * eliminating harmless Recoverable InvalidStateError overlays when navigating
 * or updating while a tab is hidden.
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

      return new Proxy(transition, {
        get(target, prop) {
          if (prop === "ready") {
            return target.ready.catch((err: unknown) => {
              if (
                err instanceof DOMException &&
                err.name === "InvalidStateError" &&
                err.message.startsWith(
                  "Transition was aborted because of invalid state"
                )
              ) {
                throw new DOMException(
                  "Transition was aborted because of invalid state",
                  "InvalidStateError"
                );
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
