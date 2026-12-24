/** Link handling, kept free of the database so it can be tested on its own. */

const TRACKING = /^(utm_.+|fbclid|gclid|igsh|igshid|mc_cid|mc_eid|si|ref_src|ref_url)$/i;
const hostOf = (url) => url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');

function parse(input) {
  try {
    const url = new URL(input);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

/** The post code in an Instagram link: the same post is served at /p/, /reel/, /reels/, /tv/ and /user/p/.
 *  /share/p/<id> is a redirect whose id is not a post code, so it keeps its own address. */
export function instagramCode(input) {
  const url = parse(input);
  if (!url || hostOf(url) !== 'instagram.com') return null;
  return url.pathname.match(/^\/(?:(?!share\/)[^/]+\/)?(?:p|reels?|tv)\/(?!audio\/)([^/]+)/)?.[1] ?? null;
}

/** The number of an X post. Every share adds its own ?s= and ?t=, and twitter.com still works. */
function xPost(url) {
  if (!/^(x|twitter)\.com$/.test(hostOf(url))) return null;
  return url.pathname.match(/^\/(?:i\/web|[^/]+)\/status\/(\d+)/)?.[1] ?? null;
}

/** One save per page: Instagram posts by code, X posts by number, everything else without tracking or fragments. */
export function normalizeUrl(input) {
  if (!input) return null;
  const code = instagramCode(input);
  if (code) return `https://www.instagram.com/p/${code}/`;
  const url = parse(input);
  if (!url) return null;
  const post = xPost(url);
  if (post) return `https://x.com/i/status/${post}`;
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING.test(key)) url.searchParams.delete(key);
  }
  if (!/^#[!/]/.test(url.hash)) url.hash = '';
  return url.href;
}

export function siteOf(input) {
  const url = parse(input);
  return url ? hostOf(url) : '';
}

const NOT_OWNERS = /^(topics|features|orgs|search|settings|marketplace|sponsors|collections|trending|login|about|apps)$/i;

/** "owner/name" for a GitHub repository link, otherwise null. */
export function githubRepo(input) {
  const url = parse(input);
  if (!url || hostOf(url) !== 'github.com') return null;
  const [owner, name] = url.pathname.split('/').filter(Boolean);
  return owner && name && !NOT_OWNERS.test(owner) ? `${owner}/${name.replace(/\.git$/, '')}` : null;
}
