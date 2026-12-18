import { useCallback, useState, type ReactNode } from 'react';

export interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

/** One floating tooltip per chart. Call show() from pointer events on marks. */
export function useTooltip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const show = useCallback((e: { clientX: number; clientY: number }, content: ReactNode) => {
    setTip({ x: e.clientX, y: e.clientY, content });
  }, []);
  const hide = useCallback(() => setTip(null), []);
  const el = tip ? (
    <div
      className="tooltip"
      role="tooltip"
      style={{
        left: Math.min(tip.x + 12, window.innerWidth - 220),
        top: tip.y + 14,
      }}
    >
      {tip.content}
    </div>
  ) : null;
  return { el, show, hide };
}
