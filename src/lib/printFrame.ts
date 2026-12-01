/**
 * Prints an HTML document inside an ephemeral hidden iframe so popup blockers
 * and iframe sandbox environments never rely on window.open().
 */
export function printHtmlDocument(html: string): void {
  if (typeof document === "undefined") return;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  let cleaned = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    iframe.onload = null;
    try {
      iframe.contentWindow?.removeEventListener("afterprint", cleanup);
    } catch {
      // Ignore cross-frame/detached window access errors
    }
    setTimeout(() => {
      try {
        iframe.remove();
      } catch {
        // Ignore cleanup errors if already detached
      }
    }, 300);
  };

  iframe.onload = () => {
    if (cleaned) return;
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    try {
      win.addEventListener("afterprint", cleanup, { once: true });
      win.focus();
      win.print();
    } catch {
      cleanup();
      return;
    }
    if (!cleaned) {
      fallbackTimer = setTimeout(cleanup, 60_000);
    }
  };

  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
  } else {
    cleanup();
  }
}
