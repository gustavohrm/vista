---
title: Arquivos e visualizações
description: Os formatos de arquivo que o Vista abre, as visualizações de cada um, o uso das abas e como criar, renomear e excluir arquivos e pastas.
order: 3
---

# Arquivos e visualizações

O Vista mostra cada arquivo na visualização que combina com o formato dele, e todo formato também pode ser lido e editado como texto bruto. Este guia trata dos formatos, das visualizações, das abas e de como gerenciar arquivos pelo explorador.

## Formatos e visualizações

| Formato                       | Abre em                                                              | Outra visualização                       |
| ----------------------------- | -------------------------------------------------------------------- | ---------------------------------------- |
| Markdown (`.md`, `.markdown`) | **Texto formatado**: um documento formatado que você edita ali mesmo | **Bruto**: o código-fonte Markdown       |
| CSV (`.csv`)                  | **Tabela**: linhas e colunas que você edita célula por célula        | **Bruto**: o texto separado por vírgulas |
| Texto simples (`.txt`)        | O editor de texto bruto                                              | Nenhuma                                  |

Outros arquivos de texto, como `.json` ou `.log`, abrem no editor de texto bruto como texto simples.

Para trocar de visualização, use o seletor na ponta direita da linha de abas: **Texto formatado** e **Bruto** para Markdown, **Tabela** e **Bruto** para CSV. Cada aba guarda a própria visualização. Todas as visualizações de um arquivo editam o mesmo texto, então uma alteração feita em uma aparece na outra.

### Markdown

A visualização de texto formatado mostra cabeçalhos, ênfase, listas, links, blocos de código, citações, tabelas, listas de tarefas, texto tachado, destaques, seções recolhíveis, fórmulas e notas de rodapé. Clique na caixa de seleção de uma tarefa para marcá-la.

**Adicionar e alterar blocos.** Deixe o ponteiro sobre um bloco, como um parágrafo ou uma tabela, para ver dois botões à esquerda dele. O **+** abre um menu de blocos para inserir: títulos, listas, **Citação**, **Destaque**, **Seção recolhível**, **Bloco de código**, **Bloco de fórmula**, **Tabela**, **Imagem**, **Divisória** e **Nota de rodapé**. Digitar `/` no começo de uma linha ou depois de um espaço abre o mesmo menu, e o que você digita em seguida o filtra. Arraste a alça ao lado do **+** para mover o bloco, ou clique nela para ver **Transformar em**, **Duplicar**, **Mover para cima**, **Mover para baixo** e **Excluir**. Em uma tela sensível ao toque, os dois botões aparecem ao lado do bloco que você está editando, e o menu o move.

**Formatar texto e links.** Selecione um texto para ver a barra de formatação: **Negrito**, **Itálico**, **Tachado**, **Código em linha**, **Fórmula em linha** e **Link**. Colar um endereço da web sobre o texto selecionado cria um link nele. Clique em um link para abri-lo, editá-lo ou removê-lo, ou abra-o direto com `Ctrl` e um clique. Um link para um arquivo do espaço de trabalho abre esse arquivo em uma aba. [Atalhos de teclado](/pt-BR/docs/keyboard-shortcuts/) lista as teclas de formatação.

**Destaques, seções recolhíveis, código e fórmulas.** Clique no ícone de um destaque para mudar o tipo dele, como **Nota** ou **Aviso**. O triângulo de uma seção recolhível mostra ou oculta o conteúdo dela sem alterar o arquivo. Um bloco de código tem uma lista de linguagens, que colore o código, e um botão que o copia. Clique em uma fórmula para editar o TeX dela.

**Tabelas.** Deixe o ponteiro sobre uma célula para ver uma alça para a linha e outra para a coluna dela. Clique em uma alça para inserir ou excluir uma linha ou coluna, ou para alinhar uma coluna, e arraste-a para mover a linha ou a coluna. Os botões **+** nas bordas da tabela adicionam uma linha ou uma coluna no fim.

