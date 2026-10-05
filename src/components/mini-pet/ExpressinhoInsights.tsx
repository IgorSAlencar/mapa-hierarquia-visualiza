import { useState } from 'react';
import type { ExpressinhoReport } from '@/lib/expressinhoInsights';
import './expressinhoInsights.css';

export default function ExpressinhoInsights({ report, compact = false }: { report: ExpressinhoReport; compact?: boolean }) {
  return <InsightCard key={report.key} report={report} compact={compact} />;
}

function InsightCard({ report, compact }: { report: ExpressinhoReport; compact: boolean }) {
  const [index, setIndex] = useState(0);
  const insight = report.insights[index];
  return <section className={`expressinho-insights${compact ? ' expressinho-insights--compact' : ''}`} aria-label="Insights do Expressinho" data-tone={insight.tone}>
    {!compact && <div className="expressinho-insights__heading"><span className="expressinho-insights__avatar" aria-hidden="true" style={{ backgroundImage: `url("${import.meta.env.BASE_URL}mini-pet/mini-igor-sprites.png")` }} /><strong>Expressinho</strong><span>De olho na sua meta</span></div>}
    <p className="expressinho-insights__context">{report.context}</p>
    <p className="expressinho-insights__text" aria-live="polite" aria-atomic="true">{insight.text}</p>
    <p className="expressinho-insights__note">{report.note}</p>
    {report.insights.length > 1 && <div className="expressinho-insights__footer"><span>{index + 1} de {report.insights.length}</span><button type="button" onClick={() => setIndex((value) => (value + 1) % report.insights.length)}>Próximo insight</button></div>}
  </section>;
}
