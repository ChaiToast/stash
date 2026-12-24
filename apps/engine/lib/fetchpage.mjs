/**
 * A link shared from a phone arrives without any text, so there is nothing to sort by.
 * This reads the public page's own title and description, once, for those saves only.
 *
 * Links are untrusted. Private, local and reserved addresses are refused at connection
 * time, after DNS, so a public name that points at the home network is refused too.
 */

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const blocked = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(ip, bits, 'ipv4');

export function isPublicAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  // Only global unicast; this also drops ::1, fc00::/7, fe80::/10 and IPv4-mapped forms.
  if (family === 6) return /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2002|2001:0?0?0?0?:|2001:db8)/i.test(ip);
  return false;
}

function publicLookup(host, options, done) {
  dns.lookup(host, { ...options, all: true }, (err, found) => {
    if (err) return done(err);
    if (!found.length || found.some((a) => !isPublicAddress(a.address))) return done(new Error('address not allowed'));
    return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
  });
}

const MAX_BYTES = 1_500_000;

export function fetchPublic(input, hops = 4) {
  return new Promise((resolve, reject) => {
    const url = new URL(input);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(url.protocol) || (url.port && !['80', '443'].includes(url.port))) return reject(new Error('link not allowed'));
    if (net.isIP(host) && !isPublicAddress(host)) return reject(new Error('address not allowed'));

    const req = (url.protocol === 'https:' ? https : http).get(url, {
      lookup: publicLookup,
      agent: false,
      signal: AbortSignal.timeout(12_000),
      headers: { 'user-agent': 'StashLinkPreview/1.0', accept: 'text/html,application/json', 'accept-encoding': 'identity', 'accept-language': 'en' },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (!hops) return reject(new Error('too many redirects'));
        return resolve(Promise.resolve().then(() => fetchPublic(new URL(res.headers.location, url).href, hops - 1)));
      }
      if (res.statusCode !== 200 || !/html|json/i.test(res.headers['content-type'] || '')) {
        res.destroy();
        return reject(new Error(`page answered ${res.statusCode}`));
      }
      const chunks = [];
      let size = 0;
      const finish = () => resolve(Buffer.concat(chunks).toString('utf8'));
      res.on('data', (chunk) => {
        chunks.push(chunk);
        size += chunk.length;
        if (size > MAX_BYTES) { finish(); res.destroy(); }
      });
      res.on('end', finish);
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const clean = (s) => String(s || '')
  .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  })
  .replace(/\s+/g, ' ').trim();

export function readMeta(html) {
  const meta = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attr = (name) => {
      const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
      return m ? m[1] ?? m[2] : '';
    };
    const key = (attr('property') || attr('name')).toLowerCase();
    if (key && !(key in meta)) meta[key] = clean(attr('content'));
  }
  return {
    title: meta['og:title'] || meta['twitter:title'] || clean(html.match(/<title[^>]*>([^<]*)/i)?.[1]),
    description: meta['og:description'] || meta.description || meta['twitter:description'] || '',
  };
}

const OEMBED = [
  [/^(?:youtube\.com|youtu\.be)$/, 'https://www.youtube.com/oembed?format=json&url='],
  [/^(?:tiktok\.com|v[mt]\.tiktok\.com)$/, 'https://www.tiktok.com/oembed?url='],
  // X pages are empty without a login. This is the address X gives sites that embed posts.
  [/^(?:x|twitter)\.com$/, 'https://publish.x.com/oembed?omit_script=1&url='],
];

/** X has no title, only the post itself as HTML. */
const embedText = (o) => clean(o.title) || clean(o.html?.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1].replace(/<[^>]+>/g, ' '));

/** Instagram wraps the caption in like counts and repeats it in the title. */
const INSTAGRAM = /(?:^|- )([\w.]+) on [A-Z][a-z]+ \d{1,2}, \d{4}: "([\s\S]+)"\.?$/;

/** Text describing the page, or '' when the site gives nothing useful without a login. */
export async function describePage(url, get = fetchPublic) {
  const host = new URL(url).hostname.toLowerCase().replace(/^(www|m)\./, '');
  const embed = OEMBED.find(([re]) => re.test(host));
  const parts = [];
  if (embed) {
    try {
      const o = JSON.parse(await get(embed[1] + encodeURIComponent(url)));
      parts.push(embedText(o), o.author_name && `By ${clean(o.author_name)}`);
    } catch { /* fall through to the page */ }
  }
  if (!parts[0]) {
    const page = readMeta(await get(url));
    const post = host === 'instagram.com' && page.description.match(INSTAGRAM);
    if (post) parts.splice(0, parts.length, post[2], `By ${post[1]}`);
    else parts.push(page.title, page.description);
  }
  const text = [...new Set(parts.filter(Boolean))].join('\n');
  // Login walls describe the site, not the save.
  return /^(instagram|facebook|tiktok[^\n]*|x|log ?in[^\n]*|just a moment[^\n]*|access denied)$/i.test(text.split('\n')[0] || '') ? '' : text;
}
