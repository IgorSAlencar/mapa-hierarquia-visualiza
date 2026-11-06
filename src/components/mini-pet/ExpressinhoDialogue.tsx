import type { ReactNode } from 'react';
import './expressinhoDialogue.css';

export const EXPRESSINHO_PORTRAIT = `${import.meta.env.BASE_URL}mini-pet/expressinho-portrait-v2.png`;

export function ExpressinhoPortrait({ className = '' }: { className?: string }) {
  return <img className={`expressinho-portrait ${className}`} src={EXPRESSINHO_PORTRAIT} alt="" aria-hidden="true" width={96} height={96} draggable={false} />;
}

/** A real portrait beside a text-based RPG dialogue: copy and controls stay accessible. */
export default function ExpressinhoDialogue({ message, context, toolbar, children, compact = false, announce = false, className = '', boxClassName = '', portraitSide = 'left' }: {
  message: string; context?: ReactNode; toolbar?: ReactNode; children?: ReactNode;
  compact?: boolean; announce?: boolean; className?: string; boxClassName?: string; portraitSide?: 'left' | 'right';
}) {
  return <div data-expressinho-dialogue className={`expressinho-dialogue ${compact ? 'expressinho-dialogue--compact' : ''} ${portraitSide === 'right' ? 'expressinho-dialogue--portrait-right' : ''} ${className}`}>
    <div className="expressinho-dialogue__portrait"><ExpressinhoPortrait /></div>
    <div className={`expressinho-dialogue__box ${boxClassName}`}>
      <div className="expressinho-dialogue__heading"><strong>Expressinho</strong>{toolbar}</div>
      {context && <div className="expressinho-dialogue__context">{context}</div>}
      <p className="expressinho-dialogue__text" role={announce ? 'status' : undefined} aria-live={announce ? 'polite' : undefined} aria-atomic={announce ? true : undefined}>{message}</p>
      {children && <div className="expressinho-dialogue__responses">{children}</div>}
    </div>
  </div>;
}
