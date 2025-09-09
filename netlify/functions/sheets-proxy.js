const ALLOWED_HOSTS = [
  'docs.google.com',
  'docs.googleusercontent.com',
  'drive.google.com',
];

const headersBase = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const toCsvUrl = (rawUrl) => {
  try {
    const u = new URL(rawUrl);
    if (!ALLOWED_HOSTS.includes(u.hostname)) return null;
    if (u.hostname === 'docs.google.com' && /\/spreadsheets\//.test(u.pathname)) {
      const idMatch = u.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      const id = idMatch ? idMatch[1] : '';
      const gid = u.searchParams.get('gid') || '';
      if (!id) return null;
      return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
    }
    // If already a direct CSV/content link, pass through
    return rawUrl;
  } catch (e) {
    return null;
  }
};

const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: headersBase };
  }
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: headersBase, body: 'Method Not Allowed' };
  }
  const urlParam = (event.queryStringParameters && event.queryStringParameters.url) || '';
  if (!urlParam) {
    return { statusCode: 400, headers: headersBase, body: 'Missing url parameter' };
  }
  const csvUrl = toCsvUrl(urlParam);
  if (!csvUrl) {
    return { statusCode: 400, headers: headersBase, body: 'Invalid or unsupported URL' };
  }
  try {
    const res = await fetch(csvUrl, { headers: { 'Accept': 'text/csv,*/*' } });
    const text = await res.text();
    return {
      statusCode: res.status,
      headers: { ...headersBase, 'Content-Type': 'text/plain; charset=utf-8' },
      body: text,
    };
  } catch (e) {
    console.error('Sheets proxy error:', e);
    return { statusCode: 500, headers: headersBase, body: 'Proxy fetch failed' };
  }
};

module.exports = { handler };
