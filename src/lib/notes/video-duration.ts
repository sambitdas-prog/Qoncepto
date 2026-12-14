import { createClient } from "@supabase/supabase-js";

const DURATION_MARKER_TTL_SECONDS = 86400; // 24 h

function getEdgeCache(): Cache | undefined {
  return (globalThis as unknown as { caches?: { default?: Cache } }).caches
    ?.default;
}

function buildMarkerKey(topicId: string, durationSeconds: number): Request {
  const origin =
    process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ||
    "https://qoncepto.com";
  return new Request(
    `${origin}/__r2_cache/video-duration/${encodeURIComponent(topicId)}/${durationSeconds}`,
    { method: "GET" }
  );
}

/**
 * Persists the authoritative lecture duration (parsed from the R2 HLS playlist) into
 * `public.topic_video_durations`, which the `log_watch_heartbeat` RPC uses to cap
 * watch-hour credit. The client never supplies the duration.
 *
 * A Cloudflare edge-cache marker keyed by (topic, duration) ensures the database is
 * written only once per edge location per day — or immediately if the playlist in R2
 * changes length (re-upload), since the marker key includes the duration.
 */
export async function syncTopicVideoDuration(
  topicId: string,
  durationSeconds: number | null
): Promise<void> {
  if (!topicId || !durationSeconds || durationSeconds <= 0) return;

  const edgeCache = getEdgeCache();
  const markerKey = buildMarkerKey(topicId, durationSeconds);

  if (edgeCache) {
    const marker = await edgeCache.match(markerKey).catch(() => undefined);
    if (marker) return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return;

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const { error } = await admin.from("topic_video_durations").upsert(
    {
      topic_id: topicId,
      duration_seconds: durationSeconds,
      source: "r2_hls_manifest",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "topic_id" }
  );

  if (error) {
    console.error("[video-duration] Failed to persist duration:", error.message);
    return;
  }

  if (edgeCache) {
    await edgeCache
      .put(
        markerKey,
        new Response("1", {
          headers: {
            "Cache-Control": `public, max-age=${DURATION_MARKER_TTL_SECONDS}`,
          },
        })
      )
      .catch(() => {});
  }
}
