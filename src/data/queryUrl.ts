export const QUERY_FILE = 'query.html';

export function publicQueryUrl(input: string) {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password ||
      !url.hostname.includes('.') || url.hostname.startsWith('[') || /^[\d.]+$/.test(url.hostname) ||
      /\.(local|localhost|test|invalid|internal)$/.test(url.hostname)) return '';
    url.search = '';
    url.hash = '';
    if (!url.pathname.endsWith('/') && !/\/(?:index|query)\.html?$/i.test(url.pathname)) url.pathname += '/';
    return new URL(QUERY_FILE, url).href;
  } catch {
    return '';
  }
}
