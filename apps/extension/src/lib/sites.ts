/** What STASH knows about each site's saved list. No imports, so it can be tested on its own. */

export type SiteId = "instagram" | "x";

export const SITE_IDS: SiteId[] = ["instagram", "x"];

export const SITES: Record<SiteId, { name: string; list: string; origin: string; home: string }> = {
  instagram: {
    name: "Instagram",
    list: "Saved",
    origin: "https://www.instagram.com/*",
    home: "https://www.instagram.com/",
  },
  x: {
    name: "X",
    list: "Bookmarks",
    origin: "https://x.com/*",
    home: "https://x.com/i/bookmarks",
  },
};

export type PageKind = "list" | "collections" | "login" | "other";

/** Pages between typing a password and being signed in count as signing in. */
const IG_LOGIN = /^\/(accounts\/(?!onetap)|challenge|auth_platform|checkpoint)/;
const X_LOGIN = /^\/(login|account\/access|i\/flow\/|i\/jf\/onboarding)/;

export function pageKind(site: SiteId, pathname: string): PageKind {
  if (site === "x") {
    if (X_LOGIN.test(pathname)) return "login";
    return /^\/i\/(bookmarks(\/all)?|history)\/?$/.test(pathname) ? "list" : "other";
  }
  if (IG_LOGIN.test(pathname)) return "login";
  const saved = pathname.match(/^\/[^/]+\/saved(?:\/([^/]+))?/);
  if (!saved) return "other";
  return saved[1] ? "list" : "collections";
}

/** /name/saved/anything/ -> /name/saved/all-posts/, the one list that holds every save. */
export function allPostsPath(pathname: string): string | null {
  const name = pathname.match(/^\/([\w.]+)\/saved(?:\/|$)/)?.[1];
  return name ? `/${name}/saved/all-posts/` : null;
}

/** Only what can be an account name on that site, in one spelling. */
export function accountName(site: SiteId, name: string | null | undefined): string | null {
  const shape = site === "x" ? /^\w{1,15}$/ : /^[\w.]{1,30}$/;
  return name && shape.test(name) ? name.toLowerCase() : null;
}

/** Where a site's saved list is. Instagram's address contains the account name. */
export const listOf = (site: SiteId, who: string | null) =>
  site === "instagram" && who ? `https://www.instagram.com/${who}/saved/all-posts/` : SITES[site].home;

/**
 * The collection in a Saved address: /name/saved/recipes/178.../ is "recipes".
 * /saved/ and /saved/all-posts/ hold everything, so they say nothing about a post.
 */
export function collectionFromPath(pathname: string): string | null {
  const slug = pathname.match(/\/saved\/([^/]+)/)?.[1];
  if (!slug || slug === "all-posts") return null;
  try {
    return decodeURIComponent(slug).replace(/-/g, " ");
  } catch {
    return slug.replace(/-/g, " ");
  }
}

/** All new and nothing familiar means some saves were pushed off the first page unseen. */
export function missedSome(result: { inserted: number; deduped: number }): boolean {
  return result.inserted > 0 && result.deduped === 0;
}

/** Only posts of the site being read are taken from its page. */
export function isPostOf(site: SiteId, address: string): boolean {
  try {
    const { origin, pathname } = new URL(address);
    return origin === new URL(SITES[site].home).origin && /\/(p|reel|status)\/[\w-]+/.test(pathname);
  } catch {
    return false;
  }
}
