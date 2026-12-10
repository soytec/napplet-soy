import type { SignedEvent } from '@soytec/protocol';
import { manifestFormat, type ManifestIntent } from '@soytec/protocol/manifest';
import { missingDomains, RUNTIME_DOMAINS } from '@soytec/runtime/capabilities';

const SUPPORTED_DOMAIN_SET = new Set<string>(RUNTIME_DOMAINS);
const DOMAIN_NAME_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

export type DomainMetadata = {
  label: string;
  summary: string;
};

/**
 * Plain-language hints for known NAP capability domains.
 * Support status always comes strictly from `@soytec/runtime/capabilities` (`RUNTIME_DOMAINS`),
 * and any unknown future domain falls back cleanly to its canonical protocol ID.
 */
export const DOMAIN_METADATA: Readonly<Record<string, DomainMetadata>> = {
  shell: { label: 'Shell lifecycle', summary: 'Host readiness and capability discovery' },
  llm: { label: 'AI inference', summary: 'User-selected language model generation' },
  identity: { label: 'Nostr identity', summary: 'Signed-in profile, relays, and lists' },
  intent: { label: 'App intents', summary: 'Open or hand off tasks to other napplets' },
  storage: { label: 'Local storage', summary: 'Saved state scoped to this napplet' },
  theme: { label: 'Host theme', summary: 'Matches the shell light or dark palette' },
  keys: { label: 'Keyboard actions', summary: 'Registered host shortcuts and key forwarding' },
  resource: { label: 'Resources', summary: 'Verified media and data assets from Blossom' },
  relay: { label: 'Relay access', summary: 'Read and publish Nostr events on relays' },
  outbox: { label: 'Nostr outbox', summary: 'NIP-65 routed Nostr reads and consented publishes' },
  common: { label: 'Social actions', summary: 'Profiles, follows, reactions, and NIP-19 helpers' },
  link: { label: 'External links', summary: 'Ask the shell to open external URLs' },
  fs: { label: 'Session files', summary: 'Sandboxed file picker and local exports' },
  upload: { label: 'Media upload', summary: 'Upload files to configured Blossom servers' },
  lists: { label: 'Nostr lists', summary: 'Read and update user-approved Nostr lists' },
  config: { label: 'Settings', summary: 'User-editable configuration schema in the shell' },
  media: { label: 'Media playback', summary: 'Cooperative audio and media session controls' },
  cvm: { label: 'ContextVM', summary: 'Encrypted Nostr backend services and registries' },
  webrtc: { label: 'Peer connections', summary: 'Host-brokered WebRTC data channels' },
  gamepad: { label: 'Gamepad', summary: 'Controller input events from the browser' },
  // Known upstream / deferred NAP domains (shown clearly when missing here)
  inc: { label: 'Inter-napplet bus', summary: 'Multi-pane communication between running napplets' },
  dm: { label: 'Direct messages', summary: 'Encrypted private messaging (NIP-17 / NIP-04)' },
  count: { label: 'Event counts', summary: 'NIP-45 relay COUNT queries' },
  catalog: { label: 'Catalog access', summary: 'Query installed or discovered napplets' },
  navigation: { label: 'Navigation history', summary: 'Shell navigation stack reporting' },
  notify: { label: 'Notifications', summary: 'Host notifications and badge updates' },
  blossom: { label: 'Blossom management', summary: 'Direct Blossom blob listing and mirroring' },
  neighbor: { label: 'Neighbor apps', summary: 'Coordinated workspace pane discovery' },
  mesh: { label: 'Mesh network', summary: 'Retired experimental mesh transport' },
  local: { label: 'Local host bridge', summary: 'Local-only host integration' },
  value: { label: 'Value / payments', summary: 'In-frame payment requests' },
  ble: { label: 'Bluetooth LE', summary: 'Hardware Bluetooth Low Energy devices' },
  serial: { label: 'Serial port', summary: 'Hardware serial port access' },
  torrent: { label: 'BitTorrent', summary: 'Native P2P torrent daemon' },
  soulseek: { label: 'Soulseek', summary: 'Native P2P file-sharing daemon' },
};

