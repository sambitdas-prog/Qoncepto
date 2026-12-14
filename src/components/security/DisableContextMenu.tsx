"use client";

import { useEffect } from "react";

/**
 * Globally disables the browser right-click context menu across the entire web app.
 */
export function DisableContextMenu() {
  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    document.addEventListener("contextmenu", handleContextMenu, {
      capture: true,
    });

    return () => {
      document.removeEventListener("contextmenu", handleContextMenu, {
        capture: true,
      });
    };
  }, []);

  return null;
}
