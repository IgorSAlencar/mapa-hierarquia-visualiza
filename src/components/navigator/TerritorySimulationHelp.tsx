import { CircleHelp } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { simulationMetricLabels, type SimulationMetric } from '@/lib/territorySimulation';
import { ACCOUNTING_BREAK_EVEN_TARGET, BUSINESS_BREAK_EVEN_TARGET } from '../../../shared/storeBreakEven.js';
import './TerritorySimulationHelp.css';

interface Props {
  settings: {
    periods?: number[]; metrics: SimulationMetric[]; priority: number; preserve: number; radius: string;
    relocate: boolean; maximumSeatMove?: string; reduceManagers: boolean; maximumManagers: number | null; reductionPercent: number | null; ignoreOutliers: boolean;
  };
}
const period = (value: number) => `${String(value % 100).padStart(2, '0')}/${Math.floor(value / 100)}`;

export default function TerritorySimulationHelp({ settings }: Props) {
  return <Dialog><DialogTrigger asChild>
    <button type="button" className="territory-simulation-help-trigger" aria-label="Como a redistribuição é calculada" title="Como a redistribuição é calculada"><CircleHelp size={18} aria-hidden="true" /></button>
  </DialogTrigger>
    <DialogContent className="territory-simulation-help">
      <header><span className="tsh-eyebrow">ENTENDA A SIMULAÇÃO</span><DialogTitle>Como funciona a redistribuição</DialogTitle>
        <DialogDescription>Veja como os critérios e os ajustes influenciam a proposta. O estudo não altera a carteira real.</DialogDescription></header>
      <div className="tsh-content">
        <section className="tsh-current" aria-label="Ajustes atuais da simulação"><h3>Seus ajustes atuais</h3>
          <p>{settings.metrics.length ? settings.metrics.map(metric => simulationMetricLabels[metric]).join(' · ') : 'Nenhum critério selecionado'}</p>
          <dl><div><dt>Equilíbrio</dt><dd>{settings.priority}%</dd></div><div><dt>Preservar carteira</dt><dd>{settings.preserve}%</dd></div><div><dt>Raio máximo</dt><dd>{settings.radius.trim() ? `${settings.radius} km` : 'Orientativo, sem limite obrigatório'}</dd></div></dl>
          <p>Sede: {settings.relocate ? 'pode mudar' : 'mantida'} · Redução de gerências: {settings.reduceManagers ? settings.reductionPercent != null ? `${settings.reductionPercent}% da equipe` : `máximo de ${settings.maximumManagers ?? 'não informado'} gerentes` : 'desligada'} · Coordenadas suspeitas: {settings.ignoreOutliers ? 'fora das distâncias' : 'incluídas nas distâncias'}.</p>
          {settings.relocate && <p>Troca de sede: {settings.maximumSeatMove?.trim() ? `até ${settings.maximumSeatMove} km em linha reta da sede atual` : 'sem limite adicional de deslocamento'}.</p>}
        </section>

        <details open><summary>Quais lojas e meses entram no cálculo?</summary><div>
          <p>Entram as lojas <strong>Tradicional e Ilha ativas na competência analisada</strong>, dentro dos filtros e do acesso do usuário. Apenas as gerências selecionadas participam da redistribuição.</p>
          <p>A produção usa a mesma fonte do Mapa de Produção. A média mensal é <strong>(produção do primeiro mês + produção do segundo mês) ÷ 2</strong>{settings.periods?.length ? `, usando ${settings.periods.map(period).join(' e ')}` : ', usando os dois meses anteriores ao mês atual'}.</p>
          <p>Um mês sem registro contribui com zero, com observação no resultado. Se faltar a produção de uma competência inteira, fica disponível apenas o critério Lojas ativas.</p>
        </div></details>

        <details open><summary>O que significa cada critério de equilíbrio?</summary><div>
          <ul><li><strong>Lojas ativas:</strong> procura aproximar a quantidade de lojas por gerente.</li>
            <li><strong>Crédito:</strong> equilibra o valor médio mensal em reais e a quantidade de lojas boas nesse produto.</li>
            <li><strong>Transações de negócio e contábeis:</strong> equilibram os volumes médios mensais e a quantidade de lojas boas de cada critério.</li>
            <li><strong>Ativos no ponto de equilíbrio:</strong> conta as lojas que atingiram pelo menos {ACCOUNTING_BREAK_EVEN_TARGET} transações contábeis <strong>ou</strong> {BUSINESS_BREAK_EVEN_TARGET} de negócio em cada mês. Depois tira a média dos dois meses: uma loja que atingiu em um mês contribui com 0,5; nos dois, com 1.</li></ul>
          <p><strong>Loja boa (P75)</strong> tem produção positiva igual ou superior ao percentil 75 das lojas participantes com produção positiva. Empates entram. Esse corte não é usado no critério de ponto de equilíbrio.</p>
          <p>Baixa produção, sozinha, não comprova necessidade de atenção; é um indicador para apoiar a análise da carteira.</p>
          <p><strong>Equilíbrio automático de lojas:</strong> todas as simulações recebem um reforço moderado para evitar carteiras muito pequenas ou grandes, mesmo sem selecionar Lojas ativas. A referência é o total de lojas elegíveis dos participantes dividido pelos gerentes mantidos, considerando todas as regiões selecionadas. A faixa orientativa vai de 80% a 120% dessa média; lojas sem coordenadas ou fora das distâncias continuam nas quantidades, e agências compartilhadas ficam fora.</p>
          <p>Essa preferência soma uma penalização suave aos critérios existentes, preservando produção e proximidade das lojas importantes. Fora da faixa não significa erro: a busca apresenta a proposta válida encontrada e identifica os desvios no resumo e no Excel. Não exige igualdade perfeita nem comprova que um equilíbrio maior seja impossível.</p>
        </div></details>

        <details><summary>Como ajustar prioridade e preservação da carteira?</summary><div>
          <p><strong>Prioridade:</strong> perto de 0%, a busca favorece proximidade; perto de 100%, favorece o equilíbrio dos critérios selecionados. Não representa uma meta garantida de melhoria.</p>
          <p><strong>Preservar carteira atual:</strong> valores maiores penalizam mais as trocas de responsável. Esse ajuste é uma preferência; não bloqueia uma transferência necessária para respeitar os limites.</p>
          <p>O simulador testa transferências e trocas de <strong>agências inteiras, com todas as suas lojas</strong>. Vínculos compartilhados ficam fora da redistribuição. Os mesmos dados e ajustes produzem a mesma proposta; a busca pode manter a carteira atual e não garante a melhor combinação possível.</p>
        </div></details>

        <details><summary>Como são calculados o raio e a mudança de sede?</summary><div>
          <p>As distâncias são <strong>em linha reta, da sede até cada loja</strong>. Não representam trajetos rodoviários. Média é a soma das distâncias consideradas dividida pelo número dessas lojas; máxima e mínima são os extremos desse mesmo conjunto.</p>
          <p>Na troca de sede, o mapa, as listas e as exportações usam a distância de carro. Se a rota não estiver disponível, usam a distância em linha reta entre a sede atual e a proposta, identificada como “linha reta”.</p>
          <p>Raio em branco é orientativo: a maior distância pode aumentar. Um raio preenchido é obrigatório para todas as lojas com coordenadas consideradas, independentemente da produtividade.</p>
          <p><strong>Proximidade produtiva:</strong> para cada produto selecionado, divide a produção positiva da loja pelo total positivo daquele produto. Os produtos contribuem igualmente, sem misturar reais com transações diretamente. A distância recebe 95% desse peso normalizado e 5% de peso uniforme para que lojas de baixa produção continuem consideradas. Lojas ativas participa do equilíbrio de quantidades, mas não dilui o peso produtivo da distância. Se não houver produto com produção positiva, todas as lojas têm peso igual.</p>
          <p><strong>Permitir mudar a sede</strong> sugere uma agência da carteira resultante para aproximar o gerente das lojas mais produtivas. Os raios médios e máximos tradicionais continuam mostrando todas as distâncias consideradas; a média ponderada pela produção mostra a proximidade priorizada pela busca.</p>
          <p><strong>Distância máxima da troca:</strong> opcional e em linha reta entre a sede atual cadastrada e a agência sugerida. Em branco, mantém o comportamento anterior; 0 permite apenas a mesma localização. O limite vale também durante a redução da equipe e sempre usa a sede original, sem acumular deslocamentos entre etapas. Ele é separado do raio sede → lojas e das rotas de carro exibidas no mapa. Se impedir o tamanho de equipe solicitado, o sistema informa que não encontrou solução.</p>
        </div></details>

        <details><summary>O que acontece com as coordenadas suspeitas?</summary><div>
          <p>A análise sinaliza uma pequena minoria muito isolada da concentração da carteira. Exige pelo menos 20 lojas com posição válida e preserva o conjunto quando os candidatos ultrapassam 10% da carteira. Havendo agências com posição válida, o ponto também precisa estar a mais de 100 km de todas elas.</p>
          <p>Ligando a opção, <strong>as mesmas lojas ficam fora das distâncias antes e depois</strong>, inclusive do limite de raio e da avaliação da sede. Quantidades, produção e posições no mapa continuam completas. Desligando, os pontos voltam aos cálculos.</p>
          <p>São suspeitas para revisão, não erros confirmados. O município cadastrado não é tratado como prova de localização. Clique no texto ou ícone da opção para revisar a lista e filtrar as lojas no mapa.</p>
          <details><summary>Detalhe do limiar de isolamento</summary><div><p>Calcula o centro mediano das posições e as distâncias a esse centro. O limiar é o maior entre 100 km, Q3 + 3 × IQR, mediana + 6 × 1,4826 × MAD e 3 × mediana. IQR mede a dispersão da metade central das distâncias; MAD é a mediana dos desvios absolutos em relação à mediana.</p></div></details>
        </div></details>

        <details><summary>Como funciona a redução de gerências?</summary><div>
          <p>Informe o máximo de gerentes ou a redução percentual da equipe. O percentual é convertido em um inteiro, arredondando a equipe restante para baixo e preservando pelo menos 1 gerente. Exemplo: 46 gerentes com redução de 10% gera alvo de 41, redução efetiva de 10,9%. Isso não significa ganho de produtividade.</p>
          <p>A busca transfere agências inteiras entre Gestões e tenta atingir o tamanho solicitado. Não há mínimo por Gestão nem teto obrigatório de lojas. A quantidade de lojas e os produtos selecionados continuam sendo critérios de equilíbrio. A média global e a faixa orientativa são recalculadas a cada redução; ficar fora da faixa não bloqueia a redução. Um raio explicitamente informado e as proteções de vínculos compartilhados continuam valendo.</p>
          <p>Alguns cenários podem ser inviáveis com o raio informado ou com gerências que possuem vínculos compartilhados. Nesses casos, a aplicação informa o impedimento; não elimina lojas nem apresenta uma equipe maior como se tivesse atingido o alvo.</p>
        </div></details>

        <details><summary>Como interpretar o índice e o resultado?</summary><div>
          <p>O índice varia de 0 a 100. Valores maiores indicam cargas mais parecidas nos critérios escolhidos; não comprovam capacidade de atendimento. Um grupo com um único gerente teria índice 100, por isso é necessário analisar também a carga de lojas e as distâncias de cada carteira.</p>
          <p>O cálculo usa a média do índice de Jain das dimensões selecionadas: <code>100 × (soma das cargas)² ÷ (número de gerentes × soma dos quadrados das cargas)</code>. Sem carga, a dimensão não diferencia as carteiras.</p>
          <p>Com transferências entre Gestões, o índice compara globalmente os gerentes participantes que permanecem na proposta. As dimensões continuam sendo os critérios selecionados, incluindo volume e quantidade de lojas boas de cada produto.</p>
          <p>Compare os valores atuais e simulados por gerente, as agências recebidas e cedidas e as lojas consideradas nas distâncias. O mapa é uma prévia temporária; o Excel registra os parâmetros, as movimentações e os pontos sinalizados para revisão.</p>
        </div></details>
      </div>
      <footer><DialogClose asChild><button type="button">Voltar ao simulador</button></DialogClose></footer>
    </DialogContent>
  </Dialog>;
}
