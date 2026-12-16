let counter = 0;

/**
 * Returns a Supabase Realtime channel name that is unique for every call.
 *
 * supabase.channel(name) returns the existing channel when one with the same name
 * exists, and adding .on() listeners to an already-subscribed channel throws
 * "cannot add `postgres_changes` callbacks ... after `subscribe()`".
 * Date.now() alone repeats when a component re-subscribes within the same
 * millisecond (e.g. effect cleanup + re-run), so a counter and random part are added.
 */
export function uniqueChannelName(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}
