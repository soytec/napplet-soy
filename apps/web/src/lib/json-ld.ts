import { profilePath } from '@soytec/protocol/profile';

export type JsonLdNode = Record<string, unknown>;
export type JsonLdScript = { type: 'application/ld+json'; children: string };
export type BreadcrumbItem = { name: string; url?: string };

const GAME_TOPICS = new Set([
  'game',
  'games',
  'arcade',
  'puzzle',
  'platformer',
  'shooter',
  'roguelike',
  'rpg',
  'tetris',
  'chess',
  'boardgame',
  'cardgame',
  'minigame',
  'multiplayer',
  'retro',
  'action',
  'strategy',
  'racing',
  'trivia',
]);

function safeHttpUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
  } catch {
    return undefined;
  }
  return undefined;
}

function isoDateFromUnixSeconds(value: number | undefined): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return new Date(value * 1000).toISOString();
}

function safeProfileUrl(origin: string, pubkey: string | undefined): string | undefined {
  if (!pubkey) return undefined;
  try {
    return `${origin}${profilePath(pubkey)}`;
  } catch {
    return undefined;
  }
}

/** Serialize JSON-LD safely for embedding inside an HTML <script type="application/ld+json"> tag. */
export function serializeJsonLd(data: JsonLdNode | readonly JsonLdNode[]): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function jsonLdScript(data: JsonLdNode): JsonLdScript {
  return {
    type: 'application/ld+json',
    children: serializeJsonLd(data),
  };
}

export function jsonLdScripts(
  ...nodes: readonly (JsonLdNode | null | undefined)[]
): JsonLdScript[] {
  return nodes.filter((node): node is JsonLdNode => Boolean(node)).map(jsonLdScript);
}

export function breadcrumbListJsonLd(items: readonly BreadcrumbItem[]): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      ...(item.url ? { item: item.url } : {}),
    })),
  };
}

export function webSiteJsonLd(origin: string, description: string): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    name: 'napplet.soy',
    url: `${origin}/`,
    description,
    publisher: { '@id': `${origin}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${origin}/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function organizationJsonLd(origin: string): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: 'Soytec',
    alternateName: 'napplet.soy',
    url: `${origin}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${origin}/icon-512.png`,
      width: 512,
      height: 512,
    },
    sameAs: [
      'https://github.com/soytec',
      'https://github.com/soytec/napplet-soy',
      'https://github.com/napplet',
    ],
  };
}

export function isGameNapplet(entry: {
  archetypes?: readonly string[];
  topics?: readonly string[];
}): boolean {
  if (entry.archetypes?.some((archetype) => archetype.toLowerCase() === 'game')) return true;
  if (entry.topics?.some((topic) => GAME_TOPICS.has(topic.toLowerCase()))) return true;
  return false;
}

export type NappletJsonLdInput = {
  title: string;
  description: string;
  url: string;
  image: string;
  origin: string;
  creator?: string;
  pubkey?: string;
  topics?: readonly string[];
  archetypes?: readonly string[];
  createdAt?: number;
  firstPublishedAt?: number;
};

export function nappletJsonLd(input: NappletJsonLdInput): JsonLdNode {
  const game = isGameNapplet(input);
  const authorUrl = safeProfileUrl(input.origin, input.pubkey);
  const author =
    input.creator || authorUrl
      ? {
          '@type': 'Person',
          ...(input.creator ? { name: input.creator } : {}),
          ...(authorUrl ? { url: authorUrl } : {}),
        }
      : undefined;
  const dateModified = isoDateFromUnixSeconds(input.createdAt);
  const datePublished = isoDateFromUnixSeconds(input.firstPublishedAt);
  const keywords = Array.from(
    new Set(
      [...(input.topics ?? []), ...(input.archetypes ?? [])]
        .map((k) => k.trim())
        .filter(Boolean),
    ),
  );

  return {
    '@context': 'https://schema.org',
    '@type': game ? 'VideoGame' : 'WebApplication',
    name: input.title,
    description: input.description,
    url: input.url,
    image: input.image,
    applicationCategory: game ? 'Game' : 'WebApplication',
    ...(game ? { gamePlatform: 'Web Browser' } : {}),
    operatingSystem: 'Web Browser',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    },
    ...(author ? { author } : {}),
    ...(datePublished ? { datePublished } : {}),
    ...(dateModified ? { dateModified } : {}),
    ...(keywords.length ? { keywords: keywords.join(', ') } : {}),
    publisher: {
      '@id': `${input.origin}/#organization`,
      '@type': 'Organization',
      name: 'Soytec',
      url: `${input.origin}/`,
    },
  };
}

