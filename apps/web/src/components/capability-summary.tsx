import { useEffect, useId, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Check, ChevronDown, CircleAlert, CircleMinus, TriangleAlert } from 'lucide-react';
import {
  capabilityFilterHref,
  cardCapabilityBadge,
  evaluateCapabilities,
  intentFilterHref,
  type CapabilityEvaluation,
  type CapabilityItem,
  type CardCapabilityTone,
} from '../lib/capabilities';
import type { SignedEvent } from '@soytec/protocol';
import type { ManifestIntent } from '@soytec/protocol/manifest';
import type { PublicNapplet } from '@soytec/service-contracts/public-model';
import './capability-summary.css';

type DetailLinkProps =
  | { to: '/a/$permalink'; params: { permalink: string } }
  | { to: '/n/$naddr'; params: { naddr: string } }
  | { to: '/r/$snapshot'; params: { snapshot: string } }
  | { to: '/$creator/$slug'; params: { creator: string; slug: string } };

function supportsNativePopover(): boolean {
  return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
}

function ToneIcon({ tone, size = 12 }: { tone: CardCapabilityTone; size?: number }) {
  if (tone === 'missing-required') return <TriangleAlert size={size} aria-hidden="true" />;
  if (tone === 'unavailable') return <CircleAlert size={size} aria-hidden="true" />;
  return <Check size={size} aria-hidden="true" />;
}

function ItemIcon({ item, size = 13 }: { item: CapabilityItem; size?: number }) {
  if (item.supported) return <Check size={size} aria-hidden="true" />;
  if (item.required) return <TriangleAlert size={size} aria-hidden="true" />;
  return <CircleMinus size={size} aria-hidden="true" />;
}

function itemStateClass(item: CapabilityItem): string {
  if (item.supported) return 'is-supported';
  return item.required ? 'is-missing-required' : 'is-missing-optional';
}

export function detailCapabilitySummaryText(evaluation: CapabilityEvaluation): string {
  if (evaluation.status === 'standalone') return 'None required';
  if (evaluation.status === 'required-missing') {
    const req = `${evaluation.missingRequired.length} required missing`;
    return evaluation.missingOptional.length > 0
      ? `${req} · ${evaluation.missingOptional.length} opt. missing`
      : req;
  }
  if (evaluation.status === 'optional-missing') {
    return `${evaluation.totalSupported}/${evaluation.totalWanted} · ${evaluation.missingOptional.length} opt. missing`;
  }
  return `All ${evaluation.totalWanted} supported`;
}

