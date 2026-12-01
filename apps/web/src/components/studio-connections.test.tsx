import { expect, test } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { StudioState, StudioStreamEvent } from '@soytec/service-contracts/studio/types';
import type { StudioClient } from '../../../studio/local-client';
import { StudioApp } from '../../../studio/ui';
import { studioConnectionsSettingCopy } from '../lib/studio-mode';
import StudioConnections from './studio-connections';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class MiniNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: MiniDocument | null;
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  private _nodeValue = '';
  private listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor(nodeType: number, nodeName: string, ownerDocument: MiniDocument | null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get parentElement(): MiniElement | null {
    return this.parentNode instanceof MiniElement ? this.parentNode : null;
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): MiniNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get previousSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
  }

  get isConnected(): boolean {
    let cur: MiniNode | null = this;
    while (cur) {
      if (cur === this.ownerDocument) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  get nodeValue(): string {
    return this._nodeValue;
  }

  set nodeValue(value: string) {
    this._nodeValue = String(value);
  }

  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 8) return this._nodeValue;
    return this.childNodes.map((child) => child.textContent).join('');
  }

  set textContent(value: string) {
    if (this.nodeType === 3 || this.nodeType === 8) {
      this._nodeValue = String(value);
      return;
    }
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    if (value !== '') {
      this.appendChild(new MiniNode(3, '#text', this.ownerDocument));
      this.childNodes[0].nodeValue = String(value);
    }
  }

  appendChild<T extends MiniNode>(child: T): T {
    return this.insertBefore(child, null);
  }

  insertBefore<T extends MiniNode>(child: T, ref: MiniNode | null): T {
    if (child.nodeType === 11) {
      const items = [...child.childNodes];
      for (const item of items) this.insertBefore(item, ref);
      return child;
    }
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    const idx = ref ? this.childNodes.indexOf(ref) : -1;
    if (idx >= 0) this.childNodes.splice(idx, 0, child);
    else this.childNodes.push(child);
    return child;
  }

  removeChild<T extends MiniNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  remove() {
    this.parentNode?.removeChild(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(event: { type: string }) {
    for (const listener of this.listeners.get(event.type) ?? []) listener(event);
    return true;
  }
}

class MiniElement extends MiniNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  open = false;
  disabled = false;
  value = '';
  checked = false;
  defaultValue = '';
  defaultChecked = false;
  selected = false;
  defaultSelected = false;
  type = '';
  name = '';

  constructor(tagName: string, ownerDocument: MiniDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  get options(): MiniElement[] {
    return this.querySelectorAll('option');
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }

  set className(value: string) {
    this.attributes.set('class', value);
  }

  get id(): string {
    return this.attributes.get('id') ?? '';
  }

  set id(value: string) {
    this.attributes.set('id', value);
  }

  get childElementCount(): number {
    return this.childNodes.filter((n) => n instanceof MiniElement).length;
  }

  setAttribute(name: string, value: string) {
    const str = String(value);
    this.attributes.set(name, str);
    if (name === 'disabled') this.disabled = true;
    if (name.startsWith('data-')) {
      const camel = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      this.dataset[camel] = str;
    }
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  showModal() {
    this.open = true;
    this.attributes.set('open', '');
  }

  close() {
    this.open = false;
    this.attributes.delete('open');
  }

  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }

  scrollIntoView() {}

  matches(): boolean {
    return false;
  }

  closest(): MiniElement | null {
    return null;
  }

  querySelectorAll(selector: string): MiniElement[] {
    const out: MiniElement[] = [];
    const match = (el: MiniElement): boolean => {
      if (selector.startsWith('[role="') && selector.endsWith('"]')) {
        return el.getAttribute('role') === selector.slice(7, -2);
      }
      if (selector.startsWith('.')) {
        return el.className.split(/\s+/).includes(selector.slice(1));
      }
      return el.tagName.toLowerCase() === selector.toLowerCase();
    };
    const walk = (node: MiniNode) => {
      for (const child of node.childNodes) {
        if (child instanceof MiniElement) {
          if (match(child)) out.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector: string): MiniElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

class MiniDocument extends MiniNode {
  documentElement: MiniElement;
  body: MiniElement;
  head: MiniElement;
  activeElement: MiniElement | null = null;
  fullscreenElement: MiniElement | null = null;
  defaultView: unknown = null;

  constructor() {
    super(9, '#document', null);
    this.ownerDocument = this;
    this.documentElement = new MiniElement('html', this);
    this.head = new MiniElement('head', this);
    this.body = new MiniElement('body', this);
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createElementNS(_ns: string, tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createTextNode(text: string): MiniNode {
    const node = new MiniNode(3, '#text', this);
    node.nodeValue = String(text);
    return node;
  }

  createComment(text: string): MiniNode {
    const node = new MiniNode(8, '#comment', this);
    node.nodeValue = String(text);
    return node;
  }

  createDocumentFragment(): MiniNode {
    return new MiniNode(11, '#document-fragment', this);
  }

  querySelector(selector: string): MiniElement | null {
    return this.documentElement.querySelector(selector);
  }

  querySelectorAll(selector: string): MiniElement[] {
    return this.documentElement.querySelectorAll(selector);
  }
}

async function withMiniDom<T>(
  fn: (dom: { document: MiniDocument; container: MiniElement }) => Promise<T>,
): Promise<T> {
  const g = globalThis as Record<string, unknown>;
  const saved = {
    window: g.window,
    document: g.document,
    Node: g.Node,
    Element: g.Element,
    HTMLElement: g.HTMLElement,
    HTMLIFrameElement: g.HTMLIFrameElement,
    localStorage: g.localStorage,
    IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
  };
  const storage = new Map<string, string>();
  const doc = new MiniDocument();
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const win = {
    document: doc,
    Node: MiniNode,
    Element: MiniElement,
    HTMLElement: MiniElement,
    HTMLIFrameElement: MiniElement,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'https://napplet.soy' },
  };
  doc.defaultView = win;

  g.window = win;
  g.document = doc;
  g.Node = MiniNode;
  g.Element = MiniElement;
  g.HTMLElement = MiniElement;
  g.HTMLIFrameElement = MiniElement;
  g.localStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storage.set(k, v);
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
  };
  g.IS_REACT_ACT_ENVIRONMENT = true;

  try {
    return await fn({ document: doc, container });
  } finally {
    for (const [key, val] of Object.entries(saved)) {
      if (val === undefined) delete g[key];
      else g[key] = val;
    }
  }
}

function makeConnectionState(name: string, model: string, id = 'conn-1'): StudioState {
  return {
    projects: [],
    model,
    connections: {
      selected: id,
      connections: [
        {
          id,
          name,
          provider: 'openrouter',
          endpoint: 'https://openrouter.ai/api/v1',
          model,
          hasKey: true,
          steps: 25,
          images: true,
          json: false,
          tools: true,
          toolChoiceModes: [],
          revision: 'rev-1',
        },
      ],
    },
  };
}

function makeHostedStudioHarness(apiImpl: (path: string) => Promise<StudioState>) {
  let onEvent: ((event: StudioStreamEvent) => void) | undefined;
  let onError: ((error: Error) => void) | undefined;
  let apiCalls = 0;
  let subscribeCalls = 0;
  let stopCalls = 0;

  const client: StudioClient = {
    mode: 'hosted',
    api: async <T,>(path: string) => {
      apiCalls++;
      return (await apiImpl(path)) as T;
    },
    media: async () => new Blob(),
    url: (path) => `https://napplet.soy/api/studio/${path}`,
    token: () => 'a'.repeat(64),
    subscribe: (eventCb, errorCb) => {
      subscribeCalls++;
      onEvent = eventCb;
      onError = errorCb;
      return () => {
        stopCalls++;
      };
    },
    upload: async () => ({}) as never,
  };

  return {
    client,
    emit: (event: StudioStreamEvent) => onEvent?.(event),
    emitError: (error: Error) => onError?.(error),
    get apiCalls() {
      return apiCalls;
    },
    get subscribeCalls() {
      return subscribeCalls;
    },
    get stopCalls() {
      return stopCalls;
    },
  };
}

test('StudioConnections loads connections from client.api("state") even when client.subscribe stays silent, and applies subsequent live SSE updates', async () => {
  await withMiniDom(async ({ container }) => {
    const initial = deferred<StudioState>();
    const harness = makeHostedStudioHarness((path) => {
      expect(path).toBe('state');
      return initial.promise;
    });

    const root = createRoot(container as unknown as Element);
    await act(async () => {
      root.render(<StudioConnections client={harness.client} close={() => {}} />);
    });

    expect(harness.subscribeCalls).toBe(1);
    expect(harness.apiCalls).toBe(1);
    expect(container.textContent).toContain('Loading your connections…');

    // Resolve finite HTTP state while SSE remains completely silent.
    await act(async () => {
      initial.resolve(makeConnectionState('Primary OpenRouter', 'anthropic/claude-sonnet-4'));
      await Promise.resolve();
    });

    expect(container.textContent).not.toContain('Loading your connections…');
    expect(container.textContent).toContain('Primary OpenRouter');
    expect(container.textContent).toContain('anthropic/claude-sonnet-4');
    expect(container.querySelector('[role="alert"]')).toBeNull();

    // Background SSE disconnect after HTTP load must not disable or break the loaded dialog.
    await act(async () => {
      harness.emitError(new Error('Studio event stream unavailable.'));
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Primary OpenRouter');

    // Subsequent live SSE state update still applies immediately.
    await act(async () => {
      harness.emit({
        type: 'state',
        state: makeConnectionState('Live Updated Maker', 'openai/gpt-5', 'conn-2'),
      });
    });

    expect(container.textContent).toContain('Live Updated Maker');
    expect(container.textContent).toContain('openai/gpt-5');

    await act(async () => {
      root.unmount();
    });
    expect(harness.stopCalls).toBe(1);
  });
});

test('StudioConnections renders actionable load errors when client.api("state") fails while SSE stays silent, and ignores stale bootstrap responses after SSE', async () => {
  await withMiniDom(async ({ container }) => {
    // 1. Failed initial HTTP fetch displays error alert instead of hanging on loading text.
    const failed = deferred<StudioState>();
    const failHarness = makeHostedStudioHarness(() => failed.promise);

    const root = createRoot(container as unknown as Element);
    await act(async () => {
      root.render(<StudioConnections client={failHarness.client} close={() => {}} />);
    });
    expect(container.textContent).toContain('Loading your connections…');

    await act(async () => {
      failed.reject(new Error('Studio host returned 503 Service Unavailable.'));
      await Promise.resolve();
    });

    expect(container.textContent).not.toContain('Loading your connections…');
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Studio host returned 503 Service Unavailable.');

    // If SSE subsequently recovers and delivers state, the error clears and connections render.
    await act(async () => {
      failHarness.emit({
        type: 'state',
        state: makeConnectionState('Recovered SSE Conn', 'google/gemini-2.5-pro'),
      });
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Recovered SSE Conn');

    await act(async () => {
      root.unmount();
    });
    expect(failHarness.stopCalls).toBe(1);

    // 2. Stale HTTP bootstrap resolving AFTER an SSE state event must not overwrite newer state.
    const slowHttp = deferred<StudioState>();
    const raceHarness = makeHostedStudioHarness(() => slowHttp.promise);
    const root2 = createRoot(container as unknown as Element);

    await act(async () => {
      root2.render(<StudioConnections client={raceHarness.client} close={() => {}} />);
    });
    await act(async () => {
      raceHarness.emit({
        type: 'state',
        state: makeConnectionState('Newer SSE State', 'anthropic/claude-opus-4'),
      });
    });
    expect(container.textContent).toContain('Newer SSE State');

    await act(async () => {
      slowHttp.resolve(makeConnectionState('Stale HTTP State', 'old/model'));
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Newer SSE State');
    expect(container.textContent).not.toContain('Stale HTTP State');

    await act(async () => {
      root2.unmount();
    });
    expect(raceHarness.stopCalls).toBe(1);

    // 3. Stale HTTP bootstrap REJECTING after SSE state arrived must not display a stale error.
    const slowReject = deferred<StudioState>();
    const rejectRaceHarness = makeHostedStudioHarness(() => slowReject.promise);
    const root3 = createRoot(container as unknown as Element);
    await act(async () => {
      root3.render(<StudioConnections client={rejectRaceHarness.client} close={() => {}} />);
    });
    await act(async () => {
      rejectRaceHarness.emit({
        type: 'state',
        state: makeConnectionState('SSE Won First', 'anthropic/claude-sonnet-4'),
      });
    });
    await act(async () => {
      slowReject.reject(new Error('Stale HTTP 504 timeout'));
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('SSE Won First');
    await act(async () => {
      root3.unmount();
    });
    expect(rejectRaceHarness.stopCalls).toBe(1);

    // 4. Early SSE error before HTTP bootstrap resolves is cleared when client.api("state") succeeds.
    const slowRecover = deferred<StudioState>();
    const earlyErrHarness = makeHostedStudioHarness(() => slowRecover.promise);
    const root4 = createRoot(container as unknown as Element);
    await act(async () => {
      root4.render(<StudioConnections client={earlyErrHarness.client} close={() => {}} />);
    });
    await act(async () => {
      earlyErrHarness.emitError(new Error('Studio event stream unavailable.'));
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Studio event stream unavailable.',
    );
    await act(async () => {
      slowRecover.resolve(makeConnectionState('Loaded Over HTTP', 'openai/gpt-5'));
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Loaded Over HTTP');
    await act(async () => {
      root4.unmount();
    });
    expect(earlyErrHarness.stopCalls).toBe(1);

    // 5. Unmounting before client.api("state") settles cancels cleanly without state updates or errors.
    const lateResolve = deferred<StudioState>();
    const unmountHarness = makeHostedStudioHarness(() => lateResolve.promise);
    const root5 = createRoot(container as unknown as Element);
    await act(async () => {
      root5.render(<StudioConnections client={unmountHarness.client} close={() => {}} />);
    });
    await act(async () => {
      root5.unmount();
    });
    expect(unmountHarness.stopCalls).toBe(1);
    await act(async () => {
      lateResolve.resolve(makeConnectionState('After Unmount', 'model/late'));
      await Promise.resolve();
    });
    expect(container.textContent).toBe('');
  });
});

test('StudioApp bootstraps Hosted Studio state from client.api("state") when SSE stays silent, shows load failures, and prevents stale overwrites', async () => {
  await withMiniDom(async ({ container }) => {
    const account = {
      pubkey: 'a'.repeat(64),
      currentPubkey: () => 'a'.repeat(64),
      connect: async () => {},
      sign: async () => {
        throw new Error('not used');
      },
    };
    const initial = deferred<StudioState>();
    const harness = makeHostedStudioHarness(() => initial.promise);

    const root = createRoot(container as unknown as Element);
    await act(async () => {
      root.render(
        <StudioApp
          client={harness.client}
          reconnect={() => {}}
          account={account}
          route={{ view: 'dashboard' }}
          navigate={() => {}}
          openConnections={() => {}}
        />,
      );
    });

    expect(harness.subscribeCalls).toBe(1);
    expect(harness.apiCalls).toBe(1);
    expect(container.textContent).toContain('Loading your creations…');

    await act(async () => {
      initial.resolve({
        model: 'anthropic/claude-sonnet-4',
        projects: [
          {
            id: 'draft-1',
            title: 'Starlight Synth',
            phase: 'ready',
            stage: 'Ready',
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            messages: [],
            activity: [],
            checks: [],
            checkpoints: [],
            estimatedCost: 0,
            steps: 0,
          },
        ],
      });
      await Promise.resolve();
    });

    expect(container.textContent).not.toContain('Loading your creations…');
    expect(container.textContent).toContain('Starlight Synth');

    // Subsequent SSE stage update applies cleanly on top of HTTP-bootstrapped projects.
    await act(async () => {
      harness.emit({
        type: 'stage',
        projectId: 'draft-1',
        phase: 'editing',
        stage: 'Tuning synth waveform…',
      });
    });
    expect(container.textContent).toContain('Tuning synth waveform…');

    await act(async () => {
      root.unmount();
    });
    expect(harness.stopCalls).toBe(1);

    // Failed initial HTTP fetch surfaces error banner + Reconnect Studio when SSE is silent,
    // and recovers cleanly if SSE later delivers state.
    const failed = deferred<StudioState>();
    const failHarness = makeHostedStudioHarness(() => failed.promise);
    const root2 = createRoot(container as unknown as Element);
    await act(async () => {
      root2.render(
        <StudioApp
          client={failHarness.client}
          reconnect={() => {}}
          account={account}
          route={{ view: 'dashboard' }}
          navigate={() => {}}
          openConnections={() => {}}
        />,
      );
    });
    await act(async () => {
      failed.reject(new Error('Hosted Studio API timed out.'));
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Hosted Studio API timed out.',
    );
    expect(container.textContent).toContain('Reconnect Studio');

    await act(async () => {
      failHarness.emit({
        type: 'state',
        state: { model: 'recovered', projects: [] },
      });
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).not.toContain('Reconnect Studio');

    await act(async () => {
      root2.unmount();
    });
    expect(failHarness.stopCalls).toBe(1);

    // Stale HTTP response resolving after SSE state must not overwrite newer SSE state.
    const slowHttp = deferred<StudioState>();
    const raceHarness = makeHostedStudioHarness(() => slowHttp.promise);
    const root3 = createRoot(container as unknown as Element);
    await act(async () => {
      root3.render(
        <StudioApp
          client={raceHarness.client}
          reconnect={() => {}}
          account={account}
          route={{ view: 'dashboard' }}
          navigate={() => {}}
          openConnections={() => {}}
        />,
      );
    });
    await act(async () => {
      raceHarness.emit({
        type: 'state',
        state: {
          model: 'live',
          projects: [
            {
              id: 'draft-sse',
              title: 'Fresh SSE Draft',
              phase: 'ready',
              stage: 'Ready',
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-01T00:00:00Z',
              messages: [],
              activity: [],
              checks: [],
              checkpoints: [],
              estimatedCost: 0,
              steps: 0,
            },
          ],
        },
      });
    });
    await act(async () => {
      slowHttp.resolve({
        model: 'stale',
        projects: [
          {
            id: 'draft-http',
            title: 'Stale HTTP Draft',
            phase: 'ready',
            stage: 'Ready',
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            messages: [],
            activity: [],
            checks: [],
            checkpoints: [],
            estimatedCost: 0,
            steps: 0,
          },
        ],
      });
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Fresh SSE Draft');
    expect(container.textContent).not.toContain('Stale HTTP Draft');

    await act(async () => {
      root3.unmount();
    });
    expect(raceHarness.stopCalls).toBe(1);
  });
});

test('Account menu Studio connections copy clearly distinguishes Hosted/Local Studio connections from Browser Studio AI Key', () => {
  const hosted = studioConnectionsSettingCopy('hosted');
  expect(hosted.label).toBe('Hosted Studio AI connections');
  expect(hosted.hint).toContain('Server-encrypted keys for Hosted Studio.');
  expect(hosted.hint).toContain('Browser Studio uses its own local AI Key button.');

  const defaultHosted = studioConnectionsSettingCopy(undefined);
  expect(defaultHosted).toEqual(hosted);

  const local = studioConnectionsSettingCopy('local');
  expect(local.label).toBe('Local Studio AI connections');
  expect(local.hint).toContain('Saved on this computer for local Studio.');
  expect(local.hint).toContain('Browser Studio uses its own local AI Key button.');
});
