# Desempenho e diagnóstico do mapa

O carregamento inicial pré-aquece os workers e busca apenas o estilo selecionado.
Estilos com imports (Standard/Bradesco) são resolvidos diretamente pelo GL JS.
Os estilos compatíveis continuam usando o cache de JSON e a deduplicação de fetch.

O contorno e a máscara usam a mesma tolerância de simplificação nos tiles. Os
arquivos do IBGE permanecem intactos e a máscara fixa de segurança mantém sua
configuração original. A geometria integral continua sendo carregada a partir do
zoom 6, sem trocar de volta durante o afastamento.

Todas as escritas nas fontes gerenciadas pelo MapComponent passam por
`setMapSourceData`. O cache pertence à instância de fonte e é reiniciado na troca
de mapa/estilo. Polígonos devem ser imutáveis; alterações de geometria precisam de
uma nova referência. Propriedades e coordenadas de pontos são comparadas por valor.
Não chamar `source.setData` diretamente nessas fontes: isso invalidaria o cache.

No console do navegador:

```js
window.__MAP_DIAGNOSTICS__.snapshot()
```

O snapshot contém tempos até load, primeiro idle e retirada da cobertura do mapa,
falhas por fonte/mensagem e contadores de atualizações feitas/evitadas. A duração
inclui a resolução inicial do estilo. Há também contagens de coordenadas por fonte
GeoJSON para localizar geometrias grandes. Os registros ficam apenas na memória,
limitados a cinco inicializações, cem fontes e cinquenta grupos de erro; URLs são
retidas sem query string e tokens são removidos. Não há envio de telemetria.

Os números de coordenadas não equivalem aos vértices finais da GPU. O aviso
`Max vertices per segment` pode vir também de fontes importadas do basemap. Para
isolar, reproduzir com basemap vazio e ativar uma fonte de cada vez; se o aviso
ocorrer só no estilo remoto, investigar o estilo no Mapbox Studio.

```sh
npm run audit:map-geometry
npm run test:map-optimizations
npm run test:map-optimizations-ui
```

A auditoria compara a maior geometria por tile nos zooms 0, 4, 6 e 8 para o
contorno, máscara e fallback locais. Não comprova a disponibilidade da Mapbox nem
o funcionamento na rede corporativa.

O teste de navegador requer Playwright e pngjs disponíveis no ambiente. Também
aceita o caminho de `playwright/index.mjs` como argumento, para usar um runtime
externo sem adicionar dependências à aplicação. As imagens e o relatório ficam
em `.map-optimizations.local/` (ignorado pelo Git).

Na validação com GL JS 3.13, o contorno integral com tolerância zero gerou quatro
avisos de excesso de vértices (incluindo `bucket requested 326840`, como na foto).
Com a tolerância compartilhada, os mesmos cenários não geraram avisos. A maior
diferença visual medida foi 0,801% dos pixels no contorno da visão nacional; na
máscara foi 0,106%. Esses números se referem aos cenários locais do teste, sem
basemap remoto.
