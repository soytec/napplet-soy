import { describe, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { CardCapabilities, DetailCapabilities } from './capability-summary';
import { GalleryFilters } from './gallery-filters';
import type { PublicNapplet } from '@soytec/service-contracts/public-model';

async function renderInRouter(element: React.ReactElement): Promise<string> {
  const route = createRootRoute({ component: () => element });
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

function fakeNapplet(overrides: Partial<PublicNapplet>): PublicNapplet {
  return {
    title: 'Sample Napplet',
    domains: [],
    optionalDomains: [],
    intents: [],
    availability: 'ready',
    manifest: {
      id: 'a'.repeat(64),
      pubkey: 'b'.repeat(64),
      sig: 'c'.repeat(128),
      kind: 35129,
      created_at: 1_750_000_000,
      content: 'Demo',
      tags: [['x', 'd'.repeat(64)]],
    },
    ...overrides,
  } as PublicNapplet;
}

describe('CardCapabilities', () => {
  const detailLink = { to: '/a/$permalink' as const, params: { permalink: 'demo-1234567890ab' } };

  test('renders quiet non-interactive Ready text when zero capabilities are declared', async () => {
    const html = await renderInRouter(
      <CardCapabilities napplet={fakeNapplet({ title: 'Tiny Clock' })} detailLink={detailLink} origin={{}} />,
    );
    expect(html).toContain('Ready');
    expect(html).not.toContain('popover="auto"');
    expect(html).not.toContain('<button');
  });

  test('renders compact native popover disclosure when all capabilities are supported', async () => {
    const html = await renderInRouter(
      <CardCapabilities
        napplet={fakeNapplet({
          title: 'Orbit Synth',
          domains: ['outbox', 'storage'],
          optionalDomains: ['theme', 'config'],
          availability: 'ready',
        })}
        detailLink={detailLink}
        origin={{}}
      />,
    );
    expect(html).toContain('Ready · 4/4');
    expect(html).toContain('capabilities supported for Orbit Synth');
    expect(html).toContain('popover="auto"');
    expect(html).toMatch(/popovertarget=/i);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menu"');
    expect(html).not.toContain('aria-haspopup');
    expect(html).toContain('role="list"');
    expect(html).toContain('Required (2/2)');
    expect(html).toContain('Optional (2/2)');
    expect(html).toContain('Full capability details');
    expect(html).toContain('#capabilities');
  });

  test('surfaces missing optional integrations on playable cards without blocking play', async () => {
    const html = await renderInRouter(
      <CardCapabilities
        napplet={fakeNapplet({
          title: 'Signal Studio',
          domains: ['resource', 'storage'],
          optionalDomains: ['theme', 'inc', 'neighbor'],
          availability: 'ready',
        })}
        detailLink={detailLink}
        origin={{}}
      />,
    );
    expect(html).toContain('Ready · 2 opt. missing');
    expect(html).toContain('card-cap-missing-optional');
    expect(html).toContain('Required (2/2)');
    expect(html).toContain('Optional (1/3)');
    expect(html).toContain('<code>inc</code>');
    expect(html).toContain('<code>neighbor</code>');
    expect(html).toContain('Missing');
    expect(html).toContain('Supported');
  });

  test('surfaces missing mandatory capabilities with missing domain name on host-required cards', async () => {
    const html = await renderInRouter(
      <CardCapabilities
        napplet={fakeNapplet({
          title: 'Mesh Workbench',
          domains: ['outbox', 'inc', 'dm'],
          optionalDomains: ['theme'],
          availability: 'host-required',
        })}
        detailLink={detailLink}
        origin={{}}
      />,
    );
    expect(html).toContain('Missing inc +1');
    expect(html).toContain('card-cap-missing-required');
    expect(html).toContain('Required (1/3)');
    expect(html).toContain('2 required missing');
    // Missing required items appear before supported required items.
    expect(html.indexOf('<code>inc</code>')).toBeLessThan(html.indexOf('<code>outbox</code>'));
  });
});

describe('DetailCapabilities', () => {
  test('renders required, optional, supported/missing states, filter links, and accepted intents', () => {
    const html = renderToStaticMarkup(
      <DetailCapabilities
        domains={['outbox', 'inc']}
        optionalDomains={['theme', 'neighbor']}
        intents={[{ intent: 'napplet:mesh-workbench/open', parameters: ['room'] }]}
      />,
    );
    expect(html).toContain('id="capabilities"');
    expect(html).toContain('Capabilities &amp; integrations');
    expect(html).toContain('Missing 1 required · 1 optional');
    expect(html).toContain('Required capabilities');
    expect(html).toContain('Optional integrations');
    expect(html).toContain('1/2 supported');
    expect(html).toContain('href="/?requiredDomain=inc&amp;unavailable=true#napplets"');
    expect(html).toContain('href="/?requiredDomain=outbox#napplets"');
    expect(html).toContain('href="/?optionalDomain=neighbor#napplets"');
    expect(html).toContain('href="/?optionalDomain=theme#napplets"');
    expect(html).toContain('Accepted intents');
    expect(html).toContain('napplet:mesh-workbench/open');
    expect(html).toContain('(room)');
    expect(html).toContain('href="/?intent=napplet%3Amesh-workbench%2Fopen#napplets"');
    expect(html.indexOf('<code>inc</code>')).toBeLessThan(html.indexOf('<code>outbox</code>'));
  });

  test('omits Accepted intents subsection when no intents are declared and renders compact standalone notice', () => {
    const html = renderToStaticMarkup(
      <DetailCapabilities domains={[]} optionalDomains={[]} intents={[]} />,
    );
    expect(html).toContain('Standalone · no host capabilities required');
    expect(html).toContain('declares no required capabilities or optional integrations');
    expect(html).not.toContain('Accepted intents');
  });
});

describe('GalleryFilters', () => {
  test('annotates unsupported required and optional domains while keeping supported domains and intents clean', () => {
    const html = renderToStaticMarkup(
      <GalleryFilters
        search={{ tag: '', sort: 'new', q: '', unavailable: false, page: 1 }}
        facets={{
          archetypes: [{ value: 'tool', count: 5 }],
          intents: [{ value: 'napplet:demo/open', count: 2 }],
          requiredDomains: [
            { value: 'count', count: 4 },
            { value: 'inc', count: 20 },
            { value: 'outbox', count: 105 },
          ],
          optionalDomains: [
            { value: 'neighbor', count: 4 },
            { value: 'theme', count: 211 },
          ],
        }}
        disabled={false}
        update={() => {}}
      />,
    );
    expect(html).toContain('inc (20 · missing here)');
    expect(html).toContain('neighbor (4 · missing here)');
    expect(html).toContain('count (4)');
    expect(html).not.toContain('count (4 · missing here)');
    expect(html).toContain('outbox (105)');
    expect(html).toContain('theme (211)');
    expect(html).not.toContain('outbox (105 · missing here)');
    expect(html).not.toContain('napplet:demo/open (2 · missing here)');
    expect(html).not.toContain('tool (5 · missing here)');
  });
});
