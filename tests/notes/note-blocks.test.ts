import { describe, expect, it } from "vitest";
import {
  createDrmStreamTicket,
  verifyAndConsumeDrmTicket,
} from "@/lib/notes/drm-ticket";
import {
  buildCanonicalR2PyqPath,
  buildCanonicalR2ShortNotesPath,
  buildCanonicalR2TopicPartPptPath,
  buildCanonicalR2TopicVideoPartPrefix,
  buildCanonicalR2UnitNotePath,
  buildCanonicalR2VideoPath,
  toStorageSlug,
  validateTopicVideoStoragePath,
} from "@/lib/notes/r2-storage";
import {
  isHlsManifestPath,
  isSafeHlsSegmentName,
  resolveHlsSegmentPath,
  rewriteHlsManifestSegments,
  signMediaGatekeeperUrl,
} from "@/lib/notes/hls-manifest";

describe("Notes & R2 Storage Contracts", () => {

  it("validates SidebarUnit outline topic mapping", () => {
    const unit = {
      id: "u-1",
      unit_number: 1,
      title: "Simple Harmonic Motion",
      topics: [
        {
          id: "t-1",
          topic_number: "1.1",
          title: "Introduction to SHM",
          is_important: true,
        },
        {
          id: "t-2",
          topic_number: "1.2",
          title: "Differential Equation",
          is_important: false,
        },
      ],
    };

    expect(unit.topics.length).toBe(2);
    expect(unit.topics[0].topic_number).toBe("1.1");
    expect(unit.topics[0].is_important).toBe(true);
    expect(unit.topics[1].topic_number).toBe("1.2");
  });

  it("enforces single-use, device-bound DRM tickets and blocks URL sharing", () => {
    const ticket = createDrmStreamTicket({
      userId: "student-uuid-1",
      deviceToken: "device-token-abc",
      topicId: "topic-101",
      intent: "view",
      ttlSeconds: 60,
    });

    // 1.Sharing with another user must be blocked
    const wrongUser = verifyAndConsumeDrmTicket({
      ticket,
      expectedUserId: "student-uuid-2",
      expectedDeviceToken: "device-token-abc",
      expectedTopicId: "topic-101",
      expectedIntent: "view",
    });
    expect(wrongUser.valid).toBe(false);

    // 2. Sharing with another device/browser must be blocked
    const wrongDevice = verifyAndConsumeDrmTicket({
      ticket,
      expectedUserId: "student-uuid-1",
      expectedDeviceToken: "different-device-xyz",
      expectedTopicId: "topic-101",
      expectedIntent: "view",
    });
    expect(wrongDevice.valid).toBe(false);

    // 3. Authorized student + device succeeds once
    const firstUse = verifyAndConsumeDrmTicket({
      ticket,
      expectedUserId: "student-uuid-1",
      expectedDeviceToken: "device-token-abc",
      expectedTopicId: "topic-101",
      expectedIntent: "view",
    });
    expect(firstUse.valid).toBe(true);

    // 4. Copy-pasting / reusing the same URL a second time is strictly blocked
    const secondUse = verifyAndConsumeDrmTicket({
      ticket,
      expectedUserId: "student-uuid-1",
      expectedDeviceToken: "device-token-abc",
      expectedTopicId: "topic-101",
      expectedIntent: "view",
    });
    expect(secondUse.valid).toBe(false);
  });

  it("constructs canonical Cloudflare R2 unit PDF and video paths using university and subject code", () => {
    expect(toStorageSlug("BS-PH101")).toBe("bs_ph101");
    expect(toStorageSlug("PCC-CS301")).toBe("pcc_cs301");
    expect(toStorageSlug("Moseley's Law")).toBe("moseleys_law");

    const unitNotePath = buildCanonicalR2UnitNotePath({
      universityShortName: "MAKAUT",
      subjectCode: "BS-PH101",
      unitNumber: 1,
      unitTitle: "Simple Harmonic Motion",
    });
    expect(unitNotePath).toBe(
      "makaut/bs_ph101/unit_1_simple_harmonic_motion/unit_1_notes.pdf"
    );

    const videoPath = buildCanonicalR2VideoPath({
      universityShortName: "MAKAUT",
      subjectCode: "PCC-CS301",
      unitNumber: 2,
      unitTitle: "Stacks and Queues",
      topicNumber: "2.1",
      topicTitle: "Stack ADT",
    });
    expect(videoPath).toBe(
      "makaut/pcc_cs301/unit_2_stacks_and_queues/lecture_2_1_stack_adt.mp4"
    );

    const partPrefix = buildCanonicalR2TopicVideoPartPrefix({
      universityShortName: "MAKAUT",
      subjectCode: "BS-CH101",
      unitNumber: 1,
      unitTitle: "Atomic and Molecular Structure",
      topicNumber: "1.1",
      topicTitle: "Schrodinger Equation",
      partNumber: 2,
      version: 1,
    });
    expect(partPrefix).toBe(
      "makaut/bs_ch101/unit_1_atomic_and_molecular_structure/topic_1_1_schrodinger_equation/part_2/v1/"
    );
    expect(
      validateTopicVideoStoragePath({
        storagePath: `${partPrefix}master.m3u8`,
        subjectCode: "BS-CH101",
        unitNumber: 1,
      }).valid
    ).toBe(true);

    expect(
      buildCanonicalR2TopicPartPptPath({
        universityShortName: "MAKAUT",
        subjectCode: "BS-CH101",
        unitNumber: 1,
        unitTitle: "Atomic and Molecular Structure",
        topicNumber: "1.1",
        topicTitle: "Schrodinger Equation",
        partNumber: 2,
      })
    ).toBe(
      "makaut/bs_ch101/unit_1_atomic_and_molecular_structure/topic_1_1_schrodinger_equation/part_2/slides.pdf"
    );

    expect(
      buildCanonicalR2ShortNotesPath({
        universityShortName: "MAKAUT",
        subjectCode: "BS-CH101",
        unitNumber: 1,
        unitTitle: "Atomic and Molecular Structure",
      })
    ).toBe(
      "makaut/bs_ch101/unit_1_atomic_and_molecular_structure/unit_1_short_notes.pdf"
    );

    expect(
      buildCanonicalR2PyqPath({
        universityShortName: "MAKAUT",
        subjectCode: "BS-CH101",
        examYear: 2025,
      })
    ).toBe("makaut/bs_ch101/pyq_2025.pdf");
  });

  it("validates HLS manifest rewriting (including ABR child playlists), safe segment names, and Gatekeeper HMAC URL signing", () => {
    expect(isHlsManifestPath("lectures/lec-01/master.m3u8")).toBe(true);
    expect(isHlsManifestPath("lectures/lec-01/lecture.mp4")).toBe(false);

    expect(isSafeHlsSegmentName("segment_001.ts")).toBe(true);
    expect(isSafeHlsSegmentName("720p.m3u8")).toBe(true);
    expect(isSafeHlsSegmentName("../secret.ts")).toBe(false);
    expect(isSafeHlsSegmentName("evil.exe")).toBe(false);

    expect(
      resolveHlsSegmentPath("lectures/lec-01/v1/master.m3u8", "720p.m3u8")
    ).toBe("lectures/lec-01/v1/720p.m3u8");

    const rewrittenMaster = rewriteHlsManifestSegments(
      "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2600000,RESOLUTION=1280x720\n720p.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=1100000,RESOLUTION=854x480\n480p.m3u8",
      "topic-1",
      "ticket.abc"
    );
    expect(rewrittenMaster).toContain(
      "/api/notes/video/topic-1?intent=video&ticket=ticket.abc&segment=720p.m3u8"
    );
    expect(rewrittenMaster).toContain(
      "/api/notes/video/topic-1?intent=video&ticket=ticket.abc&segment=480p.m3u8"
    );

    const rewrittenMedia = rewriteHlsManifestSegments(
      "#EXTM3U\n#EXTINF:6.000,\n720p_00001.ts\n#EXT-X-ENDLIST",
      "topic-1",
      "ticket.abc"
    );
    expect(rewrittenMedia).toContain(
      "/api/notes/video/topic-1?intent=video&ticket=ticket.abc&segment=720p_00001.ts"
    );

    const signed = signMediaGatekeeperUrl({
      baseUrl: "https://media.qoncepto.com/",
      storagePath: "/lectures/lec-01/playlist.m3u8",
      ttlSeconds: 20,
      secret: "test-secret-0123456789abcdef0123456789",
      userAgent: "Mozilla/5.0 Chrome/131.0.0.0",
    });
    expect(signed).toMatch(
      /^https:\/\/media\.qoncepto\.com\/lectures\/lec-01\/playlist\.m3u8\?token=[a-f0-9]{64}&exp=\d+&n=[a-f0-9]{16}$/
    );
  });

  it("enforces strict subject-code and chapter unit isolation for video storage paths", () => {
    // 1. Canonical university/subject_code/unit_N/... paths for the owning subject succeed
    expect(
      validateTopicVideoStoragePath({
        storagePath:
          "makaut/bs_ph101/unit_9_quantum_physics/lecture_9_1_introduction/v1/master.m3u8",
        subjectCode: "BS-PH101",
        unitNumber: 9,
      })
    ).toEqual({
      valid: true,
      normalizedPath:
        "makaut/bs_ph101/unit_9_quantum_physics/lecture_9_1_introduction/v1/master.m3u8",
    });

    // 2. Hyphenated / uppercase / root subject-code folders for the SAME subject succeed
    expect(
      validateTopicVideoStoragePath({
        storagePath:
          "makaut/BS-PH101/unit_9_quantum_physics/lecture_9_1.mp4",
        subjectCode: "BS-PH101",
        unitNumber: 9,
      }).valid
    ).toBe(true);

    expect(
      validateTopicVideoStoragePath({
        storagePath:
          "bs_ph101/unit_9_quantum_physics/lecture_9_1/master.m3u8",
        subjectCode: "BS-PH101",
        unitNumber: 9,
      }).valid
    ).toBe(true);

    // 3. Cross-subject video path MUST be rejected (e.g., Math/Chem/Sem-2 Physics path on BS-PH101)
    expect(
      validateTopicVideoStoragePath({
        storagePath:
          "makaut/bs_m101/unit_9_quantum_physics/lecture_9_1/v1/master.m3u8",
        subjectCode: "BS-PH101",
        unitNumber: 9,
      }).valid
    ).toBe(false);

    expect(
      validateTopicVideoStoragePath({
        storagePath:
          "makaut/bs_ph201/unit_9_quantum_physics/lecture_9_1/v1/master.m3u8",
        subjectCode: "BS-PH101",
        unitNumber: 9,
      }).valid
    ).toBe(false);

    // 4. Cross-chapter video path within the same subject MUST be rejected
    expect(
      validateTopicVideoStoragePath({
        storagePath:
          "makaut/bs_ph101/unit_2_free_and_damped_vibrations/lecture_2_1/v1/master.m3u8",
        subjectCode: "BS-PH101",
        unitNumber: 9,
      }).valid
    ).toBe(false);

    // 5. Path traversal and external URLs MUST be rejected
    expect(
      validateTopicVideoStoragePath({
        storagePath: "makaut/bs_ph101/../bs_m101/unit_1/master.m3u8",
        subjectCode: "BS-PH101",
        unitNumber: 1,
      }).valid
    ).toBe(false);

    expect(
      validateTopicVideoStoragePath({
        storagePath: "https://evil.example/makaut/bs_ph101/master.m3u8",
        subjectCode: "BS-PH101",
        unitNumber: 1,
      }).valid
    ).toBe(false);
  });
});