export type CapabilityItem = {
  id: string;
  label: string;
  summary: string | null;
  supported: boolean;
  required: boolean;
};

export type CapabilityStatus =
  | 'standalone'
  | 'all-supported'
  | 'optional-missing'
  | 'required-missing';

export type CapabilityEvaluation = {
  required: CapabilityItem[];
  optional: CapabilityItem[];
  missingRequired: string[];
  supportedRequired: string[];
  missingOptional: string[];
  supportedOptional: string[];
  intents: readonly ManifestIntent[];
  totalWanted: number;
  totalSupported: number;
  totalMissing: number;
  status: CapabilityStatus;
};

export type CardCapabilityTone =
  | 'ready'
  | 'missing-optional'
  | 'missing-required'
  | 'unavailable';

export type CardCapabilityBadge = {
  tone: CardCapabilityTone;
  text: string;
  interactive: boolean;
  srContext: string;
};

export function isDomainSupported(domain: string): boolean {
  return SUPPORTED_DOMAIN_SET.has(domain);
}

export function describeDomain(domain: string): {
  id: string;
  label: string;
  summary: string | null;
  supported: boolean;
} {
  const meta = DOMAIN_METADATA[domain];
  return {
    id: domain,
    label: meta?.label ?? domain,
    summary: meta?.summary ?? null,
    supported: isDomainSupported(domain),
  };
}

function readTagDomains(manifest: Pick<SignedEvent, 'tags'>, tagName: 'R' | 'O' | 'requires'): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of manifest.tags) {
    if (tag[0] !== tagName || tag.length !== 2 || !DOMAIN_NAME_PATTERN.test(tag[1])) continue;
    if (seen.has(tag[1])) continue;
    seen.add(tag[1]);
    out.push(tag[1]);
  }
  return out;
}

export function manifestCapabilityDomains(manifest: Pick<SignedEvent, 'tags'>): {
  domains: string[];
  optionalDomains: string[];
} {
  const format = manifestFormat(manifest);
  const domains = readTagDomains(manifest, format === 'legacy' ? 'requires' : 'R');
  const requiredSet = new Set(domains);
  const optionalDomains =
    format === 'standalone'
      ? readTagDomains(manifest, 'O').filter((d) => !requiredSet.has(d))
      : [];
  return { domains, optionalDomains };
}

