import { describe, expect, it } from "vitest";
import {
  getOverallProgress,
  getSubjectProgress,
  hydrateProgressSnapshot,
  isResourceCompleted,
  setResourceCompletionOptimistic,
} from "@/lib/academic/progress-store";

describe("dynamic study progress store", () => {
  it("free tier tracks only published chapter notes and ignores videos/PPTs/short notes", () => {
    hydrateProgressSnapshot({
      isBatchProgress: false,
      subjects: {
        phys: {
          publishedNotes: ["u1"],
          publishedVideos: ["t1", "t2"],
          publishedPpts: ["p1"],
          publishedShortNotes: ["s1"],
          unitResources: {
            "1": ["notes:u1", "video:t1", "video:t2"],
          },
        },
        chem: {
          publishedNotes: [],
          publishedVideos: ["t9"],
          publishedPpts: [],
          publishedShortNotes: [],
          unitResources: {},
        },
      },
      completedKeys: ["notes:u1", "video:t1"],
    });

    const phys = getSubjectProgress("phys");
    expect(phys.isBatchProgress).toBe(false);
    expect(phys.totalPublished).toBe(1);
    expect(phys.completedCount).toBe(1);
    expect(phys.percentage).toBe(100);
    expect(phys.completedNoteUnits).toEqual([1]);
    expect(phys.completedVideoUnits).toEqual([]);

    // Overall excludes chem (0 published notes for free user)
    const overall = getOverallProgress([{ id: "phys" }, { id: "chem" }]);
    expect(overall.activeSubjectsCount).toBe(1);
    expect(overall.percentage).toBe(100);
  });

  it("paid semester/year batch tracks all 4 sections and auto-recalibrates when new resources are uploaded", () => {
    // Initially: 1 note + 1 video + 1 PPT + 1 short note published, all completed -> 100%
    hydrateProgressSnapshot({
      isBatchProgress: true,
      subjects: {
        phys: {
          publishedNotes: ["u1"],
          publishedVideos: ["t1"],
          publishedPpts: ["p1"],
          publishedShortNotes: ["s1"],
          unitResources: {
            "1": ["notes:u1", "video:t1"],
          },
        },
        math: {
          publishedNotes: [],
          publishedVideos: [],
          publishedPpts: [],
          publishedShortNotes: [],
          unitResources: {},
        },
      },
      completedKeys: ["notes:u1", "video:t1", "ppt:p1", "short_notes:s1"],
    });

    const initialPhys = getSubjectProgress("phys");
    expect(initialPhys.totalPublished).toBe(4);
    expect(initialPhys.completedCount).toBe(4);
    expect(initialPhys.percentage).toBe(100);
    expect(initialPhys.completedNoteUnits).toEqual([1]);
    expect(initialPhys.completedVideoUnits).toEqual([1]);

    const initialOverall = getOverallProgress([{ id: "phys" }, { id: "math" }]);
    expect(initialOverall.activeSubjectsCount).toBe(1);
    expect(initialOverall.percentage).toBe(100);

    // New uploads arrive: 4 more videos in phys + 1 note in math
    hydrateProgressSnapshot({
      isBatchProgress: true,
      subjects: {
        phys: {
          publishedNotes: ["u1"],
          publishedVideos: ["t1", "t2", "t3", "t4", "t5"],
          publishedPpts: ["p1"],
          publishedShortNotes: ["s1"],
          unitResources: {
            "1": ["notes:u1", "video:t1", "video:t2", "video:t3", "video:t4", "video:t5"],
          },
        },
        math: {
          publishedNotes: ["m_u1"],
          publishedVideos: [],
          publishedPpts: [],
          publishedShortNotes: [],
          unitResources: {
            "1": ["notes:m_u1"],
          },
        },
      },
      completedKeys: ["notes:u1", "video:t1", "ppt:p1", "short_notes:s1"],
    });

    const updatedPhys = getSubjectProgress("phys");
    expect(updatedPhys.totalPublished).toBe(8);
    expect(updatedPhys.completedCount).toBe(4);
    expect(updatedPhys.percentage).toBe(50);
    // Chapter note is still Done, but Chapter video playlist is no longer Done
    expect(updatedPhys.completedNoteUnits).toEqual([1]);
    expect(updatedPhys.completedVideoUnits).toEqual([]);

    // Overall is average of active subjects: phys (50%) and math (0%) -> 25%
    const updatedOverall = getOverallProgress([{ id: "phys" }, { id: "math" }]);
    expect(updatedOverall.activeSubjectsCount).toBe(2);
    expect(updatedOverall.percentage).toBe(25);
  });

  it("optimistically updates subject, chapter, and overall progress on manual toggle", () => {
    hydrateProgressSnapshot({
      isBatchProgress: true,
      subjects: {
        phys: {
          publishedNotes: ["u1"],
          publishedVideos: ["t1"],
          publishedPpts: [],
          publishedShortNotes: [],
          unitResources: {
            "1": ["notes:u1", "video:t1"],
          },
        },
      },
      completedKeys: [],
    });

    expect(getSubjectProgress("phys").percentage).toBe(0);
    expect(isResourceCompleted("notes", "u1")).toBe(false);

    setResourceCompletionOptimistic("notes", "u1", true);
    expect(isResourceCompleted("notes", "u1")).toBe(true);
    expect(getSubjectProgress("phys").percentage).toBe(50);
    expect(getSubjectProgress("phys").completedNoteUnits).toEqual([1]);
    expect(getOverallProgress([{ id: "phys" }]).percentage).toBe(50);

    setResourceCompletionOptimistic("video", "t1", true);
    expect(getSubjectProgress("phys").percentage).toBe(100);
    expect(getSubjectProgress("phys").completedVideoUnits).toEqual([1]);
    expect(getOverallProgress([{ id: "phys" }]).percentage).toBe(100);

    // Undo toggle works cleanly
    setResourceCompletionOptimistic("video", "t1", false);
    expect(getSubjectProgress("phys").percentage).toBe(50);
    expect(getSubjectProgress("phys").completedVideoUnits).toEqual([]);
  });
});
