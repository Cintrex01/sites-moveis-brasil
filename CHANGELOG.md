# Registro de mudanças

## Filtro de RAN sharing (16/12/2026)

- Novo bloco **Compartilhamento** no fim dos filtros: "Só ERBs marcadas como RAN sharing". Usa o valor "Ran Sharing"
  do tipo de infraestrutura (`ClassInfraFisica`) da Anatel: 1.637 ERBs, em 1.629 pontos.
- É um mínimo, não o total do compartilhamento: o campo está vazio em metade dos pontos e só Vivo, Claro e TIM o usam.
- A máscara de cada ERB ganhou o bit 16 (Ran Sharing) ao lado dos bits de tecnologia; o filtro vale para cada ERB e
  combina com os demais. Link: `?ran=1`.

## ERBs vizinhas juntas e fim dos "locais físicos" (16/12/2026)

- **Caso corrigido:** duas ERBs da TIM em Porto Seguro (1014174730 e 1015701067) ficam a cerca de 1 m uma da outra.
  Eram pontos separados e o clique só juntava pontos a até 4 pixels na tela: no zoom máximo (1 m = cerca de 28 px)
  aparecia uma ERB por vez, e afastando o zoom as duas apareciam.
- Agora o clique, a busca por número de ERB e o link `?estacao=` mostram juntas as ERBs de **pontos a até 10 m**, de
  qualquer operadora, em qualquer zoom. Em 24% dos pontos há algum vizinho nesse raio, e o maior grupo tem 4 pontos.
- O indicador **"locais físicos"** saiu do painel e da página "Sobre os dados". Os anéis concêntricos do mapa
  continuam usando a coordenada igual (arredondada em 5 casas) para abrir operadoras no mesmo ponto.

## Contagem por ERB (16/12/2026)

- **A unidade de contagem passou a ser a ERB** (estação rádio base), como na Anatel e na Teleco: 114.459 no total.
  Os totais por operadora e por tecnologia batem com a Teleco de out/26 (por exemplo, Vivo 5G: 22.462).
- O **filtro de tecnologia vale para cada ERB**, e não para a união das ERBs de um ponto. Uma ERB pode ter mais de
  uma tecnologia, então a soma por tecnologia passa do total.
- O **ponto do mapa** continua sendo uma operadora em uma coordenada (111.508), agora com o número de ERBs.
  O painel de detalhe diz quantas ERBs há no ponto.
- Textos da interface, do CSV (`erbs`, `erbs_no_recorte`, `habitantes_por_erb`...) e da página "Sobre os dados"
  trocaram "site" por "ERB" ou "ponto". O CSV dos pontos ganhou a coluna `erbs`; o arquivo se chama `erbs.csv`.
- Pipeline: `build.py` grava `data/processed/estacoes.parquet` (tecnologias de cada ERB) e confere que a união
  fecha com a de cada ponto. `export_web.py` acrescenta `n`, `ms` e `erbMask` em `sites.json`; os blocos do mapa
  trazem `ms` no lugar de `mask`.
- Pendente: `banco/` e `docs/GUIA-REPLICACAO.md` seguem com "site" e sem as tecnologias por ERB.

## Base da Anatel de 10/12/2026

- Fonte atualizada para o arquivo de estações de 10/12/2026. O conteúdo é o mesmo do de 24/11/2026: só a data
  mudou no painel. A cobertura (09/2026) não tem versão nova.
- A Anatel passou a entregar o CSV dentro de uma pasta no ZIP; `pipeline/download.py` aceita os dois formatos.

## Posição do mapa (30/11/2026)

- **Limpar filtros** e voltar uma lista de local para "Todos" mantêm a posição do mapa. Escolher um local
  continua aproximando.
- Botão **Brasil** no mapa: volta à visão inicial sem alterar os filtros.

## Exportação e filtros (30/11/2026)

- **Aviso de download:** mostra o progresso (partes recebidas), a montagem do arquivo e, ao final, nome,
  quantidade e tamanho; em caso de erro, permite tentar de novo.
- **Limpar filtros** passou para o topo do painel, com a quantidade em uso; no celular fica no rodapé, ao lado
  de "Ver sites"; com o painel fechado, aparece como atalho sobre o mapa.

