// Serialises sends from the platform key inside one instance so two requests do not pick the
// same account nonce. Separate instances can still collide; the loser gets a "nonce too low" /
// "replacement" error and the buyer can retry with the same signature (it is not spent).
export function createMutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return function run<T>(fn: () => Promise<T>): Promise<T> {
    const next = tail.then(fn, fn);
    tail = next.catch(() => undefined);
    return next;
  };
}
