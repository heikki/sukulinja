// The remaining room in Storage before the next listing. With it, a fetch does
// not need to list all of Storage to know that the cache still fits. The room
// does not count removed files. This only makes the next listing come early. A
// file that arrives other than by a fetch must call `forget`.

export function openCacheRoom() {
  let room: number | null = null;
  let written = 0;
  let measuredAt = 0;
  let forgotten = 0;
  return {
    wrote(bytes: number) {
      written += bytes;
    },
    outgrown() {
      return room === null || written - measuredAt > room;
    },
    forget() {
      room = null;
      forgotten += 1;
    },
    // Call this before a listing. Give the found room to the function that it
    // returns. A write during the listing counts against the room, also if the
    // listing includes it.
    measuring() {
      const at = written;
      const since = forgotten;
      return (found: number) => {
        if (since !== forgotten) return;
        measuredAt = at;
        room = found;
      };
    }
  };
}
