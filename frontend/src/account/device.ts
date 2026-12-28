/** "Chrome · Windows" or "App · Pixel 9" from a user agent; `null` when nothing in it is known. */
export function deviceLabel(userAgent: string | null): string | null {
  if (!userAgent) return null
  // Order matters: Edge and Opera also say "Chrome", Chrome also says "Safari", Android also says "Linux".
  const first = (names: [RegExp, string][]) => names.find(([p]) => p.test(userAgent))?.[1]
  // Android names the model, unless the browser hides it behind a "K".
  const model = userAgent.match(/Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/)?.[1]
  const system = model && model !== 'K' && model !== 'wv' && model !== 'Mobile' ? model : first([[/Android/, 'Android'], [/iPhone|iPad|iPod/, 'iOS'], [/Windows/, 'Windows'], [/Mac OS X/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']])
  const browser = first([[/; wv\)/, 'App'], [/Edg/, 'Edge'], [/OPR\//, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])
  return [browser, system].filter(Boolean).join(' · ') || null
}
