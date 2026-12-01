import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateSecretKey, getPublicKey, nip19 } from 'nostr-tools';
import {
  breadcrumbListJsonLd,
  collectionPageJsonLd,
  faqPageJsonLd,
  isGameNapplet,
  nappletJsonLd,
  organizationJsonLd,
  profilePageJsonLd,
  serializeJsonLd,
  soyliSoftwareJsonLd,
  techArticleJsonLd,
  webSiteJsonLd,
} from './json-ld';
import { currentNappletHead, nappletHead } from './napplet-head';
import { galleryHead, gamegridHead, profileHead } from './site-head';
import { aboutFaqItems } from '../components/about-faq';

const origin = 'https://napplet.soy';
const pubkey = getPublicKey(generateSecretKey());
const npub = nip19.npubEncode(pubkey);

function pngDimensions(filePath: string) {
  const bytes = readFileSync(filePath);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bytes: bytes.byteLength,
  };
}

describe('JSON-LD serialization and schemas', () => {
  test('serializeJsonLd escapes script-breaking characters without double-escaping quotes or ampersands', () => {
    const payload = {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Synth </script><script>alert("xss")</script>',
      url: 'https://napplet.soy/api/og/abc?v=4&cover=def',
      note: 'line\u2028sep\u2029end',
    };
    const serialized = serializeJsonLd(payload);
    expect(serialized).not.toContain('</script>');
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&quot;');
    expect(serialized).not.toContain('&amp;');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('?v=4&cover=def');
    expect(serialized).toContain('\\u2028');
    expect(serialized).toContain('\\u2029');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  test('WebSite and Organization JSON-LD include SearchAction, logo, and GitHub sameAs links', () => {
    const website = webSiteJsonLd(origin, 'Test description');
    expect(website['@type']).toBe('WebSite');
    expect(website.url).toBe('https://napplet.soy/');
    expect(website.potentialAction).toEqual({
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: 'https://napplet.soy/?q={search_term_string}',
      },
      'query-input': 'required name=search_term_string',
    });

    const org = organizationJsonLd(origin);
    expect(org['@type']).toBe('Organization');
    expect(org.name).toBe('Soytec');
    expect(org.alternateName).toBe('napplet.soy');
    expect(org.logo).toMatchObject({
      '@type': 'ImageObject',
      url: 'https://napplet.soy/icon-512.png',
    });
    expect(org.sameAs).toEqual([
      'https://github.com/soytec',
      'https://github.com/soytec/napplet-soy',
      'https://github.com/napplet',
    ]);
  });

  test('nappletJsonLd picks VideoGame for game archetype or game-like tags, else WebApplication', () => {
    expect(isGameNapplet({ archetypes: ['game'], topics: [] })).toBe(true);
    expect(isGameNapplet({ archetypes: [], topics: ['arcade'] })).toBe(true);
    expect(isGameNapplet({ archetypes: [], topics: ['puzzle'] })).toBe(true);
    expect(isGameNapplet({ archetypes: ['tool'], topics: ['music', 'synth'] })).toBe(false);

    const game = nappletJsonLd({
      title: 'Space Pong',
      description: 'Tiny retro paddle game.',
      url: `${origin}/a/space-pong-abcdef123456`,
      image: `${origin}/api/og/rev1?v=4`,
      origin,
      creator: 'Ada Orbit',
      pubkey,
      topics: ['arcade', 'retro'],
      archetypes: ['game'],
      createdAt: 1_750_000_000,
    });
    expect(game['@type']).toBe('VideoGame');
    expect(game.operatingSystem).toBe('Web Browser');
    expect(game.isAccessibleForFree).toBe(true);
    expect(game.offers).toMatchObject({ '@type': 'Offer', price: '0', priceCurrency: 'USD' });
    expect(game.author).toEqual({
      '@type': 'Person',
      name: 'Ada Orbit',
      url: `${origin}/p/${npub}`,
    });
    expect(game.dateModified).toBe(new Date(1_750_000_000 * 1000).toISOString());
    expect(game.keywords).toBe('arcade, retro, game');

    const app = nappletJsonLd({
      title: 'Orbit Synth',
      description: 'Browser synthesizer.',
      url: `${origin}/a/orbit-synth-abcdef123456`,
      image: `${origin}/api/og/rev2?v=4`,
      origin,
      topics: ['music'],
      createdAt: 1_750_000_000,
    });
    expect(app['@type']).toBe('WebApplication');
    expect(app.operatingSystem).toBe('Web Browser');
    expect(app.isAccessibleForFree).toBe(true);
    expect(app.author).toBeUndefined();
  });

  test('nappletHead and currentNappletHead emit canonical, meta, and JSON-LD scripts', () => {
    const head = currentNappletHead({
      title: 'Orbit Synth',
      description: 'A browser synth.',
      siteOrigin: origin,
      naddr: 'naddr1test',
      permalink: 'orbit-synth-1234567890ab',
      revisionId: 'a'.repeat(64),
      creator: 'Ada Orbit',
      pubkey,
      topics: ['music'],
      manifest: { created_at: 1_750_000_000 },
    });
    expect(head.links).toEqual([{ rel: 'canonical', href: `${origin}/a/orbit-synth-1234567890ab` }]);
    expect(head.scripts).toHaveLength(2);
    const parsed = head.scripts!.map((s) => JSON.parse(s.children));
    expect(parsed[0]['@type']).toBe('WebApplication');
    expect(parsed[1]['@type']).toBe('BreadcrumbList');
    expect(parsed[1].itemListElement).toHaveLength(3);

    const missing = nappletHead(undefined, '');
    expect(missing.meta).toEqual([{ title: 'Not found — napplet.soy' }]);
  });

  test('FAQPage JSON-LD uses shared aboutFaqItems as single source of truth', () => {
    expect(aboutFaqItems.length).toBeGreaterThanOrEqual(10);
    for (const item of aboutFaqItems) {
      expect(item.question.trim().length).toBeGreaterThan(0);
      expect(item.answerText.trim().length).toBeGreaterThan(0);
    }
    const faq = faqPageJsonLd(aboutFaqItems, `${origin}/about`);
    expect(faq['@type']).toBe('FAQPage');
    const entities = faq.mainEntity as Array<{ name: string; acceptedAnswer: { text: string } }>;
    expect(entities).toHaveLength(aboutFaqItems.length);
    expect(entities[0].name).toBe(aboutFaqItems[0].question);
    expect(entities[0].acceptedAnswer.text).toBe(aboutFaqItems[0].answerText);
  });

  test('CollectionPage, SoftwareApplication, TechArticle, ProfilePage, and BreadcrumbList schemas are valid', () => {
    const collection = collectionPageJsonLd({
      origin,
      url: `${origin}/gg`,
      name: 'Gamegrid',
      description: 'Games',
      items: [{ title: 'Pong', path: '/a/pong-1234567890ab' }],
    });
    expect(collection['@type']).toBe('CollectionPage');
    expect(collection.mainEntity).toMatchObject({
      '@type': 'ItemList',
      numberOfItems: 1,
    });

    const sw = soyliSoftwareJsonLd({
      origin,
      version: '0.36.0',
      repository: 'soytec/soyli',
      url: `${origin}/create`,
    });
    expect(sw['@type']).toBe('SoftwareApplication');
    expect(sw.name).toBe('soyLI');
    expect(sw.softwareVersion).toBe('0.36.0');

    const article = techArticleJsonLd({
      origin,
      url: `${origin}/docs`,
      headline: 'soyLI docs',
      description: 'Guide',
      image: `${origin}/api/og/site?v=4`,
      about: sw,
    });
    expect(article['@type']).toBe('TechArticle');
    expect(article.about).toEqual(sw);

    const profile = profilePageJsonLd({
      origin,
      url: `${origin}/p/${npub}`,
      profileUrl: `${origin}/p/${npub}`,
      name: 'Ada Orbit',
      alternateName: 'adaorbit',
      identifier: npub,
      description: 'Builder',
      image: 'javascript:alert(1)',
      sameAs: ['https://ada.example', 'ftp://ignored.example'],
    });
    expect(profile['@type']).toBe('ProfilePage');
    const person = profile.mainEntity as Record<string, unknown>;
    expect(person['@type']).toBe('Person');
    expect(person.image).toBeUndefined();
    expect(person.sameAs).toEqual(['https://ada.example/']);

    const crumbs = breadcrumbListJsonLd([
      { name: 'Home', url: `${origin}/` },
      { name: 'Docs', url: `${origin}/docs` },
    ]);
    expect(crumbs['@type']).toBe('BreadcrumbList');
  });
});

describe('Route head canonical and robots rules', () => {
  test('galleryHead emits WebSite + Organization JSON-LD on unfiltered views and noindex without canonical when filtered', () => {
    const home = galleryHead(origin, { tag: '', sort: 'new', q: '', unavailable: false, page: 1 }, 1);
    expect(home.links).toEqual([{ rel: 'canonical', href: `${origin}/` }]);
    expect(home.meta.some((m) => 'name' in m && m.name === 'robots')).toBe(false);
    expect(home.scripts?.map((s) => JSON.parse(s.children)['@type'])).toEqual([
      'WebSite',
      'Organization',
    ]);

    const page2 = galleryHead(origin, { tag: '', sort: 'new', q: '', unavailable: false, page: 2 }, 2);
    expect(page2.links).toEqual([{ rel: 'canonical', href: `${origin}/?page=2` }]);

    const filtered = galleryHead(
      origin,
      { tag: '', sort: 'new', q: 'synth', unavailable: false, page: 1 },
      1,
    );
    expect(filtered.links).toEqual([]);
    expect(filtered.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });
    expect(filtered.scripts).toEqual([]);
  });

  test('gamegridHead mirrors galleryHead for pagination, filtering, and CollectionPage JSON-LD', () => {
    const base = gamegridHead(origin, { q: '', section: 'discover', page: 1 }, [
      { title: 'Tiny Tennis', path: '/a/tiny-tennis-1234567890ab' },
    ]);
    expect(base.links).toEqual([{ rel: 'canonical', href: `${origin}/gg` }]);
    expect(base.meta.some((m) => 'name' in m && m.name === 'robots')).toBe(false);
    expect(base.scripts?.map((s) => JSON.parse(s.children)['@type'])).toEqual([
      'CollectionPage',
      'BreadcrumbList',
    ]);

    const page2 = gamegridHead(origin, { q: '', section: 'discover', page: 2 }, []);
    expect(page2.links).toEqual([{ rel: 'canonical', href: `${origin}/gg?page=2` }]);
    expect(page2.meta.some((m) => 'name' in m && m.name === 'robots')).toBe(false);

    const searchQ = gamegridHead(origin, { q: 'tennis', section: 'discover', page: 1 }, []);
    expect(searchQ.links).toEqual([]);
    expect(searchQ.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });

    const section = gamegridHead(origin, { q: '', section: 'featured', page: 1 }, []);
    expect(section.links).toEqual([]);
    expect(section.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });
  });

  test('profileHead self-canonicalizes paginated pages and marks ?all=true noindex without canonical', () => {
    const baseData = {
      profile: {
        pubkey,
        npub,
        eventId: 'evt1',
        name: 'Ada Orbit',
        username: 'adaorbit',
        about: 'Building tiny synths.',
        website: 'https://ada.example',
        picture: 'https://cdn.example/ada.png',
      },
      page: 1,
      all: false,
      siteOrigin: origin,
    };

    const page1 = profileHead(baseData, { page: 1, all: false });
    expect(page1.links).toEqual([{ rel: 'canonical', href: `${origin}/p/${npub}` }]);
    expect(page1.meta.some((m) => 'name' in m && m.name === 'robots')).toBe(false);
    expect(page1.scripts?.map((s) => JSON.parse(s.children)['@type'])).toEqual([
      'ProfilePage',
      'BreadcrumbList',
    ]);

    const page2 = profileHead({ ...baseData, page: 2 }, { page: 2, all: false });
    expect(page2.links).toEqual([{ rel: 'canonical', href: `${origin}/p/${npub}?page=2` }]);
    expect(page2.meta.some((m) => 'name' in m && m.name === 'robots')).toBe(false);

    const allView = profileHead({ ...baseData, all: true }, { page: 1, all: true });
    expect(allView.links).toEqual([]);
    expect(allView.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });
  });
});

