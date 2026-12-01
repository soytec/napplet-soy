import type { StudioState, StudioStreamEvent } from '@soytec/service-contracts/studio/types';
import type { StudioClient } from './local-client';

export type StudioStateSource = 'api' | 'stream';

export type StudioStateSubscriptionOptions = {
  pollIntervalMs: number;
  onState: (state: StudioState, source: StudioStateSource) => void;
  onStage?: (event: Extract<StudioStreamEvent, { type: 'stage' }>) => void;
  onError: (error: Error, info: { source: StudioStateSource; hasState: boolean }) => void;
  /** Optional external guard (e.g. monotonic version updated by manual refresh()). */
  isBootstrapCurrent?: () => boolean;
};

export function studioError(error: unknown, fallback: string): Error {
  if (error instanceof Error && error.message.trim()) return error;
  if (typeof error === 'string' && error.trim()) return new Error(error);
  return new Error(fallback);
}

/**
 * Connects a Studio view to a StudioClient:
 * - When `client.subscribe` is available (Hosted Studio SSE), subscribes for live
 *   updates AND issues a finite initial `client.api<StudioState>('state')` request
 *   so the view loads immediately over JSON HTTP even if SSE is delayed or buffered.
 *   Stale bootstrap responses/errors are ignored if an SSE `state` event (or newer
 *   external refresh) has already arrived, and cleanup cancels cleanly on unmount.
 * - When `client.subscribe` is absent (local Studio), polls `client.api('state')`.
 */
export function subscribeStudioState(
  client: StudioClient,
  options: StudioStateSubscriptionOptions,
): () => void {
  const { pollIntervalMs, onState, onStage, onError, isBootstrapCurrent } = options;
  let live = true;
  let hasState = false;
  let receivedLiveState = false;
  let bootstrapFailed = false;

  if (client.subscribe) {
    const stop = client.subscribe(
      (event) => {
        if (!live) return;
        if (event.type === 'state') {
          receivedLiveState = true;
          hasState = true;
          bootstrapFailed = false;
          onState(event.state, 'stream');
        } else if (event.type === 'stage') {
          onStage?.(event);
        }
      },
      (error) => {
        if (!live) return;
        if (!hasState && bootstrapFailed) return;
        onError(studioError(error, 'Studio event stream disconnected.'), {
          source: 'stream',
          hasState,
        });
      },
    );

    if (!receivedLiveState) {
      void client
        .api<StudioState>('state')
        .then((next) => {
          if (!live || receivedLiveState || (isBootstrapCurrent && !isBootstrapCurrent())) return;
          hasState = true;
          bootstrapFailed = false;
          onState(next, 'api');
        })
        .catch((error) => {
          if (
            !live ||
            receivedLiveState ||
            hasState ||
            (isBootstrapCurrent && !isBootstrapCurrent())
          ) {
            return;
          }
          bootstrapFailed = true;
          onError(studioError(error, 'Could not load Studio state.'), {
            source: 'api',
            hasState: false,
          });
        });
    }

    return () => {
      live = false;
      stop();
    };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const poll = async () => {
    try {
      const next = await client.api<StudioState>('state');
      if (live) {
        hasState = true;
        onState(next, 'api');
      }
    } catch (error) {
      if (live) {
        onError(studioError(error, 'Could not load Studio state.'), {
          source: 'api',
          hasState,
        });
      }
    } finally {
      if (live) timer = setTimeout(() => void poll(), pollIntervalMs);
    }
  };
  void poll();
  return () => {
    live = false;
    clearTimeout(timer);
  };
}
