"use client";

import { useState } from "react";
import { Check, Circle, Loader2 } from "lucide-react";
import { toggleResourceCompletionAction } from "@/app/app/progress-actions";
import {
  setResourceCompletionOptimistic,
  useIsBatchProgress,
  useResourceCompleted,
  type ProgressResourceType,
} from "@/lib/academic/progress-store";

type MarkCompletedButtonProps = {
  subjectId: string;
  resourceType: ProgressResourceType;
  resourceId: string;
  /** Hide button if no published resource exists yet for this item */
  hasPublishedContent?: boolean;
  /** True for video / ppt / short_notes (only shown to active Semester/Year batch students) */
  requiresBatch?: boolean;
  /** Compact variant for tight headers like the Notes reader top bar */
  compact?: boolean;
  className?: string;
};

export function MarkCompletedButton({
  subjectId,
  resourceType,
  resourceId,
  hasPublishedContent = true,
  requiresBatch = false,
  compact = false,
  className = "",
}: MarkCompletedButtonProps) {
  const isCompleted = useResourceCompleted(resourceType, resourceId);
  const isBatchProgress = useIsBatchProgress();
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!hasPublishedContent) return null;
  if (requiresBatch && !isBatchProgress) return null;

  const handleToggle = async () => {
    if (isSaving) return;
    const nextState = !isCompleted;
    setErrorMsg(null);
    setIsSaving(true);
    setResourceCompletionOptimistic(resourceType, resourceId, nextState);

    try {
      const result = await toggleResourceCompletionAction({
        subjectId,
        resourceType,
        resourceId,
      });

      if (!result.ok) {
        setResourceCompletionOptimistic(resourceType, resourceId, !nextState);
        setErrorMsg(result.error);
      } else if (result.completed !== nextState) {
        setResourceCompletionOptimistic(
          resourceType,
          resourceId,
          result.completed
        );
      }
    } catch {
      setResourceCompletionOptimistic(resourceType, resourceId, !nextState);
      setErrorMsg("Could not save progress. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={isSaving}
      aria-pressed={isCompleted}
      title={
        errorMsg ??
        (isCompleted ? "Marked as completed — click to undo" : "Mark as completed")
      }
      className={`inline-flex items-center justify-center gap-1.5 font-semibold transition-all duration-150 cursor-pointer disabled:opacity-70 shrink-0 ${
        compact
          ? "h-8 rounded-lg px-2.5 text-[11px] sm:text-[11.5px] leading-none"
          : "rounded-xl px-3.5 py-2 text-xs"
      } ${
        isCompleted
          ? "bg-emerald-500/12 dark:bg-emerald-500/18 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/18 dark:hover:bg-emerald-500/24"
          : "bg-white dark:bg-[#161C26] text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-white/12 hover:border-slate-300 dark:hover:border-white/25 hover:bg-slate-50 dark:hover:bg-[#1C2432]"
      } ${className}`}
    >
      {isSaving ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : isCompleted ? (
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white shrink-0">
          <Check className="h-2.5 w-2.5 stroke-[3]" />
        </span>
      ) : (
        <Circle className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
      )}
      <span className={compact ? "hidden sm:inline" : ""}>
        {isCompleted ? "Completed" : "Mark as Completed"}
      </span>
      {compact && (
        <span className="sm:hidden">
          {isCompleted ? "Done" : "Mark Done"}
        </span>
      )}
    </button>
  );
}