**Colar.** Markdown e texto copiado de uma página da web ou de um editor de texto são colados com a formatação. `Ctrl + Shift + V` cola texto simples.

**Estrutura.** Em uma janela larga, uma nota maior que a visualização e com dois títulos ou mais mostra um traço para cada título na borda direita. Deixe o ponteiro ali para ver a lista de títulos, e clique em um para ir até ele.

As imagens de um documento aparecem no lugar. Um caminho relativo é lido a partir da pasta do próprio documento, e um caminho que começa com `/`, a partir do topo da pasta do espaço de trabalho. Imagens da web, com endereço `https`, aparecem no navegador; o app para desktop não as carrega. Uma imagem que falta ou não é carregada mostra a descrição dela no lugar. Clique em uma imagem para mudar o caminho ou a descrição dela, ou para removê-la; o Vista nunca altera o caminho por conta própria. Arquivos de imagem não podem ser abertos sozinhos.

Colar ou soltar uma imagem PNG, JPEG, GIF, WebP ou SVG em uma nota salva a imagem na hora, em uma pasta chamada `assets` ao lado da nota. O texto da nota só é salvo quando você salva a nota, e uma imagem que você não usa mais fica em `assets` até você excluí-la. Uma imagem acima do **Maior arquivo a abrir (MB)** das [Configurações](/pt-BR/docs/settings/#arquivos) não é adicionada. Em navegadores que não sejam o Chrome e o Edge, não é possível adicionar imagens assim.

**O que a edição em texto formatado pode alterar.** O Vista regrava só os blocos que você edita, como um parágrafo, uma lista ou uma tabela, e deixa o resto da nota como estava. Dentro de um bloco editado, ele pode mudar a forma como algumas partes são escritas, sem mudar o que elas significam. Por exemplo, ao editar uma célula de uma tabela, as colunas dela são alinhadas com espaços. Uma nota que começa com frontmatter, um bloco de campos entre linhas `---`, mantém esse bloco exatamente como está escrito, exceto os campos que você edita nas propriedades dele, descritas abaixo. As [Configurações](/pt-BR/docs/settings/#arquivos) podem ocultar o bloco, ou abrir essas notas na visualização **Bruto**. Se você precisa manter os caracteres de um arquivo exatamente como estão, edite-o na visualização **Bruto**.

**Propriedades.** Acima do texto, a visualização de texto formatado mostra os campos do frontmatter como uma tabela de **Propriedade** e **Valor**, e os dois podem ser editados ali mesmo. Um valor `true` ou `false` aparece como uma caixa de seleção, uma data como `2026-12-03`, como um campo de data, e uma lista, como `[draft, ideas]` ou linhas `- item`, como os itens dela, cada um com um botão que o remove, e um campo que adiciona outro. Qualquer outro valor aparece exatamente como está escrito, como `"A title: with a colon"`, num campo que cresce para cabê-lo. Para digitar você mesmo um dos três primeiros, abra as opções no fim da linha dele e escolha **Editar como texto**. Um valor vai para a nota enquanto você digita, e Esc o devolve ao que era; um nome novo é aplicado quando você sai do campo dele ou pressiona Enter. Só as linhas do campo alterado são regravadas, então os comentários, as aspas e a ordem dos outros campos ficam como estavam. Digite um nome em **Adicionar propriedade** para adicionar um campo no final, e use o botão de remover no fim de uma linha para remover um; remover o último campo remove o bloco inteiro. Um nome não pode ser vazio, ter dois-pontos nem repetir o de outro campo. Um bloco que o Vista não consegue ler como uma lista simples de campos, como um com campos aninhados, aparece como está escrito, e **Editar no bruto** o abre na visualização **Bruto**. Para começar um frontmatter numa nota que não tem, escreva-o na visualização **Bruto**.

### CSV

A tabela funciona como uma planilha, enquanto o arquivo continua sendo um CSV simples, sem fórmulas. Ela trata a primeira linha como os nomes das colunas, que você edita como qualquer outra célula.

- **Editar.** Digite em uma célula para substituir o valor dela, ou pressione Enter ou `F2`, ou clique duas vezes nela, para editá-lo. `Alt + Enter` adiciona uma quebra de linha. A barra acima da tabela mostra o valor inteiro da célula ativa, e você também pode editá-lo ali.
- **Selecionar.** Arraste sobre as células, ou clique com Shift pressionado. Clique no nome de uma coluna ou no número de uma linha para selecioná-la inteira, e segure `Ctrl` para adicionar à seleção. A barra de status mostra a soma, a média e a contagem dos números selecionados.
- **Copiar e colar.** Células copiadas do Excel, do Google Sheets ou de outra tabela são coladas como células, e vice-versa. A tabela cresce para caber o que você cola. Quando você seleciona vários intervalos separados, copiar e recortar pegam só o primeiro.
- **Preencher.** Arraste o quadradinho no canto da seleção para repetir os valores dela, ou para continuar uma série como `1, 2`.
- **Adicionar e excluir.** **Adicionar coluna**, o sinal de mais no fim do cabeçalho, e **Adicionar linha**, embaixo da tabela, adicionam uma no fim. Clique no número de uma linha, ou na seta do cabeçalho de uma coluna, para abrir um menu que as insere e exclui em outro lugar.
- **Mover.** Arraste o número de uma linha ou o cabeçalho de uma coluna, ou use as teclas de [Atalhos de teclado](/pt-BR/docs/keyboard-shortcuts/).
- **Classificar e filtrar.** Os dois ficam no menu da coluna. **Classificar de A a Z** e **Classificar de Z a A** mudam a ordem das linhas no arquivo. **Filtrar…** só oculta linhas, até você fechar a aba, e a barra de status mostra quantas restam.
- **Alinhamento, quebra de texto e larguras.** A barra acima da tabela alinha as células selecionadas e quebra o texto delas. Arraste a borda do cabeçalho de uma coluna para redimensioná-la, ou clique duas vezes na borda para ajustá-la ao conteúdo. Isso fica guardado no seu dispositivo, nunca no arquivo.

`Ctrl + Z` desfaz cada uma dessas alterações no arquivo, e `Ctrl + Y` a refaz.

Salvar mantém o separador do arquivo, como `;` ou uma tabulação, e as quebras de linha dele.

Um arquivo com mais de 1.000.000 de células abre só na visualização de texto bruto, porque uma tabela tão grande deixaria a janela lenta. A barra de status então mostra **Só texto bruto**.

### O editor de texto bruto

A visualização de texto bruto é um editor de texto com números de linha, quebra de linha, vários cursores e desfazer. Nas Configurações, em **Editor**, você pode desativar os números de linha e a quebra de linha e ativar o **Minimapa** e o **Modo Vim**. Enquanto a visualização de texto bruto está aberta, a engrenagem na ponta direita da linha de abas tem as mesmas quatro chaves. `Alt + Z` ativa e desativa a quebra de linha.

`Ctrl + G` vai para uma linha: digite o número da linha e, se quiser, `:` e uma coluna, e pressione Enter. Em **Ir para arquivo**, digitar `readme:12` abre o arquivo escolhido na linha 12. Ir para uma linha muda a aba para a visualização de texto bruto.

### Localizar em um arquivo

`Ctrl + F` abre a barra de localizar sobre o documento, e `Ctrl + H` a abre com uma linha de substituir. Enter e `Shift + Enter` passam de uma ocorrência a outra. Você pode diferenciar maiúsculas e minúsculas, buscar palavras inteiras ou usar uma expressão regular. Substituir funciona em todas as visualizações, exceto em um arquivo aberto somente para leitura. Ele deixa as propriedades de uma nota como estão e, em uma tabela CSV com um filtro, localizar e substituir pulam as linhas ocultas. Para pesquisar em todos os arquivos, veja [Pesquisar no espaço de trabalho](/pt-BR/docs/search/).

## Arquivos que o Vista não abre, ou abre somente para leitura

- **Arquivos grandes.** O Vista não abre um arquivo com mais de 10 MB. Você pode mudar o limite nas Configurações, em **Arquivos**, com **Maior arquivo a abrir (MB)**, de 1 a 512.
- **Arquivos que não são texto**, como imagens ou arquivos compactados, não abrem.
- **Texto em outra codificação.** O Vista edita texto UTF-8. Um arquivo em outra codificação, como Windows-1252, abre somente para leitura para que seus caracteres não sejam danificados, e a barra de status mostra **Somente leitura**.

## Abas

Cada arquivo abre na própria aba. Abrir um arquivo que já está aberto vai para a aba dele.

- Um ponto na aba indica alterações não salvas. `Ctrl + S` salva a aba ativa.
- Feche uma aba pelo botão de fechar, com um clique do botão do meio ou com `Ctrl + W` no app para desktop. No navegador, é `Alt + W`, porque o navegador usa `Ctrl + W` para fechar a própria aba.
- Arraste uma aba para reordená-la, ou pressione `Shift + Left` ou `Shift + Right` com o foco na aba.
- Clique com o botão direito em uma aba para ver **Fechar as outras**, **Fechar as da direita**, **Fechar as salvas**, **Fechar todas** e **Copiar caminho relativo**. O app para desktop acrescenta **Copiar caminho** e **Mostrar no Explorador de Arquivos**.

Quando duas abas têm o mesmo nome de arquivo, cada uma mostra também a pasta dele.

## Gerenciar arquivos e pastas

O explorador cria, renomeia e exclui arquivos e pastas nas pastas do seu espaço de trabalho.

- **Criar.** Deixe o ponteiro sobre uma pasta e escolha **Novo arquivo** ou **Nova pasta**, depois digite o nome. Você também pode clicar com o botão direito em uma pasta ou no espaço vazio abaixo da árvore.
- **Renomear.** Clique com o botão direito no arquivo ou pasta e escolha **Renomear**.
- **Excluir.** Clique com o botão direito, escolha **Excluir** e confirme. A exclusão é permanente: o arquivo ou a pasta não vai para a lixeira do sistema. Uma pasta é excluída com tudo o que há nela.

Os nomes não podem conter `" * / : < > ? \ |`, não podem começar nem terminar com espaço e não podem terminar com ponto. Esses caracteres são recusados em todos os sistemas, para que uma pasta aberta depois em outro sistema continue funcionando. Um nome não pode ser igual ao de outro item na mesma pasta, sem diferenciar maiúsculas e minúsculas.

Não é possível mover um arquivo para outra pasta no Vista. Use o gerenciador de arquivos do seu sistema; o Vista percebe a mudança quando você volta para ele.

A linha de nível superior de uma pasta do espaço de trabalho não pode ser renomeada nem excluída pelo Vista. O menu dela tem **Remover pasta do espaço de trabalho**, que deixa a pasta e os arquivos dela como estão.

### Alterações feitas por outros programas

Quando você volta ao Vista vindo de outro programa, ele verifica suas pastas de novo. Um arquivo aberto que foi alterado e não tem alterações não salvas no Vista é recarregado. Se tiver alterações não salvas, o Vista as mantém, e a barra de status mostra **Alterado no disco**. Ao salvar, o Vista pergunta antes de substituir a outra versão.

### Em navegadores que não são o Chrome nem o Edge

O Vista trabalha em uma cópia da pasta guardada na página. Criar, renomear e excluir alteram só essa cópia, e salvar baixa o arquivo em vez de gravá-lo no lugar. Veja [Primeiros passos](/pt-BR/docs/getting-started/).
