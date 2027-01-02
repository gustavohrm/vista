---
title: Pesquisar no espaço de trabalho
description: Pesquise em todos os arquivos de um espaço de trabalho por palavras, frases, pastas, tipo, data e tamanho, ordene os resultados e substitua em vários arquivos.
order: 4
---

# Pesquisar no espaço de trabalho

A pesquisa procura dentro de todos os arquivos Markdown, CSV e demais arquivos de texto, como `.json`, do espaço de trabalho aberto, em todas as pastas dele. Ela também pesquisa o que uma nota diz sobre si mesma, como o título e as tags.

Para encontrar um arquivo pelo nome, use **Ir para arquivo** (`Ctrl + P`). Para encontrar texto no arquivo aberto, use a barra de localizar (`Ctrl + F`), como descreve [Arquivos e visualizações](/pt-BR/docs/files-and-views/).

## Abrir a Pesquisa

Escolha **Pesquisar** na barra lateral esquerda, ou pressione `Ctrl + Shift + F` (**Pesquisar nos arquivos**). A pesquisa ocupa o lugar do explorador. **Explorador**, na barra lateral, traz a árvore de arquivos de volta, e cada um mantém o próprio estado enquanto o outro está à mostra.

Se você selecionou texto em uma linha de um documento, `Ctrl + Shift + F` começa a pesquisa com ele.

Para pesquisar em uma pasta, clique com o botão direito nela no explorador e escolha **Pesquisar na pasta**.

O Vista lê os arquivos do espaço de trabalho quando ele abre e mostra `Indexando … de … arquivos…` até terminar. Enquanto isso, os resultados encontrados até o momento já aparecem.

## Escrever uma pesquisa

Digite no campo. O Vista pesquisa um instante depois que você para de digitar, ou na hora, quando você pressiona Enter.

- **Palavras.** `notas reunião` encontra arquivos que contêm as duas palavras, em qualquer lugar e em qualquer ordem.
- **Frases.** `"reunião semanal"` encontra essas palavras juntas, nessa ordem.
- **Deixar uma palavra de fora.** `-rascunho` deixa de fora os arquivos que contêm `rascunho`.
- **Maiúsculas e acentos** não importam, então `programacao` encontra `Programação`.

Os três botões no campo diferenciam maiúsculas e minúsculas, buscam palavras inteiras e tratam o texto como uma expressão regular. Eles ficam como você os deixou até o Vista fechar.

O **?** ao lado do título lista exemplos de pesquisa.

### Filtros

Um filtro é uma chave, dois-pontos e um valor, sem espaços, como em `in:trabalho`. Uma vírgula entre valores significa qualquer um deles: `type:md,csv`. Um `-` antes da chave deixa esses arquivos de fora: `-in:arquivo`.

| Filtro      | Exemplo               | Encontra                                                                                                   |
| ----------- | --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `in:`       | `in:trabalho`         | Arquivos em uma pasta do espaço de trabalho, ou em uma pasta dentro dela, como `in:trabalho/rascunhos`     |
| `type:`     | `type:md`             | Arquivos de um formato: `md`, `csv`, `txt`, ou `markdown`, `text`; ou qualquer outra extensão, como `json` |
| `modified:` | `modified:<7d`        | Arquivos alterados nos últimos 7 dias                                                                      |
| `created:`  | `created:2026`        | Arquivos criados em 2026; só no app para desktop                                                           |
| `size:`     | `size:>1mb`           | Arquivos maiores que 1 MB                                                                                  |
| `name:`     | `name:readme`         | Texto só no nome do arquivo                                                                                |
| `path:`     | `path:projetos`       | Texto só no caminho do arquivo                                                                             |
| `title:`    | `title:planejamento`  | O título de uma nota                                                                                       |
| `heading:`  | `heading:metas`       | Qualquer cabeçalho de uma nota                                                                             |
| `tag:`      | `tag:trabalho,ideias` | As tags de uma nota                                                                                        |
| `header:`   | `header:email`        | A primeira linha de um arquivo CSV                                                                         |

**Datas**, para `modified:` e `created:`, podem ser:

- `today`;
- um número de dias, semanas ou anos: `<7d` é nos últimos 7 dias, `>2w` há mais de duas semanas, `<1y` no último ano;
- um ano, mês ou dia: `2026`, `2026-03`, `2026-03-15`;
- antes ou depois de uma data: `<2026-03-15`, `>2026-01-15`.

**Tamanhos**, para `size:`, levam `<` ou `>` e um número com `kb`, `mb` ou `gb`, como em `<10kb`.

