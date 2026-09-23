import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, X } from 'lucide-react';
import './ProgramsHud.css';

type Program = {
  id: string;
  label: string;
  title: string;
  progress: number;
  color: string;
  delivered?: string;
  target?: string;
  items: { label: string; progress: number | null; delivered?: string; target?: string }[];
};

// Valores de entrega ilustrativos. As metas reproduzem a referência visual enviada pelo usuário.
const PROGRAMS: Program[] = [
  {
    id: 'geral', label: 'Geral', title: 'Sua jornada comercial', progress: 84, color: '#256b8f',
    items: [
      { label: 'Ativos PADE', progress: 92 },
      { label: 'Adquirência', progress: 78 },
      { label: 'Crédito concedido', progress: 71 },
      { label: 'Seguros', progress: 89 },
    ],
  },
  {
    id: 'pade', label: 'PADE', title: 'Ativos PADE', progress: 92, color: '#19ad81',
    delivered: '12,9 mil', target: '14,0 mil',
    items: [],
  },
  {
    id: 'adquirencia', label: 'Adquirência', title: 'Adquirência · Total', progress: 78, color: '#f0a609',
    delivered: 'R$ 234,0 MM', target: 'R$ 300,0 MM',
    items: [
      { label: 'TPV Cielo', progress: 78, delivered: 'R$ 234,0 MM', target: 'R$ 300,0 MM' },
      { label: 'Subadquirência TDS', progress: null },
    ],
  },
  {
    id: 'credito', label: 'Crédito', title: 'Crédito concedido', progress: 71, color: '#f04464',
    delivered: 'R$ 86,4 MM', target: 'R$ 121,7 MM',
    items: [
      { label: 'Consignado', progress: 73, delivered: 'R$ 61,3 MM', target: 'R$ 84,0 MM' },
      { label: 'Crédito na Jornada', progress: 65, delivered: 'R$ 14,3 MM', target: 'R$ 22,1 MM' },
      { label: 'LIME / FGTS', progress: 78, delivered: 'R$ 8,8 MM', target: 'R$ 11,3 MM' },
      { label: 'Parcelado', progress: 48, delivered: 'R$ 2,0 MM', target: 'R$ 4,2 MM' },
      { label: 'Consórcio', progress: null },
      { label: 'Antecipação TDS', progress: null },
    ],
  },
  {
    id: 'seguros', label: 'Seguros', title: 'Seguros · Total', progress: 89, color: '#14b88a',
    delivered: '76,8 mil', target: '86,3 mil',
    items: [
      { label: 'Microsseguro', progress: 91, delivered: '9,2 mil', target: '10,1 mil' },
      { label: 'Vida Viva', progress: 75, delivered: '0,6 mil', target: '0,8 mil' },
      { label: 'Seguro Cartão de Débito', progress: 86, delivered: '19,9 mil', target: '23,1 mil' },
      { label: 'Superprotegido', progress: 82, delivered: '6,5 mil', target: '7,9 mil' },
      { label: 'Sorte Expressa', progress: 93, delivered: '38,9 mil', target: '42,0 mil' },
      { label: 'Seguro Residencial', progress: 68, delivered: '1,3 mil', target: '1,9 mil' },
      { label: 'Seguro Dental', progress: 67, delivered: '0,4 mil', target: '0,6 mil' },
    ],
  },
  {
    id: 'contratacao', label: 'Contratação', title: 'Contratação', progress: 80, color: '#617bba',
    delivered: '0,4 mil', target: '0,5 mil', items: [],
  },
  {
    id: 'realizando', label: 'Realizando Crédito', title: 'Realizando Crédito', progress: 71, color: '#df6e80',
    delivered: '2,4 mil', target: '3,4 mil', items: [],
  },
  {
    id: 'iap', label: 'IAP', title: 'IAP (Cielo + SUB)', progress: 84, color: '#508ca9',
    delivered: '8,1 mil', target: '9,6 mil', items: [],
  },
  {
    id: 'contas', label: 'Contas', title: 'Abertura de Contas', progress: 87, color: '#7b8cb6',
    delivered: '44,5 mil', target: '51,1 mil', items: [],
  },
  {
    id: 'cartao', label: 'Cartão', title: 'Cartão de Crédito', progress: 73, color: '#d48b38',
    delivered: '7,2 mil', target: '9,9 mil', items: [],
  },
];

const HUD_HIDDEN_STORAGE_KEY = 'mapa-programas-hud-oculto';

