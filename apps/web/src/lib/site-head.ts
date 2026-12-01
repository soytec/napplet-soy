import { OG_VERSION } from '@soytec/service-contracts/public-model';
import type { GallerySearch } from '@soytec/protocol';
import { profilePath } from '@soytec/protocol/profile';
import {
  breadcrumbListJsonLd,
  collectionPageJsonLd,
  jsonLdScripts,
  organizationJsonLd,
  profilePageJsonLd,
  webSiteJsonLd,
} from './json-ld';

export const siteDescription =
  'A playground for tiny games, digital experiments, and wonderfully unnecessary things. Play, inspect, and remix.';

export const gamegridDescription =
  'Find small games, bring your controller, and make yourself at home. A flavor of napplet.soy.';

/** Shared SSR defaults. Entity routes override these with their own signed metadata. */
export function siteHead(
  origin: string,
  path = '/',
  title = 'napplet.soy — Small code. Big weird.',
  description = siteDescription,
) {
  const url = `${origin}${path}`;
  const image = `${origin}/api/og/site?v=${OG_VERSION}`;
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'napplet.soy' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'Soybert and napplet.soy — Small code. Big weird.' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
      { name: 'twitter:image:alt', content: 'Soybert and napplet.soy — Small code. Big weird.' },
    ],
    links: [{ rel: 'canonical', href: url }],
  };
}

export function galleryHead(origin: string, search: GallerySearch, page: number) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (key === 'page' || !value || (key === 'sort' && value === 'new')) continue;
    query.set(key, String(value));
  }
  const filtered = query.size > 0;
  if (page > 1) query.set('page', String(page));
  const path = query.size ? `/?${query}` : '/';
  const head = siteHead(
    origin,
    path,
    page > 1 ? `Napplet gallery · Page ${page} — napplet.soy` : undefined,
  );
  if (filtered) {
    return {
      meta: [...head.meta, { name: 'robots', content: 'noindex, follow' }],
      links: [],
      scripts: [],
    };
  }
  return {
    ...head,
    scripts: jsonLdScripts(webSiteJsonLd(origin, siteDescription), organizationJsonLd(origin)),
  };
}

export type GamegridHeadSearch = {
  q?: string;
  section?: string;
  page?: number;
};

export function gamegridHead(
  origin: string,
  search: GamegridHeadSearch,
  items: readonly { title: string; path: string }[] = [],
) {
  const query = new URLSearchParams();
  if (search.q) query.set('q', search.q);
  if (search.section && search.section !== 'discover') query.set('section', search.section);
  const filtered = query.size > 0;
  const page = Math.max(1, Math.floor(Number(search.page) || 1));
  if (page > 1) query.set('page', String(page));
  const path = query.size ? `/gg?${query}` : '/gg';
  const title =
    !filtered && page > 1
      ? `Gamegrid · Page ${page} — napplet.soy`
      : 'Gamegrid — a little world awaits';
  const head = siteHead(origin, path, title, gamegridDescription);
  if (filtered) {
    return {
      meta: [...head.meta, { name: 'robots', content: 'noindex, follow' }],
      links: [],
      scripts: [],
    };
  }
  return {
    ...head,
    scripts: jsonLdScripts(
      collectionPageJsonLd({
        origin,
        url: `${origin}${path}`,
        name: title,
        description: gamegridDescription,
        items,
      }),
      breadcrumbListJsonLd([
        { name: 'Home', url: `${origin}/` },
        { name: 'Gamegrid', url: `${origin}/gg` },
      ]),
    ),
  };
}

export type ProfileHeadInput = {
  profile: {
    pubkey: string;
    npub: string;
    eventId: string | null;
    name: string;
    username: string;
    about: string;
    website: string | null;
    picture: string | null;
  };
  page: number;
  all: boolean;
  siteOrigin: string;
};

export function profileHead(
  data: ProfileHeadInput | undefined,
  search?: { page?: number; all?: boolean },
) {
  if (!data) return { meta: [{ title: 'Creator not found — napplet.soy' }] };
  const p = data.profile;
  const basePath = profilePath(p.pubkey);
  const page = Math.max(1, Math.floor(Number(data.page || search?.page) || 1));
  const all = Boolean(data.all || search?.all);
  const query = new URLSearchParams();
  if (all) query.set('all', 'true');
  if (page > 1) query.set('page', String(page));
  const path = query.size ? `${basePath}?${query}` : basePath;
  const url = `${data.siteOrigin}${path}`;
  const profileUrl = `${data.siteOrigin}${basePath}`;
  const title = !all && page > 1 ? `${p.name} · Page ${page} — napplet.soy` : `${p.name} — napplet.soy`;
  const description = p.about || 'Explore this Nostr creator’s napplets. Play, inspect, and remix.';
  const image = `${data.siteOrigin}/api/profile-og?pubkey=${p.pubkey}&v=${OG_VERSION}-${p.eventId ?? 'missing'}`;
  const meta = [
    { title },
    { name: 'description', content: description },
    { property: 'og:type', content: 'profile' },
    { property: 'og:title', content: p.name },
    { property: 'og:description', content: description },
    { property: 'og:url', content: url },
    { property: 'og:image', content: image },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: `${p.name} on napplet.soy` },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: p.name },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
    { name: 'twitter:image:alt', content: `${p.name} on napplet.soy` },
  ];
  if (all) {
    return {
      meta: [...meta, { name: 'robots', content: 'noindex, follow' }],
      links: [],
      scripts: [],
    };
  }
  return {
    meta,
    links: [{ rel: 'canonical', href: url }],
    scripts: jsonLdScripts(
      profilePageJsonLd({
        origin: data.siteOrigin,
        url,
        profileUrl,
        name: p.name,
        alternateName: p.username,
        identifier: p.npub,
        description,
        image: p.picture,
        sameAs: [p.website],
      }),
      breadcrumbListJsonLd([
        { name: 'Home', url: `${data.siteOrigin}/` },
        { name: p.name, url: profileUrl },
      ]),
    ),
  };
}