export function CardCapabilities({
  napplet,
  detailLink,
  origin,
}: {
  napplet: Pick<
    PublicNapplet,
    'title' | 'domains' | 'optionalDomains' | 'intents' | 'manifest' | 'availability'
  >;
  detailLink: DetailLinkProps;
  origin: Record<string, unknown>;
}) {
  const popoverId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [fallbackOpen, setFallbackOpen] = useState(false);

  const evaluation = evaluateCapabilities(napplet);
  const badge = cardCapabilityBadge(evaluation, napplet.availability);

  useEffect(() => {
    if (!fallbackOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFallbackOpen(false);
        setOpen(false);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setFallbackOpen(false);
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [fallbackOpen]);

  if (!badge.interactive) {
    return (
      <span className={`card-cap-status card-cap-${badge.tone}`}>
        <ToneIcon tone={badge.tone} />
        <span>{badge.text}</span>
      </span>
    );
  }

  const closePopover = () => {
    const node = popoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (supportsNativePopover() && node?.matches(':popover-open')) {
      try {
        node.hidePopover?.();
      } catch {
        // Ignore if already closed.
      }
    }
    setFallbackOpen(false);
    setOpen(false);
  };

  const popoverSummary =
    evaluation.status === 'required-missing'
      ? `${evaluation.missingRequired.length} required missing`
      : evaluation.status === 'optional-missing'
        ? `${evaluation.totalSupported}/${evaluation.totalWanted} supported`
        : `All ${evaluation.totalWanted} supported`;

  return (
    <span ref={rootRef} className="card-capabilities">
      <button
        type="button"
        className={`card-cap-trigger card-cap-${badge.tone}`}
        popoverTarget={popoverId}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => {
          if (supportsNativePopover()) return;
          setFallbackOpen((prev) => {
            const next = !prev;
            setOpen(next);
            return next;
          });
        }}
      >
        <ToneIcon tone={badge.tone} />
        <span>{badge.text}</span>
        <ChevronDown size={11} className="card-cap-chevron" aria-hidden="true" />
        <span className="sr-only">
          {' '}
          — {badge.srContext} for {napplet.title}
        </span>
      </button>
      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        className={`card-cap-popover${fallbackOpen ? ' is-fallback-open' : ''}`}
        onToggle={(event) => {
          const next = (event.nativeEvent as ToggleEvent).newState === 'open';
          setOpen(next);
        }}
      >
        <div className="card-cap-popover-head">
          <strong>Capabilities</strong>
          <span className={`card-cap-popover-summary card-cap-${badge.tone}`}>
            {popoverSummary}
          </span>
        </div>
        {napplet.availability === 'unavailable' && (
          <p className="card-cap-popover-note">
            Download is currently unavailable; declared capabilities are listed below.
          </p>
        )}
        {evaluation.required.length > 0 && (
          <div className="card-cap-group">
            <span className="card-cap-group-label">
              Required ({evaluation.supportedRequired.length}/{evaluation.required.length})
            </span>
            <ul role="list" className="card-cap-list">
              {evaluation.required.map((item) => (
                <li key={item.id} className={`cap-item ${itemStateClass(item)}`}>
                  <span className="cap-item-id">
                    <ItemIcon item={item} size={12} />
                    <code>{item.id}</code>
                  </span>
                  <span className="cap-item-state">{item.supported ? 'Supported' : 'Missing'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {evaluation.optional.length > 0 && (
          <div className="card-cap-group">
            <span className="card-cap-group-label">
              Optional ({evaluation.supportedOptional.length}/{evaluation.optional.length})
            </span>
            <ul role="list" className="card-cap-list">
              {evaluation.optional.map((item) => (
                <li key={item.id} className={`cap-item ${itemStateClass(item)}`}>
                  <span className="cap-item-id">
                    <ItemIcon item={item} size={12} />
                    <code>{item.id}</code>
                  </span>
                  <span className="cap-item-state">{item.supported ? 'Supported' : 'Missing'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card-cap-popover-foot">
          <Link
            {...detailLink}
            {...origin}
            hash="capabilities"
            className="card-cap-more"
            onClick={closePopover}
          >
            Full capability details
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </span>
  );
}

function DetailCapabilityGroup({
  title,
  kind,
  items,
  supportedCount,
}: {
  title: string;
  kind: 'required' | 'optional';
  items: readonly CapabilityItem[];
  supportedCount: number;
}) {
  return (
    <div className="detail-cap-group">
      <div className="detail-cap-group-head">
        <h3>{title}</h3>
        <span className="detail-cap-count">
          {items.length > 0 ? `${supportedCount}/${items.length} supported` : 'None declared'}
        </span>
      </div>
      {items.length > 0 ? (
        <ul role="list" className="detail-cap-list">
          {items.map((item) => (
            <li key={item.id}>
              <a
                href={capabilityFilterHref(item.id, kind, item.supported)}
                className={`detail-cap-row ${itemStateClass(item)}`}
              >
                <span className="detail-cap-row-main">
                  <span className="detail-cap-icon">
                    <ItemIcon item={item} size={15} />
                  </span>
                  <span className="detail-cap-text">
                    <span className="detail-cap-name">
                      <code>{item.id}</code>
                      {item.label !== item.id && (
                        <span className="detail-cap-label">{item.label}</span>
                      )}
                    </span>
                    {item.summary && <span className="detail-cap-desc">{item.summary}</span>}
                  </span>
                </span>
                <span className="detail-cap-status">
                  {item.supported ? 'Supported' : 'Missing'}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="detail-cap-none">
          {kind === 'required'
            ? 'No mandatory host capabilities required.'
            : 'No optional integrations declared.'}
        </p>
      )}
    </div>
  );
}

export function DetailCapabilities({
  evaluation,
  manifest,
  domains,
  optionalDomains,
  intents,
}: {
  evaluation?: CapabilityEvaluation;
  manifest?: Pick<SignedEvent, 'tags'>;
  domains?: readonly string[];
  optionalDomains?: readonly string[];
  intents?: readonly ManifestIntent[];
}) {
  const resolved =
    evaluation ?? evaluateCapabilities({ domains, optionalDomains, intents, manifest });

  const overall = (() => {
    if (resolved.status === 'required-missing') {
      const text =
        resolved.missingOptional.length > 0
          ? `Missing ${resolved.missingRequired.length} required · ${resolved.missingOptional.length} optional`
          : `Missing ${resolved.missingRequired.length} required`;
      return { tone: 'missing-required' as const, text };
    }
    if (resolved.status === 'optional-missing') {
      return {
        tone: 'missing-optional' as const,
        text: `Playable · ${resolved.missingOptional.length} optional missing`,
      };
    }
    if (resolved.status === 'all-supported') {
      return {
        tone: 'ready' as const,
        text: `All ${resolved.totalWanted} supported here`,
      };
    }
    return {
      tone: 'ready' as const,
      text: 'Standalone · no host capabilities required',
    };
  })();

  return (
    <section id="capabilities" className="detail-capabilities">
      <div className="detail-capabilities-head">
        <div>
          <h2>Capabilities &amp; integrations</h2>
          <p>What this napplet requests from the host and what napplet.soy currently supports.</p>
        </div>
        <span className={`detail-cap-overall card-cap-${overall.tone}`}>
          <ToneIcon tone={overall.tone} size={14} />
          <span>{overall.text}</span>
        </span>
      </div>

      {resolved.totalWanted === 0 ? (
        <p className="detail-capabilities-empty">
          This napplet runs self-contained in the sandbox and declares no required capabilities or
          optional integrations.
        </p>
      ) : (
        <div className="detail-capabilities-groups">
          <DetailCapabilityGroup
            title="Required capabilities"
            kind="required"
            items={resolved.required}
            supportedCount={resolved.supportedRequired.length}
          />
          <DetailCapabilityGroup
            title="Optional integrations"
            kind="optional"
            items={resolved.optional}
            supportedCount={resolved.supportedOptional.length}
          />
        </div>
      )}

      {resolved.intents.length > 0 && (
        <div className="detail-cap-intents">
          <div className="detail-cap-group-head">
            <h3>Accepted intents</h3>
            <span className="detail-cap-count">{resolved.intents.length}</span>
          </div>
          <ul role="list" className="detail-intent-list">
            {resolved.intents.map((entry) => (
              <li key={entry.intent}>
                <a href={intentFilterHref(entry.intent)} className="detail-intent-chip">
                  <code>{entry.intent}</code>
                  {entry.parameters.length > 0 && (
                    <span className="detail-intent-params">({entry.parameters.join(', ')})</span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