export function manifestIntents(manifest: Pick<SignedEvent, 'tags'>): ManifestIntent[] {
  const intents = new Map<string, string[]>();
  for (const tag of manifest.tags) {
    if (
      tag[0] !== 'i' ||
      tag.length < 2 ||
      tag[1].length > 1024 ||
      !/^[a-zA-Z][a-zA-Z0-9+.-]*:[^\s?#\u0000-\u001f\u007f]+$/.test(tag[1]) ||
      tag.slice(2).some((p) => !p || p.length > 128 || /[\s?&#=\/\u0000-\u001f\u007f]/.test(p))
    ) {
      continue;
    }
    const existing = intents.get(tag[1]) ?? [];
    intents.set(tag[1], [...new Set([...existing, ...tag.slice(2)])]);
  }
  return [...intents.entries()].map(([intent, parameters]) => ({ intent, parameters }));
}

function dedupeDomains(values: readonly string[], exclude?: ReadonlySet<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value) || exclude?.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

function toCapabilityItems(domains: readonly string[], required: boolean): CapabilityItem[] {
  const missingSet = new Set(missingDomains(domains));
  const items = domains.map((id) => {
    const info = describeDomain(id);
    return {
      id,
      label: info.label,
      summary: info.summary,
      supported: !missingSet.has(id),
      required,
    };
  });
  // Place missing capabilities first so blockers and gaps are immediately visible.
  return [...items.filter((item) => !item.supported), ...items.filter((item) => item.supported)];
}

export function evaluateCapabilities(input: {
  domains?: readonly string[];
  optionalDomains?: readonly string[];
  intents?: readonly ManifestIntent[];
  manifest?: Pick<SignedEvent, 'tags'>;
}): CapabilityEvaluation {
  const fallback = input.manifest ? manifestCapabilityDomains(input.manifest) : null;
  const rawRequired = dedupeDomains(input.domains ?? fallback?.domains ?? []);
  const requiredSet = new Set(rawRequired);
  const rawOptional = dedupeDomains(
    input.optionalDomains ?? fallback?.optionalDomains ?? [],
    requiredSet,
  );

  const missingRequired = missingDomains(rawRequired);
  const missingRequiredSet = new Set(missingRequired);
  const supportedRequired = rawRequired.filter((d) => !missingRequiredSet.has(d));

  const missingOptional = missingDomains(rawOptional);
  const missingOptionalSet = new Set(missingOptional);
  const supportedOptional = rawOptional.filter((d) => !missingOptionalSet.has(d));

  const required = toCapabilityItems(rawRequired, true);
  const optional = toCapabilityItems(rawOptional, false);
  const intents = input.intents ?? (input.manifest ? manifestIntents(input.manifest) : []);

  const totalWanted = required.length + optional.length;
  const totalSupported = supportedRequired.length + supportedOptional.length;
  const totalMissing = missingRequired.length + missingOptional.length;

  let status: CapabilityStatus = 'standalone';
  if (missingRequired.length > 0) status = 'required-missing';
  else if (missingOptional.length > 0) status = 'optional-missing';
  else if (totalWanted > 0) status = 'all-supported';

  return {
    required,
    optional,
    missingRequired,
    supportedRequired,
    missingOptional,
    supportedOptional,
    intents,
    totalWanted,
    totalSupported,
    totalMissing,
    status,
  };
}

export function cardCapabilityBadge(
  evaluation: CapabilityEvaluation,
  availability: 'ready' | 'host-required' | 'unavailable',
): CardCapabilityBadge {
  if (evaluation.status === 'required-missing' || availability === 'host-required') {
    const [first, ...rest] = evaluation.missingRequired;
    const text = first
      ? rest.length > 0
        ? `Missing ${first} +${rest.length}`
        : `Missing ${first}`
      : 'Needs more capabilities';
    return {
      tone: 'missing-required',
      text,
      interactive: evaluation.totalWanted > 0,
      srContext: 'required capabilities',
    };
  }

  if (availability === 'unavailable') {
    return {
      tone: 'unavailable',
      text: 'Download unavailable',
      interactive: evaluation.totalWanted > 0,
      srContext: 'capabilities',
    };
  }

  if (evaluation.status === 'optional-missing') {
    const count = evaluation.missingOptional.length;
    return {
      tone: 'missing-optional',
      text: `Ready · ${count} opt. missing`,
      interactive: true,
      srContext: `(${evaluation.totalSupported} of ${evaluation.totalWanted} capabilities supported)`,
    };
  }

  if (evaluation.status === 'all-supported') {
    return {
      tone: 'ready',
      text: `Ready · ${evaluation.totalSupported}/${evaluation.totalWanted}`,
      interactive: true,
      srContext: 'capabilities supported',
    };
  }

  return {
    tone: 'ready',
    text: 'Ready',
    interactive: false,
    srContext: '',
  };
}

export function capabilityFilterHref(
  domain: string,
  kind: 'required' | 'optional',
  supported: boolean,
): string {
  const params = new URLSearchParams();
  params.set(kind === 'required' ? 'requiredDomain' : 'optionalDomain', domain);
  if (kind === 'required' && !supported) params.set('unavailable', 'true');
  return `/?${params.toString()}#napplets`;
}

export function intentFilterHref(intent: string): string {
  const params = new URLSearchParams({ intent });
  return `/?${params.toString()}#napplets`;
}
