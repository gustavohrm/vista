---
title: Primeiros passos
description: Abra o Vista no navegador ou instale o app para desktop, abra uma pasta e conheça a janela.
order: 1
---

# Primeiros passos

O Vista abre uma pasta que você já tem e mostra o que há nela. Arquivos Markdown aparecem como documentos formatados, arquivos CSV como tabelas e texto simples como texto. Seus arquivos ficam onde estão, e o Vista só os altera quando você pede, como ao salvar ou ao confirmar **Substituir tudo** na pesquisa.

## Escolha onde usar o Vista

O Vista roda em dois lugares. Os dois têm a mesma interface.

- **No navegador.** Abra [o app web](/app/) em uma versão atual do Chrome ou do Edge em um computador. Nada para instalar.
- **Como app para desktop.** Baixe o instalador na [página de download](/pt-BR/download/). O Windows tem um instalador. O Linux em x86_64 tem um AppImage e pacotes `.deb` e `.rpm`. Não há versão para macOS. Quando você abre o app web no Chrome ou no Edge no Windows ou no Linux, um botão de download para o seu sistema fica na barra lateral esquerda e na tela inicial.

Os instaladores não são assinados com um certificado do sistema operacional, então o SmartScreen do Windows pode mostrar um aviso na primeira vez que você executar um.

### O que muda entre eles

|                                                                              | App para desktop | Chrome ou Edge               | Outros navegadores               |
| ---------------------------------------------------------------------------- | ---------------- | ---------------------------- | -------------------------------- |
| Abre uma pasta                                                               | Sim              | Sim                          | Sim                              |
| Salva no próprio arquivo                                                     | Sim              | Sim, depois que você permite | Não, salvar baixa uma cópia      |
| Lembra as pastas                                                             | Sim              | Sim, com a sua permissão     | Não, só até você fechar a página |
| Substitui em vários arquivos                                                 | Sim              | Sim                          | Não                              |
| Copia o caminho completo de um arquivo e o mostra no gerenciador de arquivos | Sim              | Não                          | Não                              |

O Chrome e o Edge permitem que uma página web leia e grave uma pasta que você escolhe, por meio de um recurso do navegador chamado File System Access API. Outros navegadores, como o Firefox e o Safari, só conseguem entregar ao Vista uma cópia dos arquivos da pasta. O Vista abre a pasta mesmo assim e avisa uma vez que salvar vai baixar uma cópia em vez de gravar no lugar. Navegadores de celular não são compatíveis.

## Abra uma pasta

A primeira tela é a tela inicial. Escolha **Abrir pasta…** e selecione uma pasta no seletor do seu sistema.

No Chrome e no Edge, o navegador pergunta se o Vista pode ver a pasta. Ele pergunta de novo, separadamente, na primeira vez que você salva, porque salvar exige permissão para editar arquivos. O app para desktop não pede nada além do seletor.

A pasta vira um espaço de trabalho com o nome dela. Um espaço de trabalho é uma ou mais pastas que o Vista lembra, com as abas que você tinha abertas. [Espaços de trabalho](/pt-BR/docs/workspaces/) explica como adicionar mais pastas e trocar de espaço de trabalho.

## A janela

Com uma pasta aberta, a janela tem estas partes:

- **A barra de título.** À esquerda, o seletor de espaços de trabalho mostra o espaço de trabalho atual e abre os outros. No meio, **Ir para arquivo** encontra qualquer arquivo pelo nome. `Ctrl + P` faz o mesmo.
- **A barra lateral esquerda.** **Explorador** mostra seus arquivos. **Pesquisar** pesquisa dentro de todos os arquivos do espaço de trabalho, como descreve [Pesquisar no espaço de trabalho](/pt-BR/docs/search/). **Grafo** ainda não está disponível. A engrenagem embaixo abre as **Configurações**.
- **O explorador.** Todas as pastas do espaço de trabalho, em árvore. Clique em um arquivo para abri-lo. Clique com o botão direito em um arquivo ou pasta para ver mais ações, como **Renomear** e **Excluir**. Arraste a borda direita para deixá-lo mais largo ou mais estreito.
- **As abas.** Cada arquivo que você abre ganha uma aba. Um ponto na aba indica alterações não salvas.
- **O documento.** O arquivo aberto. Na ponta direita da linha de abas, um seletor muda como o arquivo é exibido, como **Texto formatado** ou **Bruto** para Markdown. [Arquivos e visualizações](/pt-BR/docs/files-and-views/) descreve cada formato.
- **A barra de status.** Abaixo do documento: onde você está no arquivo e informações sobre ele, como o número de linhas, o tamanho e, para Markdown, o número de palavras.

`Ctrl + Shift + P` abre a lista de todos os comandos, com seus atalhos de teclado.

Em uma janela estreita, o explorador vira um painel sobre o documento. Abra-o pela barra de título.

## Salvar

O Vista só salva quando você pede. Pressione `Ctrl + S`, ou escolha **Salvar** na lista de comandos, para gravar a aba ativa no arquivo dela. **Salvar tudo** salva todas as abas com alterações.

Nada é salvo em segundo plano. Se você fechar uma aba ou trocar de espaço de trabalho enquanto uma aba tem alterações não salvas, o Vista pergunta antes, com **Salvar**, **Não salvar** e **Cancelar**. O app para desktop pergunta do mesmo jeito quando você fecha a janela dele. No navegador, fechar a aba ou a janela mostra o aviso do próprio navegador, que só permite sair ou ficar, então salve antes.

Se outro programa alterou o arquivo depois que o Vista o leu, salvar pergunta antes de substituí-lo.

## Próximos passos

- [Espaços de trabalho](/pt-BR/docs/workspaces/): mais pastas, como trocar e o que o Vista lembra.
- [Arquivos e visualizações](/pt-BR/docs/files-and-views/): os formatos e como criar, renomear, mover e excluir arquivos.
- [Pesquisar no espaço de trabalho](/pt-BR/docs/search/): localizar e substituir em vários arquivos.
- [Seus arquivos e sua privacidade](/pt-BR/docs/your-files-and-privacy/): o que o Vista lê, grava e guarda.
