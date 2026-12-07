# Mapa Comercial

Aplicação para visualização interativa da estrutura comercial por hierarquias.

## Documentação do simulador

- [Guia técnico de redistribuição e organização de carteiras](documentacao/simulador-carteiras-guia-tecnico.md): fontes, fórmulas, parâmetros, restrições, Workers, mapas, Excel e manutenção para desenvolvedores e assistentes de IA.
- [Jornada de simulação do Território de Atuação](documentacao/simulacao-territorio.md): operação da interface e verificações.

## Desenvolvimento

Requer Node.js e npm.

```sh
npm install
npm run dev
```

## Tecnologias

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## Agências INSS

[Fluxo de bases SQL, coletor independente e camada INSS no mapa](documentacao/inss-integracao.md).
Os objetos usam `TESTE.dbo`; os scripts SQL estão em `create_table`. A atualização
é executada por comando, sem agendamento criado nesta entrega.
