import { createContext, useContext, useState } from 'react';

export interface ReadActions {
  /** Why this paper can't be changed, or '' if it can. */
  whyNot: (key: string) => string;
  markRead: (key: string) => Promise<void>;
  /** Clears the read tag from every listed copy of the paper. */
  unmarkRead: (keys: string[]) => Promise<void>;
}

export const ReadCtx = createContext<ReadActions>({
  whyNot: () => '',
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
  const why = a.whyNot(paperKey);
  return (
    <button
      className="link mark-read"
      disabled={!!why || busy}
      title={why || 'Add the read tag to this item in Zotero'}
      onClick={() => run(() => a.markRead(paperKey))}
    >
      {busy ? 'Saving…' : '✓ Mark read'}
    </button>
  );
}

export function UnmarkButton({ paperKeys }: { paperKeys: string[] }) {
  const a = useContext(ReadCtx);
  const [busy, run] = useBusy();
  const why = paperKeys.map(a.whyNot).find(Boolean) ?? '';
  return (
    <button
      className="link unmark"
      disabled={!!why || busy}
      title={why || 'Remove the read tag from this item in Zotero'}
      onClick={() => run(() => a.unmarkRead(paperKeys))}
    >
      {busy ? 'Saving…' : 'Unmark'}
    </button>
  );
}
