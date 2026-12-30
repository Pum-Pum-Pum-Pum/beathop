export interface ClipboardCopyResult {
  ok: boolean;
  error?: string;
}

/**
 * Copies text to the clipboard using the async Clipboard API with a textarea fallback.
 * Always reports an explicit failure so the UI can instruct the user to copy manually.
 */
export async function copyTextToClipboard(text: string): Promise<ClipboardCopyResult> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    }
  } catch {
    // Fall through to legacy textarea copy attempt
  }

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const succeeded = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (succeeded) {
        return { ok: true };
      }
    }
  } catch {
    // Both paths failed
  }

  return {
    ok: false,
    error: 'Automatic copy was blocked by your browser. Select the Redirect URI above and copy it manually.',
  };
}
