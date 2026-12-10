// Browser messages that look like errors but are harmless, so the app
// should neither log them to app_error_log (which also emails/pushes the
// admins) nor show them in "Jurnal erori".
//
// "ResizeObserver loop ..." fires when a ResizeObserver callback (Chart.js
// responsive charts, for example) changes layout and the browser defers the
// remaining notifications to the next frame. Nothing is lost; the spec says
// to report it, so Chrome/Firefox surface it through window 'error' with no
// error object and no stack. Both wordings are matched: the current one
// ("... completed with undelivered notifications.") and the older Chrome
// one ("... limit exceeded").
const BENIGN_ERROR_PATTERNS: RegExp[] = [/^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/i];

export function isBenignErrorMessage(message: unknown): boolean {
  const text = String(message ?? '').replace(/^Uncaught\s+/i, '').trim();
  return BENIGN_ERROR_PATTERNS.some((re) => re.test(text));
}
