/**
 * What the app adds to a bug report on its own. Only the path of the page: query strings and
 * fragments can carry invitation or reset tokens. No cookies, storage or account data.
 */
export function collectMetadata(pathname: string, userAgent: string, viewport: { width: number; height: number }) {
  const browser = /(Edg|OPR|Firefox|CriOS|Chrome|Safari)\/(\d+)/.exec(
    // Chrome-based browsers list several names; the most specific comes last.
    /(Edg|OPR)\//.test(userAgent) ? userAgent.slice(userAgent.search(/(Edg|OPR)\//)) : userAgent,
  );
  const os =
    /Windows NT/.test(userAgent) ? "Windows"
    : /Android/.test(userAgent) ? "Android"
    : /iPhone|iPad|iPod/.test(userAgent) ? "iOS"
    : /Mac OS X/.test(userAgent) ? "macOS"
    : /Linux/.test(userAgent) ? "Linux"
    : "";
  return {
    pageUrl: pathname.split(/[?#]/)[0]!,
    browser: browser ? `${browser[1]} ${browser[2]}` : "",
    os,
    viewport: `${viewport.width}x${viewport.height}`,
    timestamp: new Date().toISOString(),
  };
}
