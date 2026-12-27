const exactSecrets = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:gh[pousr]_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]{12,}|sk-[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16})\b/g,
  /\bBearer\s+[A-Za-z0-9_.~+/=-]+/gi,
  /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]+:[^\s/@]+@/gi,
  /((?:[\w.-]*(?:token|password|passwd|secret|api[_-]?key|credential|redmine[_-]?key)["']?)\s*[:=]\s*)("[^"\r\n]*"|'[^'\r\n]*'|[^\s,;&}\]]+)/gi,
];

export function redact(value: string): string {
  return exactSecrets.reduce((text, pattern, index) =>
    text.replace(pattern, index >= 3 ? '$1[REDACTADO]' : '[REDACTADO]'), value);
}
