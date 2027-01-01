/** Web: print the report from a hidden iframe (no pop-up window, so it is never blocked). */
export function printHtmlOnWeb(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = (globalThis as any).document;
    if (!doc) {
      reject(new Error('Printing is not available here.'));
      return;
    }
    const iframe = doc.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    iframe.onload = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        // Keep the frame until the dialog has had time to read it.
        setTimeout(() => iframe.remove(), 60_000);
      }
    };
    iframe.srcdoc = html;
    doc.body.appendChild(iframe);
  });
}
