/**
 * Registers the service worker that opens the app with no signal, and moves
 * an app that stays open for days (Home Screen apps do) to a new version
 * after a deploy: the next time the athlete changes screen, never mid-task.
 */
export function startOffline(onScreenChange: (listener: () => void) => void) {
  if (!("serviceWorker" in navigator)) return;
  const worker = navigator.serviceWorker;
  let updated = false;
  // The very first install takes no open page over, so this only fires for a new version.
  worker.addEventListener("controllerchange", () => (updated = true));
  onScreenChange(() => updated && window.location.reload());
  worker
    // "none": always ask the server whether there is a new version.
    .register("/sw.js", { updateViaCache: "none" })
    .then((registration) => {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") registration.update().catch(() => {});
      });
    })
    .catch(() => {}); // Without it the app works as before, only not offline.
}
