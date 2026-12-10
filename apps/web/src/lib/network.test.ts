import { expect, test } from 'bun:test';
import { configureClient, network, normalizeRelayUrls } from './network';

test('default and configured relay URLs are canonically normalized with trailing slashes for PlaybackNostr', () => {
  expect(normalizeRelayUrls(['wss://relay.napplet.soy', 'wss://relay.napplet.soy/'])).toEqual([
    'wss://relay.napplet.soy/',
  ]);

  configureClient({
    relays: ['wss://relay.napplet.soy', 'wss://relay.primal.net'],
    blossom: ['https://blossom.napplet.soy'],
    rules: [],
    featured: [],
  });
  const resolved = network();
  expect(resolved.relays).toEqual(['wss://relay.napplet.soy/', 'wss://relay.primal.net/']);
});
