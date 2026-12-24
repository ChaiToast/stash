/**
 * Reads an Instagram data export, a list of links, or any JSON containing them.
 *
 * Instagram's saved_posts.json looks like:
 *   { "title": "<account>", "string_map_data": { "Saved on": { "href": "...", "timestamp": 1760000000 } } }
 * and saved_collections.json puts the account in `value` next to the link instead.
 * The walk is generic, so a changed wrapper key does not break the import.
 */

const ANY_LINK = /https?:\/\/[^\s"'<>\\]+/i;
const POST_LINK = /https?:\/\/(?:www\.)?instagram\.com\/[^\s"'<>\\]+/i;
const MAX_LINKS = 20_000;
const MAX_DEPTH = 12;

function accountFrom(value) {
  if (typeof value !== 'string') return '';
  const name = value.trim();
  return /^[a-z0-9._]{1,30}$/i.test(name) && !/^collection$/i.test(name) ? name : '';
}

function isoFrom(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function timestampIn(node) {
  if (typeof node.timestamp === 'number') return isoFrom(node.timestamp);
  for (const child of Object.values(node)) {
    if (child && typeof child === 'object' && typeof child.timestamp === 'number') {
      return isoFrom(child.timestamp);
    }
  }
  return null;
}

/** `anySite` is for links the user pasted. Exports are full of unrelated links, so there only posts count. */
export function extractPosts(input, collection = 'Imported', { anySite = false } = {}) {
  const found = new Map();

  const visit = (node, context, depth) => {
    if (node == null || depth > MAX_DEPTH || found.size >= MAX_LINKS) return;

    if (typeof node === 'string') {
      const url = node.match(anySite ? ANY_LINK : POST_LINK)?.[0];
      if (!url || found.has(url)) return;
      if (!anySite && !/\/(?:p|reel)\//i.test(url)) return;
      found.set(url, {
        ig_url: url,
        caption: '',
        source_account: context.account,
        collection_name: collection,
        ig_saved_at: context.savedAt,
        thumbnail_url: '',
        // Neither links nor an export contain captions, so the public page is opened once, at sorting pace.
        describe: true,
      });
      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) visit(item, context, depth + 1);
      return;
    }

    if (typeof node === 'object') {
      const linked = typeof node.href === 'string';
      const next = {
        account: (linked && accountFrom(node.value)) || accountFrom(node.title) || context.account,
        savedAt: timestampIn(node) || context.savedAt,
      };
      for (const item of Object.values(node)) visit(item, next, depth + 1);
    }
  };

  visit(input, { account: '', savedAt: null }, 0);
  return [...found.values()];
}
