# Multiplicadores, funcionários e consultores

A base local de 29/12/2026 contém **396 registros sintéticos**. As quatro fotos descrevem a estrutura e as distribuições, sem listar os códigos individuais ou os cadastros de origem. Os códigos, nomes, empresas, endereços, CEPs e vínculos são fictícios. Os pontos foram gerados nas proximidades das coordenadas municipais de `TESTE.dbo.MUNICIPIOS_COORDENADAS`. Servem para simular o mapa e não identificam endereços reais.

| Sigla | Tabela em `TESTE.dbo` | Linhas | Colunas | Uso |
|---|---|---:|---:|---|
| MULTI | `TB_COORD_MULTIPLICADOR` | 22 | 12 | Cadastro de sedes, com chave primária `COD_MULT` |
| FUNC | `TB_COORD_MULTIPLICADOR_FUNCIONARIOS` | 207 | 14 | Funcionários, incluindo as exceções da referência |
| CONSUL | `TB_COORD_CONSULTOR` | 167 | 16 | Consultores agrupados por `COD_EMPRESA` |

## Correspondentes do Bradesco

Em `DATALAKE.dbo.DL_BRADESCO_EXPRESSO`, a coluna nova `COD_MULT INT NULL` liga 44 das 25.000 lojas aos 22 multiplicadores. **24.956 lojas ficaram com o campo nulo**. A cópia `TESTE.dbo.SIM_LOJAS_ANTES_COD_MULT` contém as 25.000 linhas e as 22 colunas anteriores à alteração. A comparação dos dados anteriores não encontrou diferenças.

Como o tamanho da amostra ficou em aberto, foram escolhidas duas lojas por sede. Entraram lojas do mesmo município e UF, com tablet instalado, sem data de encerramento no Bacen e com coordenadas válidas em `TESTE.dbo.TB_COORD_BE_IGOR`. Cada loja concorreu para a sede mais próxima no município. De cada grupo foram escolhidas as duas lojas mais próximas, com desempate pela menor chave. A maior distância obtida foi de 4,65 km. Nenhuma loja recebeu código sem cadastro.

| COD_MULT | Sede | Linhas em FUNC | CHAVE_LOJA 1 | CHAVE_LOJA 2 |
|---:|---|---:|---:|---:|
| 17 | São Luís/MA | 22 | 24002 | 24090 |
| 24 | Fortaleza/CE | 20 | 23147 | 23205 |
| 31 | Recife/PE | 15 | 22254 | 22287 |
| 38 | Belo Horizonte/MG | 13 | 10222 | 11436 |
| 49 | Salvador/BA | 12 | 20438 | 20686 |
| 51 | Belém/PA | 11 | 23481 | 23522 |
| 63 | São Paulo/SP | 11 | 5253 | 10061 |
| 68 | Rio de Janeiro/RJ | 10 | 13687 | 14487 |
| 74 | João Pessoa/PB | 10 | 24126 | 24177 |
| 83 | Palmas/TO | 9 | 24654 | 24676 |
| 94 | Imperatriz/MA | 9 | 24000 | 24116 |
| 102 | Uberlândia/MG | 9 | 10993 | 11622 |
| 115 | Feira de Santana/BA | 8 | 20413 | 20613 |
| 121 | Florianópolis/SC | 7 | 19653 | 20228 |
| 129 | Manaus/AM | 7 | 24903 | 24912 |
| 134 | Campinas/SP | 6 | 257 | 8885 |
| 141 | Maracanaú/CE | 6 | 23146 | 23214 |
| 153 | Vitória da Conquista/BA | 5 | 20247 | 20949 |
| 162 | Cuiabá/MT | 4 | 22883 | 22937 |
| 177 | Maceió/AL | 4 | 24529 | 24563 |
| 183 | Curitiba/PR | 3 | 18519 | 19232 |
| 194 | São Paulo/SP | 1 | 1444 | 5268 |
| 199 | Sem cadastro, somente em FUNC | 5 | — | — |

### Consulta das lojas vinculadas

Use o código para buscar o nome oficial do multiplicador. A consulta preserva uma linha por loja e permite identificar um vínculo sem cadastro pelo nome nulo.

```sql
SELECT s.CHAVE_LOJA, s.NOME_LOJA, s.MUNICIPIO, s.UF,
       s.COD_MULT, m.NOME_MULT, m.RESPONSAVEL
FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO AS s
LEFT JOIN TESTE.dbo.TB_COORD_MULTIPLICADOR AS m
    ON m.COD_MULT = s.COD_MULT
WHERE s.COD_MULT IS NOT NULL
ORDER BY s.COD_MULT, s.CHAVE_LOJA;
```

## Rede de parceiros no mapa

