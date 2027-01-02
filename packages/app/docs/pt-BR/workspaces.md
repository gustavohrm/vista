---
title: Espaços de trabalho
description: Reúna uma ou várias pastas em um espaço de trabalho, troque de espaço de trabalho e escolha onde o Vista guarda os detalhes de um espaço de trabalho.
order: 2
---

# Espaços de trabalho

Um espaço de trabalho é uma ou mais pastas, com um nome, um ícone, uma cor e as abas que você tinha abertas. Toda pasta que você abre no Vista pertence a um espaço de trabalho, então não há nada para configurar antes. Seus arquivos ficam onde estão.

## Abrir uma pasta

Escolha **Abrir pasta…** na tela inicial ou no seletor de espaços de trabalho e selecione uma pasta.

- Se você já tem um espaço de trabalho que é exatamente essa pasta, o Vista o abre. Abrir a mesma pasta duas vezes nunca cria um segundo espaço de trabalho.
- Caso contrário, o Vista cria um novo espaço de trabalho só com essa pasta, com o nome dela, e o abre.

Para começar um segundo espaço de trabalho a partir de uma pasta que já tem um, use **Novo espaço de trabalho…** nas Configurações, como descrito abaixo.

## Adicionar mais pastas

Um espaço de trabalho pode ter várias pastas, como uma pasta `notas` e uma pasta `projetos` guardadas em lugares diferentes. Para adicionar uma, escolha **Adicionar pasta ao espaço de trabalho** no cabeçalho do explorador e selecione a pasta. Cada pasta aparece como uma linha de nível superior própria no explorador.

Algumas regras se aplicam:

- **As pastas não podem se sobrepor.** Não é possível adicionar uma pasta que esteja dentro de uma pasta que já faz parte do espaço de trabalho, nem uma que a contenha. O mesmo arquivo apareceria duas vezes, e salvá-lo em uma aba poderia substituir as alterações feitas na outra.
- **Uma pasta pode estar em vários espaços de trabalho.** Uma pasta `notas` compartilhada pode fazer parte de um espaço de trabalho Trabalho e de um Pessoal. Cada espaço de trabalho guarda as próprias abas.
- **Os arquivos ficam na pasta deles.** O Vista pode renomear um arquivo, mas não pode movê-lo de uma pasta do espaço de trabalho para outra. Use o gerenciador de arquivos do seu sistema para isso; o Vista percebe a mudança quando você volta para ele.

Para tirar uma pasta, clique com o botão direito na linha de nível superior dela e escolha **Remover pasta do espaço de trabalho**. A pasta e os arquivos dela não são alterados.

## Trocar de espaço de trabalho

O seletor de espaços de trabalho, no canto superior esquerdo da barra de título, mostra o espaço de trabalho atual. Clique nele para ver seus espaços de trabalho recentes e digite para pesquisar todos os espaços de trabalho pelo nome. Maiúsculas e acentos não importam, então `programacao` encontra `Programação`. Use as setas e Enter para escolher um.

A janela mostra um espaço de trabalho por vez. Trocar fecha as abas do espaço de trabalho atual, depois de perguntar sobre alterações não salvas, e abre o outro espaço de trabalho com as abas que ele tinha.

**Fechar espaço de trabalho**, no mesmo menu, fecha as abas e volta para a tela inicial. O espaço de trabalho não é esquecido; ele só não reabre na próxima vez que o Vista iniciar.

## Espaços de trabalho recentes

O seletor e a tela inicial listam os cinco espaços de trabalho abertos mais recentemente, do mais novo para o mais antigo.

Para tirar um da lista, clique no X no fim da linha dele, ou pressione `Shift + Delete` na linha destacada do seletor. Isso só o oculta dos recentes. Ele volta na próxima vez que você o abrir, e você ainda pode encontrá-lo digitando o nome dele.

## Gerenciar espaços de trabalho nas Configurações

As Configurações listam todos os espaços de trabalho no grupo **Espaços de trabalho**, em ordem alfabética. Abra as Configurações pela engrenagem na barra lateral esquerda ou com `Ctrl + ,`. No seletor, a linha de cada espaço de trabalho também tem um botão **Configurações** que leva direto à página dele.

No topo do grupo:

- **Novo espaço de trabalho** pede uma pasta e cria um novo espaço de trabalho a partir dela, mesmo quando essa pasta já pertence a outro espaço de trabalho. Ele não abre o novo espaço de trabalho; escolha **Abrir** na página dele quando quiser.
- **Pesquisar espaços de trabalho** filtra a lista pelo nome.

