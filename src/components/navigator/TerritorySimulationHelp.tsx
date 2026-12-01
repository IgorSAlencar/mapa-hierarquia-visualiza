import { CircleHelp } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { simulationMetricLabels, type SimulationMetric } from '@/lib/territorySimulation';
import { ACCOUNTING_BREAK_EVEN_TARGET, BUSINESS_BREAK_EVEN_TARGET } from '../../../shared/storeBreakEven.js';
import './TerritorySimulationHelp.css';

interface Props {
  settings: {
    periods?: number[]; metrics: SimulationMetric[]; priority: number; preserve: number; radius: string;
    relocate: boolean; reduceManagers: boolean; minimumManagers: number | null; maximumManagers: number | null; tolerance: string; ignoreOutliers: boolean;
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
          <dl><div><dt>Equilíbrio</dt><dd>{settings.priority}%</dd></div><div><dt>Preservar carteira</dt><dd>{settings.preserve}%</dd></div><div><dt>Raio máximo</dt><dd>{settings.radius.trim() ? `${settings.radius} km` : 'Maior distância atual'}</dd></div></dl>
          <p>Sede: {settings.relocate ? 'pode mudar' : 'mantida'} · Redução de gerências: {settings.reduceManagers ? `permitida, mínimo ${settings.minimumManagers ?? 'automático'}, máximo ${settings.maximumManagers ?? 'não informado'}, tolerância ${settings.tolerance || 'não informada'}%` : 'desligada'} · Coordenadas suspeitas: {settings.ignoreOutliers ? 'fora das distâncias' : 'incluídas nas distâncias'}.</p>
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
        </div></details>

        <details><summary>Como ajustar prioridade e preservação da carteira?</summary><div>
          <p><strong>Prioridade:</strong> perto de 0%, a busca favorece proximidade; perto de 100%, favorece o equilíbrio dos critérios selecionados. Não representa uma meta garantida de melhoria.</p>
          <p><strong>Preservar carteira atual:</strong> valores maiores penalizam mais as trocas de responsável. Esse ajuste é uma preferência; não bloqueia uma transferência necessária para respeitar os limites.</p>
          <p>O simulador testa transferências e trocas de <strong>agências inteiras, com todas as suas lojas</strong>. Vínculos compartilhados ficam fora da redistribuição. Os mesmos dados e ajustes produzem a mesma proposta; a busca pode manter a carteira atual e não garante a melhor combinação possível.</p>
        </div></details>

        <details><summary>Como são calculados o raio e a mudança de sede?</summary><div>
          <p>As distâncias são <strong>em linha reta, da sede até cada loja</strong>. Não representam trajetos rodoviários. Média é a soma das distâncias consideradas dividida pelo número dessas lojas; máxima e mínima são os extremos desse mesmo conjunto.</p>
          <p>Se o campo de raio ficar vazio, o limite é a maior distância atual dos participantes, já com o tratamento de coordenadas escolhido. A proposta precisa respeitar esse limite.</p>
          <p><strong>Permitir mudar a sede</strong> autoriza sugerir uma agência da carteira resultante como sede, buscando reduzir distâncias sem ultrapassar o raio. Agências com lojas sem coordenadas permanecem com o responsável e a sede atuais.</p>
        </div></details>

        <details><summary>O que acontece com as coordenadas suspeitas?</summary><div>
          <p>A análise sinaliza uma pequena minoria muito isolada da concentração da carteira. Exige pelo menos 20 lojas com posição válida e preserva o conjunto quando os candidatos ultrapassam 10% da carteira. Havendo agências com posição válida, o ponto também precisa estar a mais de 100 km de todas elas.</p>
          <p>Ligando a opção, <strong>as mesmas lojas ficam fora das distâncias antes e depois</strong>, inclusive do limite de raio e da avaliação da sede. Quantidades, produção e posições no mapa continuam completas. Desligando, os pontos voltam aos cálculos.</p>
          <p>São suspeitas para revisão, não erros confirmados. O município cadastrado não é tratado como prova de localização. Clique no texto ou ícone da opção para revisar a lista e filtrar as lojas no mapa.</p>
          <details><summary>Detalhe do limiar de isolamento</summary><div><p>Calcula o centro mediano das posições e as distâncias a esse centro. O limiar é o maior entre 100 km, Q3 + 3 × IQR, mediana + 6 × 1,4826 × MAD e 3 × mediana. IQR mede a dispersão da metade central das distâncias; MAD é a mediana dos desvios absolutos em relação à mediana.</p></div></details>
        </div></details>

        <details><summary>Como funciona a redução de gerências?</summary><div>
          <p>Quando habilitada, a busca pode absorver gerências dentro da <strong>mesma Ger. Gestão</strong>, transferindo integralmente suas agências. Mantém ao menos uma gerência por Gestão e respeita as gerências protegidas, os vínculos compartilhados e o raio.</p>
          <p>Uma gerência protegida não é absorvida, mas ainda pode receber ou ceder agências durante o equilíbrio das carteiras.</p>
          <p>A referência é <strong>total de lojas da Ger. Gestão no escopo ÷ gerências que permanecerem</strong>. As gerências não participantes continuam contadas, com suas carteiras fixas.</p>
          <p>O limite por gerente é essa média acrescida da tolerância, arredondado para cima. Exemplo: 1.000 lojas ÷ 5 gerências = 200; com 20% de tolerância, o teto é 240 lojas. A média é recalculada após cada redução.</p>
          <p><strong>Mínimo e máximo são opcionais</strong> e contam apenas os participantes selecionados. Sem preencher, a busca tenta reduzir até onde for viável. O mínimo é um piso: pode manter mais gerências se não encontrar outra redução.</p>
          <p>Com máximo informado, a busca para ao atingir esse teto, preservando a maior equipe dentro dele. O mínimo não pode ser maior que o máximo. Se não encontrar uma proposta dentro do teto respeitando os outros critérios, a simulação informa que o limite não foi atingido, em vez de apresentar uma quantidade maior como válida.</p>
        </div></details>

        <details><summary>Como interpretar o índice e o resultado?</summary><div>
          <p>O índice varia de 0 a 100. Valores maiores indicam cargas mais parecidas nos critérios escolhidos; não comprovam capacidade de atendimento. Um grupo com um único gerente teria índice 100, por isso os limites de lojas e distância continuam importantes.</p>
          <p>O cálculo usa a média do índice de Jain das dimensões selecionadas: <code>100 × (soma das cargas)² ÷ (número de gerentes × soma dos quadrados das cargas)</code>. Sem carga, a dimensão não diferencia as carteiras.</p>
          <p>Com redução habilitada, o equilíbrio é comparado entre pares da mesma Ger. Gestão e combinado com pesos fixos de lojas por Gestão. Assim, Gestões de tamanhos diferentes não precisam ter a mesma média.</p>
          <p>Compare os valores atuais e simulados por gerente, as agências recebidas e cedidas e as lojas consideradas nas distâncias. O mapa é uma prévia temporária; o Excel registra os parâmetros, as movimentações e os pontos sinalizados para revisão.</p>
        </div></details>
      </div>
      <footer><DialogClose asChild><button type="button">Voltar ao simulador</button></DialogClose></footer>
    </DialogContent>
  </Dialog>;
}
