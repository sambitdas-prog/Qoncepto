import type { ReactNode } from "react";

interface TransitionWrapperProps {
  children: ReactNode;
}

/**
 * Lightweight pass-through wrapper for workspace & marketing routes.
 * Avoids React 19's experimental `<ViewTransition>` snapshot lockup under rapid
 * overlapping `<Link>` clicks while keeping route transitions instant.
 */
export function PageTransition({ children }: TransitionWrapperProps) {
  return <>{children}</>;
}

/**
 * Lightweight pass-through wrapper for route `loading.tsx` boundaries (ScreenLoader).
 */
export function LoaderTransition({ children }: TransitionWrapperProps) {
  return <>{children}</>;
}
