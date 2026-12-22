/** Copy text to the clipboard. Falls back to a hidden text box for browsers without the clipboard API. True if it worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the old way
  }
  try {
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.appendChild(box);
    box.select();
    box.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Copy an email with its layout (tables, bold), so it pastes into Outlook as it looks. The plain words go with it for
 *  apps that take only text. True if the layout was copied; false means only the words could be (or nothing). */
export async function copyFormatted(html: string, text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      return true;
    }
  } catch {
    // fall through to the old way
  }
  const box = document.createElement('div');
  try {
    box.innerHTML = html;
    box.style.position = 'fixed';
    box.style.left = '-9999px';
    box.style.background = '#fff';
    document.body.appendChild(box);
    const range = document.createRange();
    range.selectNodeContents(box);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(range);
    const ok = document.execCommand('copy');
    s?.removeAllRanges();
    return ok;
  } catch {
    return false;
  } finally {
    box.remove();
  }
}