## Correção: exportação e detalhe de alguns sites (30/11/2026)

O arquivo da Anatel traz o texto `nan` em algumas frequências de recepção, que viravam um número inválido.
Com 18 valores assim, em 10 sites, **5 dos 224 blocos de detalhes** eram recusados pelo navegador: a
exportação dos sites falhava e os sites desses blocos não mostravam os detalhes. Agora o valor fica vazio, e
a exportação para a web interrompe se surgir um número inválido. Em `dados/emissoes.csv` mudaram essas 18
linhas.

## Teste no PostgreSQL e correções (30/11/2026)

Os scripts de banco foram executados pela primeira vez, num PostgreSQL 16.1 em Windows. A carga e as
consultas reproduziram os números do painel (111.508 sites, 114.459 estações, 740.386 frequências e 233.940
linhas de cobertura). Duas correções saíram do teste:

- **A carga bloqueava a aplicação:** uma consulta feita durante a carga esperou 19 s. `carregar.sql` passou
  a usar `DELETE` em vez de `TRUNCATE`; nas três cargas repetidas, a maior espera foi de 0,33 s. Em troca, o
  banco cresce de cerca de 170 MB para 250 a 330 MB.
- **Permissão ao atualizar:** num banco da primeira versão, o usuário `sites_app` não lia a tabela nova. Há
  agora o `banco/atualizar-v2.sql`, e o guia define a permissão padrão para tabelas criadas depois.

Continuam sem execução o Flask, o Angular e a geração dos blocos a partir do banco.

## Segunda versão (30/11/2026)

Comparação com o primeiro envio (`656d6b0`). Os totais da base não mudaram: 111.508 sites, 105.670 locais
físicos e 114.459 estações.

### Resumo

| Área | Antes | Agora |
|---|---|---|
| Visão inicial | Automática (estados, municípios ou sites conforme o zoom) | Sites (pontos); as demais por botão |
| Pontos do mapa | Montados no navegador a cada filtro | Blocos vetoriais (PMTiles), filtrados no próprio mapa |
| Layout | Cabeçalho, cartões e filtros fixos | Mapa em tela cheia, menu lateral, controles flutuantes |
| Celular | Colunas empilhadas | Layout próprio, com menu ☰ e painéis que sobem de baixo |
| Tema | Claro | Claro e escuro |
| Detalhe do site | Lista de campos | Cartões por tecnologia, frequências e atalhos |
| Busca | Número de estação | Número de estação ou município |
| Testes | 29 da web e 14 de Python | 57 da web e 18 de Python |

### Dados e processamento

- **Frequências e largura de banda** de cada site: nova saída `emissoes.parquet` e novo arquivo
  `dados/emissoes.csv` (740.386 linhas). A largura é lida dos quatro primeiros caracteres da designação de
  emissão (`10M0` = 10 MHz, `200K` = 200 kHz).
- **Desempate de município:** com estações declaradas em dois municípios, em empate, cada execução podia
  escolher um diferente. Agora vale o menor código do IBGE. Quatro sites mudaram de município em relação ao
  primeiro envio, todos a no máximo 167 m do contorno do novo.
- **Blocos de pontos:** `pipeline/blocos.py` gera `sites.pmtiles` (zooms 0 a 12, cerca de 18 MB).
- **Detalhes em blocos de 500 sites**, no lugar de um arquivo por estado.
- Dependências novas: `mapbox-vector-tile` e `pmtiles` (Python) e `pmtiles` (npm).

### Desempenho

Medições locais, em um único computador, sem a demora da internet. Servem para comparar, não como garantia.

| Medida | Antes | Depois |
|---|---|---|
| Abrir a visão de sites do Brasil | 4,5 a 5,6 s | 0,7 s |
| Filtrar uma operadora | 1,3 s | 0,2 s |
| Remover o filtro | 3,4 s | 0,6 s |
| Página travada ao abrir a visão de sites | cerca de 2,5 s | nenhuma tarefa acima de 50 ms |
| Mapa por estados até os círculos aparecerem | cerca de 1,2 s | cerca de 0,37 s |

- **Causa principal da lentidão:** a ordem de desenho dava um valor diferente a cada ponto, e o mapa fazia
  um desenho por ponto. Agora são poucos grupos. Só essa correção levava a abertura a 2,4 s; os blocos
  levaram a 0,7 s.
