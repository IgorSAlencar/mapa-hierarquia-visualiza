# Teste da fonte pública de agências INSS

Registro do piloto inicial. A implementação posterior, o fluxo de bases SQL e
os comandos de carga estão em [Integração INSS](inss-integracao.md).

Piloto executado em 07/12/2026. Não importa `.env`, não conecta ao SQL Server,
não altera o mapa e não agenda tarefas. Usa somente GET sem autenticação.

## Execução

```powershell
rtk proxy node --test scripts/lib/inssPublicSource.test.mjs
rtk proxy node scripts/test-inss-public-source.mjs --ufs=MS,SP,AM,PE,RS
```

O padrão consulta três UFs. O limite é cinco UFs, um município de cada,
sete requisições no total (catálogo, planilha, cinco municípios), intervalo
de 1,5 segundo e timeout de 15 segundos por requisição. Não há repetição
automática. Erros HTTP, incluindo 401, 403 e 429, interrompem o teste.
Destinos HTTPS têm lista de hosts permitidos, redirects são recusados e
respostas têm limite de tamanho. Não há contorno de autenticação ou captcha.

Os resultados ficam em `tmp/inss-public-pilot-<data>.local/`:

- `report.json`: fontes, competência, hashes SHA-256, amostra, rejeições e limitações.
- `agencies.json`: unidades validadas, sem nomes dos titulares.
- `agencies.geojson`: pontos para inspeção cartográfica, em longitude/latitude.

Consulte `complete` e `error` no relatório antes de usar a amostra. Um relatório
incompleto pode conter resultados parciais e não deve substituir uma base anterior.

## Fontes e resultado observado

O [catálogo oficial](https://dadosabertos.inss.gov.br/api/3/action/package_search?q=perfil%20unidades&rows=10)
publicou o arquivo Perfil das Unidades Novembro 2026, com 1.586 códigos únicos.
A competência vem do nome do recurso; a data de alteração do catálogo não é
tratada como data de atualização de cada agência. O arquivo não traz latitude,
longitude nem campo explícito de situação operacional.

A tela [Encontre uma Agência](https://meu.inss.gov.br/aberto/localizador-aps)
usa consultas públicas `localizadorApsServices/buscaMunicipio/{codigo}` e
`localizadorApsServices/buscaAps/{codigo}` no host
`vip-pmeuinss-api.inss.gov.br`. Essas consultas retornaram coordenadas, endereço
e horários sem login. Não foi validado contrato de API pública estável ou SLA.

Na execução com cinco UFs, Aquidauana/MS, Dois Córregos/SP, Itacoatiara/AM,
Goiana/PE e Santana do Livramento/RS retornaram uma agência cada. Todos os cinco
códigos coincidiram com a unidade selecionada no catálogo e apresentaram
coordenadas numericamente válidas dentro dos limites aproximados do Brasil.
Isso não verifica a precisão da posição no terreno. O teste exploratório em
Campo Grande/MS também retornou três unidades com coordenadas.

O usuário mencionou aproximadamente 1.422 agências ativas no Aposenta.br.
Ao conferir o [mapa desse site](https://aposentabr.com/mapa-do-inss/), a página
apresentava 1.446 agências em 1.241 municípios. A metodologia cita Perfil das
unidades, referência 2026, mas não identifica a competência mensal do arquivo
nem apresenta um critério explícito de validação ativa/inativa. O rodapé informa
conteúdo atualizado em julho de 2026. Não é possível atribuir a diferença para
novembro exclusivamente a fechamentos, aberturas ou inatividade.

A [página institucional do INSS](https://www.gov.br/inss/pt-br/acesso-a-informacao/institucional/institucional)
informa mais de 1.500 unidades em funcionamento. São evidências com critérios
distintos; a amostra, o site independente e o cadastro mensal não determinam
por si um total nacional ativo verificado unidade a unidade.

## Integração proposta, ainda não ativada

1. Consultar no servidor, com cache e atualização periódica de baixa frequência;
   definir a frequência e a abrangência após validar condições de uso da fonte.
2. Manter uma base INSS separada, identificada por `inss:<código de oito dígitos>`.
   Preservar zeros à esquerda. O `COD_AG` existente representa agências bancárias
   e não deve ser usado como chave de vínculo INSS. O código municipal da fonte
   é previdenciário e não deve ser interpretado como código IBGE.
3. Guardar fonte, competência, data de coleta e último resultado válido.
   Comparar inclusões, mudanças e ausências em uma área de preparação antes
   de publicar no mapa. Em falha, manter o último resultado válido.
4. Tratar coordenadas ausentes ou inválidas como pendência. A consulta municipal
   pode incluir cidades vizinhas; filtrar pelo código municipal retornado.
5. Usar `listedInPublicLocator: true` e `operatingStatus: unconfirmed` até
   encontrar fonte que confirme explicitamente a situação operacional.
   Horário informado ou presença no localizador não comprovam atividade atual.
   Ausência, erro ou coordenada inválida nunca devem inativar/excluir uma unidade.

Nenhuma rotina nacional de coleta, sincronização ou escrita foi habilitada.
