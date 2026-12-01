import { expect, test } from 'bun:test';
import type { StudioState, StudioStreamEvent } from '@soytec/service-contracts/studio/types';
import type { StudioClient } from './local-client';
import { subscribeStudioState } from './state-sync';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeState(label: string): StudioState {
  return {
    projects: [],
    model: label,
    connections: {
      selected: label,
      connections: [
        {
          id: label,
          name: `Conn ${label}`,
          provider: 'openrouter',
          endpoint: 'https://openrouter.ai/api/v1',
          model: `model-${label}`,
          hasKey: true,
          steps: 25,
          images: false,
          json: false,
          tools: true,
          toolChoiceModes: [],
          revision: `rev-${label}`,
        },
      ],
    },
  };
}

function createHostedClient(options: {
  apiImpl: (path: string, body?: unknown) => Promise<unknown>;
  onSubscribe?: (
    emit: (event: StudioStreamEvent) => void,
    emitError: (error: Error) => void,
  ) => void;
}) {
  let emitEvent: ((event: StudioStreamEvent) => void) | undefined;
  let emitError: ((error: Error) => void) | undefined;
  let stopCalls = 0;
  let apiCalls = 0;

  const client: StudioClient = {
    mode: 'hosted',
    api: async <T>(path: string, body?: unknown) => {
      apiCalls++;
      return (await options.apiImpl(path, body)) as T;
    },
    media: async () => new Blob(),
    url: (path) => `https://napplet.soy/api/studio/${path}`,
    token: () => 'a'.repeat(64),
    subscribe: (onEvent, onError) => {
      emitEvent = onEvent;
      emitError = onError;
      options.onSubscribe?.(onEvent, onError ?? (() => {}));
      return () => {
        stopCalls++;
      };
    },
    upload: async () => ({}) as never,
  };

  return {
    client,
    emit: (event: StudioStreamEvent) => emitEvent?.(event),
    emitError: (error: Error) => emitError?.(error),
    get stopCalls() {
      return stopCalls;
    },
    get apiCalls() {
      return apiCalls;
    },
  };
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test('subscribeStudioState loads initial state from client.api("state") even when SSE stays silent, then applies live SSE updates', async () => {
  const initial = deferred<StudioState>();
  const harness = createHostedClient({
    apiImpl: (path) => {
      expect(path).toBe('state');
      return initial.promise;
    },
  });

  const states: Array<{ model: string; source: string }> = [];
  const stages: Array<{ projectId: string; stage: string }> = [];
  const errors: string[] = [];

  const stop = subscribeStudioState(harness.client, {
    pollIntervalMs: 2000,
    onState: (state, source) => states.push({ model: state.model, source }),
    onStage: (event) => stages.push({ projectId: event.projectId, stage: event.stage }),
    onError: (err) => errors.push(err.message),
  });

  expect(harness.apiCalls).toBe(1);
  expect(states).toEqual([]);

  initial.resolve(makeState('http-initial'));
  await flushMicrotasks();

  expect(states).toEqual([{ model: 'http-initial', source: 'api' }]);
  expect(errors).toEqual([]);

  // Subsequent live SSE stage and state events continue applying normally.
  harness.emit({ type: 'stage', projectId: 'p1', phase: 'editing', stage: 'Writing code…' });
  harness.emit({ type: 'state', state: makeState('sse-live') });

  expect(stages).toEqual([{ projectId: 'p1', stage: 'Writing code…' }]);
  expect(states).toEqual([
    { model: 'http-initial', source: 'api' },
    { model: 'sse-live', source: 'stream' },
  ]);

  stop();
  expect(harness.stopCalls).toBe(1);
});

test('subscribeStudioState ignores stale client.api("state") responses and errors after an SSE state event already arrived', async () => {
  const slowResolve = deferred<StudioState>();
  const harness1 = createHostedClient({
    apiImpl: () => slowResolve.promise,
  });

  const states1: string[] = [];
  const errors1: string[] = [];
  const stop1 = subscribeStudioState(harness1.client, {
    pollIntervalMs: 2000,
    onState: (state) => states1.push(state.model),
    onError: (err) => errors1.push(err.message),
  });

  harness1.emit({ type: 'state', state: makeState('fresh-sse') });
  slowResolve.resolve(makeState('stale-http'));
  await flushMicrotasks();

  expect(states1).toEqual(['fresh-sse']);
  expect(errors1).toEqual([]);
  stop1();

  // Also ensure a late bootstrap rejection cannot surface a stale error after SSE succeeded.
  const slowReject = deferred<StudioState>();
  const harness2 = createHostedClient({
    apiImpl: () => slowReject.promise,
  });

  const states2: string[] = [];
  const errors2: string[] = [];
  const stop2 = subscribeStudioState(harness2.client, {
    pollIntervalMs: 2000,
    onState: (state) => states2.push(state.model),
    onError: (err) => errors2.push(err.message),
  });

  harness2.emit({ type: 'state', state: makeState('fresh-sse-2') });
  slowReject.reject(new Error('HTTP 504 timeout'));
  await flushMicrotasks();

  expect(states2).toEqual(['fresh-sse-2']);
  expect(errors2).toEqual([]);
  stop2();
});

test('subscribeStudioState surfaces initial API failures, preserves them against SSE reconnect noise, and recovers on later SSE state', async () => {
  const initial = deferred<StudioState>();
  const harness = createHostedClient({
    apiImpl: () => initial.promise,
  });

  const states: string[] = [];
  const errors: Array<{ message: string; source: string; hasState: boolean }> = [];

  const stop = subscribeStudioState(harness.client, {
    pollIntervalMs: 2000,
    onState: (state) => states.push(state.model),
    onError: (err, info) => errors.push({ message: err.message, ...info }),
  });

  initial.reject(new Error('Studio session expired. Reconnect before continuing.'));
  await flushMicrotasks();

  // Generic SSE reconnect noise after API failure must not overwrite the actionable HTTP error.
  harness.emitError(new Error('Studio event stream unavailable.'));

  expect(states).toEqual([]);
  expect(errors).toEqual([
    {
      message: 'Studio session expired. Reconnect before continuing.',
      source: 'api',
      hasState: false,
    },
  ]);

  // If SSE recovers and delivers state, state updates and subsequent stream errors report hasState: true.
  harness.emit({ type: 'state', state: makeState('recovered') });
  harness.emitError(new Error('Transient stream drop'));

  expect(states).toEqual(['recovered']);
  expect(errors[1]).toEqual({
    message: 'Transient stream drop',
    source: 'stream',
    hasState: true,
  });

  stop();
});

test('subscribeStudioState cancels cleanly on cleanup before bootstrap settles and skips redundant HTTP fetch if SSE emits synchronously', async () => {
  const pending = deferred<StudioState>();
  const harness = createHostedClient({
    apiImpl: () => pending.promise,
  });

  const states: string[] = [];
  const errors: string[] = [];

  const stop = subscribeStudioState(harness.client, {
    pollIntervalMs: 2000,
    onState: (state) => states.push(state.model),
    onError: (err) => errors.push(err.message),
  });

  stop();
  expect(harness.stopCalls).toBe(1);

  pending.resolve(makeState('after-unmount'));
  harness.emit({ type: 'state', state: makeState('sse-after-unmount') });
  harness.emitError(new Error('error-after-unmount'));
  await flushMicrotasks();

  expect(states).toEqual([]);
  expect(errors).toEqual([]);

  // Synchronous SSE emission on subscribe avoids an unnecessary bootstrap HTTP request.
  const syncHarness = createHostedClient({
    apiImpl: async () => makeState('should-not-run'),
    onSubscribe: (emit) => emit({ type: 'state', state: makeState('sync-sse') }),
  });
  const syncStates: string[] = [];
  const stopSync = subscribeStudioState(syncHarness.client, {
    pollIntervalMs: 2000,
    onState: (state) => syncStates.push(state.model),
    onError: () => {},
  });
  await flushMicrotasks();
  expect(syncStates).toEqual(['sync-sse']);
  expect(syncHarness.apiCalls).toBe(0);
  stopSync();
});

test('subscribeStudioState respects isBootstrapCurrent and polls cleanly when client.subscribe is absent', async () => {
  const initial = deferred<StudioState>();
  const hosted = createHostedClient({
    apiImpl: () => initial.promise,
  });
  let current = true;
  const hostedStates: string[] = [];
  const stopHosted = subscribeStudioState(hosted.client, {
    pollIntervalMs: 2000,
    isBootstrapCurrent: () => current,
    onState: (state) => hostedStates.push(state.model),
    onError: () => {},
  });
  current = false;
  initial.resolve(makeState('superseded-by-refresh'));
  await flushMicrotasks();
  expect(hostedStates).toEqual([]);
  stopHosted();

  // Local client without subscribe falls back to polling and cancels on cleanup.
  let pollCount = 0;
  const localClient: StudioClient = {
    mode: 'local',
    api: async <T>() => {
      pollCount++;
      return makeState(`poll-${pollCount}`) as T;
    },
    media: async () => new Blob(),
    url: (path) => `http://127.0.0.1:4195/api/${path}`,
    token: () => 'local-token',
    upload: async () => ({}) as never,
  };
  const localStates: string[] = [];
  const stopLocal = subscribeStudioState(localClient, {
    pollIntervalMs: 20,
    onState: (state) => localStates.push(state.model),
    onError: () => {},
  });
  await new Promise((resolve) => setTimeout(resolve, 35));
  stopLocal();
  const countAtStop = pollCount;
  expect(localStates.length).toBeGreaterThanOrEqual(1);
  expect(localStates[0]).toBe('poll-1');
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(pollCount).toBe(countAtStop);
});