O mapa inicia a consulta de parceiros em segundo plano após a autenticação. Os dados ficam em cache por usuário, perfil, hierarquia e agência, com validade de cinco minutos. Abrir o menu durante a carga reaproveita a requisição em andamento. Os marcadores só aparecem ao ativar os níveis desejados.

Passe o mouse sobre o botão de rede abaixo da busca para escolher os níveis. As letras M, F e C aparecem em todos os níveis de zoom. Clique no marcador para abrir o card. Quando houver sobreposição, use as setas no rodapé para percorrer os registros.

Por padrão, cada nível tem uma cor única. Ative **Colorir por multiplicador** para identificar cada sede e seus funcionários pela mesma cor. A cor permanece ao filtrar o mapa ou ocultar a camada de sedes. Registros sem multiplicador cadastrado mantêm a cor do nível.

Ao selecionar o multiplicador ou um funcionário vinculado, o mapa destaca a área do multiplicador. Ela reúne os municípios das lojas autorizadas pelo código IBGE de `CD_MUNIC`, considerando o total de lojas. O contorno une municípios vizinhos e mantém separados os territórios descontínuos. O botão de olho no card oculta ou restaura a área sem mudar o zoom. Ele só aparece quando há uma área mapeada.

No mapa comercial, o clique também ativa as lojas e agências da carteira. Cada agência aparece uma vez e apenas as lojas vinculadas ao multiplicador entram na camada, respeitando os tipos de loja selecionados. Use **Ver pontos** para aproximar os marcadores e **Visão geral** para retornar ao enquadramento completo. Os botões de lojas e de agências controlam cada camada separadamente. Fechar o card restaura as camadas anteriores.

O endpoint autenticado `GET /api/map/parceiros` usa o vínculo entre `COD_MULT`, a loja e `COD_AG_LOJA`. A consulta aplica os filtros de gerência de área, coordenação, supervisão e agência em `MESU.dbo.CONS_DISTRIBUICAO_ENTIDADES`, junto com o escopo da sessão. Os cards de multiplicadores e funcionários somam as lojas de todas as agências autorizadas sem listar as agências. Como no card de supervisão, o total inclui todos os tipos de loja. São ativas as lojas Tradicional e Ilha com `QTD_ATIVOS > 0` no mês anterior. Se não houver dados para o mês, o card mostra um traço.

Na visão geral do administrador há 22 multiplicadores, 171 funcionários e 167 consultores. O mapa omite 35 funcionários sem coordenadas e mostra a duplicata integral uma única vez. Como os consultores e os funcionários do código 199 não têm vínculo com agência nesta carga, eles aparecem apenas na visão administrativa sem filtro comercial. A seleção de estado ou município restringe os pontos pelas coordenadas.

Para conferir o isolamento de acesso na amostra local, execute `rtk node scripts/validate-partner-map-sql.mjs`.

## Dicionário das três tabelas

Cada célula traz **posição da coluna · distintos não nulos / linhas nulas**. O traço indica coluna ausente. A conferência dos textos usa comparação binária para preservar diferenças de caixa e acentuação.

| Coluna | Tipo SQL | MULTI | FUNC | CONSUL |
|---|---|---|---|---|
| COD_MULT | INT | 1 · 22/0 | 3 · 23/0 | 4 · 0/167 |
| NOME_MULT | NVARCHAR(255) | 2 · 22/0 | 5 · 22/0 | — |
| RESPONSAVEL | NVARCHAR(255) | 3 · 22/0 | — | — |
| TIPO | NVARCHAR(50) | — | 1 · 1/0 | 1 · 1/0 |
| NOME | NVARCHAR(255) | — | 2 · 206/0 | 3 · 167/0 |
| MULTIPLICADOR_ES | NVARCHAR(255) | — | 4 · 21/0 | 5 · 0/167 |
| ID_NA_FONTE | INT | — | — | 2 · 164/3 |
| COD_EMPRESA | INT | — | — | 6 · 79/0 |
| RAZAO_SOCIAL | NVARCHAR(255) | — | — | 7 · 79/0 |
| ENDERECO | NVARCHAR(255) | 4 · 22/0 | 6 · 162/35 | 8 · 152/9 |
| NUMERO | NVARCHAR(20) | 5 · 22/0 | 7 · 128/56 | 9 · 127/9 |
| COMPLEMENTO | NVARCHAR(100) | 6 · 11/9 | 8 · 0/207 | 10 · 23/140 |
| BAIRRO | NVARCHAR(100) | 7 · 21/0 | 9 · 0/207 | 11 · 133/9 |
| MUNICIPIO | NVARCHAR(100) | 8 · 21/0 | 10 · 125/36 | 12 · 124/0 |
| UF | NVARCHAR(2) | 9 · 15/0 | 11 · 23/36 | 13 · 22/0 |
| CEP | NVARCHAR(9) | 10 · 22/0 | 12 · 111/82 | 14 · 147/11 |
| LATITUDE | FLOAT | 11 · 22/0 | 13 · 161/35 | 15 · 161/0 |
| LONGITUDE | FLOAT | 12 · 22/0 | 14 · 161/35 | 16 · 161/0 |

