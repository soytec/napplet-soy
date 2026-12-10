import { describe, expect, test } from 'bun:test';
import {
  DOMAIN_METADATA as RUNTIME_DOMAIN_METADATA,
  RUNTIME_DOMAINS,
} from '@soytec/runtime/capabilities';
import {
  capabilityFilterHref,
  cardCapabilityBadge,
  describeDomain,
  DOMAIN_METADATA,
  evaluateCapabilities,
  intentFilterHref,
  isDomainSupported,
  manifestCapabilityDomains,
  manifestIntents,
} from './capabilities';

describe('capability evaluation', () => {
  test('delegates support status and metadata to @soytec/runtime/capabilities (including count)', () => {
    expect(DOMAIN_METADATA).toBe(RUNTIME_DOMAIN_METADATA);
    expect(RUNTIME_DOMAINS).toContain('count');
    expect(isDomainSupported('count')).toBe(true);
    expect(describeDomain('count')).toMatchObject({
      id: 'count',
      label: 'Count',
      supported: true,
    });

    for (const domain of RUNTIME_DOMAINS) {
      expect(isDomainSupported(domain)).toBe(true);
      const info = describeDomain(domain);
      expect(info.id).toBe(domain);
      expect(info.supported).toBe(true);
      expect(info.summary.length).toBeGreaterThan(0);
    }

    expect(isDomainSupported('inc')).toBe(false);
    expect(isDomainSupported('future-custom-domain')).toBe(false);
    expect(describeDomain('future-custom-domain')).toEqual({
      id: 'future-custom-domain',
      label: 'future-custom-domain',
      summary: 'Capability domain "future-custom-domain"',
      supported: false,
    });
  });

  test('evaluates standalone napplets with zero declared capabilities', () => {
    const result = evaluateCapabilities({ domains: [], optionalDomains: [] });
    expect(result.status).toBe('standalone');
    expect(result.totalWanted).toBe(0);
    expect(result.totalSupported).toBe(0);
    expect(result.totalMissing).toBe(0);

    const badge = cardCapabilityBadge(result, 'ready');
    expect(badge).toEqual({
      tone: 'ready',
      text: 'Ready',
      interactive: false,
      srContext: '',
    });
  });

  test('evaluates fully supported required and optional capabilities', () => {
    const result = evaluateCapabilities({
      domains: ['outbox', 'storage'],
      optionalDomains: ['theme', 'config'],
    });
    expect(result.status).toBe('all-supported');
    expect(result.totalWanted).toBe(4);
    expect(result.totalSupported).toBe(4);
    expect(result.totalMissing).toBe(0);
    expect(result.missingRequired).toEqual([]);
    expect(result.missingOptional).toEqual([]);

    const badge = cardCapabilityBadge(result, 'ready');
    expect(badge.tone).toBe('ready');
    expect(badge.text).toBe('Ready · 4/4');
    expect(badge.interactive).toBe(true);
  });

  test('distinguishes playable napplets missing optional integrations', () => {
    const result = evaluateCapabilities({
      domains: ['resource', 'storage'],
      optionalDomains: ['theme', 'inc', 'neighbor'],
    });
    expect(result.status).toBe('optional-missing');
    expect(result.missingRequired).toEqual([]);
    expect(result.missingOptional).toEqual(['inc', 'neighbor']);
    // Missing optional items are sorted before supported optional items.
    expect(result.optional.map((item) => [item.id, item.supported])).toEqual([
      ['inc', false],
      ['neighbor', false],
      ['theme', true],
    ]);

    const badge = cardCapabilityBadge(result, 'ready');
    expect(badge.tone).toBe('missing-optional');
    expect(badge.text).toBe('Ready · 2 opt. missing');
    expect(badge.interactive).toBe(true);
  });

  test('highlights missing required capabilities and orders missing items first', () => {
    const result = evaluateCapabilities({
      domains: ['outbox', 'inc', 'dm'],
      optionalDomains: ['theme', 'neighbor'],
    });
    expect(result.status).toBe('required-missing');
    expect(result.missingRequired).toEqual(['inc', 'dm']);
    expect(result.supportedRequired).toEqual(['outbox']);
    expect(result.required.map((item) => [item.id, item.supported])).toEqual([
      ['inc', false],
      ['dm', false],
      ['outbox', true],
    ]);

    const badgeMulti = cardCapabilityBadge(result, 'host-required');
    expect(badgeMulti.tone).toBe('missing-required');
    expect(badgeMulti.text).toBe('Missing inc +1');
    expect(badgeMulti.interactive).toBe(true);

    const singleMissing = evaluateCapabilities({ domains: ['inc'], optionalDomains: [] });
    expect(cardCapabilityBadge(singleMissing, 'host-required').text).toBe('Missing inc');
  });

  test('deduplicates domains and excludes required domains from optional list', () => {
    const result = evaluateCapabilities({
      domains: ['storage', 'storage', 'outbox'],
      optionalDomains: ['storage', 'theme', 'theme'],
    });
    expect(result.required.map((item) => item.id)).toEqual(['storage', 'outbox']);
    expect(result.optional.map((item) => item.id)).toEqual(['theme']);
  });

  test('extracts capabilities and intents from standalone and legacy manifests when precomputed fields are absent', () => {
    const standalone = {
      tags: [
        ['x', 'a'.repeat(64)],
        ['R', 'outbox'],
        ['R', 'inc'],
        ['O', 'theme'],
        ['O', 'outbox'],
        ['i', 'napplet:demo/open', 'id'],
      ],
    };
    expect(manifestCapabilityDomains(standalone)).toEqual({
      domains: ['outbox', 'inc'],
      optionalDomains: ['theme'],
    });
    expect(manifestIntents(standalone)).toEqual([{ intent: 'napplet:demo/open', parameters: ['id'] }]);

    const legacy = {
      tags: [
        ['path', '/index.html', 'b'.repeat(64)],
        ['requires', 'storage'],
        ['requires', 'relay'],
      ],
    };
    expect(manifestCapabilityDomains(legacy)).toEqual({
      domains: ['storage', 'relay'],
      optionalDomains: [],
    });

    const evaluated = evaluateCapabilities({ manifest: standalone });
    expect(evaluated.status).toBe('required-missing');
    expect(evaluated.intents).toHaveLength(1);
  });

  test('preserves download unavailable status while allowing inspection of declared capabilities', () => {
    const declared = evaluateCapabilities({ domains: ['storage'], optionalDomains: ['theme'] });
    const badge = cardCapabilityBadge(declared, 'unavailable');
    expect(badge.tone).toBe('unavailable');
    expect(badge.text).toBe('Download unavailable');
    expect(badge.interactive).toBe(true);

    const standalone = evaluateCapabilities({ domains: [], optionalDomains: [] });
    expect(cardCapabilityBadge(standalone, 'unavailable').interactive).toBe(false);
  });

  test('builds filter URLs with unavailable=true only for missing required capabilities', () => {
    expect(capabilityFilterHref('outbox', 'required', true)).toBe('/?requiredDomain=outbox#napplets');
    expect(capabilityFilterHref('inc', 'required', false)).toBe(
      '/?requiredDomain=inc&unavailable=true#napplets',
    );
    expect(capabilityFilterHref('inc', 'optional', false)).toBe('/?optionalDomain=inc#napplets');
    expect(intentFilterHref('napplet:report-globe/open')).toBe(
      '/?intent=napplet%3Areport-globe%2Fopen#napplets',
    );
  });
});
