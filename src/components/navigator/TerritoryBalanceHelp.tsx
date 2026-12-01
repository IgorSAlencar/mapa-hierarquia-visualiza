import { useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import './TerritoryBalanceHelp.css';

const format = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export default function TerritoryBalanceHelp({ before, after, consolidated }: { before: number; after: number; consolidated: boolean }) {
  const [open, setOpen] = useState(false);
  const delta = Number(after.toFixed(1)) - Number(before.toFixed(1));
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><button type="button" className="territory-balance-help-trigger" aria-label="Entender o índice de equilíbrio" title="Entender o índice de equilíbrio"><CircleHelp size={14} aria-hidden="true" /></button></PopoverTrigger>
    <PopoverContent className="territory-balance-help" align="start" side="bottom" sideOffset={8} collisionPadding={12} aria-label="Sobre o índice de equilíbrio">
      <h4>Como ler o índice de equilíbrio</h4>
      <p>A escala vai de <strong>0 a 100</strong>. Quanto mais próximo de 100, mais parecidas são as cargas das carteiras nos critérios selecionados.</p>
      <dl><div><dt>Atual</dt><dd>{format(before)}</dd></div><div><dt>Simulado</dt><dd>{format(after)}</dd></div></dl>
      <p className="tbh-delta">{Math.abs(delta) < .05 ? 'Sem variação na precisão exibida.' : `${delta > 0 ? 'Aumento' : 'Redução'} de ${format(Math.abs(delta))} pontos no índice.`}</p>
      <p>O valor da esquerda representa a carteira atual; o da direita, a proposta. A variação é medida em <strong>pontos, sem ser uma porcentagem de aumento da produção</strong>.</p>
      <details><summary>Como é calculado?</summary>
        <p>Para cada dimensão escolhida, compara a carga dos gerentes pelo índice de Jain:</p>
        <code>100 × (soma das cargas)² ÷ (número de gerentes × soma dos quadrados das cargas)</code>
        <p>Depois combina os índices pela média. Crédito e transações consideram volume e lojas boas; Lojas ativas e Ponto de equilíbrio consideram quantidades. Uma dimensão sem carga não diferencia as carteiras.</p>
        {consolidated && <p>Com redução de gerências, a comparação ocorre entre pares da mesma Ger. Gestão e usa pesos fixos de lojas para combinar as Gestões.</p>}
      </details>
      <p className="tbh-note">Avalie também distâncias, capacidade e quantidade de gerências. Uma única gerência pode ter índice 100, sem que isso comprove capacidade de atendimento.</p>
      <button type="button" className="tbh-close" onClick={() => setOpen(false)}>Entendi</button>
    </PopoverContent>
  </Popover>;
}
