export function scheduleApiRetry(callback: () => void): void {
  queueMicrotask(callback);
}