export function nappletBreadcrumbsJsonLd(input: {
  origin: string;
  title: string;
  url: string;
  creator?: string;
  pubkey?: string;
}): JsonLdNode {
  const items: BreadcrumbItem[] = [{ name: 'Home', url: `${input.origin}/` }];
  const creatorUrl = safeProfileUrl(input.origin, input.pubkey);
  if (input.creator && creatorUrl) {
    items.push({ name: input.creator, url: creatorUrl });
  }
  items.push({ name: input.title, url: input.url });
  return breadcrumbListJsonLd(items);
}

export function collectionPageJsonLd(input: {
  origin: string;
  url: string;
  name: string;
  description: string;
  items: readonly { title: string; path: string }[];
}): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: input.name,
    description: input.description,
    url: input.url,
    isPartOf: { '@id': `${input.origin}/#website` },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: input.items.length,
      itemListElement: input.items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.title,
        url: `${input.origin}${item.path}`,
      })),
    },
  };
}

export function faqPageJsonLd(
  items: readonly { question: string; answerText: string }[],
  url: string,
): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url,
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answerText,
      },
    })),
  };
}

export function soyliSoftwareJsonLd(input: {
  origin: string;
  version: string;
  repository: string;
  url: string;
}): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'soyLI',
    description:
      'Command-line tool to create, preview, check, remix, and publish Nostr napplets with your own editor and coding agent.',
    url: input.url,
    softwareVersion: input.version,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'macOS, Linux',
    isAccessibleForFree: true,
    downloadUrl: `https://github.com/${input.repository}/releases/latest`,
    installUrl: `${input.origin}/install.sh`,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    },
    publisher: {
      '@id': `${input.origin}/#organization`,
      '@type': 'Organization',
      name: 'Soytec',
      url: `${input.origin}/`,
    },
  };
}

export function techArticleJsonLd(input: {
  origin: string;
  url: string;
  headline: string;
  description: string;
  image: string;
  about?: JsonLdNode;
}): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: input.headline,
    description: input.description,
    url: input.url,
    image: input.image,
    author: {
      '@id': `${input.origin}/#organization`,
      '@type': 'Organization',
      name: 'Soytec',
      url: `${input.origin}/`,
    },
    publisher: {
      '@id': `${input.origin}/#organization`,
      '@type': 'Organization',
      name: 'Soytec',
      url: `${input.origin}/`,
    },
    ...(input.about ? { about: input.about } : {}),
  };
}

export function profilePageJsonLd(input: {
  origin: string;
  url: string;
  profileUrl: string;
  name: string;
  alternateName?: string;
  identifier?: string;
  description?: string;
  image?: string | null;
  sameAs?: readonly (string | null | undefined)[];
}): JsonLdNode {
  const image = safeHttpUrl(input.image);
  const sameAs = (input.sameAs ?? [])
    .map((candidate) => safeHttpUrl(candidate))
    .filter((value): value is string => Boolean(value));

  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: input.url,
    isPartOf: { '@id': `${input.origin}/#website` },
    mainEntity: {
      '@type': 'Person',
      name: input.name,
      url: input.profileUrl,
      ...(input.alternateName && input.alternateName !== input.name
        ? { alternateName: input.alternateName }
        : {}),
      ...(input.identifier ? { identifier: input.identifier } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(image ? { image } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    },
  };
}
