/**
 * Prints a single element (e.g. an 80mm receipt) in an isolated, hidden iframe.
 *
 * Printing the main window with `window.print()` is unreliable when the receipt
 * sits inside a modal: the dialog's CSS transform becomes the containing block,
 * so the receipt prints off-centre or clipped, and the hidden page behind it can
 * add blank pages. The iframe contains only the receipt plus the app's styles.
 */
export function printElement(el: HTMLElement | null | undefined) {
  if (!el) return;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    return;
  }
  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((n) => n.outerHTML)
    .join('\n');
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>Receipt</title>${styles}` +
      `<style>html,body{margin:0;background:#fff}</style></head><body>${el.outerHTML}</body></html>`,
  );
  doc.close();

  let printed = false;
  const go = () => {
    if (printed) return;
    printed = true;
    win.focus();
    win.print();
    // Remove after the print dialog closes (print() blocks in most browsers)
    setTimeout(() => iframe.remove(), 500);
  };
  // Wait for linked stylesheets (production build); inline styles (dev) are ready immediately
  iframe.addEventListener('load', go, { once: true });
  setTimeout(go, 600);
}
