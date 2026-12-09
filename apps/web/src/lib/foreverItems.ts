import { ForeverItemManifestSchema, ForeverItemSearchSchema, type ForeverItem } from '@flocksync/shared-types';

const origin = 'https://warcraftforever.com';
let manifest: Promise<string> | undefined;

const dataset = (): Promise<string> => {
  manifest ??= (async () => {
    const response = await fetch(`${origin}/api/data/v1/manifest`, { credentials: 'omit' });
    if (!response.ok) throw new Error(`Item catalog discovery failed (HTTP ${response.status}).`);
    const data = ForeverItemManifestSchema.parse(await response.json());
    const selected = data.channels[data.defaultChannel]?.datasets.items;
    if (!selected) throw new Error('The Forever item catalog is unavailable.');
    return selected;
  })().catch((error: unknown) => {
    manifest = undefined;
    throw error;
  });
  return manifest;
};

export const searchForeverItems = async (query: string, signal?: AbortSignal): Promise<ForeverItem[]> => {
  const pin = await dataset();
  const params = new URLSearchParams({ query, limit: '15' });
  const response = await fetch(`${origin}/api/data/v1/${pin}/enUS/items?${params}`, {
    credentials: 'omit', ...(signal ? { signal } : {})
  });
  if (!response.ok) throw new Error(`Item search failed (HTTP ${response.status}).`);
  return ForeverItemSearchSchema.parse(await response.json()).data.filter((item) => item.name !== null);
};
