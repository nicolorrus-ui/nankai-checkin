export function publicQueryUrl(input: string) {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password ||
      !url.hostname.includes('.') || url.hostname.startsWith('[') || /^[\d.]+$/.test(url.hostname) ||
      /\.(local|localhost|test|invalid|internal)$/.test(url.hostname)) return '';
    url.search = '';
    url.hash = '/query';
    if (!url.pathname.endsWith('/') && !/\/index\.html?$/i.test(url.pathname)) url.pathname += '/';
    return url.href;
  } catch {
    return '';
  }
}
