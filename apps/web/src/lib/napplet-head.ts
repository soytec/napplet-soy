import { OG_VERSION, publicDetailPath } from '@soytec/service-contracts/public-model';
import { jsonLdScripts, nappletBreadcrumbsJsonLd, nappletJsonLd } from './json-ld';

type Shareable = {
  title: string;
  description: string;
  siteOrigin: string;
  preview?: { hash: string } | null;
  creator?: string;
  pubkey?: string;
  topics?: readonly string[];
  archetypes?: readonly string[];
  firstPublishedAt?: number;
  manifest?: { created_at: number };
  current?: { created_at: number };
  snapshot?: { created_at: number };
};

export function nappletHead(n: Shareable | undefined, path: string, imageId?: string) {
  if (!n || !imageId) return { meta: [{ title: 'Not found — napplet.soy' }] };
  const url = `${n.siteOrigin}${path}`;
  const image = `${n.siteOrigin}/api/og/${imageId}?v=${OG_VERSION}${n.preview ? `&cover=${n.preview.hash}` : ''}`;
  const createdAt = n.manifest?.created_at ?? n.current?.created_at ?? n.snapshot?.created_at;
  return {
    meta: [
      { title: `${n.title} — napplet.soy` },
      { name: 'description', content: n.description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'napplet.soy' },
      { property: 'og:title', content: n.title },
      { property: 'og:description', content: n.description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: `${n.title} on napplet.soy` },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: n.title },
      { name: 'twitter:description', content: n.description },
      { name: 'twitter:image', content: image },
      { name: 'twitter:image:alt', content: `${n.title} on napplet.soy` },
    ],
    links: [{ rel: 'canonical', href: url }],
    scripts: jsonLdScripts(
      nappletJsonLd({
        title: n.title,
        description: n.description,
        url,
        image,
        origin: n.siteOrigin,
        creator: n.creator,
        pubkey: n.pubkey,
        topics: n.topics,
        archetypes: n.archetypes,
        createdAt,
        firstPublishedAt: n.firstPublishedAt,
      }),
      nappletBreadcrumbsJsonLd({
        origin: n.siteOrigin,
        title: n.title,
        url,
        creator: n.creator,
        pubkey: n.pubkey,
      }),
    ),
  };
}

type CurrentPage = Shareable & {
  naddr: string | null;
  permalink?: string;
} & ({ revisionId: string } | { snapshot: { id: string; created_at: number } });

export function currentNappletHead(n?: CurrentPage) {
  if (!n) return nappletHead(undefined, '');
  const revisionId = 'revisionId' in n ? n.revisionId : n.snapshot.id;
  return nappletHead(n, publicDetailPath({ ...n, revisionId }), revisionId);
}
