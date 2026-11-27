import { describe, expect, it } from "vitest";
import { parseHlsPlaylistDurationSeconds } from "@/lib/notes/hls-manifest";

const vod = (extinfs: string[], endlist = true) =>
  [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    "#EXT-X-TARGETDURATION:10",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    ...extinfs.flatMap((d, i) => [`#EXTINF:${d},`, `seg_${i}.ts`]),
    ...(endlist ? ["#EXT-X-ENDLIST"] : []),
  ].join("\n");

describe("parseHlsPlaylistDurationSeconds", () => {
  it("sums EXTINF segment durations and rounds", () => {
    expect(parseHlsPlaylistDurationSeconds(vod(["10.0", "10.0", "4.6"]))).toBe(25);
  });

  it("handles CRLF line endings and titles after the comma", () => {
    const text = vod(["6.006", "6.006"]).replace(/,\n/g, ",Intro\n").replace(/\n/g, "\r\n");
    expect(parseHlsPlaylistDurationSeconds(text)).toBe(12);
  });

  it("rejects master playlists", () => {
    const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n720p.m3u8\n#EXT-X-ENDLIST";
    expect(parseHlsPlaylistDurationSeconds(master)).toBeNull();
  });

  it("rejects live playlists without ENDLIST", () => {
    expect(parseHlsPlaylistDurationSeconds(vod(["10", "10"], false))).toBeNull();
  });

  it("rejects empty, non-HLS, and malformed input", () => {
    expect(parseHlsPlaylistDurationSeconds(null)).toBeNull();
    expect(parseHlsPlaylistDurationSeconds("not a playlist")).toBeNull();
    expect(parseHlsPlaylistDurationSeconds(vod([]))).toBeNull();
    expect(parseHlsPlaylistDurationSeconds(vod(["abc"]))).toBeNull();
    expect(parseHlsPlaylistDurationSeconds(vod(["-5"]))).toBeNull();
  });

  it("rejects absurd lengths (> 12 h)", () => {
    expect(parseHlsPlaylistDurationSeconds(vod(["50000"]))).toBeNull();
  });
});
