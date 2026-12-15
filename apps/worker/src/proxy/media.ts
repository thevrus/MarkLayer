const STREAM_TYPES = new Set([
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'audio/mpegurl',
  'application/dash+xml',
  'application/vnd.yt-ump',
]);

/**
 * Video, audio and their playlists: a page annotates fine without them playing, and passing them
 * through made the proxy a free streaming relay (bandwidth, and someone else's copyright on our origin).
 */
export function isStreamedMedia(contentType: string | null): boolean {
  const type = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  return type.startsWith('video/') || type.startsWith('audio/') || STREAM_TYPES.has(type);
}

/** Answered in place of the bytes, so a player shows its own "can't play" state. */
export const refusedMedia = (): Response =>
  new Response(null, { status: 415, headers: { 'Access-Control-Allow-Origin': '*' } });