describe('Public SEO, NIP-05, favicon, and manifest assets', () => {
  const publicDir = resolve(import.meta.dir, '../../public');

  test('NIP-05 nostr.json contains expected names and relays', () => {
    const nostr = JSON.parse(
      readFileSync(resolve(publicDir, '.well-known/nostr.json'), 'utf8'),
    ) as {
      names: Record<string, string>;
      relays: Record<string, string[]>;
    };
    const expectedPubkey = '60517f64548279854ee9a122531e4d1a413e3dc956e2d0a450217420623ca688';
    expect(nostr.names._).toBe(expectedPubkey);
    expect(nostr.names.napplet).toBe(expectedPubkey);
    expect(nostr.relays[expectedPubkey]).toEqual([
      'wss://relay.napplet.soy',
      'wss://relay.primal.net',
      'wss://relay.damus.io',
      'wss://nos.lol',
      'wss://relay.snort.social',
    ]);
  });

  test('favicons, icons, mascot icon, and manifest.webmanifest exist with expected dimensions', () => {
    const ico = readFileSync(resolve(publicDir, 'favicon.ico'));
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    const icoWidths = [0, 1, 2].map((i) => ico.readUInt8(6 + i * 16));
    expect(icoWidths).toEqual([16, 32, 48]);

    const brandIcon = pngDimensions(resolve(publicDir, 'brand/soy-mascot-icon.png'));
    expect(brandIcon.width).toBe(128);
    expect(brandIcon.height).toBe(128);
    expect(brandIcon.bytes).toBeLessThan(50_000);

    const originalMascot = pngDimensions(resolve(publicDir, 'brand/soy-mascot.png'));
    expect(originalMascot.width).toBe(1254);
    expect(originalMascot.height).toBe(1254);

    expect(pngDimensions(resolve(publicDir, 'apple-touch-icon.png'))).toMatchObject({
      width: 180,
      height: 180,
    });
    expect(pngDimensions(resolve(publicDir, 'icon-192.png'))).toMatchObject({
      width: 192,
      height: 192,
    });
    expect(pngDimensions(resolve(publicDir, 'icon-512.png'))).toMatchObject({
      width: 512,
      height: 512,
    });

    const manifest = JSON.parse(
      readFileSync(resolve(publicDir, 'manifest.webmanifest'), 'utf8'),
    ) as {
      name: string;
      icons: Array<{ src: string; sizes: string; type: string }>;
    };
    expect(manifest.name).toBe('napplet.soy');
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }),
        expect.objectContaining({ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }),
      ]),
    );
  });
});
