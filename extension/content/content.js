(() => {
  if (globalThis.__NEXUS_SMARTMIGRATE_CONTENT_V030__) return;
  globalThis.__NEXUS_SMARTMIGRATE_CONTENT_V030__ = true;

  let lastSerialized = "";
  let timer = null;

  function capture(reason) {
    const data = globalThis.NexusSmartMigrateParser.capture(document);
    const serialized = JSON.stringify(data);
    if (serialized === lastSerialized && reason === "auto") return;
    lastSerialized = serialized;
    chrome.runtime.sendMessage({ type: "NEXUS_POPUP_CAPTURE", reason, data }).catch(() => {});
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "NEXUS_CAPTURE_POPUP") {
      try {
        const data = globalThis.NexusSmartMigrateParser.capture(document);
        sendResponse({ ok: true, data });
      } catch (error) {
        sendResponse({ ok: false, error: String(error?.message || error) });
      }
    }
    return true;
  });

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => capture("auto"), 650);
  }
  const observer = new MutationObserver(schedule);
  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }
  schedule();
})();