**Campos de notas.** O título de uma nota Markdown vem do `title` do front matter dela, ou, se não houver, do primeiro cabeçalho. As tags vêm das `tags` do front matter e das `#tags` no texto. Qualquer outra chave do front matter também pode ser pesquisada pelo nome: uma nota com `status: concluído` é encontrada por `status:concluído`. Se uma chave tem o mesmo nome de um filtro acima, como `type`, escreva `field.type:` para pesquisar no campo da nota.

Uma pesquisa pode ter só filtros. `type:md modified:today` lista todos os arquivos Markdown alterados hoje.

Se o Vista não consegue entender parte de uma pesquisa, ele avisa abaixo do campo. Uma chave desconhecida, como `colr:vermelho`, é pesquisada como texto.

O navegador não sabe quando os arquivos foram criados, então `created:` não encontra nada lá.

### O painel Filtros

**Filtros**, no cabeçalho da pesquisa, abre um painel com **Pastas**, **Tipo**, **Modificado**, **Tamanho** e, no app para desktop, **Criado**. O painel escreve os filtros no campo para você, e o campo continua sendo o único lugar onde a pesquisa fica: apague o texto, e a escolha é desfeita. O botão mostra quantos filtros do painel estão definidos.

### Expressões regulares

Com o botão de expressão regular ativado, o texto que não é filtro forma um padrão, na sintaxe do JavaScript. Os filtros continuam valendo. Uma ocorrência nunca abrange duas linhas. Se um padrão roda por mais de 3 segundos, o Vista o interrompe, mostra o que encontrou e diz `Esta expressão regular demorou demais. Tente uma mais simples.`

## Resultados

Os resultados são agrupados por arquivo. Cada arquivo mostra o número de ocorrências, e cada ocorrência mostra a linha dela com a ocorrência destacada. Uma ocorrência encontrada em um título, cabeçalho, tag ou nome de arquivo indica onde foi encontrada.

- **Abrir uma ocorrência.** Clique nela, ou selecione-a com as setas e pressione Enter. O arquivo abre na visualização de texto bruto, na ocorrência. Escolher a linha do próprio arquivo o abre na visualização de costume.
- **Abrir várias.** Use `Ctrl` + clique ou `Shift` + clique para selecionar linhas e pressione Enter. O Vista pergunta antes de abrir mais de 20 arquivos.
- **Dispensar.** O X em uma linha, ou `Delete` na linha destacada, tira uma ocorrência ou um arquivo dos resultados e de uma substituição.

**Ordenar** organiza os resultados por **Relevância**, **Nome**, **Modificação**, **Tamanho**, **Ocorrências** ou, no app para desktop, **Criação**. A seta ao lado inverte a ordem. A relevância põe uma ocorrência no nome ou no título de um arquivo acima de uma no texto dele.

**Ver como árvore** mostra os resultados dentro das pastas. **Ver como lista**, o padrão, mostra cada arquivo com as pastas dele ao lado do nome. **Recolher tudo** recolhe todos os arquivos.

Os resultados mostram até 10.000 ocorrências. Refine a pesquisa para ver além disso.

### O que não é pesquisado

O rodapé diz o que ficou de fora, então um resultado que falta tem um motivo. O Vista não pesquisa:

- arquivos acima do limite **Maior arquivo a abrir (MB)** das Configurações;
- arquivos que não são texto;
- pastas que ele não consegue acessar, como uma que precisa de permissão de novo no navegador.

Arquivos abertos com alterações não salvas são pesquisados como você os vê no Vista. As alterações feitas por outros programas são detectadas quando você volta ao Vista depois de 30 segundos ou mais, ou quando você escolhe **Atualizar**.

## Substituir em vários arquivos

Escolha o chevron no início do campo, ou pressione `Ctrl + Shift + H` (**Substituir nos arquivos**), para mostrar a linha de substituir. Cada ocorrência aparece então riscada, seguida do que vai se tornar. Com as expressões regulares ativadas, `$1` representa o primeiro grupo e `$&`, a ocorrência inteira.

**Substituir tudo** pergunta antes, como em `Substituir 214 ocorrências em 80 arquivos? Os arquivos são salvos.` Depois que você confirma, o Vista grava os arquivos alterados diretamente. Não há como desfazer em vários arquivos.

O Vista pula um arquivo, e o mantém nos resultados com o motivo, quando:

- ele foi alterado no disco depois da pesquisa (`Alterado desde a pesquisa`);
- ele está aberto em uma aba com alterações não salvas (`Tem alterações não salvas`);
- ele abriu somente para leitura porque não é texto UTF-8.

Uma ocorrência no nome de um arquivo não é substituída.

Em navegadores que não são o Chrome nem o Edge, Substituir tudo não está disponível, porque lá o Vista não consegue gravar arquivos.
