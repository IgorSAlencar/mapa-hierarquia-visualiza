import type { CSSProperties } from 'react';
import { formatPadePercentage, padeRingProgress } from '@/lib/padePerformance';
import './PadeRing.css';

export default function PadeRing({ percentage, color, className = '' }: {
  percentage: number | null; color: string; className?: string;
}) {
  return <span className={`pade-ring ${className}`} style={{
    '--ring-color': percentage === null ? '#a8b8ce' : color,
    '--ring-progress': `${padeRingProgress(percentage)}%`,
  } as CSSProperties}>
    <span>{formatPadePercentage(percentage)}</span>
  </span>;
}