export function ProgramsHud() {
  const [selectedId, setSelectedId] = useState<string | null>('credito');
  const [detailAnchor, setDetailAnchor] = useState<{ left: number; pointerLeft: number } | null>(null);
  const [hidden, setHidden] = useState(() => {
    try {
      return window.localStorage.getItem(HUD_HIDDEN_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const hudRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const programRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const selected = PROGRAMS.find((program) => program.id === selectedId);

  useLayoutEffect(() => {
    if (hidden || !selectedId) return;

    const updateDetailAnchor = () => {
      const hud = hudRef.current;
      const detail = detailRef.current;
      const scroller = scrollerRef.current;
      const program = programRefs.current[selectedId];
      if (!hud || !detail || !scroller || !program) return;

      const hudRect = hud.getBoundingClientRect();
      const programRect = program.getBoundingClientRect();
      const scrollerRect = scroller.getBoundingClientRect();
      const center = programRect.left + programRect.width / 2;
      if (center < scrollerRect.left || center > scrollerRect.right) {
        setDetailAnchor(null);
        return;
      }

      const pointerLeft = Math.round(center - hudRect.left);
      const left = Math.round(Math.max(0, Math.min(pointerLeft - detail.offsetWidth / 2, hudRect.width - detail.offsetWidth)));
      setDetailAnchor((current) => current?.left === left && current.pointerLeft === pointerLeft
        ? current
        : { left, pointerLeft });
    };

    updateDetailAnchor();
    const scroller = scrollerRef.current;
    scroller?.addEventListener('scroll', updateDetailAnchor, { passive: true });
    window.addEventListener('resize', updateDetailAnchor);
    const observer = new ResizeObserver(updateDetailAnchor);
    if (hudRef.current) observer.observe(hudRef.current);
    if (detailRef.current) observer.observe(detailRef.current);
    return () => {
      scroller?.removeEventListener('scroll', updateDetailAnchor);
      window.removeEventListener('resize', updateDetailAnchor);
      observer.disconnect();
    };
  }, [hidden, selectedId]);

  const setHudHidden = (value: boolean) => {
    setHidden(value);
    if (value) setDetailAnchor(null);
    try {
      window.localStorage.setItem(HUD_HIDDEN_STORAGE_KEY, value ? '1' : '0');
    } catch {
      // A preferência continua válida nesta sessão se o armazenamento não estiver disponível.
    }
  };

  const scrollPrograms = (direction: -1 | 1) => {
    scrollerRef.current?.scrollBy({ left: direction * 260, behavior: 'smooth' });
  };

  return (
    <aside className="programs-hud" ref={hudRef} aria-label="Painel de desempenho dos programas">
      {hidden ? (
        <button className="programs-hud__restore" type="button" onClick={() => setHudHidden(false)}>
          <Eye size={16} aria-hidden="true" />
          Mostrar desempenho
        </button>
      ) : (
      <>
      {selected && (
        <section
          className="programs-hud__detail"
          ref={detailRef}
          style={{ left: detailAnchor?.left ?? 0, visibility: detailAnchor ? 'visible' : 'hidden' }}
          aria-label={`Desempenho de ${selected.title}`}
        >
          <div className="programs-hud__detail-header">
            <span className="programs-hud__detail-icon" style={{ backgroundColor: selected.color }} aria-hidden="true">
              {selected.id === 'credito' ? 'R$' : '★'}
            </span>
            <div className="programs-hud__detail-heading">
              <span className="programs-hud__eyebrow">Seu desempenho</span>
              <h2>{selected.title}</h2>
            </div>
            <button className="programs-hud__close" type="button" onClick={() => setSelectedId(null)} aria-label="Fechar detalhes do programa">
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="programs-hud__summary">
            <strong>{selected.progress}%</strong>
            <div className="programs-hud__track" role="progressbar" aria-valuenow={selected.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${selected.title}`}>
              <span style={{ width: `${selected.progress}%`, backgroundColor: selected.color }} />
            </div>
          </div>
          {selected.delivered && selected.target ? (
            <p className="programs-hud__numbers">
              <strong>{selected.delivered}</strong> entregues <span>de {selected.target} de meta</span>
            </p>
          ) : (
            <p className="programs-hud__numbers">Visão consolidada dos seus programas</p>
          )}

          {selected.items.length > 0 && (
            <div className="programs-hud__items">
              {selected.items.map((item) => (
                <div className="programs-hud__item" key={item.label}>
                  <span className="programs-hud__item-copy">
                    <span className="programs-hud__item-name">
                      <i style={{ backgroundColor: item.progress === null ? '#a8b8ce' : selected.color }} aria-hidden="true" />
                      {item.label}
                    </span>
                    {item.delivered && item.target && (
                      <span className="programs-hud__item-values">{item.delivered} de {item.target}</span>
                    )}
                  </span>
                  <span className="programs-hud__item-result">
                    {item.progress === null ? 'Sem meta' : `${item.progress}%`}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="programs-hud__footnote">Demonstração visual · entregas ilustrativas</div>
        </section>
      )}
      {selected && detailAnchor && (
        <span className="programs-hud__pointer" style={{ left: detailAnchor.pointerLeft }} aria-hidden="true" />
      )}

      <div className="programs-hud__dock">
        <button className="programs-hud__arrow" type="button" onClick={() => scrollPrograms(-1)} aria-label="Ver programas anteriores">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <div className="programs-hud__scroller" ref={scrollerRef}>
          {PROGRAMS.map((program) => (
            <button
              className={`programs-hud__program${selectedId === program.id ? ' programs-hud__program--active' : ''}`}
              type="button"
              key={program.id}
              ref={(element) => { programRefs.current[program.id] = element; }}
              onClick={() => setSelectedId(program.id)}
              aria-pressed={selectedId === program.id}
              aria-label={`${program.title}: ${program.progress}% da meta`}
            >
              <span className="programs-hud__ring" style={{ '--ring-color': program.color, '--ring-progress': `${program.progress}%` } as CSSProperties}>
                <span>{program.progress}%</span>
              </span>
              <span className="programs-hud__label">{program.label}</span>
            </button>
          ))}
        </div>
        <button className="programs-hud__arrow" type="button" onClick={() => scrollPrograms(1)} aria-label="Ver próximos programas">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button className="programs-hud__hide" type="button" onClick={() => setHudHidden(true)} title="Ocultar HUD de desempenho" aria-label="Ocultar HUD de desempenho">
          <EyeOff size={17} aria-hidden="true" />
        </button>
      </div>
      </>
      )}
    </aside>
  );
}
