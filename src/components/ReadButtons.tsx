import { createContext, useContext, useState } from 'react';

export interface ReadActions {
  canWrite: boolean;
  whyNot: string;
  markRead: (key: string) => Promise<void>;
  unmarkRead: (key: string) => Promise<void>;
}

export const ReadCtx = createContext<ReadActions>({
  canWrite: false,
  whyNot: '',
  markRead: async () => {},
  unmarkRead: async () => {},
});

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

export function MarkReadButton({ paperKey }: { paperKey: string }) {
  const a = useContext(ReadCtx);
  const [busy, run] = useBusy();
  return (
    <button
      className="link mark-read"
      disabled={!a.canWrite || busy}
      title={a.canWrite ? 'Add the read tag to this item in Zotero' : a.whyNot}
      onClick={() => run(() => a.markRead(paperKey))}
    >
      {busy ? 'Saving…' : '✓ Mark read'}
    </button>
  );
}

export function UnmarkButton({ paperKey }: { paperKey: string }) {
  const a = useContext(ReadCtx);
  const [busy, run] = useBusy();
  return (
    <button
      className="link unmark"
      disabled={!a.canWrite || busy}
      title={a.canWrite ? 'Remove the read tag from this item in Zotero' : a.whyNot}
      onClick={() => run(() => a.unmarkRead(paperKey))}
    >
      {busy ? 'Saving…' : 'Unmark'}
    </button>
  );
}
