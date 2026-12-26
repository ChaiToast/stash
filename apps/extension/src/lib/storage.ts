import {
  DEFAULT_STORAGE,
  type ExtensionStorage,
  type Job,
  type SiteState,
} from "./constants";
import { accountName, allPostsPath, type SiteId } from "./sites";

/** Before 0.6 the whole address was kept, and the account name was only part of it. */
function whoFrom(old: { who?: string | null; listUrl?: string | null } | undefined): string | null {
  if (!old || old.who || !old.listUrl) return old?.who ?? null;
  return accountName("instagram", allPostsPath(new URL(old.listUrl).pathname)?.split("/")[1]);
}

export async function getStorage(): Promise<ExtensionStorage> {
  const stored = (await chrome.storage.local.get(null)) as Partial<ExtensionStorage>;
  return {
    ...DEFAULT_STORAGE,
    ...stored,
    sites: {
      instagram: { ...DEFAULT_STORAGE.sites.instagram, ...stored.sites?.instagram, who: whoFrom(stored.sites?.instagram) },
      x: { ...DEFAULT_STORAGE.sites.x, ...stored.sites?.x },
    },
  };
}

export async function patchStorage(patch: Partial<ExtensionStorage>): Promise<void> {
  await chrome.storage.local.set(patch);
}

export async function patchSite(site: SiteId, patch: Partial<SiteState>): Promise<void> {
  const { sites } = await getStorage();
  await patchStorage({ sites: { ...sites, [site]: { ...sites[site], ...patch } } });
}

/** Brings the tab that is being read back in front. */
export async function goToReader({ tabId }: Job): Promise<void> {
  const tab = await chrome.tabs.update(tabId, { active: true }).catch(() => undefined);
  if (tab) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
