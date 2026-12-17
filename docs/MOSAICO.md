# Mosaico da Anatel: altura, azimute e compartilhamento

O arquivo aberto `Estacoes_SMP.csv` (dados.gov.br) não traz altura da antena, azimute, potência nem o
compartilhamento de infraestrutura. A consulta pública de licenciamento da Anatel traz.

- Página: https://sistemas.anatel.gov.br/se/public/view/b/licenciamento.php ("Spectrum-E: Emissões"), sem login.
- Liga-se ao arquivo aberto pelo mesmo número de estação (`NumEstacao` = `Número Estação`).
- É atualizado com mais frequência: em 17/12/2026 trazia licenciamentos até 16/12, e o arquivo aberto até 22/10
  (apesar do carimbo de 10/12). Por isso o pipeline usa o Mosaico também para acrescentar ERBs novas.

## Como baixar (manual, um estado por vez)

1. Abra a página, clique em **Filtros Adicionais**, escolha *Search by* = Estado, a UF, e **Enviar**.
2. Clique em **Filtrar**, coloque `010` na coluna *Num. Serviço* (SMP) e **Atualizar**.
3. Clique em **Download CSV** (precisa ser um clique real; o servidor exige ao menos a UF no filtro).
4. Repita para as 27 UFs e salve os CSVs em `data/raw/mosaico/` (a pasta não vai para o Git; 835 MB no total).

A etapa de download não foi automatizada. Sem a pasta, o `build.py` roda como antes, só com o arquivo aberto.

## O que o pipeline faz com eles (`pipeline/mosaico.py`)

- Formato: separador `|`, valores entre aspas, acentos corrompidos. Tudo é lido como texto.
- Por ERB: altura mínima e máxima (só entre 0 e 200 m, como diz o manual da Anatel), azimutes, maior potência e
  ganho, compartilhamento de infraestrutura (`CompartilhamentoInfraFisica`), tipo de infraestrutura e o Fistel associado.
- ERBs que só o Mosaico traz (1.897 em 17/12/2026) entram na base com tecnologia (GSM/WCDMA/LTE/NR → 2G/3G/4G/5G),
  faixa (pela frequência de transmissão), endereço e município (`CodMunicipio`). Número e bairro ficam vazios.
- Empresas que não são as operadoras do arquivo aberto (por exemplo, empresas de torre) ficam de fora.

## Três coisas diferentes

| Campo | Origem | Significado |
|---|---|---|
| RAN sharing declarado | `ClassInfraFisica` = "Ran Sharing" | A operadora declarou o tipo de infraestrutura. |
| Licenciada em conjunto | `NomeEntidadeAssociado` é de **outra** operadora de celular | Leitura nossa: indício do acordo (por exemplo TIM e Vivo). A Anatel não confirma o sentido do campo. |
| Infraestrutura compartilhada | `CompartilhamentoInfraFisica` = "sim" | Provavelmente torre ou site compartilhado; não é RAN sharing. |

O filtro do mapa usa o indício (declarado **ou** licenciado em conjunto). Os três aparecem separados no detalhe da ERB.

## Limitações

- Altura e azimute são declarados pelas operadoras, sem validação de campo; a altura é a da antena em relação ao
  terreno, não a altura total da torre. Em 29% das ERBs as antenas têm alturas diferentes.
- O Mosaico não traz `Geração`, `Faixa` nem `Tipo de Tecnologia 5G` com os mesmos nomes; as ERBs novas usam a conversão acima.

## Duas versões do mapa (mesmo código, dados diferentes)

| Versão | Pipeline | Pasta processada | Projeto na Vercel |
|---|---|---|---|
| Base aberta (só o arquivo da Anatel) | `python pipeline/build.py --sem-mosaico` e `python pipeline/export_web.py --sem-mosaico` | `data/processed_aberta` | `sites-moveis-brasil` (o mapa atual) |
| Base rica (aberto + Mosaico) | `python pipeline/build.py` e `python pipeline/export_web.py` | `data/processed` | segundo projeto (a criar) |

Os dois exportam para `web/public/data`, então rode a exportação da versão que vai ser publicada logo antes de
`vercel build --prod` e `vercel deploy --prebuilt --prod` daquele projeto. A cobertura é a mesma nas duas.
Cada mapa diz em "Sobre os dados" qual base usa e até que data vão os licenciamentos.

## Cunhas de direção e o teste do raio de cobertura

- `pipeline/setores_tiles.py` gera `setores.pmtiles`: uma cunha por ERB e azimute (abertura do feixe, comprimento fixo de 70 m),
  visível no zoom 14 ou mais. Mostra a direção da antena, **não o alcance**.
- Um raio teórico (COST-231/Hata com altura, ganho, potência e frequência) foi comparado com a cobertura 4G oficial
  da Anatel (16.661 pares município–operadora, 09/2026): correlação 0,26 e superestimativa média de 57 pontos
  percentuais. Não foi publicado. Falta relevo, o ângulo de elevação parece não preenchido e a potência provavelmente
  é do transmissor inteiro.