- O código do mapa é baixado junto com os dados, os dados entram assim que o estilo do mapa fica pronto e a
  malha de municípios só é processada quando usada.
- No site publicado, o detalhe de um site testado transferiu 23 KB.
- Custo: a visão de sites baixa blocos (cerca de 1 MB para abrir o Brasil na prévia publicada), e a
  hospedagem precisa aceitar pedidos parciais (`Range`).

### Mapa

- O modo **Automático** foi removido. O mapa abre em **Sites**; Estados, Municípios e Por operadora são
  escolhidos por botão. Clicar em um estado abre os municípios; em um município, os sites.
- Anéis de operadoras no mesmo local continuam acompanhando os filtros, agora calculados pelo próprio mapa.
- Pontos um pouco maiores nos zooms intermediários.

### Busca

- Campo único sobre o mapa: números são tratados como **estação**; texto, como **município** (com ou sem
  acento), com sugestões.
- A busca por estação limpa os filtros; a por município mantém operadora e tecnologia.

### Detalhe do site

- Botões para alternar entre as operadoras de um mesmo ponto.
- Resumo com operadora, tecnologias, endereço, município, estações e coordenada.
- Atalhos: **Google Maps** (outra aba), **copiar coordenada** e **copiar link do site**.
- Link compartilhável `?estacao=<número>`, que abre o painel direto no site.
- Um cartão por tecnologia com faixas e maior largura de banda; a tabela de frequências abre no cartão.
  Mais de três frequências de mesma geração e largura viram um intervalo.
- Seções recolhíveis de licenciamento e infraestrutura; avisos de coordenada sempre visíveis.

### Visual

- **Temas claro e escuro:** o padrão segue o aparelho, com troca no menu. Cores de operadora próprias para o
  escuro, validadas para daltonismo; mapa de fundo escuro com ruas, rios, divisas e nomes realçados.
- **Layout:** menu lateral, filtros recolhíveis em blocos com resumo do que está em uso, totais compactos,
  ações no canto do mapa e legenda recolhível.
- **Celular (até 800 px):** menu em gaveta, painéis que sobem de baixo para filtros e detalhes (com alça
  para arrastar), botões de pelo menos 44 px e tabelas transformadas em cartões.
- **Fluidez:** tela de abertura com progresso até o mapa terminar o primeiro desenho, véu ao trocar de tema,
  faixa de atividade enquanto chegam blocos, painéis que animam ao abrir e fechar, totais que contam até o
  novo valor. Respeita a opção de reduzir movimento do aparelho.
- **Teclado:** `Esc` fecha os painéis, o foco entra no detalhe e volta ao fechar, atalho "Ir para a busca".

### Organização do código

| Arquivo novo | Para quê |
|---|---|
| `pipeline/blocos.py` | Gera o `sites.pmtiles` |
| `web/lib/pontos.ts` | Filtros, anéis e ordem de desenho dos pontos |
| `web/lib/emissoes.ts` | Frequências agrupadas por tecnologia |
| `web/lib/tema.ts` | Preferência de tema |
| `web/lib/folha.ts`, `animacao.ts` | Gesto dos painéis e contagem dos totais |
| `web/components/Menu.tsx`, `Busca.tsx`, `Icone.tsx` | Menu, busca única e ícones |
| `web/components/Tema.tsx`, `Carregamento.tsx`, `Numero.tsx` | Tema, tela de abertura e totais animados |
| `web/components/use*.ts(x)` | Tela estreita, presença animada, painéis, tabelas e malha de municípios |

`web/components/BuscaEstacao.tsx` foi substituído por `Busca.tsx`.

### O que não foi testado

- Os scripts de PostgreSQL e os trechos de Flask e Angular do guia **ainda não foram executados**.
- Leitor de tela e teste sistemático em aparelhos reais: o layout de celular foi conferido em telas
  simuladas no navegador.
- Exportação de CSV pela interface depois da mudança de layout (a montagem do arquivo tem testes).

## Primeira versão

Painel com mapa, comparativo, lacunas, cobertura, exportação em CSV, busca por estação, dados de base em
`dados/` e guia de replicação.