Quando há mais de oito espaços de trabalho, **Ver todos** lista todos eles.

A página de um espaço de trabalho tem:

- **Nome**, com até 80 caracteres.
- **Ícone** e **Cor**. A última amostra de cor abre o seletor de cores do seu sistema.
- **Pastas**, onde você pode adicionar ou remover pastas.
- **Onde os detalhes ficam guardados**, descrito abaixo.
- **Configurações**, onde o espaço de trabalho pode ter a própria quebra de linha, números de linha, minimapa, modo Vim, maior arquivo a abrir e exibição do front matter. Ao alterar uma delas, ela mostra **Definido para este espaço de trabalho**; o botão ao lado, **Usar a configuração do Vista**, volta ao valor do Vista. As demais configurações seguem as do Vista. Com o espaço de trabalho aberto, o menu de engrenagem do editor, `Alt + Z` e a paleta de comandos alteram o valor próprio dele para uma configuração que ele define.
- **Excluir**, na linha **Excluir espaço de trabalho**, que faz o Vista esquecer o espaço de trabalho e as abas dele. Suas pastas e arquivos não são alterados.

As alterações valem na hora, com o espaço de trabalho aberto ou não.

## Onde os detalhes de um espaço de trabalho ficam guardados

O nome, o ícone, a cor, a lista de pastas e as configurações próprias de um espaço de trabalho podem ficar guardados em um de dois lugares. Você escolhe na página dele, em **Onde os detalhes ficam guardados**.

- **Neste dispositivo.** O padrão. O Vista guarda os detalhes no próprio armazenamento e não grava nada nas suas pastas.
- **Na pasta**, exibido com o nome da pasta, como **Em notas/.vista**. O Vista grava os detalhes em um arquivo chamado `workspace.json`, em uma pasta `.vista` dentro da primeira pasta do espaço de trabalho. Os detalhes então acompanham a pasta: se um serviço de sincronização ou o git leva a pasta para outro computador, abri-la lá no Vista abre o mesmo espaço de trabalho, com as outras pastas dele. Suas abas abertas nunca são gravadas nesse arquivo; elas ficam em cada dispositivo.

O explorador oculta a pasta `.vista`. Se você voltar um espaço de trabalho para **Neste dispositivo**, o Vista pergunta e então exclui esse arquivo, e também a pasta `.vista`, se ela ficar vazia. Excluir um espaço de trabalho deixa o arquivo onde está, então abrir a pasta de novo traz o espaço de trabalho de volta.

O Vista nunca substitui um `.vista/workspace.json` que não consegue ler, como um gravado por uma versão mais nova. Em vez disso, ele abre a pasta como um espaço de trabalho comum e deixa o arquivo como está.

## O que o Vista lembra

Entre uma sessão e outra, o Vista lembra:

- cada espaço de trabalho, as pastas dele e os detalhes dele;
- as abas abertas de cada espaço de trabalho, a ordem delas, a aba ativa, a visualização de cada aba e quais pastas estavam expandidas no explorador;
- o último espaço de trabalho que você usou.

Alterações não salvas não são lembradas. O Vista pergunta sobre elas antes de você sair de um espaço de trabalho ou fechar a janela.

Quando o Vista inicia, ele reabre o último espaço de trabalho se consegue acessar todas as pastas sem pedir permissão. Caso contrário, mostra a tela inicial com seus espaços de trabalho recentes. Se um arquivo da sua última sessão não existe mais, a aba dele é descartada e o Vista avisa.

### No navegador

O Chrome e o Edge lembram uma pasta, mas, a menos que você tenha permitido o acesso em todas as visitas, pedem permissão de novo quando o Vista a reabre. Um espaço de trabalho recente que precisa disso mostra `Clique para permitir o acesso`; clique nele e permita o acesso no aviso do navegador. O Vista nunca pede por conta própria ao iniciar.

Em navegadores que não são o Chrome nem o Edge, uma pasta fica aberta só até você fechar a página, então o espaço de trabalho dela não é lembrado, e ela não pode ser adicionada a um espaço de trabalho que é lembrado.

### Pastas que foram movidas

Se uma pasta foi movida, renomeada ou excluída, ela continua no espaço de trabalho, e a linha dela no explorador diz o que aconteceu. Escolha **Remover pasta do espaço de trabalho** ou, para uma pasta listada no arquivo do próprio espaço de trabalho, **Localizar…** para indicar ao Vista onde ela está. As outras pastas do espaço de trabalho continuam funcionando.
