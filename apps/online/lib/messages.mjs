/**
 * What Instagram delivers when someone messages STASH, turned into saves.
 * Shapes follow Meta's published webhook examples (ig_post, ig_reel, is_deleted, is_echo).
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeUrl } from '../../engine/lib/url.mjs';

const MAX_CAPTION = 5000;

export const sign = (raw, secret) => `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;

export function signedBy(raw, header, secret) {
  const want = Buffer.from(sign(raw, secret));
  const got = Buffer.from(String(header || ''));
  return got.length === want.length && timingSafeEqual(got, want);
}

const POSTS = { ig_post: 'post', share: 'post', ig_reel: 'reel', reel: 'reel' };

/** The same post gets a freshly signed address on every share, so the address is the last resort. */
function keyOf(payload, fallback) {
  const id = payload.ig_post_media_id ?? payload.reel_video_id;
  if (id) return `ig:${id}`;
  try {
    const asset = new URL(payload.url).searchParams.get('asset_id');
    if (asset) return `ig:${asset.split('=')[0]}`;
  } catch { /* no address either */ }
  return `mid:${fallback}`;
}

const linksIn = (text) => [...new Set((text.match(/https?:\/\/[^\s<>"']+/gi) || [])
  .map((l) => normalizeUrl(l.replace(/[).,!?\]]+$/, ''))).filter(Boolean))].slice(0, 10);

/** One entry per message: { sender, mid, type: 'saves' | 'text' | 'unsent' | 'unreadable', saves, text } */
export function readDelivery(body) {
  const out = [];
  for (const part of [body].flat()) {
    if (part?.object !== 'instagram' || !Array.isArray(part.entry)) continue;
    for (const event of part.entry.flatMap((e) => (Array.isArray(e?.messaging) ? e.messaging : []))) {
      const m = event?.message;
      const sender = event?.sender?.id;
      // Echoes are STASH's own replies. Answering them would never end.
      if (!m?.mid || !sender || m.is_echo) continue;
      const base = { sender: String(sender), mid: String(m.mid), saves: [], text: '' };
      if (m.is_deleted) { out.push({ ...base, type: 'unsent' }); continue; }

      const saves = new Map();
      const attachments = Array.isArray(m.attachments) ? m.attachments : [];
      attachments.forEach((a, i) => {
        const kind = POSTS[a?.type];
        const payload = a?.payload;
        if (!kind || !payload) return;
        const key = keyOf(payload, `${m.mid}:${i}`);
        saves.set(key, { key, mid: base.mid, kind, url: null, caption: String(payload.title || '').slice(0, MAX_CAPTION) });
      });
      const text = String(m.text || '').trim().slice(0, MAX_CAPTION);
      for (const url of linksIn(text)) saves.set(url, { key: `link:${createHash('sha256').update(url).digest('hex')}`, mid: base.mid, kind: 'link', url, caption: '' });

      if (saves.size) out.push({ ...base, type: 'saves', saves: [...saves.values()], text });
      else if (text) out.push({ ...base, type: 'text', text });
      else out.push({ ...base, type: 'unreadable' });
    }
  }
  return out;
}
