import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
const invalid = () => Object.assign(new Error('invalid_url'), { status: 422 });
export function publicAddress(address) {
  if (isIP(address) === 4) {
    const [a,b,c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && (b === 168 || b === 0))
      || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  // Only global unicast IPv6; mapped IPv4 and local/link-local ranges are excluded.
  return isIP(address) === 6 && /^[23]/i.test(address) && !/^(?:2001:(?::|0{1,4}:|db8:|10:|20:)|2002:)/i.test(address);
}
export function browserUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw invalid(); }
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password
    || !host || /(^|\.)(localhost|local|internal|invalid|test)$/.test(host)
    || (isIP(host) ? !publicAddress(host) : !host.includes('.'))
    || (url.port && !['80', '443'].includes(url.port))) throw invalid();
  return url;
}
export async function publicDestination(host, resolver = lookup) {
  browserUrl(`https://${host.includes(':') ? `[${host}]` : host}`);
  const addresses = await resolver(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => !publicAddress(entry.address))) throw invalid();
  return addresses.find((entry) => entry.family === 4) || addresses[0];
}
