import { useEffect, useRef, useState } from 'react';
import { ConnectionsDialog } from '../../../studio/connections-ui';
import type { StudioClient } from '../../../studio/local-client';
import { subscribeStudioState } from '../../../studio/state-sync';
import type { StudioState } from '@soytec/service-contracts/studio/types';
import '../../../studio/style.css';

export default function StudioConnections({
  client,
  close,
}: {
  client: StudioClient;
  close: () => void;
}) {
  const [state, setState] = useState<StudioState>();
  const [error, setError] = useState('');
  const stateVersion = useRef(0);
  const activeClient = useRef<StudioClient | undefined>(client);
  const refresh = async () => {
    const currentClient = client;
    const next = await currentClient.api<StudioState>('state');
    if (activeClient.current !== currentClient) return;
    stateVersion.current++;
    setState(next);
    setError('');
  };
  useEffect(() => {
    activeClient.current = client;
    const bootstrapVersion = ++stateVersion.current;
    setState(undefined);
    setError('');
    const stop = subscribeStudioState(client, {
      pollIntervalMs: 2000,
      isBootstrapCurrent: () => stateVersion.current === bootstrapVersion,
      onState: (next) => {
        stateVersion.current++;
        setState(next);
        setError('');
      },
      onError: (e, { source, hasState }) => {
        if (source === 'stream' && hasState) return;
        setError(e.message);
      },
    });
    return () => {
      stop();
      if (activeClient.current === client) activeClient.current = undefined;
    };
  }, [client]);
  return (
    <div className="studio-surface studio-settings">
      <ConnectionsDialog
        hosted={client.mode === 'hosted'}
        state={state?.connections ?? { connections: [] }}
        busy={!!state?.busy}
        loading={!state}
        loadError={error}
        api={client.api}
        refresh={refresh}
        close={close}
      />
    </div>
  );
}
