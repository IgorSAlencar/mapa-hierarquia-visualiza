-- SQL Server local. Execute em TESTE, sem transação aberta.
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() <> 'TESTE' OR HOST_NAME() <> CONVERT(nvarchar(128),SERVERPROPERTY('MachineName')) OR @@TRANCOUNT <> 0
    THROW 51000, N'Use o banco TESTE local em sessão sem transação.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    -- Carga única. Havendo as três tabelas, apenas validar.
    DECLARE @existentes int = (
        SELECT COUNT(*) FROM sys.tables WHERE schema_id = SCHEMA_ID('dbo')
        AND name IN ('TB_COORD_MULTIPLICADOR','TB_COORD_MULTIPLICADOR_FUNCIONARIOS','TB_COORD_CONSULTOR')
    );
    IF @existentes NOT IN (0,3)
        THROW 51001, N'Conjunto parcial encontrado. Nenhuma tabela foi substituída.', 1;

    IF @existentes = 0
    BEGIN
        CREATE TABLE dbo.TB_COORD_MULTIPLICADOR (
            COD_MULT INT NOT NULL PRIMARY KEY,
            NOME_MULT NVARCHAR(255) NOT NULL,
            RESPONSAVEL NVARCHAR(255) NOT NULL,
            ENDERECO NVARCHAR(255) NOT NULL,
            NUMERO NVARCHAR(20) NOT NULL,
            COMPLEMENTO NVARCHAR(100) NULL,
            BAIRRO NVARCHAR(100) NOT NULL,
            MUNICIPIO NVARCHAR(100) NOT NULL,
            UF NVARCHAR(2) NOT NULL,
            CEP NVARCHAR(9) NOT NULL,
            LATITUDE FLOAT NOT NULL,
            LONGITUDE FLOAT NOT NULL
        );

        INSERT INTO dbo.TB_COORD_MULTIPLICADOR
            (COD_MULT, NOME_MULT, RESPONSAVEL, ENDERECO, NUMERO, COMPLEMENTO, BAIRRO, MUNICIPIO, UF, CEP, LATITUDE, LONGITUDE)
        VALUES
            (17, N'AZUL DO NORTE SERVIÇOS REGIONAIS LTDA', N'Otávio Pimentel Neves', N'Rua dos Ipês, 107 - São Luís, MA - BR', N'107', N'Sala 11', N'Centro', N'São Luís', N'MA', N'65000-018', -2.545127, -44.296432),
            (24, N'PONTAL DA SERRA SERVIÇOS REGIONAIS LTDA', N'Maurício Morais Guedes', N'Avenida das Palmeiras do Horizonte, 134 - Jardim das Flores, Fortaleza - Ceará, Brasil', N'134', N'Sala 12', N'Jardim das Flores', N'Fortaleza', N'CE', N'60000-191', -3.729542, -38.535755),
            (31, N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Caio Silveira Mota', N'Avenida das Palmeiras do Horizonte, 161 - Jardins das Flores, Recife - Pernambuco, Brasil', N'161', N'Sala 13', N'Jardins das Flores', N'Recife', N'PE', N'50000-364', -8.056246, -34.866962),
            (38, N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Yasmin Queiroz Dutra', N'Avenida dos Jasmins do Horizonte, 188 - Vila das Artes, Belo Horizonte - Minas Gerais, BR', N'188', N'Sala 14', N'Vila das Artes', N'Belo Horizonte', N'MG', N'30000-537', -19.926683, -43.931051),
            (49, N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Laura Prado Alcântara', N'Alameda das Orquídeas do Horizonte, 215 - Jardim das Palmeiras, Salvador - Bahia, Brasil', N'215', N'Sala 15', N'Jardim das Palmeiras', N'Salvador', N'BA', N'40000-710', -12.960351, -38.497824),
            (51, N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Heloísa Monteiro Avelar', N'Caminho da Figueira, 242 - Alameda do Arco, Belém - PA', N'242', N'Sala 16', N'Alameda do Arco', N'Belém', N'PA', N'66000-883', -1.462377, -48.474881),
            (63, N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Natália Monteiro Luz', N'Estrada do Horizonte, 269 - Parque das Hortênsias, São Paulo - SP', N'269', N'Sala 17', N'Parque das Hortênsias', N'São Paulo', N'SP', N'01001-056', -23.528025, -46.637947),
            (68, N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Maurício Fonseca Lacerda', N'Caminho dos Jasmins, 296 - Vila do Arco, Rio de Janeiro - RJ', N'296', N'Sala 18', N'Vila do Arco', N'Rio de Janeiro', N'RJ', N'20001-229', -22.930731, -43.215048),
            (74, N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Tiago Xavier Sampaio', N'Passagem das Acácias, 323 - Portal das Palmeiras, João Pessoa - PB', N'323', N'Sala 19', N'Portal das Palmeiras', N'João Pessoa', N'PB', N'58001-402', -7.101124, -34.848543),
            (83, N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Laura Dutra Neves', N'Passagem das Aroeiras, 350 - Morada dos Sabiás, Palmas - TO', N'350', N'Sala 20', N'Morada dos Sabiás', N'Palmas', N'TO', N'77001-575', -10.255411, -48.351258),
            (94, N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', N'Yasmin Batista Corrêa', N'Passagem do Campo, 377 - Portal da Lua, Imperatriz - MA', N'377', N'Sala 21', N'Portal da Lua', N'Imperatriz', N'MA', N'65001-748', -5.535712, -47.490213),
            (102, N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Érico Sampaio Guedes', N'Alameda do Cedro, 404 - Jardim do Poente, Uberlândia - MG', N'404', N'Sala 11', N'Jardim do Poente', N'Uberlândia', N'MG', N'30001-921', -18.928337, -48.2644),
            (115, N'CEDRO DO SOL SERVIÇOS REGIONAIS LTDA', N'Otávio Prado Monteiro', N'Estrada do Mirante, 431 - Mirante das Flores, Feira de Santana - BA', N'431', N'Sala 12', N'Mirante das Flores', N'Feira de Santana', N'BA', N'40002-094', -12.248417, -38.957626),
            (121, N'ILHA DAS ORQUÍDEAS SERVIÇOS REGIONAIS LTDA', N'Caio Barbosa Queiroz', N'Estrada da Colina, 458 - Mirante dos Pinhais, Florianópolis - SC', N'458', NULL, N'Mirante dos Pinhais', N'Florianópolis', N'SC', N'88002-267', -27.603784, -48.561021),
            (129, N'VITÓRIA DO RIO SERVIÇOS REGIONAIS LTDA', N'Caio Andrade Pimentel', N'Largo dos Pinhais, S/N - Caminho da Figueira, Manaus - AM', N'S/N', NULL, N'Caminho da Figueira', N'Manaus', N'AM', N'69002-440', -3.1107, -60.023464),
            (134, N'TRILHA DAS FLORES SERVIÇOS REGIONAIS LTDA', N'Heloísa Vieira Ramos', N'Avenida das Fontes, 512 - Mirante das Araucárias, Campinas - SP', N'512', NULL, N'Mirante das Araucárias', N'Campinas', N'SP', N'01002-613', -22.88814, -47.049339),
            (141, N'CAJU DO VALE SERVIÇOS REGIONAIS LTDA', N'Caio Avelar Barbosa', N'Rua dos Cristais, 539 - Caminho das Acácias, Maracanaú - CE', N'539', NULL, N'Caminho das Acácias', N'Maracanaú', N'CE', N'60002-786', -3.882233, -38.636529),
            (153, N'LUAR DO SERTÃO SERVIÇOS REGIONAIS LTDA', N'Laura Andrade Sousa', N'Passagem das Orquídeas, 566 - Alameda da Colina, Vitória da Conquista - BA', N'566', NULL, N'Alameda da Colina', N'Vitória da Conquista', N'BA', N'40002-959', -14.843758, -40.853235),
            (162, N'COPA VERDE SERVIÇOS REGIONAIS LTDA', N'Yasmin Campos Sampaio', N'Rua das Andorinhas, 593 - Mirante das Hortênsias, Cuiabá - MT', N'593', NULL, N'Mirante das Hortênsias', N'Cuiabá', N'MT', N'78003-132', -15.585009, -56.086974),
            (177, N'Mar de Coral Apoio Comercial Ltda', N'Heloísa Gouveia Viana', N'Avenida do Mirante, 620 - Parque das Andorinhas, Maceió - AL', N'620', NULL, N'Parque das Andorinhas', N'Maceió', N'AL', N'57003-305', -9.656944, -35.746572),
            (183, N'Pinhal das Artes Apoio Comercial Ltda', N'Maurício Luz Vieira', N'Passagem das Palmeiras, 647 - Parque dos Cristais, Curitiba - PR', N'647', NULL, N'Parque dos Cristais', N'Curitiba', N'PR', N'80003-478', -25.427497, -49.261114),
            (194, N'Jardins do Poente Apoio Comercial Ltda', N'Samara Batista Vilela', N'Avenida das Flores, 674 - Parque das Hortênsias, São Paulo - SP', N'674', NULL, N'Parque das Hortênsias', N'São Paulo', N'SP', N'01003-651', -23.544771, -46.622101);

        CREATE TABLE dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS (
            TIPO NVARCHAR(50) NOT NULL,
            NOME NVARCHAR(255) NOT NULL,
            COD_MULT INT NOT NULL,
            MULTIPLICADOR_ES NVARCHAR(255) NOT NULL,
            NOME_MULT NVARCHAR(255) NOT NULL,
            ENDERECO NVARCHAR(255) NULL,
            NUMERO NVARCHAR(20) NULL,
            COMPLEMENTO NVARCHAR(100) NULL,
            BAIRRO NVARCHAR(100) NULL,
            MUNICIPIO NVARCHAR(100) NULL,
            UF NVARCHAR(2) NULL,
            CEP NVARCHAR(9) NULL,
            LATITUDE FLOAT NULL,
            LONGITUDE FLOAT NULL
        );

        INSERT INTO dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS
            (TIPO, NOME, COD_MULT, MULTIPLICADOR_ES, NOME_MULT, ENDERECO, NUMERO, COMPLEMENTO, BAIRRO, MUNICIPIO, UF, CEP, LATITUDE, LONGITUDE)
        VALUES
            (N'Funcionário', N'OTÁVIO PIMENTEL NEVES', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Alameda da Lua', N'1870', NULL, NULL, N'São Luís', N'MA', N'65006-938', -2.55206, -44.266504),
            (N'Funcionário', N'MAURÍCIO MORAIS GUEDES', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Via dos Jasmins', N'2609', NULL, NULL, N'Fortaleza', N'CE', N'60007-111', -3.724334, -38.526661),
            (N'Funcionário', N'CAIO SILVEIRA MOTA', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Rua dos Sabiás', N'3187', NULL, NULL, N'Recife', N'PE', N'50007-284', -8.044614, -34.890936),
            (N'Funcionário', N'BRUNA MORAIS SILVEIRA', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Estrada dos Sabiás', N'1014', NULL, NULL, N'Belo Horizonte', N'MG', N'30007-457', -19.914922, -43.909239),
            (N'Funcionário', N'ALINE LINS PAIVA', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Avenida das Castanheiras', N'663', NULL, NULL, N'Salvador', N'BA', N'40007-630', -12.975525, -38.517579),
            (N'Funcionário', N'TALES GOUVEIA CORRÊA', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Travessa das Fontes', N'132', NULL, NULL, N'Belém', N'PA', N'66007-803', -1.445238, -48.500371),
            (N'Funcionário', N'ALICE AGUIAR CORRÊA', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Estrada do Poente', N'121', NULL, NULL, N'São Paulo', N'SP', N'01007-976', -23.524013, -46.648426),
            (N'Funcionário', N'BRUNA FONSECA SOARES', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Alameda Nova do Bosque', N'1509', NULL, NULL, N'Rio de Janeiro', N'RJ', N'20008-149', -22.922794, -43.193559),
            (N'Funcionário', N'PATRÍCIA DANTAS CAMPOS', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Largo do Cedro', N'19', NULL, NULL, N'João Pessoa', N'PB', N'58008-322', -7.110871, -34.878687),
            (N'Funcionário', N'JORGE TEIXEIRA SAMPAIO', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Largo das Araucárias', N'2908', NULL, NULL, N'Palmas', N'TO', N'77008-495', -10.231842, -48.359695),
            (N'Funcionário', N'EDUARDA ALCÂNTARA GUEDES', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', N'Caminho do Mirante', N'923', NULL, NULL, N'Imperatriz', N'MA', N'65008-668', -5.52232, -47.463573),
            (N'Funcionário', N'TÂNIA ASSUNÇÃO SOUSA', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Alameda Nova dos Ventos', N'127', NULL, NULL, N'Uberlândia', N'MG', N'30008-841', -18.920707, -48.279179),
            (N'Funcionário', N'JORGE VILELA LOPES', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', N'Caminho do Arco', N'3176', NULL, NULL, N'Feira de Santana', N'BA', N'40009-014', -12.279795, -38.975638),
            (N'Funcionário', N'WILLIAM CAMPOS NEVES', 121, N'Caio Barbosa Queiroz', N'CEDRO DO SOL ASSESSORIA', N'Rua das Fontes', N'2821', NULL, NULL, N'Florianópolis', N'SC', N'88009-187', -27.594386, -48.564317),
            (N'Funcionário', N'SÍLVIA LOPES AGUIAR', 129, N'Caio Andrade Pimentel', N'VITÓRIA DO RIO ASSESSORIA', N'Alameda Nova do Mirante', N'3176', NULL, NULL, N'Manaus', N'AM', N'69009-360', -3.122499, -60.020879),
            (N'Funcionário', N'CÉLIA GUEDES SOUSA', 134, N'Yasmin Queiroz Dutra', N'TRILHA DAS FLORES ASSESSORIA', N'Alameda Nova do Horizonte', N'1992', NULL, NULL, N'Campinas', N'SP', N'01009-533', -22.91874, -47.07268),
            (N'Funcionário', N'FELIPE VIEIRA SOUSA', 141, N'Caio Avelar Barbosa', N'CAJU DO VALE ASSESSORIA', N'Passagem do Lago', N'1229', NULL, NULL, N'Maracanaú', N'CE', N'60009-706', -3.872587, -38.624607),
            (N'Funcionário', N'KARINA AVELAR MORAIS', 153, N'Laura Andrade Sousa', N'LUAR DO SERTÃO ASSESSORIA', N'Avenida do Sol', N'2814', NULL, NULL, N'Vitória da Conquista', N'BA', N'40009-879', -14.863227, -40.848302),
            (N'Funcionário', N'ALICE FREITAS DANTAS', 162, N'Yasmin Campos Sampaio', N'COPA VERDE ASSESSORIA', N'Largo das Aroeiras', N'2490', NULL, NULL, N'Cuiabá', N'MT', N'78010-052', -15.588604, -56.115231),
            (N'Funcionário', N'EDUARDA SILVEIRA ANDRADE', 177, N'Heloísa Gouveia Viana', N'MAR DE CORAL ASSESSORIA', N'Passagem das Andorinhas', N'1169', NULL, NULL, N'Maceió', N'AL', N'57010-225', -9.673475, -35.741346),
            (N'Funcionário', N'ORLANDO MOTA LACERDA', 194, N'Samara Batista Vilela', N'JARDINS DO POENTE ASSESSORIA', N'Via do Sol', N'1582', NULL, NULL, N'São Paulo', N'SP', N'01007-976', -23.518498, -46.627026),
            (N'Funcionário', N'OTÁVIO PIMENTEL NEVES', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Alameda da Lua', N'1870', NULL, NULL, N'São Luís', N'MA', N'65006-938', -2.55206, -44.266504),
            (N'Funcionário', N'MARIANA QUEIROZ XAVIER', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Via dos Jasmins', N'2142', NULL, NULL, N'Fortaleza', N'CE', N'60007-111', -3.724334, -38.526661),
            (N'Funcionário', N'GIOVANA REZENDE VIANA', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Rua dos Sabiás', N'81', NULL, NULL, N'Recife', N'PE', N'50007-284', -8.044614, -34.890936),
            (N'Funcionário', N'ARTUR MENDES AGUIAR', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Estrada dos Sabiás', N'1659', NULL, NULL, N'Belo Horizonte', N'MG', N'30007-457', -19.914922, -43.909239),
            (N'Funcionário', N'KARINA SOARES LEMOS', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Avenida das Castanheiras', N'2138', NULL, NULL, N'Salvador', N'BA', N'40007-630', -12.975525, -38.517579),
            (N'Funcionário', N'WILLIAM QUEIROZ MOTA', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Travessa das Fontes', N'212', NULL, NULL, N'Belém', N'PA', N'66007-803', -1.445238, -48.500371),
            (N'Funcionário', N'ALICE GOUVEIA LUZ', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Estrada do Poente', N'1240', NULL, NULL, N'São Paulo', N'SP', N'01007-976', -23.524013, -46.648426),
            (N'Funcionário', N'BRUNA LACERDA REZENDE', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Alameda Nova do Bosque', N'2832', NULL, NULL, N'Rio de Janeiro', N'RJ', N'20008-149', -22.922794, -43.193559),
            (N'Funcionário', N'RENATO MORAIS SOUSA', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Largo do Cedro', N'3079', NULL, NULL, N'João Pessoa', N'PB', N'58008-322', -7.110871, -34.878687),
            (N'Funcionário', N'LÚCIO AGUIAR SOUSA', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Largo das Araucárias', N'1107', NULL, NULL, N'Palmas', N'TO', N'77008-495', -10.231842, -48.359695),
            (N'Funcionário', N'FELIPE BARBOSA CALDAS', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', N'Praça dos Pinhais', N'597', NULL, NULL, N'Imperatriz', N'MA', N'65008-668', -5.52232, -47.463573),
            (N'Funcionário', N'WILLIAM PRADO MONTEIRO', 24, N'Maurício Morais Guedes', N'PONTAL DA SERRA SERVIÇOS REGIONAIS LTDA', N'Largo da Colina', NULL, NULL, NULL, N'Caucaia', N'CE', NULL, -3.728198, -38.657483),
            (N'Funcionário', N'CÉLIA VIANA FONSECA', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Rua do Cedro', N'964', NULL, NULL, N'Olinda', N'PE', N'50012-647', -8.014591, -34.852114),
            (N'Funcionário', N'NICOLAS CAMPOS PRADO', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Praça dos Ipês', NULL, NULL, NULL, N'Nova Lima', N'MG', N'30012-820', -19.978275, -43.845961),
            (N'Funcionário', N'ALINE ASSUNÇÃO LACERDA', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Travessa das Palmeiras', N'838', NULL, NULL, N'Vera Cruz', N'BA', NULL, -12.961327, -38.613814),
            (N'Funcionário', N'TALES CALDAS SOARES', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Travessa das Aroeiras', N'679', NULL, NULL, N'Ananindeua', N'PA', N'66013-166', -1.364688, -48.372643),
            (N'Funcionário', N'WILLIAM DUTRA PRADO', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Largo dos Ipês', N'1263', NULL, NULL, N'Guarulhos', N'SP', NULL, -23.456467, -46.529268),
            (N'Funcionário', N'LEONARDO FONSECA DUTRA', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Avenida dos Sabiás', NULL, NULL, NULL, N'Niterói', N'RJ', NULL, -22.878894, -43.104044),
            (N'Funcionário', N'NICOLAS AGUIAR BATISTA', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Via das Águas', N'2704', NULL, NULL, N'Bayeux', N'PB', N'58013-685', -7.12808, -34.924677),
            (N'Funcionário', N'BRUNA MOTA FARIAS', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', N'Avenida dos Jasmins', N'751', NULL, NULL, N'Davinópolis', N'MA', NULL, -5.545598, -47.425889),
            (N'Funcionário', N'NICOLAS PRADO RAMOS', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Alameda Nova das Hortênsias', N'121', NULL, NULL, N'Abreu e Lima', N'PE', N'50014-031', -7.909298, -34.909514),
            (N'Funcionário', N'RENATO SOARES NUNES', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Rua da Lua', N'164', NULL, NULL, N'Ibirité', N'MG', N'30014-204', -20.040838, -44.039004),
            (N'Funcionário', N'YURI LINS DANTAS', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Praça do Horizonte', N'1805', NULL, NULL, N'Chácara', N'MG', N'30014-377', -21.671646, -43.210039),
            (N'Funcionário', N'YURI FARIAS PRADO', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Avenida da Figueira', N'3272', NULL, NULL, N'Colinas', N'MA', N'65014-550', -6.01593, -44.249809),
            (N'Funcionário', N'PATRÍCIA BATISTA TEIXEIRA', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Rua Nova dos Ventos', N'672', NULL, NULL, N'Encruzilhada', N'BA', NULL, -15.532631, -40.903076),
            (N'Funcionário', N'CÉLIA FARIAS BATISTA', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Rua das Águas', N'751', NULL, NULL, N'Caturama', N'BA', N'40014-896', -13.332323, -42.273191),
            (N'Funcionário', N'LEONARDO MENDES BARBOSA', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Estrada das Castanheiras', N'1240', NULL, NULL, N'Água Azul do Norte', N'PA', N'66015-069', -6.805076, -50.482695),
            (N'Funcionário', N'DÉBORA NEVES TEIXEIRA', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Alameda dos Pinhais', N'123', NULL, NULL, N'Wanderley', N'BA', N'40015-242', -12.09973, -43.904295),
            (N'Funcionário', N'WILLIAM SAMPAIO GOUVEIA', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', N'Estrada dos Jasmins', N'3155', NULL, NULL, N'Pinheiro', N'MA', N'65015-415', -2.518114, -45.071483),
            (N'Funcionário', N'TALES FONSECA LOPES', 121, N'Caio Barbosa Queiroz', N'CEDRO DO SOL ASSESSORIA', N'Rua dos Ventos', N'1142', NULL, NULL, N'Campo Erê', N'SC', NULL, -26.396742, -53.094391),
            (N'Funcionário', N'FELIPE SOARES BARBOSA', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Estrada do Bosque', N'1779', NULL, NULL, N'Itacambira', N'MG', N'30015-761', -17.058149, -43.317594),
            (N'Funcionário', N'FELIPE SAMPAIO FREITAS', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Via das Aroeiras', N'1555', NULL, NULL, N'Santa Helena', N'PB', N'58015-934', -6.706146, -38.628306),
            (N'Funcionário', N'TALES CAMPOS XAVIER', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Avenida dos Ipês', N'2803', NULL, NULL, N'Imperatriz', N'MA', NULL, -5.502498, -47.460973),
            (N'Funcionário', N'NICOLAS RAMOS ANDRADE', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Rua do Campo', N'1293', NULL, NULL, N'Granito', N'PE', N'50016-280', -7.700787, -39.62153),
            (N'Funcionário', N'ISADORA FREITAS DUTRA', 121, N'Caio Barbosa Queiroz', N'CEDRO DO SOL ASSESSORIA', N'Caminho das Acácias', N'2814', NULL, NULL, N'Bom Jesus do Oeste', N'SC', NULL, -26.709304, -53.102776),
            (N'Funcionário', N'PATRÍCIA AVELAR BARBOSA', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', N'Alameda do Poente', N'1014', NULL, NULL, N'Barra do Corda', N'MA', N'65016-626', -5.503177, -45.237536),
            (N'Funcionário', N'RENATO LACERDA AGUIAR', 177, N'Heloísa Gouveia Viana', N'MAR DE CORAL ASSESSORIA', N'Estrada das Palmeiras', NULL, NULL, NULL, N'Inhapi', N'AL', NULL, -9.23149, -37.740219),
            (N'Funcionário', N'MARIANA CAMPOS VIEIRA', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Rua do Horizonte', N'3244', NULL, NULL, N'Barra do Corda', N'MA', NULL, -5.486159, -45.232608),
            (N'Funcionário', N'ORLANDO DUTRA GOUVEIA', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Praça do Bosque', N'1110', NULL, NULL, N'Governador Luiz Rocha', N'MA', NULL, -5.481762, -44.092794),
            (N'Funcionário', N'PATRÍCIA NUNES VIEIRA', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Estrada dos Cristais', N'123', NULL, NULL, N'Italva', N'RJ', N'20017-318', -21.417205, -41.709715),
            (N'Funcionário', N'EDUARDA RAMOS MONTEIRO', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Caminho dos Cristais', NULL, NULL, NULL, N'Caatiba', N'BA', NULL, -14.968475, -40.40815),
            (N'Funcionário', N'ORLANDO REZENDE NUNES', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Caminho das Aroeiras', N'1659', NULL, NULL, N'Governador Luiz Rocha', N'MA', N'65017-664', -5.476974, -44.067775),
            (N'Funcionário', N'WILLIAM NEVES MORAIS', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Estrada das Aroeiras', N'570', NULL, NULL, N'Pompéu', N'MG', N'30017-837', -19.219541, -45.026644),
            (N'Funcionário', N'NICOLAS MOTA TEIXEIRA', 129, N'Caio Andrade Pimentel', N'VITÓRIA DO RIO ASSESSORIA', N'Largo das Fontes', N'1193', NULL, NULL, N'Manicoré', N'AM', N'69018-010', -5.796405, -61.299787),
            (N'Funcionário', N'VANESSA SOUSA RAMOS', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Rua do Arco', N'732', NULL, NULL, N'Varre-Sai', N'RJ', NULL, -20.941165, -41.86753),
            (N'Funcionário', N'KARINA LEMOS SILVEIRA', 162, N'Yasmin Campos Sampaio', N'COPA VERDE ASSESSORIA', N'Avenida do Campo', N'228', NULL, NULL, N'Pontes e Lacerda', N'MT', NULL, -15.229409, -59.360833),
            (N'Funcionário', N'CARLOS ALCÂNTARA PAIVA', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Rua Nova do Horizonte', N'1208', NULL, NULL, N'Rondon do Pará', N'PA', N'66018-529', -4.771199, -48.052955),
            (N'Funcionário', N'FELIPE PRADO BARBOSA', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Via da Estação', N'1090', NULL, NULL, N'Várzea Nova', N'BA', N'40018-702', -11.241919, -40.960645),
            (N'Funcionário', N'ISADORA DUTRA REZENDE', 121, N'Caio Barbosa Queiroz', N'CEDRO DO SOL ASSESSORIA', N'Caminho das Águas', N'2613', NULL, NULL, N'Capinzal', N'SC', NULL, -27.33984, -51.618487),
            (N'Funcionário', N'HENRIQUE CORRÊA ASSUNÇÃO', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Praça dos Cristais', N'1533', NULL, NULL, N'Martinho Campos', N'MG', N'30019-048', -19.331096, -45.233372),
            (N'Funcionário', N'ARTUR DUTRA FREITAS', 129, N'Caio Andrade Pimentel', N'VITÓRIA DO RIO ASSESSORIA', N'Rua Nova da Lua', N'2048', NULL, NULL, N'Boa Vista do Ramos', N'AM', N'69019-221', -2.966776, -57.585104),
            (N'Funcionário', N'BRUNA BATISTA BARBOSA', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Rua dos Pinhais', N'1715', NULL, NULL, N'Paulo Ramos', N'MA', N'65019-394', -4.443973, -45.227581),
            (N'Funcionário', N'TÂNIA CAMPOS BATISTA', 129, N'Caio Andrade Pimentel', N'VITÓRIA DO RIO ASSESSORIA', N'Avenida das Araucárias', N'502', NULL, NULL, N'Manicoré', N'AM', N'69018-010', -5.819316, -61.277101),
            (N'Funcionário', N'LÚCIO LOPES LUZ', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Passagem da Colina', N'2934', NULL, NULL, N'Barra do Corda', N'MA', N'65016-626', -5.483008, -45.260082),
            (N'Funcionário', N'VANESSA XAVIER SAMPAIO', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Alameda das Castanheiras', N'2676', NULL, NULL, N'Ribeirão do Largo', N'BA', NULL, -15.46494, -40.747098),
            (N'Funcionário', N'ISADORA SERRANO DANTAS', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Largo do Campo', N'2682', NULL, NULL, N'Italva', N'RJ', N'20020-086', -21.421977, -41.692881),
            (N'Funcionário', N'BRUNA LINS CALDAS', 141, N'Caio Avelar Barbosa', N'CAJU DO VALE ASSESSORIA', N'Rua das Flores', NULL, NULL, NULL, N'Iracema', N'CE', N'60020-259', -5.828162, -38.291818),
            (N'Funcionário', N'CÉLIA BARBOSA PIMENTEL', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Passagem do Arco', N'2513', NULL, NULL, N'Cristais', N'MG', N'30020-432', -20.861576, -45.508633),
            (N'Funcionário', N'BRUNA ANDRADE GOUVEIA', 134, N'Yasmin Queiroz Dutra', N'TRILHA DAS FLORES ASSESSORIA', N'Caminho dos Ventos', N'2492', NULL, NULL, N'Terra Roxa', N'SP', NULL, -20.796527, -48.325335),
            (N'Funcionário', N'NICOLAS BATISTA DUTRA', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Passagem do Mirante', NULL, NULL, NULL, N'Itamogi', N'MG', N'30020-778', -21.074171, -47.060739),
            (N'Funcionário', N'WILLIAM ANDRADE PRADO', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', N'Rua Nova das Araucárias', N'2492', NULL, NULL, N'Jitaúna', N'BA', NULL, -13.999715, -39.882911),
            (N'Funcionário', N'VANESSA MONTEIRO MOTA', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Alameda Nova das Orquídeas', NULL, NULL, NULL, N'Aurora do Tocantins', N'TO', NULL, -12.693708, -46.393482),
            (N'Funcionário', N'ALINE TEIXEIRA VILELA', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Rua das Araucárias', N'672', NULL, NULL, N'Varre-Sai', N'RJ', N'20021-297', -20.91435, -41.879135),
            (N'Funcionário', N'William Sampaio Vieira', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Estrada das Fontes', N'1023', NULL, NULL, N'Pedra', N'PE', N'50021-470', -8.486038, -36.930829),
            (N'Funcionário', N'Giovana Monteiro Mendes', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Rua Nova das Orquídeas', NULL, NULL, NULL, N'Italva', N'RJ', N'20021-643', -21.443805, -41.707133),
            (N'Funcionário', N'Nicolas Lopes Lemos', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Alameda Nova do Sol', N'1710', NULL, NULL, N'Eugenópolis', N'MG', NULL, -21.106105, -42.178808),
            (N'Funcionário', N'Tales Silveira Lemos', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', N'Alameda Nova das Flores', N'3010', NULL, NULL, N'Uruçuca', N'BA', N'40021-989', -14.606771, -39.298037),
            (N'Funcionário', N'Henrique Luz Serrano', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Travessa do Poente', N'260', NULL, NULL, N'Boa Ventura', N'PB', N'58022-162', -7.424239, -38.224331),
            (N'Funcionário', N'Orlando Avelar Fonseca', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Travessa do Sol', N'3071', NULL, NULL, N'Iguaracy', N'PE', N'50022-335', -7.843271, -37.513984),
            (N'Funcionário', N'Bruna Lacerda Assunção', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', N'Via do Arco', N'3163', NULL, NULL, N'Jitaúna', N'BA', N'40022-508', -14.012358, -39.898239),
            (N'Funcionário', N'Mariana Corrêa Caldas', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Rua da Estação', N'2108', NULL, NULL, N'Espera Feliz', N'MG', N'30022-681', -20.633075, -41.898157),
            (N'Funcionário', N'Giovana Farias Dantas', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Rua Nova do Lago', N'1586', NULL, NULL, N'Rondon do Pará', N'PA', NULL, -4.763605, -48.053385),
            (N'Funcionário', N'Vanessa Farias Barbosa', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Rua Nova das Castanheiras', N'3005', NULL, NULL, N'Pedra', N'PE', NULL, -8.502174, -36.922304),
            (N'Funcionário', N'Carlos Luz Sampaio', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Via do Bosque', N'1671', NULL, NULL, N'Iracema', N'CE', N'60023-200', -5.800738, -38.283918),
            (N'Funcionário', N'William Monteiro Andrade', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Rua Nova do Poente', N'1829', NULL, NULL, N'Paulo Ramos', N'MA', N'65023-373', -4.428497, -45.245517),
            (N'Funcionário', N'Tales Fonseca Assunção', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Passagem da Lua', N'1861', NULL, NULL, N'Pinheiro', N'MA', NULL, -2.539342, -45.064578),
            (N'Funcionário', N'Jorge Xavier Alcântara', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Caminho do Horizonte', N'775', NULL, NULL, N'Satubinha', N'MA', N'65023-719', -4.035388, -45.232375),
            (N'Funcionário', N'Luana Alcântara Prado', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Rua Nova do Arco', NULL, NULL, NULL, N'Satubinha', N'MA', NULL, -4.043704, -45.243516),
            (N'Funcionário', N'Vanessa Serrano Assunção', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Estrada da Estação', N'1850', NULL, NULL, N'Arari', N'MA', N'65024-065', -3.444223, -44.769981),
            (N'Funcionário', N'Mariana Luz Mota', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Caminho das Araucárias', N'1150', NULL, NULL, N'Arari', N'MA', N'65024-238', -3.459941, -44.778439),
            (N'Funcionário', N'Yuri Xavier Campos', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Travessa do Arco', N'1307', NULL, NULL, N'Arari', N'MA', NULL, -3.459602, -44.753279),
            (N'Funcionário', N'Luana Xavier Freitas', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Alameda Nova dos Jasmins', N'1950', NULL, NULL, N'Ibaretama', N'CE', N'60024-584', -4.793063, -38.753077),
            (N'Funcionário', N'Luana Mendes Lemos', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Estrada do Lago', N'1234', NULL, NULL, N'Amontada', N'CE', N'60024-757', -3.368229, -39.834647),
            (N'Funcionário', N'Carlos Dantas Paiva', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Via dos Sabiás', N'3246', NULL, NULL, N'Barreira', N'CE', N'60024-930', -4.303864, -38.629477),
            (N'Funcionário', N'Nicolas Andrade Ramos', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Rua das Acácias', N'278', NULL, NULL, N'Ibaretama', N'CE', NULL, -4.810722, -38.735913),
            (N'Funcionário', N'Artur Rezende Avelar', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Rua Nova das Águas', N'2425', NULL, NULL, N'Barreira', N'CE', NULL, -4.305461, -38.634344),
            (N'Funcionário', N'Artur Luz Corrêa', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Rua das Palmeiras', N'2979', NULL, NULL, N'Marco', N'CE', NULL, -3.126678, -40.146862),
            (N'Funcionário', N'Aline Queiroz Fonseca', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Alameda Nova das Fontes', N'245', NULL, NULL, N'Morada Nova', N'CE', N'60025-622', -5.086298, -38.36076),
            (N'Funcionário', N'Tales Morais Lacerda', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Passagem dos Ventos', NULL, NULL, NULL, N'Morada Nova', N'CE', N'60025-795', -5.100907, -38.373418),
            (N'Funcionário', N'Renato Morais Paiva', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Avenida das Hortênsias', N'2133', NULL, NULL, N'Barreira', N'CE', N'60025-968', -4.290989, -38.644467),
            (N'Funcionário', N'Artur Lemos Caldas', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Largo do Bosque', N'1150', NULL, NULL, N'São Bento do Una', N'PE', N'50026-141', -8.514372, -36.453493),
            (N'Funcionário', N'Artur Queiroz Serrano', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Estrada dos Ipês', N'3198', NULL, NULL, N'São Bento do Una', N'PE', NULL, -8.534557, -36.447449),
            (N'Funcionário', N'Jorge Fonseca Luz', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Caminho do Lago', N'353', NULL, NULL, N'Itaquitinga', N'PE', N'50026-487', -7.679429, -35.104416),
            (N'Funcionário', N'Karina Pimentel Corrêa', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Alameda Nova dos Ipês', N'2725', NULL, NULL, N'Itaquitinga', N'PE', NULL, -7.654715, -35.1155),
            (N'Funcionário', N'Eduarda Soares Teixeira', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Caminho das Castanheiras', N'1471', NULL, NULL, N'Alfredo Vasconcelos', N'MG', N'30026-833', -21.16937, -43.783038),
            (N'Funcionário', N'Sílvia Vieira Monteiro', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Travessa da Lua', N'2460', NULL, NULL, N'Nova Serrana', N'MG', N'30027-006', -19.871959, -44.978219),
            (N'Funcionário', N'Célia Prado Vilela', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Rua Nova das Andorinhas', N'570', NULL, NULL, N'São Joaquim de Bicas', N'MG', N'30027-179', -20.04485, -44.287798),
            (N'Funcionário', N'Jorge Alcântara Silveira', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Largo dos Jasmins', N'1805', NULL, NULL, N'Nova Timboteua', N'PA', N'66027-352', -1.221496, -47.404757),
            (N'Funcionário', N'Isadora Mendes Soares', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Passagem das Fontes', N'1437', NULL, NULL, N'Curuçá', N'PA', N'66027-525', -0.740115, -47.858475),
            (N'Funcionário', N'Tânia Sampaio Serrano', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', N'Caminho da Estação', N'1870', NULL, NULL, N'Peixe-Boi', N'PA', N'66027-698', -1.188385, -47.306769),
            (N'Funcionário', N'William Xavier Corrêa', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Caminho das Andorinhas', NULL, NULL, NULL, N'Tremembé', N'SP', N'01027-871', -22.970226, -45.533722),
            (N'Funcionário', N'Lúcio Corrêa Barbosa', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Alameda das Águas', NULL, NULL, NULL, N'Guararema', N'SP', N'01028-044', -23.42326, -46.044845),
            (N'Funcionário', N'Alice Morais Assunção', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Praça das Hortênsias', N'260', NULL, NULL, N'Bertioga', N'SP', N'01028-217', -23.861019, -46.151877),
            (N'Funcionário', N'Karina Mendes Vieira', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Rua Nova dos Ipês', N'1706', NULL, NULL, N'Bertioga', N'SP', NULL, -23.842367, -46.13347),
            (N'Funcionário', N'Vanessa Vieira Luz', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Via da Lua', N'1168', NULL, NULL, N'Botucatu', N'SP', NULL, -22.884304, -48.440261),
            (N'Funcionário', N'Jorge Andrade Monteiro', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Passagem das Flores', N'3068', NULL, NULL, N'Itatiaia', N'RJ', NULL, -22.486256, -44.581789),
            (N'Funcionário', N'Henrique Guedes Nunes', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Rua Nova dos Sabiás', NULL, NULL, NULL, N'Juazeirinho', N'PB', N'58028-909', -7.068471, -36.590204),
            (N'Funcionário', N'Mariana Freitas Nunes', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Largo das Acácias', N'621', NULL, NULL, N'Juazeirinho', N'PB', NULL, -7.072822, -36.573769),
            (N'Funcionário', N'Tânia Farias Avelar', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Rua do Bosque', N'2399', NULL, NULL, N'Riachão do Bacamarte', N'PB', NULL, -7.262944, -35.677872),
            (N'Funcionário', N'Patrícia Xavier Prado', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Via das Orquídeas', N'1825', NULL, NULL, N'Aparecida do Rio Negro', N'TO', N'77029-428', -9.94685, -47.971388),
            (N'Funcionário', N'Leonardo Freitas Corrêa', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Largo dos Sabiás', N'1105', NULL, NULL, N'Lagoa do Tocantins', N'TO', N'77029-601', -10.364621, -47.547407),
            (N'Funcionário', N'Célia Serrano Dutra', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Passagem do Sol', N'3171', NULL, NULL, N'Lizarda', N'TO', N'77029-774', -9.607679, -46.69144),
            (N'Funcionário', N'Patrícia Soares Dantas', 134, N'Yasmin Queiroz Dutra', N'TRILHA DAS FLORES ASSESSORIA', N'Estrada da Figueira', N'91', NULL, NULL, N'Tremembé', N'SP', N'01029-947', -22.941456, -45.549257),
            (N'Funcionário', N'Mariana Gouveia Alcântara', 153, N'Laura Andrade Sousa', N'LUAR DO SERTÃO ASSESSORIA', N'Via das Acácias', N'278', NULL, NULL, N'Jitaúna', N'BA', N'40030-120', -14.00623, -39.89872),
            (N'Funcionário', N'Bruna Lins Ramos', 162, N'Yasmin Campos Sampaio', N'COPA VERDE ASSESSORIA', N'Alameda Nova das Palmeiras', N'3144', NULL, NULL, N'Planalto da Serra', N'MT', N'78030-293', -14.657191, -54.786218),
            (N'Funcionário', N'Leonardo Aguiar Nunes', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', N'Rua dos Ipês', N'1206', NULL, NULL, N'Tabatinga', N'AM', N'69030-466', -4.248382, -69.932706),
            (N'Funcionário', N'Patrícia Pimentel Lacerda', 199, N'Ciro Reis da Costa', N'PONTE DE ÂMBAR SERVIÇOS LTDA', N'Passagem do Poente', N'32', NULL, NULL, N'Tuntum', N'MA', N'65030-639', -5.239697, -44.661775),
            (N'Funcionário', N'Yuri Silveira Serrano', 199, N'Ciro Reis da Costa', N'PONTE DE ÂMBAR SERVIÇOS LTDA', N'Alameda Nova das Andorinhas', N'483', NULL, NULL, N'Conceição do Canindé', N'PI', NULL, -7.887375, -41.608211),
            (N'Funcionário', N'Lúcio Vieira Rezende', 199, N'Ciro Reis da Costa', N'PONTE DE ÂMBAR SERVIÇOS LTDA', N'Rua do Poente', N'2048', NULL, NULL, N'São Pedro do Piauí', N'PI', N'64030-985', -5.937297, -42.71073),
            (N'Funcionário', N'Orlando Serrano Lemos', 199, N'Ciro Reis da Costa', N'PONTE DE ÂMBAR SERVIÇOS LTDA', N'Rua da Colina', N'909', NULL, NULL, N'Madalena', N'CE', N'60031-158', -4.831243, -39.579823),
            (N'Funcionário', N'Aline Batista Lins', 199, N'Ciro Reis da Costa', N'PONTE DE ÂMBAR SERVIÇOS LTDA', N'Passagem da Estação', N'2043', NULL, NULL, N'Curuçá', N'PA', NULL, -0.729105, -47.852254),
            (N'Funcionário', N'Karina Farias Mota', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Alameda das Orquídeas', N'2908', NULL, NULL, N'Senador Alexandre Costa', N'MA', N'65031-504', -5.235065, -44.05296),
            (N'Funcionário', N'Mariana Queiroz Mendes', 121, N'Caio Barbosa Queiroz', N'CEDRO DO SOL ASSESSORIA', N'Praça do Arco', NULL, NULL, NULL, N'Coronel Murta', N'MG', N'30031-677', -16.602872, -42.184832),
            (N'Funcionário', N'Carlos Batista Guedes', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Praça das Castanheiras', N'803', NULL, NULL, N'Jequitinhonha', N'MG', NULL, -16.445377, -41.023721),
            (N'Funcionário', N'Patrícia Nunes Prado', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Caminho da Colina', NULL, NULL, NULL, N'Crato', N'CE', N'60032-023', -7.209857, -39.401927),
            (N'Funcionário', N'Luana Silveira Neves', 129, N'Caio Andrade Pimentel', N'VITÓRIA DO RIO ASSESSORIA', N'Alameda Nova das Águas', N'597', NULL, NULL, N'Lagoa Grande', N'PE', N'50032-196', -9.006749, -40.293303),
            (N'Funcionário', N'Tânia Andrade Nunes', 177, N'Heloísa Gouveia Viana', N'MAR DE CORAL ASSESSORIA', N'Rua Nova das Fontes', NULL, NULL, NULL, N'Lagoa Grande', N'PE', NULL, -8.997449, -40.276182),
            (N'Funcionário', N'Renato Rezende Queiroz', 121, N'Caio Barbosa Queiroz', N'CEDRO DO SOL ASSESSORIA', N'Praça da Colina', NULL, NULL, NULL, N'São Bento do Una', N'PE', N'50032-542', -8.535097, -36.450129),
            (N'Funcionário', N'Orlando Lins Neves', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Passagem do Cedro', N'254', NULL, NULL, N'Lorena', N'SP', NULL, -22.739773, -45.120623),
            (N'Funcionário', N'Sílvia Lopes Ramos', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Estrada das Orquídeas', NULL, NULL, NULL, N'Água Azul do Norte', N'PA', N'66032-888', -6.793185, -50.486476),
            (N'Funcionário', N'Célia Teixeira Aguiar', 134, N'Yasmin Queiroz Dutra', N'TRILHA DAS FLORES ASSESSORIA', N'Largo do Mirante', N'1770', NULL, NULL, N'Niterói', N'RJ', N'20033-061', -22.877185, -43.108833),
            (N'Funcionário', N'Lúcio Rezende Dutra', 162, N'Yasmin Campos Sampaio', N'COPA VERDE ASSESSORIA', N'Alameda das Flores', N'1486', NULL, NULL, N'Cubati', N'PB', N'58033-234', -6.869259, -36.370781),
            (N'Funcionário', N'Artur Teixeira Rezende', 68, N'Maurício Fonseca Lacerda', N'ARCO DA GUANABARA SERVIÇOS REGIONAIS LTDA', N'Alameda do Lago', N'2707', NULL, NULL, N'Alegrete do Piauí', N'PI', N'64033-407', -7.227608, -40.871965),
            (N'Funcionário', N'Yuri Alcântara Monteiro', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Praça das Acácias', N'2092', NULL, NULL, N'Coivaras', N'PI', NULL, -5.084685, -42.197002),
            (N'Funcionário', N'Yuri Dutra Batista', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', N'Alameda Nova da Estação', N'1648', NULL, NULL, N'Fronteiras', N'PI', NULL, -7.069921, -40.628983),
            (N'Funcionário', N'Felipe Guedes Pimentel', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', N'Travessa das Orquídeas', N'300', NULL, NULL, N'Pajeú do Piauí', N'PI', N'64033-926', -7.857959, -42.822091),
            (N'Funcionário', N'Nicolas Viana Pimentel', 31, N'Caio Silveira Mota', N'CAPIBARIBE SUL SERVIÇOS REGIONAIS LTDA', N'Passagem do Bosque', N'1255', NULL, NULL, N'Miguel Leão', N'PI', N'64034-099', -5.6986, -42.750238),
            (N'Funcionário', N'Bruna Pimentel Dantas', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Travessa dos Ipês', N'2959', NULL, NULL, N'Palmas', N'TO', NULL, -10.233332, -48.360039),
            (N'Funcionário', N'Felipe Monteiro Lopes', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', N'Passagem da Figueira', N'2405', NULL, NULL, N'Timbé do Sul', N'SC', N'88034-445', -28.822524, -49.832684),
            (N'Funcionário', N'Tales Nunes Teixeira', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Rua Nova das Flores', N'300', NULL, NULL, N'Jundiá', N'AL', N'57034-618', -8.937207, -35.569659),
            (N'Funcionário', N'Lúcio Luz Assunção', 102, N'Érico Sampaio Guedes', N'VEREDA MINEIRA SERVIÇOS REGIONAIS LTDA', N'Alameda Nova da Lua', N'393', NULL, NULL, N'Iracema', N'RR', NULL, 2.170576, -61.037464),
            (N'Funcionário', N'Bruna Morais Aguiar', 183, N'Maurício Fonseca Lacerda', N'PINHAL DAS ARTES ASSESSORIA', N'Rua Nova da Figueira', N'1779', NULL, NULL, N'Amajari', N'RR', N'69334-964', 3.63726, -61.354568),
            (N'Funcionário', N'Orlando Viana Gouveia', 183, N'Maurício Fonseca Lacerda', N'PINHAL DAS ARTES ASSESSORIA', N'Passagem das Hortênsias', N'1416', NULL, NULL, N'Monte Alegre de Sergipe', N'SE', N'49035-137', -10.036293, -37.563785),
            (N'Funcionário', N'Isadora Sampaio Guedes', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Via das Hortênsias', N'853', NULL, NULL, N'Itabaiana', N'SE', N'49035-310', -10.67122, -37.423695),
            (N'Funcionário', N'Jorge Dutra Fonseca', 153, N'Laura Andrade Sousa', N'LUAR DO SERTÃO ASSESSORIA', N'Passagem das Castanheiras', NULL, NULL, NULL, N'Rafael Godeiro', N'RN', N'59035-483', -6.058861, -37.724831),
            (N'Funcionário', N'Aline Soares Paiva', 141, N'Caio Avelar Barbosa', N'CAJU DO VALE ASSESSORIA', N'Alameda Nova da Colina', NULL, NULL, NULL, N'João Neiva', N'ES', N'29035-656', -19.757762, -40.395959),
            (N'Funcionário', N'Alice Ramos Serrano', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', N'Alameda dos Ipês', N'1198', NULL, NULL, N'Serra do Navio', N'AP', NULL, 0.885272, -52.002837),
            (N'Funcionário', N'Luana Guedes Avelar', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', N'Travessa da Figueira', N'1206', NULL, NULL, N'Gramado', N'RS', N'90036-002', -29.379029, -50.882027),
            (N'Funcionário', N'Tales Silveira Dantas', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', N'Travessa dos Cristais', N'3146', NULL, NULL, N'Candeias do Jamari', N'RO', NULL, -8.783966, -63.703675),
            (N'Funcionário', N'Débora Avelar Ramos', 121, N'Caio Barbosa Queiroz', N'CEDRO DO SOL ASSESSORIA', N'Avenida da Colina', N'770', NULL, NULL, N'Manoel Urbano', N'AC', N'69936-348', -8.842013, -69.274782),
            (N'Funcionário', N'Aline Luz Dantas', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', N'Praça dos Ventos', N'1920', NULL, NULL, NULL, NULL, N'60036-521', -7.820172, -39.082534),
            (N'Funcionário', N'William Prado Viana', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Carlos Campos Sampaio', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Giovana Sousa Teixeira', 17, N'Otávio Pimentel Neves', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Jorge Nunes Queiroz', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Lúcio Ramos Dutra', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Patrícia Aguiar Dantas', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Renato Dutra Silveira', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Isadora Fonseca Viana', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Sílvia Farias Vilela', 24, N'Maurício Morais Guedes', N'AZUL DO NORTE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Lúcio Xavier Lopes', 38, N'Yasmin Queiroz Dutra', N'TREVO LUNAR SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Célia Sousa Vieira', 49, N'Laura Prado Alcântara', N'BAÍA DAS VELAS SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Alice Viana Freitas', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Bruna Mota Corrêa', 51, N'Heloísa Monteiro Avelar', N'CEDRO DO PARÁ SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Vanessa Viana Nunes', 63, N'Natália Monteiro Luz', N'AVENIDA ÍRIS SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Giovana Lemos Campos', 74, N'Tiago Xavier Sampaio', N'BRISA DE TAMBAÚ SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Nicolas Batista Avelar', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Célia Sampaio Andrade', 83, N'Laura Dutra Neves', N'SOL DO CERRADO SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Isadora Dantas Vilela', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Célia Lemos Alcântara', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Karina Batista Mendes', 94, N'Yasmin Batista Corrêa', N'HORIZONTE DOS IPÊS SERVIÇOS REGIONAIS LTDA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Felipe Dantas Soares', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Renato Assunção Mota', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Henrique Andrade Alcântara', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Giovana Dutra Mendes', 115, N'Otávio Prado Monteiro', N'CEDRO DO SOL ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Mariana Pimentel Teixeira', 129, N'Caio Andrade Pimentel', N'VITÓRIA DO RIO ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Giovana Paiva Soares', 129, N'Caio Andrade Pimentel', N'VITÓRIA DO RIO ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Orlando Lopes Serrano', 134, N'Yasmin Queiroz Dutra', N'TRILHA DAS FLORES ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Mariana Lopes Dantas', 134, N'Yasmin Queiroz Dutra', N'TRILHA DAS FLORES ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Isadora Sampaio Fonseca', 141, N'Caio Avelar Barbosa', N'CAJU DO VALE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Yuri Campos Aguiar', 141, N'Caio Avelar Barbosa', N'CAJU DO VALE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Carlos Lacerda Campos', 141, N'Caio Avelar Barbosa', N'CAJU DO VALE ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Eduarda Sousa Vilela', 153, N'Laura Andrade Sousa', N'LUAR DO SERTÃO ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Felipe Mendes Ramos', 153, N'Laura Andrade Sousa', N'LUAR DO SERTÃO ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Débora Luz Batista', 177, N'Heloísa Gouveia Viana', N'MAR DE CORAL ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            (N'Funcionário', N'Débora Farias Viana', 183, N'Maurício Fonseca Lacerda', N'PINHAL DAS ARTES ASSESSORIA', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

        CREATE TABLE dbo.TB_COORD_CONSULTOR (
            TIPO NVARCHAR(50) NOT NULL,
            ID_NA_FONTE INT NULL,
            NOME NVARCHAR(255) NOT NULL,
            COD_MULT INT NULL,
            MULTIPLICADOR_ES NVARCHAR(255) NULL,
            COD_EMPRESA INT NOT NULL,
            RAZAO_SOCIAL NVARCHAR(255) NOT NULL,
            ENDERECO NVARCHAR(255) NULL,
            NUMERO NVARCHAR(20) NULL,
            COMPLEMENTO NVARCHAR(100) NULL,
            BAIRRO NVARCHAR(100) NULL,
            MUNICIPIO NVARCHAR(100) NOT NULL,
            UF NVARCHAR(2) NOT NULL,
            CEP NVARCHAR(9) NULL,
            LATITUDE FLOAT NOT NULL,
            LONGITUDE FLOAT NOT NULL
        );

        INSERT INTO dbo.TB_COORD_CONSULTOR
            (TIPO, ID_NA_FONTE, NOME, COD_MULT, MULTIPLICADOR_ES, COD_EMPRESA, RAZAO_SOCIAL, ENDERECO, NUMERO, COMPLEMENTO, BAIRRO, MUNICIPIO, UF, CEP, LATITUDE, LONGITUDE)
        VALUES
            (N'Consultor', 1061, N'GUSTAVO XAVIER QUEIROZ', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Rua Nova da Figueira', N'S/N', NULL, N'Mirante do Arco', N'São Benedito do Rio Preto', N'MA', N'65051-918', -3.345188, -43.520467),
            (N'Consultor', 828, N'ANA AVELAR LEMOS', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Passagem das Hortênsias', N'1903', NULL, N'Colinas dos Sabiás', N'Cururupu', N'MA', N'65052-091', -1.810665, -44.847792),
            (N'Consultor', 546, N'ANA TEIXEIRA FREITAS', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Via das Hortênsias', N'3237', N'Conjunto 101', N'Parque das Águas', N'Presidente Juscelino', N'MA', N'65052-264', -2.918614, -44.074658),
            (N'Consultor', 364, N'MIGUEL LUZ BATISTA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Passagem das Castanheiras', N'2094', NULL, N'Caminho dos Ventos', N'Sucupira do Riachão', N'MA', N'65052-437', -6.422304, -43.534775),
            (N'Consultor', 1069, N'VERA RAMOS LUZ', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Alameda Nova da Colina', N'1662', NULL, N'Recanto dos Jasmins', N'Nova Iorque', N'MA', N'65052-610', -6.737978, -44.042023),
            (N'Consultor', 726, N'VINÍCIUS GOUVEIA NUNES', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Alameda dos Ipês', N'2392', NULL, N'Parque do Mirante', N'Tutóia', N'MA', N'65052-783', -2.744435, -42.28519),
            (N'Consultor', 77, N'CÉSAR ANDRADE PAIVA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Travessa da Figueira', N'2163', NULL, N'Parque do Poente', N'Engenheiro Coelho', N'SP', N'01052-956', -22.491209, -47.194637),
            (N'Consultor', 195, N'ANA GUEDES NEVES', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Travessa dos Cristais', N'2313', NULL, N'Colinas das Hortênsias', N'Porto Feliz', N'SP', N'01053-129', -23.220027, -47.517384),
            (N'Consultor', 295, N'VERA VIANA CORRÊA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Avenida da Colina', N'3280', NULL, N'Jardim das Orquídeas', N'Alvinlândia', N'SP', N'01053-302', -22.451372, -49.768417),
            (N'Consultor', 427, N'VERA FONSECA PAIVA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Praça dos Ventos', N'840', NULL, N'Alameda das Águas', N'Tietê', N'SP', N'01053-475', -23.140982, -47.692948),
            (N'Consultor', 908, N'ALEX VIEIRA CORRÊA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Avenida da Colina', N'281', N'Conjunto 102', N'Jardim das Orquídeas', N'Alvinlândia', N'SP', N'01053-302', -22.451372, -49.768417),
            (N'Consultor', 31, N'CÉSAR GOUVEIA SOARES', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Alameda do Bosque', N'3208', NULL, N'Morada dos Cristais', N'Caravelas', N'BA', N'40053-821', -17.740189, -39.250874),
            (N'Consultor', 456, N'AMANDA CALDAS LINS', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Largo da Estação', N'2519', NULL, N'Parque das Flores', N'Sátiro Dias', N'BA', N'40053-994', -11.576504, -38.582476),
            (N'Consultor', 401, N'JOANA FREITAS PIMENTEL', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Alameda Nova das Aroeiras', N'2272', NULL, N'Jardim dos Cristais', N'Sapeaçu', N'BA', N'40054-167', -12.736545, -39.192664),
            (N'Consultor', 762, N'AMANDA AGUIAR FONSECA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Travessa do Campo', N'2033', NULL, N'Colinas das Flores', N'Ibiassucê', N'BA', N'40054-340', -14.256185, -42.255554),
            (N'Consultor', 1055, N'VICENTE TEIXEIRA DUTRA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Alameda Nova das Acácias', N'1773', NULL, N'Recanto dos Ventos', N'Simões Filho', N'BA', N'40054-513', -12.780614, -38.402272),
            (N'Consultor', 744, N'VICENTE SAMPAIO FONSECA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Largo da Lua', N'224', N'Conjunto 103', N'Mirante dos Sabiás', N'Lagoa Grande', N'PE', N'50054-686', -8.999175, -40.262063),
            (N'Consultor', 399, N'HELENA CAMPOS BARBOSA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Rua Nova do Bosque', N'1758', N'Conjunto 104', N'Jardim da Figueira', N'São Vicente Ferrer', N'PE', N'50054-859', -7.580227, -35.472988),
            (N'Consultor', 164, N'ELISA SERRANO ANDRADE', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Caminho do Sol', N'2933', N'Conjunto 105', N'Recanto das Hortênsias', N'Caetés', N'PE', N'50055-032', -8.789677, -36.61295),
            (N'Consultor', NULL, N'LARA LINS PAIVA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Estrada do Cedro', N'1461', NULL, N'Colinas dos Pinhais', N'Ipubi', N'PE', N'50055-205', -7.656804, -40.161647),
            (N'Consultor', 114, N'AMANDA DUTRA LOPES', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Via do Horizonte', N'720', NULL, N'Morada das Hortênsias', N'São Joaquim do Monte', N'PE', N'50055-378', -8.42714, -35.807321),
            (N'Consultor', 545, N'JOANA MENDES REZENDE', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Praça do Cedro', N'944', NULL, N'Jardim dos Ventos', N'Gameleiras', N'MG', N'30055-551', -15.083348, -43.118031),
            (N'Consultor', 56, N'ROBERTA ASSUNÇÃO XAVIER', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Avenida das Acácias', N'1045', NULL, N'Alameda dos Ventos', N'Piracema', N'MG', N'30055-724', -20.523083, -44.487264),
            (N'Consultor', 459, N'VERA CORRÊA GOUVEIA', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Avenida das Águas', N'2009', NULL, N'Portal dos Ventos', N'Lavras', N'MG', N'30055-897', -21.232065, -45.002127),
            (N'Consultor', 1036, N'FERNANDO FONSECA NEVES', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Travessa da Estação', N'2799', NULL, N'Jardim dos Ventos', N'Gameleiras', N'MG', N'30055-551', -15.089672, -43.116328),
            (N'Consultor', 769, N'ALEX SOUSA LOPES', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Via das Flores', N'1749', NULL, N'Colinas dos Ventos', N'Magalhães Barata', N'PA', N'66056-243', -0.824761, -47.588999),
            (N'Consultor', 426, N'ELISA SERRANO NEVES', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Via das Palmeiras', N'596', NULL, N'Morada das Palmeiras', N'Cametá', N'PA', N'66056-416', -2.238308, -49.490845),
            (N'Consultor', 887, N'ÍTALO NUNES ASSUNÇÃO', NULL, NULL, 21, N'1050 AURORA MARINHO CONSULTORIA LTDA', N'Via do Cedro', N'3246', NULL, N'Colinas dos Ventos', N'Magalhães Barata', N'PA', N'66056-243', -0.811993, -47.601659),
            (N'Consultor', 758, N'SÉRGIO BATISTA XAVIER', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Largo das Águas', N'3205', NULL, N'Caminho das Águas', N'Buritama', N'SP', N'01056-762', -21.056656, -50.133008),
            (N'Consultor', 318, N'GUSTAVO RAMOS SILVEIRA', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Travessa das Andorinhas', N'2518', NULL, N'Recanto dos Ipês', N'Américo de Campos', N'SP', N'01056-935', -20.312286, -49.748668),
            (N'Consultor', 866, N'PEDRO FARIAS MOTA', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Rua Nova das Palmeiras', N'14A', NULL, N'Alameda das Águas', N'Tietê', N'SP', N'01053-475', -23.1325, -47.691172),
            (N'Consultor', 780, N'OLÍVIA CALDAS CAMPOS', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Avenida das Palmeiras', N'21 B', N'Conjunto 106', N'Alameda das Águas', N'Tietê', N'SP', N'01057-281', -23.120836, -47.698894),
            (N'Consultor', 189, N'MIGUEL AGUIAR MOTA', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Praça dos Sabiás', N'495', NULL, N'Morada das Águas', N'Nova Odessa', N'SP', N'01057-454', -22.781167, -47.301738),
            (N'Consultor', 2, N'CÉSAR LINS REZENDE', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Via do Campo', N'1847', NULL, N'Jardim do Mirante', N'Taguaí', N'SP', N'01057-627', -23.453933, -49.391604),
            (N'Consultor', 1019, N'BEATRIZ AVELAR NEVES', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Rua Nova dos Jasmins', N'410', NULL, N'Jardim da Colina', N'Assis', N'SP', N'01057-800', -22.657053, -50.431169),
            (N'Consultor', 311, N'ELISA PAIVA REZENDE', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Travessa do Horizonte', N'869', NULL, N'Morada das Andorinhas', N'Motuca', N'SP', N'01057-973', -21.508485, -48.146271),
            (N'Consultor', 1029, N'ANA MOTA TEIXEIRA', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Avenida do Bosque', N'2623', NULL, N'Jardim do Cedro', N'Conceição do Jacuípe', N'BA', N'40058-146', -12.33619, -38.755584),
            (N'Consultor', 404, N'BEATRIZ ALCÂNTARA QUEIROZ', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Praça das Andorinhas', N'3021', NULL, N'Jardim dos Cristais', N'Sapeaçu', N'BA', N'40058-319', -12.721658, -39.198344),
            (N'Consultor', 717, N'VINÍCIUS RAMOS SOUSA', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Estrada dos Ventos', N'1067', NULL, N'Recanto das Flores', N'Jitaúna', N'BA', N'40058-492', -14.018777, -39.880841),
            (N'Consultor', 752, N'LUIZ SILVEIRA FARIAS', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Passagem do Horizonte', N'1637', NULL, N'Caminho dos Jasmins', N'Jaguarari', N'BA', N'40058-665', -10.24657, -40.215272),
            (N'Consultor', 1052, N'ELISA GUEDES ANDRADE', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Jaguarari', N'BA', NULL, -10.251974, -40.214561),
            (N'Consultor', 1070, N'NINA AVELAR VIANA', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Praça do Poente', N'53A', NULL, N'Colinas das Flores', N'Ibiassucê', N'BA', N'40059-011', -14.262653, -42.271478),
            (N'Consultor', 571, N'HELENA PIMENTEL REZENDE', NULL, NULL, 49, N'1087 NÚCLEO DO VALE CONSULTORIA LTDA', N'Alameda Nova da Figueira', N'2536', NULL, N'Mirante dos Jasmins', N'Ituaçu', N'BA', N'40059-184', -13.805454, -41.30622),
            (N'Consultor', 740, N'ANA DUTRA LEMOS', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Alameda das Palmeiras', N'2528', NULL, N'Alameda dos Jasmins', N'São Luís Gonzaga do Maranhão', N'MA', N'65059-357', -4.395759, -44.652428),
            (N'Consultor', 544, N'VICENTE AGUIAR PRADO', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Caminho das Hortênsias', N'878', NULL, N'Alameda dos Jasmins', N'São Luís Gonzaga do Maranhão', N'MA', N'65059-530', -4.37992, -44.667736),
            (N'Consultor', 141, N'VINÍCIUS TEIXEIRA SOARES', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Passagem dos Sabiás', N'102-C', NULL, N'Recanto das Araucárias', N'Esperantinópolis', N'MA', N'65059-703', -4.87842, -44.689897),
            (N'Consultor', 832, N'BEATRIZ MORAIS NEVES', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'São José de Ribamar', N'MA', NULL, -2.550161, -44.073024),
            (N'Consultor', 1006, N'RAQUEL ALCÂNTARA SILVEIRA', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Rua Nova do Campo', N'65', NULL, N'Alameda dos Jasmins', N'São Luís Gonzaga do Maranhão', N'MA', N'65060-049', -4.380211, -44.657667),
            (N'Consultor', 986, N'JOANA MENDES VILELA', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Passagem das Águas', N'2469', NULL, N'Portal dos Pinhais', N'Santa Maria da Boa Vista', N'PE', N'50060-222', -8.814968, -39.81071),
            (N'Consultor', 937, N'FERNANDO SILVEIRA PAIVA', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Via do Mirante', N'62', NULL, N'Alameda das Fontes', N'Ouricuri', N'PE', N'50060-395', -7.888486, -40.06804),
            (N'Consultor', 595, N'LUIZ TEIXEIRA MONTEIRO', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Largo das Flores', N'1345', NULL, N'Colinas dos Pinhais', N'Ipubi', N'PE', N'50060-568', -7.661263, -40.163695),
            (N'Consultor', 346, N'LÍVIA CALDAS ANDRADE', NULL, NULL, 42, N'1124 AURORA DO NORTE CONSULTORIA LTDA', N'Rua Nova do Cedro', N'722', NULL, N'Portal das Orquídeas', N'Alagoinha', N'PE', N'50060-741', -8.45209, -36.766081),
            (N'Consultor', 121, N'BEATRIZ SERRANO NUNES', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', N'Alameda Nova das Araucárias', N'1773', NULL, N'Recanto do Cedro', N'Cardoso Moreira', N'RJ', N'20060-914', -21.482873, -41.61005),
            (N'Consultor', 367, N'SÉRGIO FREITAS DUTRA', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Teresópolis', N'RJ', NULL, -22.424689, -42.980233),
            (N'Consultor', 764, N'OLÍVIA SOARES MORAIS', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', N'Estrada da Lua', N'2255', NULL, N'Morada do Sol', N'Itatiaia', N'RJ', N'20061-260', -22.505136, -44.581896),
            (N'Consultor', 768, N'PEDRO MOTA XAVIER', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', N'Estrada dos Pinhais', N'2946', NULL, N'Mirante do Lago', N'Trajano de Moraes', N'RJ', N'20061-433', -22.059724, -42.046839),
            (N'Consultor', 59, N'VERA ANDRADE FREITAS', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', N'Praça do Lago', N'2805', NULL, N'Vila dos Pinhais', N'Cachoeiras de Macacu', N'RJ', N'20061-606', -22.470246, -42.65673),
            (N'Consultor', 495, N'LARA VIEIRA LINS', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', N'Via das Araucárias', N'2531', NULL, N'Morada dos Pinhais', N'Ipixuna do Pará', N'PA', N'66061-779', -2.55354, -47.516152),
            (N'Consultor', 944, N'HELENA LOPES GUEDES', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', N'Largo do Sol', N'3174', N'Conjunto 107', N'Parque das Araucárias', N'Rurópolis', N'PA', N'66061-952', -4.097705, -54.899655),
            (N'Consultor', 337, N'PEDRO XAVIER GOUVEIA', NULL, NULL, 84, N'1161 VALE DO VALE CONSULTORIA LTDA', N'Alameda das Hortênsias', N'1588', NULL, N'Morada da Estação', N'Santa Bárbara do Pará', N'PA', N'66062-125', -1.17768, -48.234661),
            (N'Consultor', 945, N'NINA NEVES MORAIS', NULL, NULL, 61, N'1198 FAROL DOURADO CONSULTORIA LTDA', N'Alameda dos Sabiás', N'203', NULL, N'Parque do Lago', N'Várzea Alegre', N'CE', N'60062-298', -6.783641, -39.309495),
            (N'Consultor', 747, N'DAVI MENDES ASSUNÇÃO', NULL, NULL, 61, N'1198 FAROL DOURADO CONSULTORIA LTDA', N'Travessa dos Sabiás', N'1713', N'Conjunto 108', N'Colinas dos Jasmins', N'Crato', N'CE', N'60062-471', -7.214853, -39.390916),
            (N'Consultor', 49, N'AMANDA FARIAS FONSECA', NULL, NULL, 61, N'1198 FAROL DOURADO CONSULTORIA LTDA', N'Caminho dos Ipês', N'2957', NULL, N'Morada das Castanheiras', N'Coreaú', N'CE', N'60062-644', -3.525201, -40.64715),
            (N'Consultor', 499, N'AMANDA MORAIS ANDRADE', NULL, NULL, 61, N'1198 FAROL DOURADO CONSULTORIA LTDA', N'Travessa das Águas', N'722', NULL, N'Jardim da Lua', N'Barreirinha', N'AM', N'69062-817', -2.791716, -57.071921),
            (N'Consultor', 585, N'NINA GUEDES SILVEIRA', NULL, NULL, 61, N'1198 FAROL DOURADO CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Careiro', N'AM', NULL, -3.755471, -60.386017),
            (N'Consultor', 466, N'OLÍVIA SOUSA FONSECA', NULL, NULL, 61, N'1198 FAROL DOURADO CONSULTORIA LTDA', N'Passagem dos Pinhais', N'1521', NULL, N'Colinas das Araucárias', N'Coari', N'AM', N'69063-163', -4.096432, -63.160844),
            (N'Consultor', 335, N'ALEX SERRANO MORAIS', NULL, NULL, 61, N'1198 FAROL DOURADO CONSULTORIA LTDA', N'Passagem dos Ipês', N'211', NULL, N'Portal das Fontes', N'Caapiranga', N'AM', N'69063-336', -3.329528, -61.231038),
            (N'Consultor', 860, N'FERNANDO LINS PRADO', NULL, NULL, 34, N'1235 VALE CELESTE CONSULTORIA LTDA', N'Largo das Palmeiras', N'878', NULL, N'Caminho dos Pinhais', N'Carmo da Mata', N'MG', N'30063-509', -20.571901, -44.878202),
            (N'Consultor', 981, N'PEDRO PIMENTEL MOTA', NULL, NULL, 34, N'1235 VALE CELESTE CONSULTORIA LTDA', N'Estrada das Acácias', N'1682', N'Conjunto 109', N'Mirante das Andorinhas', N'Senhora de Oliveira', N'MG', N'30063-682', -20.78848, -43.349058),
            (N'Consultor', 965, N'ANA BARBOSA FONSECA', NULL, NULL, 34, N'1235 VALE CELESTE CONSULTORIA LTDA', N'Passagem dos Cristais', N'2623', NULL, N'Jardim dos Ventos', N'Gameleiras', N'MG', N'30063-855', -15.07749, -43.111235),
            (N'Consultor', 974, N'ALEX FONSECA PRADO', NULL, NULL, 34, N'1235 VALE CELESTE CONSULTORIA LTDA', N'Via das Andorinhas', N'2816', N'Conjunto 110', N'Colinas das Hortênsias', N'Porto Feliz', N'SP', N'01064-028', -23.208922, -47.532743),
            (N'Consultor', 407, N'HELENA VILELA PIMENTEL', NULL, NULL, 34, N'1235 VALE CELESTE CONSULTORIA LTDA', N'Alameda do Horizonte', N'66', NULL, N'Parque do Poente', N'Engenheiro Coelho', N'SP', N'01064-201', -22.489299, -47.195319),
            (N'Consultor', 274, N'PEDRO XAVIER SILVEIRA', NULL, NULL, 41, N'1272 TRILHA DO VALE CONSULTORIA LTDA', N'Via das Castanheiras', N'2855', NULL, N'Colinas das Águas', N'Coroatá', N'MA', N'65064-374', -4.151102, -44.12762),
            (N'Consultor', 225, N'LÍVIA CAMPOS VIEIRA', NULL, NULL, 41, N'1272 TRILHA DO VALE CONSULTORIA LTDA', N'Avenida dos Ventos', N'S/N', NULL, N'Portal do Mirante', N'Formosa da Serra Negra', N'MA', N'65064-547', -6.444539, -46.180897),
            (N'Consultor', 235, N'LARA MORAIS XAVIER', NULL, NULL, 41, N'1272 TRILHA DO VALE CONSULTORIA LTDA', N'Rua Nova das Aroeiras', N'2178', NULL, N'Mirante dos Cristais', N'Zé Doca', N'MA', N'65064-720', -3.272773, -45.643449),
            (N'Consultor', 703, N'GUSTAVO BATISTA FONSECA', NULL, NULL, 41, N'1272 TRILHA DO VALE CONSULTORIA LTDA', N'Alameda Nova do Campo', N'2717', NULL, N'Alameda das Flores', N'Matinha', N'MA', N'65064-893', -3.10917, -45.021051),
            (N'Consultor', 240, N'LÍVIA VIANA SOUSA', NULL, NULL, 41, N'1272 TRILHA DO VALE CONSULTORIA LTDA', N'Via dos Ventos', N'2078', NULL, N'Vila do Mirante', N'Bacabeira', N'MA', N'65065-066', -2.968136, -44.329702),
            (N'Consultor', 169, N'JOANA FREITAS LACERDA', NULL, NULL, 19, N'1309 PORTO DE CRISTAL CONSULTORIA LTDA', N'Alameda Nova do Lago', N'3138', NULL, N'Parque do Horizonte', N'Agrestina', N'PE', N'50065-239', -8.455528, -35.946359),
            (N'Consultor', 882, N'ALEX XAVIER ANDRADE', NULL, NULL, 19, N'1309 PORTO DE CRISTAL CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Terra Nova', N'PE', NULL, -8.223331, -39.378922),
            (N'Consultor', 939, N'DAVI NUNES QUEIROZ', NULL, NULL, 19, N'1309 PORTO DE CRISTAL CONSULTORIA LTDA', N'Rua Nova dos Pinhais', N'2468', NULL, N'Recanto das Orquídeas', N'Flores', N'PE', N'50065-585', -7.848176, -37.988941),
            (N'Consultor', 450, N'ANA RAMOS DUTRA', NULL, NULL, 19, N'1309 PORTO DE CRISTAL CONSULTORIA LTDA', N'Praça das Flores', N'1966', N'Conjunto 111', N'Portal das Orquídeas', N'Alagoinha', N'PE', N'50065-758', -8.43564, -36.779456),
            (N'Consultor', 34, N'LÍVIA GOUVEIA FONSECA', NULL, NULL, 112, N'1346 PORTO BOREAL CONSULTORIA LTDA', N'Estrada dos Ventos', N'2536', NULL, N'Recanto das Flores', N'Jitaúna', N'BA', N'40058-492', -14.018777, -39.880841),
            (N'Consultor', 354, N'RAQUEL LEMOS SOUSA', NULL, NULL, 112, N'1346 PORTO BOREAL CONSULTORIA LTDA', N'Rua das Hortênsias', N'1828', NULL, N'Morada das Araucárias', N'Ichu', N'BA', N'40066-104', -11.727467, -39.189208),
            (N'Consultor', 931, N'ROBERTA DANTAS FONSECA', NULL, NULL, 112, N'1346 PORTO BOREAL CONSULTORIA LTDA', N'Alameda Nova dos Pinhais', N'1749', NULL, N'Parque do Cedro', N'Taperoá', N'BA', N'40066-277', -13.53443, -39.111049),
            (N'Consultor', 840, N'VICENTE REZENDE MOTA', NULL, NULL, 86, N'1383 FAROL DO VALE CONSULTORIA LTDA', N'Alameda Nova dos Sabiás', N'851', NULL, N'Alameda dos Pinhais', N'Trairão', N'PA', N'66066-450', -4.560101, -55.94822),
            (N'Consultor', 42, N'FERNANDO NEVES REZENDE', NULL, NULL, 86, N'1383 FAROL DO VALE CONSULTORIA LTDA', N'Rua da Figueira', N'1223', NULL, N'Alameda dos Cristais', N'Mojuí dos Campos', N'PA', N'66066-623', -2.68648, -54.62906),
            (N'Consultor', 716, N'AMANDA AVELAR SOARES', NULL, NULL, 11, N'1420 VALE MARINHO CONSULTORIA LTDA', N'Rua Nova da Estação', N'3205', NULL, N'Recanto das Andorinhas', N'São José de Ribamar', N'MA', N'65066-796', -2.545323, -44.073417),
            (N'Consultor', 648, N'CÉSAR RAMOS VIANA', NULL, NULL, 11, N'1420 VALE MARINHO CONSULTORIA LTDA', N'Passagem das Hortênsias', N'1713', NULL, N'Colinas dos Sabiás', N'Cururupu', N'MA', N'65052-091', -1.810665, -44.847792),
            (N'Consultor', 366, N'BEATRIZ MOTA DUTRA', NULL, NULL, 66, N'1457 VALE BOREAL CONSULTORIA LTDA', N'Praça da Lua', N'606', NULL, N'Colinas da Lua', N'Três Fronteiras', N'SP', N'01067-142', -20.22707, -50.89922),
            (N'Consultor', 343, N'CÉSAR LUZ PAIVA', NULL, NULL, 66, N'1457 VALE BOREAL CONSULTORIA LTDA', N'Praça do Mirante', N'2356', N'Conjunto 112', N'Vila das Aroeiras', N'Cássia dos Coqueiros', N'SP', N'01067-315', -21.285878, -47.178954),
            (N'Consultor', 403, N'JOANA LACERDA LOPES', NULL, NULL, 97, N'1494 ELO DO NORTE CONSULTORIA LTDA', N'Alameda Nova do Cedro', N'2272', NULL, N'Colinas das Aroeiras', N'Monte Carmelo', N'MG', N'30067-488', -18.723288, -47.499482),
            (N'Consultor', 604, N'ANA LUZ SAMPAIO', NULL, NULL, 97, N'1494 ELO DO NORTE CONSULTORIA LTDA', N'Caminho das Palmeiras', N'462', NULL, N'Portal do Sol', N'Piedade dos Gerais', N'MG', N'30067-661', -20.482688, -44.217036),
            (N'Consultor', 760, N'ANA LINS VIEIRA', NULL, NULL, 114, N'1531 NÚCLEO CELESTE CONSULTORIA LTDA', N'Alameda Nova dos Cristais', N'563', N'Conjunto 113', N'Mirante do Lago', N'Trajano de Moraes', N'RJ', N'20067-834', -22.05019, -42.05498),
            (N'Consultor', 454, N'MIGUEL PAIVA GUEDES', NULL, NULL, 114, N'1531 NÚCLEO CELESTE CONSULTORIA LTDA', N'Travessa das Acácias', N'1469', NULL, N'Parque do Bosque', N'Duque de Caxias', N'RJ', N'20068-007', -22.800395, -43.295275),
            (N'Consultor', 290, N'BEATRIZ REZENDE MENDES', NULL, NULL, 38, N'1568 FAROL DA SERRA CONSULTORIA LTDA', N'Avenida da Estação', N'14A', NULL, N'Recanto do Arco', N'Mirangaba', N'BA', N'40068-180', -10.949432, -40.575835),
            (N'Consultor', 390, N'ANA FARIAS MENDES', NULL, NULL, 38, N'1568 FAROL DA SERRA CONSULTORIA LTDA', N'Avenida do Horizonte', N'2833', N'Conjunto 114', N'Caminho do Cedro', N'Santo Antônio de Jesus', N'BA', N'40068-353', -12.967579, -39.247162),
            (N'Consultor', 6, N'ALEX PIMENTEL SERRANO', NULL, NULL, 81, N'1605 ESTAÇÃO DOURADO CONSULTORIA LTDA', N'Largo do Horizonte', N'1445', N'Conjunto 115', N'Alameda da Estação', N'Tacaimbó', N'PE', N'50068-526', -8.29441, -36.297264),
            (N'Consultor', 802, N'PEDRO PRADO QUEIROZ', NULL, NULL, 81, N'1605 ESTAÇÃO DOURADO CONSULTORIA LTDA', N'Via da Colina', N'2994', NULL, N'Caminho das Araucárias', N'Palmeirina', N'PE', N'50068-699', -9.026676, -36.320888),
            (N'Consultor', 113, N'ALEX BATISTA MENDES', NULL, NULL, 85, N'1642 ESTAÇÃO DO VALE CONSULTORIA LTDA', N'Estrada das Flores', N'1115', NULL, N'Mirante do Poente', N'Piçarra', N'PA', N'66068-872', -6.422808, -48.876907),
            (N'Consultor', 746, N'HELENA ALCÂNTARA FARIAS', NULL, NULL, 85, N'1642 ESTAÇÃO DO VALE CONSULTORIA LTDA', N'Travessa da Colina', N'457', NULL, N'Morada das Palmeiras', N'Cametá', N'PA', N'66069-045', -2.253437, -49.484658),
            (N'Consultor', 472, N'AMANDA AVELAR DUTRA', NULL, NULL, 25, N'1679 ESTAÇÃO CELESTE CONSULTORIA LTDA', N'Praça das Araucárias', N'2722', NULL, N'Parque do Sol', N'Pedra Branca', N'CE', N'60069-218', -5.443159, -39.700149),
            (N'Consultor', 959, N'BEATRIZ MORAIS SILVEIRA', NULL, NULL, 25, N'1679 ESTAÇÃO CELESTE CONSULTORIA LTDA', N'Passagem dos Jasmins', N'941', NULL, N'Jardim do Sol', N'Beberibe', N'CE', N'60069-391', -4.175401, -38.126842),
            (N'Consultor', 881, N'ELISA CALDAS REZENDE', NULL, NULL, 107, N'1716 NÚCLEO DOURADO CONSULTORIA LTDA', N'Estrada das Hortênsias', N'615', NULL, N'Parque do Mirante', N'Tutóia', N'MA', N'65069-564', -2.746808, -42.2851),
            (N'Consultor', 580, N'MIGUEL PIMENTEL QUEIROZ', NULL, NULL, 107, N'1716 NÚCLEO DOURADO CONSULTORIA LTDA', N'Avenida das Andorinhas', N'2944', NULL, N'Mirante das Acácias', N'São Pedro da Água Branca', N'MA', N'65069-737', -5.095031, -48.426864),
            (N'Consultor', 1071, N'HELENA CALDAS PRADO', NULL, NULL, 32, N'1753 LAGOA DO VALE CONSULTORIA LTDA', N'Via dos Pinhais', N'21 B', NULL, N'Mirante do Sol', N'Sales Oliveira', N'SP', N'01069-910', -20.755565, -47.836928),
            (N'Consultor', 39, N'GUSTAVO MORAIS BATISTA', NULL, NULL, 32, N'1753 LAGOA DO VALE CONSULTORIA LTDA', N'Alameda do Campo', N'615', NULL, N'Caminho do Mirante', N'Juquitiba', N'SP', N'01070-083', -23.928671, -47.049871),
            (N'Consultor', 771, N'ELISA BATISTA PIMENTEL', NULL, NULL, 77, N'1790 ESTRELA DAS ÁGUAS CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Martins Soares', N'MG', NULL, -20.255176, -41.86176),
            (N'Consultor', 1024, N'RAQUEL CAMPOS CALDAS', NULL, NULL, 77, N'1790 ESTRELA DAS ÁGUAS CONSULTORIA LTDA', N'Travessa do Cedro', N'62', NULL, N'Jardim dos Ventos', N'Gameleiras', N'MG', N'30070-429', -15.082642, -43.104909),
            (N'Consultor', 365, N'PEDRO MONTEIRO LINS', NULL, NULL, 58, N'1827 TRILHA DE CRISTAL CONSULTORIA LTDA', N'Alameda dos Jasmins', N'427', N'Conjunto 116', N'Portal do Campo', N'Mesquita', N'RJ', N'20070-602', -22.819655, -43.486643),
            (N'Consultor', 1054, N'GUSTAVO LINS SILVEIRA', NULL, NULL, 58, N'1827 TRILHA DE CRISTAL CONSULTORIA LTDA', N'Via do Lago', N'2742', NULL, N'Portal do Campo', N'Mesquita', N'RJ', N'20070-775', -22.811471, -43.477888),
            (N'Consultor', 772, N'VICENTE VIANA REZENDE', NULL, NULL, 33, N'1864 AURORA DA SERRA CONSULTORIA LTDA', N'Estrada das Araucárias', N'2856', NULL, N'Mirante dos Ventos', N'Campo Verde', N'MT', N'78070-948', -15.529272, -55.158773),
            (N'Consultor', 222, N'BEATRIZ SOARES PIMENTEL', NULL, NULL, 48, N'1901 TRILHA DA SERRA CONSULTORIA LTDA', N'Alameda das Fontes', N'53A', NULL, N'Jardim do Bosque', N'Ibirama', N'SC', N'88071-121', -27.056454, -49.52232),
            (N'Consultor', 657, N'ÍTALO FONSECA FREITAS', NULL, NULL, 31, N'1938 SERRA DE CRISTAL CONSULTORIA LTDA', N'Via das Fontes', N'971', NULL, N'Parque dos Jasmins', N'Júlio de Castilhos', N'RS', N'90071-294', -29.232814, -53.685198),
            (N'Consultor', 739, N'AMANDA VIANA BATISTA', NULL, NULL, 99, N'1975 PONTE DE CRISTAL CONSULTORIA LTDA', N'Largo do Poente', N'1410', NULL, N'Vila das Araucárias', N'Vianópolis', N'GO', N'74071-467', -16.72486, -48.51526),
            (N'Consultor', 662, N'PEDRO FREITAS CORRÊA', NULL, NULL, 12, N'2012 NÚCLEO BOREAL CONSULTORIA LTDA', N'Praça da Figueira', N'2538', NULL, N'Alameda das Orquídeas', N'Mirante', N'BA', N'40071-640', -14.239975, -40.777118),
            (N'Consultor', 3, N'VICENTE FREITAS MOTA', NULL, NULL, 5, N'2049 TRILHA DO NORTE CONSULTORIA LTDA', N'Caminho do Bosque', N'2805', NULL, N'Colinas dos Pinhais', N'Ipubi', N'PE', N'50071-813', -7.673802, -40.172423),
            (N'Consultor', NULL, N'ELISA NEVES FREITAS', NULL, NULL, 24, N'2086 SERRA DA SERRA CONSULTORIA LTDA', N'Largo do Sol', N'906', NULL, N'Parque das Araucárias', N'Rurópolis', N'PA', N'66061-952', -4.097705, -54.899655),
            (N'Consultor', 273, N'MIGUEL BATISTA GOUVEIA', NULL, NULL, 75, N'2123 FAROL BOREAL CONSULTORIA LTDA', N'Avenida da Lua', N'102-C', NULL, N'Vila das Fontes', N'Pedra Branca', N'CE', N'60072-159', -5.438178, -39.712539),
            (N'Consultor', 679, N'LÍVIA CALDAS SOARES', NULL, NULL, 23, N'2160 AURORA CELESTE CONSULTORIA LTDA', N'Caminho dos Pinhais', N'446', NULL, N'Jardim das Aroeiras', N'Coari', N'AM', N'69072-332', -4.114655, -63.163843),
            (N'Consultor', 803, N'GUSTAVO AGUIAR GUEDES', NULL, NULL, 7, N'2197 ESTRELA MARINHO CONSULTORIA LTDA', N'Largo das Hortênsias', N'1172', NULL, N'Alameda das Aroeiras', N'Paranaíta', N'MT', N'78072-505', -9.657341, -56.462679),
            (N'Consultor', 106, N'OLÍVIA NUNES GUEDES', NULL, NULL, 13, N'PONTE DO NORTE CONSULTORIA LTDA', N'Via dos Ipês', N'1709', NULL, N'Morada do Poente', N'São Miguel do Oeste', N'SC', N'88072-678', -26.707935, -53.531644),
            (N'Consultor', 170, N'GUSTAVO QUEIROZ ASSUNÇÃO', NULL, NULL, 70, N'ESTAÇÃO DO NORTE CONSULTORIA LTDA', N'Avenida dos Cristais', N'2985', NULL, N'Caminho do Campo', N'Barão', N'RS', N'90072-851', -29.376709, -51.489454),
            (N'Consultor', 572, N'HELENA SILVEIRA XAVIER', NULL, NULL, 90, N'PORTO DO NORTE CONSULTORIA LTDA', N'Caminho dos Sabiás', N'3021', N'Conjunto 117', N'Vila dos Sabiás', N'Mozarlândia', N'GO', N'74073-024', -14.734116, -50.556853),
            (N'Consultor', 402, N'VINÍCIUS FREITAS RAMOS', NULL, NULL, 105, N'PORTO DAS ÁGUAS CONSULTORIA LTDA', N'Praça das Aroeiras', N'1636', NULL, N'Jardim dos Ipês', N'Caiçara', N'PB', N'58073-197', -6.616567, -35.459936),
            (N'Consultor', 666, N'VICENTE PAIVA LINS', NULL, NULL, 71, N'VALE DOURADO CONSULTORIA LTDA', N'Rua Nova das Acácias', N'2801', NULL, N'Vila do Cedro', N'Mercedes', N'PR', N'80073-370', -24.471131, -54.146547),
            (N'Consultor', 20, N'DAVI ANDRADE QUEIROZ', NULL, NULL, 108, N'LAGOA CELESTE CONSULTORIA LTDA', N'Via do Poente', N'S/N', NULL, N'Recanto das Águas', N'Brejo', N'MA', N'65073-543', -3.677293, -42.747174),
            (N'Consultor', 94, N'VINÍCIUS DANTAS AGUIAR', NULL, NULL, 52, N'TRILHA CELESTE CONSULTORIA LTDA', N'Travessa das Flores', N'1253', NULL, N'Mirante da Figueira', N'Morro Agudo', N'SP', N'01073-716', -20.713008, -48.051213),
            (N'Consultor', 555, N'LARA DANTAS LINS', NULL, NULL, 98, N'SERRA CELESTE CONSULTORIA LTDA', N'Alameda das Acácias', N'14A', N'Conjunto 118', N'Alameda do Mirante', N'Sapeaçu', N'BA', N'40073-889', -12.730529, -39.195694),
            (N'Consultor', 32, N'ÍTALO LUZ ALCÂNTARA', NULL, NULL, 101, N'LAGOA DO NORTE CONSULTORIA LTDA', N'Rua Nova do Cedro', N'446', NULL, N'Portal das Orquídeas', N'Alagoinha', N'PE', N'50060-741', -8.45209, -36.766081),
            (N'Consultor', 1, N'JOANA AVELAR AGUIAR', NULL, NULL, 45, N'ESTRELA BOREAL CONSULTORIA LTDA', N'Travessa das Araucárias', N'1207', N'Conjunto 119', N'Mirante do Mirante', N'Lagamar', N'MG', N'30074-235', -18.188088, -46.814052),
            (N'Consultor', 15, N'VERA PIMENTEL AVELAR', NULL, NULL, 10, N'TRILHA DAS ÁGUAS CONSULTORIA LTDA', N'Travessa do Mirante', N'819', NULL, N'Jardim do Arco', N'Xinguara', N'PA', N'66074-408', -7.097081, -49.960605),
            (N'Consultor', 523, N'DAVI SERRANO ALCÂNTARA', NULL, NULL, 69, N'TRILHA DOURADO CONSULTORIA LTDA', N'Praça dos Jasmins', N'21 B', N'Conjunto 120', N'Alameda das Palmeiras', N'Santo Antônio de Pádua', N'RJ', N'20074-581', -21.51365, -42.191905),
            (N'Consultor', 79, N'GUSTAVO BARBOSA MONTEIRO', NULL, NULL, 9, N'LAGOA MARINHO CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Crato', N'CE', NULL, -7.226476, -39.404178),
            (N'Consultor', 243, N'HELENA CAMPOS ASSUNÇÃO', NULL, NULL, 106, N'ELO DAS ÁGUAS CONSULTORIA LTDA', N'Estrada das Águas', N'38', NULL, N'Jardim dos Sabiás', N'Coari', N'AM', N'69074-927', -4.112508, -63.151966),
            (N'Consultor', 488, N'ELISA PRADO MOTA', NULL, NULL, 110, N'ELO DA SERRA CONSULTORIA LTDA', N'Avenida do Poente', N'1345', NULL, N'Alameda das Hortênsias', N'Campo Verde', N'MT', N'78075-100', -15.538483, -55.173126),
            (N'Consultor', 67, N'GUSTAVO SAMPAIO DANTAS', NULL, NULL, 89, N'LAGOA DOURADO CONSULTORIA LTDA', N'Largo dos Ventos', N'2737', N'Conjunto 121', N'Colinas das Acácias', N'Cerro Negro', N'SC', N'88075-273', -27.799455, -50.840907),
            (N'Consultor', 893, N'NINA REZENDE RAMOS', NULL, NULL, 78, N'AURORA DOURADO CONSULTORIA LTDA', N'Alameda das Aroeiras', N'2586', NULL, N'Alameda do Bosque', N'Barão', N'RS', N'90075-446', -29.383018, -51.495041),
            (N'Consultor', 29, N'VERA NUNES CORRÊA', NULL, NULL, 80, N'PONTE DO VALE CONSULTORIA LTDA', N'Travessa dos Pinhais', N'530', NULL, N'Caminho do Horizonte', N'Córrego do Ouro', N'GO', N'74075-619', -16.288367, -50.554518),
            (N'Consultor', 587, N'NINA FARIAS ASSUNÇÃO', NULL, NULL, 88, N'ELO DE CRISTAL CONSULTORIA LTDA', N'Rua do Mirante', N'3025', N'Conjunto 122', N'Alameda das Castanheiras', N'Cajazeirinhas', N'PB', N'58075-792', -6.966081, -37.815463),
            (N'Consultor', 143, N'VICENTE PIMENTEL CAMPOS', NULL, NULL, 57, N'PORTO DA SERRA CONSULTORIA LTDA', N'Praça do Campo', N'25', NULL, N'Vila da Lua', N'Palmas', N'PR', N'80075-965', -26.498429, -51.999546),
            (N'Consultor', 588, N'CÉSAR LUZ SOUSA', NULL, NULL, 35, N'PONTE BOREAL CONSULTORIA LTDA', N'Passagem das Araucárias', N'51', N'Conjunto 123', N'Jardim da Estação', N'Pacaraima', N'RR', N'69376-138', 4.48899, -61.142637),
            (N'Consultor', 854, N'OLÍVIA ALCÂNTARA VIANA', NULL, NULL, 53, N'ELO MARINHO CONSULTORIA LTDA', N'Estrada das Andorinhas', N'2238', NULL, N'Colinas da Estação', N'Alcinópolis', N'MS', N'79076-311', -18.318547, -53.705587),
            (N'Consultor', 718, N'LUIZ BARBOSA SILVEIRA', NULL, NULL, 22, N'ELO DOURADO CONSULTORIA LTDA', N'Alameda dos Ventos', N'1822', NULL, N'Portal da Figueira', N'Atalaia', N'AL', N'57076-484', -9.525924, -35.99416),
            (N'Consultor', 37, N'LARA QUEIROZ DANTAS', NULL, NULL, 2, N'NÚCLEO DA SERRA CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Pedro Canário', N'ES', NULL, -18.288656, -39.948303),
            (N'Consultor', 437, N'VINÍCIUS MORAIS CAMPOS', NULL, NULL, 4, N'ESTAÇÃO DA SERRA CONSULTORIA LTDA', N'Rua das Aroeiras', N'553', NULL, N'Portal das Águas', N'Jardim do Seridó', N'RN', N'59076-830', -6.577085, -36.757261),
            (N'Consultor', 99, N'CÉSAR SERRANO QUEIROZ', NULL, NULL, 36, N'AURORA BOREAL CONSULTORIA LTDA', N'Avenida do Lago', N'1001', NULL, N'Mirante da Estação', N'Zé Doca', N'MA', N'65077-003', -3.28633, -45.642169),
            (N'Consultor', 433, N'VERA ASSUNÇÃO PAIVA', NULL, NULL, 56, N'FAROL MARINHO CONSULTORIA LTDA', N'Caminho das Fontes', N'2890', NULL, N'Colinas dos Ipês', N'Rancharia', N'SP', N'01077-176', -22.210319, -50.907606),
            (N'Consultor', 291, N'RAQUEL VIEIRA RAMOS', NULL, NULL, 63, N'VALE DO NORTE CONSULTORIA LTDA', N'Alameda da Figueira', N'3058', NULL, N'Vila dos Ipês', N'Piripá', N'BA', N'40077-349', -14.948898, -41.710858),
            (N'Consultor', 668, N'FERNANDO LACERDA REZENDE', NULL, NULL, 60, N'VALE DAS ÁGUAS CONSULTORIA LTDA', N'Rua das Orquídeas', N'1286', NULL, N'Caminho das Castanheiras', N'Santa Maria da Boa Vista', N'PE', N'50077-522', -8.803796, -39.811908),
            (N'Consultor', 16, N'MIGUEL VIANA SAMPAIO', NULL, NULL, 51, N'NÚCLEO MARINHO CONSULTORIA LTDA', N'Caminho das Palmeiras', N'3203', N'Conjunto 101', N'Portal do Sol', N'Piedade dos Gerais', N'MG', N'30067-661', -20.482688, -44.217036),
            (N'Consultor', 539, N'VICENTE FREITAS SILVEIRA', NULL, NULL, 8, N'PORTO CELESTE CONSULTORIA LTDA', N'Largo das Castanheiras', N'1410', NULL, N'Alameda das Andorinhas', N'Conceição do Araguaia', N'PA', N'66077-868', -8.252744, -49.266737),
            (N'Consultor', 709, N'SÉRGIO FONSECA SERRANO', NULL, NULL, 95, N'ESTRELA CELESTE CONSULTORIA LTDA', N'Travessa do Bosque', N'3054', NULL, N'Portal do Bosque', N'Santo Antônio de Pádua', N'RJ', N'20078-041', -21.52568, -42.189353),
            (N'Consultor', 987, N'GUSTAVO VILELA FONSECA', NULL, NULL, 20, N'SERRA DO VALE CONSULTORIA LTDA', N'Caminho do Cedro', N'583', N'Conjunto 102', N'Mirante do Bosque', N'Miraíma', N'CE', N'60078-214', -3.5842, -39.960358),
            (N'Consultor', 61, N'DAVI CAMPOS BATISTA', NULL, NULL, 62, N'ESTAÇÃO MARINHO CONSULTORIA LTDA', N'Alameda do Mirante', N'53A', N'Conjunto 103', N'Recanto das Aroeiras', N'Novo Aripuanã', N'AM', NULL, -5.137552, -60.356722),
            (N'Consultor', 25, N'VINÍCIUS CAMPOS RAMOS', NULL, NULL, 113, N'ESTRELA DO NORTE CONSULTORIA LTDA', N'Estrada do Arco', N'3136', NULL, N'Recanto do Bosque', N'Araputanga', N'MT', N'78078-560', -15.460191, -58.343922),
            (N'Consultor', 321, N'VERA BARBOSA CAMPOS', NULL, NULL, 109, N'ESTAÇÃO BOREAL CONSULTORIA LTDA', N'Rua Nova do Sol', N'1147', NULL, N'Colinas do Mirante', N'Cerro Negro', N'SC', N'88078-733', -27.799177, -50.850403),
            (N'Consultor', 373, N'VERA NEVES XAVIER', NULL, NULL, 83, N'PONTE DAS ÁGUAS CONSULTORIA LTDA', N'Avenida das Orquídeas', N'102-C', NULL, N'Colinas das Castanheiras', N'Nova Araçá', N'RS', N'90078-906', -28.647127, -51.743189),
            (N'Consultor', 362, N'VERA AVELAR DANTAS', NULL, NULL, 104, N'NÚCLEO DO NORTE CONSULTORIA LTDA', N'Alameda da Estação', N'2874', NULL, N'Alameda dos Ipês', N'Córrego do Ouro', N'GO', N'74079-079', -16.274354, -50.547638),
            (N'Consultor', 845, N'AMANDA MENDES AGUIAR', NULL, NULL, 14, N'PORTO DO VALE CONSULTORIA LTDA', N'Via dos Cristais', N'1588', N'Conjunto 104', N'Jardim dos Pinhais', N'Caiçara', N'PB', N'58079-252', -6.609487, -35.466341),
            (N'Consultor', NULL, N'LARA PRADO SAMPAIO', NULL, NULL, 37, N'NÚCLEO DAS ÁGUAS CONSULTORIA LTDA', N'Rua Nova do Mirante', N'1682', NULL, N'Portal do Horizonte', N'Mercedes', N'PR', N'80079-425', -24.475618, -54.131404),
            (N'Consultor', 673, N'PEDRO LOPES VIANA', NULL, NULL, 102, N'PONTE MARINHO CONSULTORIA LTDA', NULL, NULL, NULL, NULL, N'Pacaraima', N'RR', NULL, 4.496902, -61.138248),
            (N'Consultor', 349, N'ALEX NUNES ANDRADE', NULL, NULL, 54, N'VALE DA SERRA CONSULTORIA LTDA', N'Largo do Arco', N'2095', NULL, N'Portal dos Jasmins', N'Alcinópolis', N'MS', N'79079-771', -18.335342, -53.718909),
            (N'Consultor', 333, N'VICENTE TEIXEIRA CAMPOS', NULL, NULL, 29, N'LAGOA DAS ÁGUAS CONSULTORIA LTDA', N'Rua do Sol', N'465', NULL, N'Alameda do Cedro', N'Campo Alegre', N'AL', N'57079-944', -9.769113, -36.350247),
            (N'Consultor', 330, N'FERNANDO SILVEIRA SAMPAIO', NULL, NULL, 15, N'SERRA DAS ÁGUAS CONSULTORIA LTDA', N'Praça da Estação', N'665', NULL, N'Morada do Cedro', N'Ponto Belo', N'ES', N'29080-117', -18.123902, -40.560155),
            (N'Consultor', 347, N'VERA ANDRADE BATISTA', NULL, NULL, 27, N'AURORA DAS ÁGUAS CONSULTORIA LTDA', N'Alameda da Colina', N'606', NULL, N'Recanto das Palmeiras', N'Pendências', N'RN', N'59080-290', -5.24705, -36.719544),
            (N'Consultor', 1049, N'ROBERTA AGUIAR SAMPAIO', NULL, NULL, 1, N'TRILHA BOREAL CONSULTORIA LTDA', N'Largo da Figueira', N'720', NULL, N'Caminho dos Cristais', N'Brasília', N'DF', NULL, -15.789393, -47.912972),
            (N'Consultor', 538, N'GUSTAVO BATISTA NUNES', NULL, NULL, 116, N'SERRA MARINHO CONSULTORIA LTDA', N'Rua dos Jasmins', N'3174', NULL, N'Recanto do Campo', N'São José do Peixe', N'PI', N'64080-636', -7.493979, -42.571109);


    END;

    -- Conferir a estrutura e as contagens da foto 1 em cada execução.
    DECLARE @perfil TABLE (
        tabela sysname, pos int, coluna sysname, tipo varchar(20),
        distintos int, nulos int, PRIMARY KEY (tabela,pos)
    );
    INSERT INTO @perfil VALUES
    (N'TB_COORD_MULTIPLICADOR', 1, N'COD_MULT', N'INT', 22, 0),
    (N'TB_COORD_MULTIPLICADOR', 2, N'NOME_MULT', N'NVARCHAR(255)', 22, 0),
    (N'TB_COORD_MULTIPLICADOR', 3, N'RESPONSAVEL', N'NVARCHAR(255)', 22, 0),
    (N'TB_COORD_MULTIPLICADOR', 4, N'ENDERECO', N'NVARCHAR(255)', 22, 0),
    (N'TB_COORD_MULTIPLICADOR', 5, N'NUMERO', N'NVARCHAR(20)', 22, 0),
    (N'TB_COORD_MULTIPLICADOR', 6, N'COMPLEMENTO', N'NVARCHAR(100)', 11, 9),
    (N'TB_COORD_MULTIPLICADOR', 7, N'BAIRRO', N'NVARCHAR(100)', 21, 0),
    (N'TB_COORD_MULTIPLICADOR', 8, N'MUNICIPIO', N'NVARCHAR(100)', 21, 0),
    (N'TB_COORD_MULTIPLICADOR', 9, N'UF', N'NVARCHAR(2)', 15, 0),
    (N'TB_COORD_MULTIPLICADOR', 10, N'CEP', N'NVARCHAR(9)', 22, 0),
    (N'TB_COORD_MULTIPLICADOR', 11, N'LATITUDE', N'FLOAT', 22, 0),
    (N'TB_COORD_MULTIPLICADOR', 12, N'LONGITUDE', N'FLOAT', 22, 0),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 1, N'TIPO', N'NVARCHAR(50)', 1, 0),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 2, N'NOME', N'NVARCHAR(255)', 206, 0),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 3, N'COD_MULT', N'INT', 23, 0),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 4, N'MULTIPLICADOR_ES', N'NVARCHAR(255)', 21, 0),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 5, N'NOME_MULT', N'NVARCHAR(255)', 22, 0),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 6, N'ENDERECO', N'NVARCHAR(255)', 162, 35),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 7, N'NUMERO', N'NVARCHAR(20)', 128, 56),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 8, N'COMPLEMENTO', N'NVARCHAR(100)', 0, 207),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 9, N'BAIRRO', N'NVARCHAR(100)', 0, 207),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 10, N'MUNICIPIO', N'NVARCHAR(100)', 125, 36),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 11, N'UF', N'NVARCHAR(2)', 23, 36),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 12, N'CEP', N'NVARCHAR(9)', 111, 82),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 13, N'LATITUDE', N'FLOAT', 161, 35),
    (N'TB_COORD_MULTIPLICADOR_FUNCIONARIOS', 14, N'LONGITUDE', N'FLOAT', 161, 35),
    (N'TB_COORD_CONSULTOR', 1, N'TIPO', N'NVARCHAR(50)', 1, 0),
    (N'TB_COORD_CONSULTOR', 2, N'ID_NA_FONTE', N'INT', 164, 3),
    (N'TB_COORD_CONSULTOR', 3, N'NOME', N'NVARCHAR(255)', 167, 0),
    (N'TB_COORD_CONSULTOR', 4, N'COD_MULT', N'INT', 0, 167),
    (N'TB_COORD_CONSULTOR', 5, N'MULTIPLICADOR_ES', N'NVARCHAR(255)', 0, 167),
    (N'TB_COORD_CONSULTOR', 6, N'COD_EMPRESA', N'INT', 79, 0),
    (N'TB_COORD_CONSULTOR', 7, N'RAZAO_SOCIAL', N'NVARCHAR(255)', 79, 0),
    (N'TB_COORD_CONSULTOR', 8, N'ENDERECO', N'NVARCHAR(255)', 152, 9),
    (N'TB_COORD_CONSULTOR', 9, N'NUMERO', N'NVARCHAR(20)', 127, 9),
    (N'TB_COORD_CONSULTOR', 10, N'COMPLEMENTO', N'NVARCHAR(100)', 23, 140),
    (N'TB_COORD_CONSULTOR', 11, N'BAIRRO', N'NVARCHAR(100)', 133, 9),
    (N'TB_COORD_CONSULTOR', 12, N'MUNICIPIO', N'NVARCHAR(100)', 124, 0),
    (N'TB_COORD_CONSULTOR', 13, N'UF', N'NVARCHAR(2)', 22, 0),
    (N'TB_COORD_CONSULTOR', 14, N'CEP', N'NVARCHAR(9)', 147, 11),
    (N'TB_COORD_CONSULTOR', 15, N'LATITUDE', N'FLOAT', 161, 0),
    (N'TB_COORD_CONSULTOR', 16, N'LONGITUDE', N'FLOAT', 161, 0);

    IF EXISTS (
        SELECT tabela,pos,coluna,tipo FROM @perfil
        EXCEPT
        SELECT OBJECT_NAME(c.object_id), c.column_id, c.name,
               CASE WHEN TYPE_NAME(c.user_type_id)='nvarchar'
                    THEN CONCAT('NVARCHAR(',c.max_length/2,')') ELSE UPPER(TYPE_NAME(c.user_type_id)) END
        FROM sys.columns c
        WHERE OBJECT_SCHEMA_NAME(c.object_id)='dbo'
    ) OR (SELECT COUNT(*) FROM sys.columns c
          JOIN (SELECT DISTINCT tabela FROM @perfil) p ON c.object_id=OBJECT_ID('dbo.'+p.tabela)) <> 42
        THROW 51002, N'Ordem, nome, tamanho ou tipo de coluna divergente.', 1;

    DECLARE @tab sysname, @col sysname, @tipo varchar(20), @d int, @n int,
            @sql nvarchar(max), @erro nvarchar(2048);
    DECLARE perfil CURSOR LOCAL FAST_FORWARD FOR
        SELECT tabela, coluna, tipo, distintos, nulos FROM @perfil;
    OPEN perfil;
    FETCH NEXT FROM perfil INTO @tab,@col,@tipo,@d,@n;
    WHILE @@FETCH_STATUS=0
    BEGIN
        SET @erro=CONCAT(N'Perfil divergente em ',@tab,'.',@col);
        SET @sql=N'IF (SELECT COUNT(DISTINCT '+QUOTENAME(@col)+
            CASE WHEN @tipo LIKE 'NVARCHAR%' THEN N' COLLATE Latin1_General_100_BIN2' ELSE N'' END+
            N') FROM dbo.'+QUOTENAME(@tab)+N' WHERE '+QUOTENAME(@col)+N' IS NOT NULL)<>@d
            OR (SELECT COUNT(*) FROM dbo.'+QUOTENAME(@tab)+N' WHERE '+QUOTENAME(@col)+N' IS NULL)<>@n
            THROW 51003,@erro,1;';
        EXEC sys.sp_executesql @sql, N'@d int,@n int,@erro nvarchar(2048)', @d,@n,@erro;
        FETCH NEXT FROM perfil INTO @tab,@col,@tipo,@d,@n;
    END;
    CLOSE perfil;
    DEALLOCATE perfil;

    IF (SELECT COUNT(*) FROM dbo.TB_COORD_MULTIPLICADOR)<>22
       OR (SELECT COUNT(*) FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS)<>207
       OR (SELECT COUNT(*) FROM dbo.TB_COORD_CONSULTOR)<>167
       OR (SELECT COUNT(*) FROM (SELECT DISTINCT * FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS) f)<>206
        THROW 51004, N'Volume ou duplicata de funcionários divergente.', 1;

    DECLARE @uf TABLE (base varchar(6), uf char(2), n int);
    INSERT INTO @uf VALUES
    (N'MULTI', N'MA', 2),
    (N'MULTI', N'CE', 2),
    (N'MULTI', N'PE', 1),
    (N'MULTI', N'MG', 2),
    (N'MULTI', N'BA', 3),
    (N'MULTI', N'PA', 1),
    (N'MULTI', N'SP', 3),
    (N'MULTI', N'RJ', 1),
    (N'MULTI', N'PB', 1),
    (N'MULTI', N'TO', 1),
    (N'MULTI', N'SC', 1),
    (N'MULTI', N'AM', 1),
    (N'MULTI', N'MT', 1),
    (N'MULTI', N'AL', 1),
    (N'MULTI', N'PR', 1),
    (N'FUNC', N'MA', 23),
    (N'FUNC', N'MG', 18),
    (N'FUNC', N'CE', 17),
    (N'FUNC', N'BA', 15),
    (N'FUNC', N'PE', 15),
    (N'FUNC', N'SP', 13),
    (N'FUNC', N'PA', 11),
    (N'FUNC', N'RJ', 10),
    (N'FUNC', N'PB', 9),
    (N'FUNC', N'PI', 7),
    (N'FUNC', N'TO', 7),
    (N'FUNC', N'AM', 5),
    (N'FUNC', N'SC', 5),
    (N'FUNC', N'AL', 3),
    (N'FUNC', N'MT', 3),
    (N'FUNC', N'RR', 2),
    (N'FUNC', N'SE', 2),
    (N'FUNC', N'RN', 1),
    (N'FUNC', N'ES', 1),
    (N'FUNC', N'AP', 1),
    (N'FUNC', N'RS', 1),
    (N'FUNC', N'RO', 1),
    (N'FUNC', N'AC', 1),
    (N'CONSUL', N'MA', 22),
    (N'CONSUL', N'SP', 21),
    (N'CONSUL', N'BA', 20),
    (N'CONSUL', N'PE', 18),
    (N'CONSUL', N'MG', 13),
    (N'CONSUL', N'PA', 13),
    (N'CONSUL', N'RJ', 11),
    (N'CONSUL', N'CE', 8),
    (N'CONSUL', N'AM', 7),
    (N'CONSUL', N'MT', 4),
    (N'CONSUL', N'SC', 4),
    (N'CONSUL', N'RS', 4),
    (N'CONSUL', N'GO', 4),
    (N'CONSUL', N'PB', 3),
    (N'CONSUL', N'PR', 3),
    (N'CONSUL', N'RR', 2),
    (N'CONSUL', N'MS', 2),
    (N'CONSUL', N'AL', 2),
    (N'CONSUL', N'ES', 2),
    (N'CONSUL', N'RN', 2),
    (N'CONSUL', N'DF', 1),
    (N'CONSUL', N'PI', 1);
    IF EXISTS (
        SELECT * FROM @uf EXCEPT SELECT base, UF, COUNT(*) FROM (
            SELECT 'MULTI' base, UF FROM dbo.TB_COORD_MULTIPLICADOR
            UNION ALL SELECT 'FUNC', UF FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS
            UNION ALL SELECT 'CONSUL', UF FROM dbo.TB_COORD_CONSULTOR
        ) t GROUP BY base, UF
    ) THROW 51005, N'Distribuição por UF divergente.', 1;

    -- Máscaras na ordem endereço, número, município, UF, CEP, latitude, longitude, complemento, bairro.
    IF EXISTS (
        SELECT * FROM (VALUES
            ('FUNC','111111100',110),('FUNC','111101100',40),('FUNC','101111100',14),
            ('FUNC','101101100',7),('FUNC','110011100',1),('FUNC','000000000',35),
            ('CONSUL','111111101',130),('CONSUL','111111111',26),('CONSUL','001101100',9),
            ('CONSUL','111101101',1),('CONSUL','111101111',1)
        ) e(base,mascara,n)
        EXCEPT
        SELECT base,mascara,COUNT(*) FROM (
            SELECT 'FUNC' base, ENDERECO,NUMERO,MUNICIPIO,UF,CEP,LATITUDE,LONGITUDE,COMPLEMENTO,BAIRRO
            FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS
            UNION ALL
            SELECT 'CONSUL', ENDERECO,NUMERO,MUNICIPIO,UF,CEP,LATITUDE,LONGITUDE,COMPLEMENTO,BAIRRO
            FROM dbo.TB_COORD_CONSULTOR
        ) a CROSS APPLY (VALUES (CONCAT(
            IIF(ENDERECO IS NULL,0,1),IIF(NUMERO IS NULL,0,1),IIF(MUNICIPIO IS NULL,0,1),
            IIF(UF IS NULL,0,1),IIF(CEP IS NULL,0,1),IIF(LATITUDE IS NULL,0,1),
            IIF(LONGITUDE IS NULL,0,1),IIF(COMPLEMENTO IS NULL,0,1),IIF(BAIRRO IS NULL,0,1)
        ))) m(mascara) GROUP BY base,mascara
    ) THROW 51006, N'Padrões de preenchimento divergentes.', 1;

    IF EXISTS (
        SELECT 1 FROM (
            SELECT CEP FROM dbo.TB_COORD_MULTIPLICADOR UNION ALL
            SELECT CEP FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS UNION ALL
            SELECT CEP FROM dbo.TB_COORD_CONSULTOR
        ) c WHERE CEP NOT LIKE '[0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9]'
    ) OR EXISTS (
        SELECT * FROM (VALUES ('MULTI',22),('FUNC',161),('CONSUL',161)) e(base,pares)
        EXCEPT SELECT base,COUNT(*) FROM (
            SELECT 'MULTI' base,LATITUDE,LONGITUDE FROM dbo.TB_COORD_MULTIPLICADOR
            UNION SELECT 'FUNC',LATITUDE,LONGITUDE FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS WHERE LATITUDE IS NOT NULL
            UNION SELECT 'CONSUL',LATITUDE,LONGITUDE FROM dbo.TB_COORD_CONSULTOR
        ) p GROUP BY base
    ) THROW 51007, N'Formato de CEP ou pares de coordenadas divergentes.', 1;

    IF EXISTS (
        SELECT * FROM (VALUES
    (17, 22),
    (24, 20),
    (31, 15),
    (38, 13),
    (49, 12),
    (51, 11),
    (63, 11),
    (68, 10),
    (74, 10),
    (83, 9),
    (94, 9),
    (102, 9),
    (115, 8),
    (121, 7),
    (129, 7),
    (134, 6),
    (141, 6),
    (153, 5),
    (162, 4),
    (177, 4),
    (183, 3),
    (194, 1),
    (199, 5)
        ) e(codigo,n)
        EXCEPT SELECT COD_MULT,COUNT(*) FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS GROUP BY COD_MULT
    ) OR EXISTS (
        SELECT 1 FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS GROUP BY COD_MULT
        HAVING COUNT(DISTINCT MULTIPLICADOR_ES)<>1
    ) OR EXISTS (
        SELECT 1 FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS f
        LEFT JOIN dbo.TB_COORD_MULTIPLICADOR m ON m.COD_MULT=f.COD_MULT
        HAVING SUM(IIF(m.COD_MULT IS NOT NULL,1,0))<>202 OR SUM(IIF(f.UF=m.UF,1,0))<>136
            OR SUM(IIF(UPPER(f.NOME_MULT)<>UPPER(m.NOME_MULT),1,0))<>92
            OR SUM(IIF(f.NOME COLLATE Latin1_General_100_CI_AI=m.RESPONSAVEL,1,0))<>4
    ) OR 12<>(
        SELECT COUNT(DISTINCT f.COD_MULT) FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS f
        JOIN dbo.TB_COORD_MULTIPLICADOR m ON m.COD_MULT=f.COD_MULT
        WHERE UPPER(f.NOME_MULT)<>UPPER(m.NOME_MULT)
    ) THROW 51008, N'Vínculos de funcionários divergentes.', 1;

    IF EXISTS (
        SELECT * FROM (VALUES (1,57),(2,13),(3,1),(4,1),(5,2),(7,1),(8,1),(9,1),(15,1),(28,1)) e(n,empresas)
        EXCEPT SELECT n,COUNT(*) FROM (
            SELECT COD_EMPRESA,COUNT(*) n FROM dbo.TB_COORD_CONSULTOR GROUP BY COD_EMPRESA
        ) x GROUP BY n
    ) OR EXISTS (
        SELECT 1 FROM dbo.TB_COORD_CONSULTOR GROUP BY COD_EMPRESA HAVING COUNT(DISTINCT RAZAO_SOCIAL)<>1
    ) OR EXISTS (
        SELECT * FROM (VALUES (1,73),(2,5),(6,1)) e(ufs,empresas)
        EXCEPT SELECT ufs,COUNT(*) FROM (
            SELECT COD_EMPRESA, COUNT(DISTINCT UF) ufs FROM dbo.TB_COORD_CONSULTOR GROUP BY COD_EMPRESA
        ) u GROUP BY ufs
    ) THROW 51009, N'Perfil de empresas divergente.', 1;

    -- Distância em linha reta sobre uma esfera de raio 6.371 km.
    DECLARE @pares int, @q1 float, @mediana float, @q3 float, @maximo float;
    ;WITH distancias AS (
        SELECT 12742.0*ASIN(SQRT(
            POWER(SIN(RADIANS(f.LATITUDE-m.LATITUDE)/2),2)
            +COS(RADIANS(f.LATITUDE))*COS(RADIANS(m.LATITUDE))
             *POWER(SIN(RADIANS(f.LONGITUDE-m.LONGITUDE)/2),2)
        )) AS km
        FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS f
        JOIN dbo.TB_COORD_MULTIPLICADOR m ON f.COD_MULT=m.COD_MULT
        WHERE f.LATITUDE IS NOT NULL AND f.LONGITUDE IS NOT NULL
    )
    SELECT TOP (1) @pares=COUNT(*) OVER (), @maximo=MAX(km) OVER (),
        @q1=PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY km) OVER (),
        @mediana=PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY km) OVER (),
        @q3=PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY km) OVER ()
    FROM distancias;
    IF ISNULL(@pares,0)<>167 OR ROUND(@q1,0)<>17 OR ROUND(@mediana,0)<>208
        OR ROUND(@q3,0)<>386 OR ROUND(@maximo,0)<>3894
        THROW 51010, N'Distribuição de distâncias divergente.', 1;

    SELECT IIF(@existentes=0,N'Criadas e validadas',N'Validadas sem nova carga') AS resultado,
        (SELECT COUNT(*) FROM dbo.TB_COORD_MULTIPLICADOR) AS MULTI,
        (SELECT COUNT(*) FROM dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS) AS FUNC,
        (SELECT COUNT(*) FROM dbo.TB_COORD_CONSULTOR) AS CONSUL,
        CONVERT(decimal(8,2),@q1) AS q1_km, CONVERT(decimal(8,2),@mediana) AS mediana_km,
        CONVERT(decimal(8,2),@q3) AS q3_km, CONVERT(decimal(8,2),@maximo) AS maximo_km;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