## Regras reproduzidas das fotos

**MULTI.** Os 22 códigos não sequenciais vão de 17 a 194. Há 22 responsáveis, 21 combinações de município e UF, 22 pares de coordenadas e nenhuma duplicata. Só o complemento admite nulos. Há 19 empresas em caixa alta, 21 números compostos de dígitos e um `S/N`. Os endereços têm entre 37 e 89 caracteres.

**FUNC.** O tipo é `Funcionário`. Há 206 nomes distintos, uma duplicata integral e nenhum identificador individual. O código 199 aparece em cinco linhas sem cadastro em MULTI, por isso não foi imposta chave estrangeira. O nome da empresa diverge do cadastro em 92 linhas de 12 códigos, mesmo ignorando caixa. O código 24 tem duas grafias de empresa. Dois dos 21 nomes de `MULTIPLICADOR_ES` são compartilhados por dois códigos cada. Quatro linhas coincidem com o responsável após normalizar caixa e acentos.

Das 166 linhas com UF e código cadastrado, 136 têm a mesma UF da sede. Há 172 linhas com coordenadas e 161 pares distintos. Nas 167 com sede e coordenadas, a distância em linha reta tem primeiro quartil de 16,99 km, mediana de 208 km, terceiro quartil de 385,98 km e máximo de 3.893,97 km. Bairro e complemento ficam nulos em todas as linhas.

| Linhas FUNC | Endereço | Número | Município e UF | CEP | Coordenadas |
|---:|---|---|---|---|---|
| 110 | Sim | Sim | Sim | Sim | Sim |
| 40 | Sim | Sim | Sim | Não | Sim |
| 14 | Sim | Não | Sim | Sim | Sim |
| 7 | Sim | Não | Sim | Não | Sim |
| 1 | Sim | Sim | Não | Sim | Sim |
| 35 | Não | Não | Não | Não | Não |

**CONSUL.** O tipo é `Consultor`. Os nomes foram gerados de forma independente dos funcionários. Os 167 nomes são distintos. `COD_MULT` e `MULTIPLICADOR_ES` ficam nulos em todas as linhas. Os 164 IDs preenchidos vão de 1 a 1.071. Cada código de empresa, entre 1 e 116, identifica uma única razão social. Há 32 razões sociais iniciadas por número. Das 79 empresas, 73 atuam em uma UF, cinco em duas e uma em seis.

Há 57 empresas com um consultor, 13 com dois, duas com cinco e uma de cada tamanho restante (3, 4, 7, 8, 9, 15 e 28). Município, UF e coordenadas estão presentes nas 167 linhas, com 161 pares distintos. O número do endereço contém apenas dígitos em 143 linhas e texto em outras 15. Os nove ausentes são nulos.

| Linhas CONSUL | Endereço | Número | Complemento | Bairro | CEP |
|---:|---|---|---|---|---|
| 130 | Sim | Sim | Não | Sim | Sim |
| 26 | Sim | Sim | Sim | Sim | Sim |
| 9 | Não | Não | Não | Não | Não |
| 1 | Sim | Sim | Não | Sim | Não |
| 1 | Sim | Sim | Sim | Sim | Não |

## Execução e conferência

Os dois scripts foram aplicados no SQL Server local. Execute-os em `TESTE`, sem transação aberta, nesta ordem.

1. [20_multiplicadores_consultores.sql](../create_table/20_multiplicadores_consultores.sql) contém os dados sintéticos e a validação. Se as três tabelas já existirem, apenas confere a carga. Se existir só parte do conjunto, interrompe a execução.
2. [21_correspondentes_cod_mult.sql](../create_table/21_correspondentes_cod_mult.sql) calcula a amostra, faz o backup e adiciona a coluna quando ausente. Se a coluna existir, apenas compara os vínculos com a seleção atual. Alterações posteriores nas lojas ou sedes podem gerar divergências na revalidação.

```powershell
rtk proxy sqlcmd -S . -E -C -d TESTE -b -i create_table/20_multiplicadores_consultores.sql
rtk proxy sqlcmd -S . -E -C -d TESTE -b -i create_table/21_correspondentes_cod_mult.sql
```

Cada script tem transação própria e desfaz suas alterações em caso de falha. O segundo bloqueia a tabela de lojas durante a conferência. O backup registra a situação anterior à inclusão da coluna. Restaurar a tabela inteira sobrescreveria mudanças posteriores.
