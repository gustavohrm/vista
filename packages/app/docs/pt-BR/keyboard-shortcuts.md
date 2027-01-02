---
title: Atalhos de teclado
description: Os atalhos de teclado padrão do Vista e como adicionar, remover e restaurar as teclas de qualquer comando nas Configurações.
order: 5
---

# Atalhos de teclado

Todo comando do Vista pode receber teclas, inclusive os muitos que não têm nenhuma por padrão. Um comando pode ter várias teclas, e qualquer uma delas o executa.

## Atalhos padrão

| Comando                   | Teclas                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------- |
| Abrir pasta…              | `Ctrl + O`                                                                             |
| Novo arquivo              | `Ctrl + N` no app para desktop, nenhuma no navegador                                   |
| Salvar                    | `Ctrl + S`                                                                             |
| Fechar aba                | `Ctrl + W` no app para desktop, `Alt + W` no navegador                                 |
| Fechar todas as abas      | `Ctrl + Shift + W` no app para desktop, `Alt + Shift + W` no navegador                 |
| Próxima aba               | `Ctrl + Tab`, `Ctrl + PageDown` no app para desktop, `Alt + PageDown` no navegador     |
| Aba anterior              | `Ctrl + Shift + Tab`, `Ctrl + PageUp` no app para desktop, `Alt + PageUp` no navegador |
| Mover aba para a esquerda | `Ctrl + Shift + PageUp` no app para desktop, nenhuma no navegador                      |
| Mover aba para a direita  | `Ctrl + Shift + PageDown` no app para desktop, nenhuma no navegador                    |
| Localizar                 | `Ctrl + F`                                                                             |
| Substituir                | `Ctrl + H`                                                                             |
| Pesquisar nos arquivos    | `Ctrl + Shift + F`                                                                     |
| Substituir nos arquivos   | `Ctrl + Shift + H`                                                                     |
| Ir para arquivo           | `Ctrl + P`                                                                             |
| Ir para linha             | `Ctrl + G`                                                                             |
| Mostrar todos os comandos | `Ctrl + Shift + P`                                                                     |
| Explorador                | `Ctrl + Shift + E`                                                                     |
| Texto bruto               | `Ctrl + /`                                                                             |
| Quebra de linha           | `Alt + Z`                                                                              |
| Configurações…            | `Ctrl + ,`                                                                             |

Algumas teclas são diferentes no navegador, porque o navegador as reserva para si, como `Ctrl + W` para fechar a própria aba e `Ctrl + N` para uma nova janela. Nesses casos, o Vista usa `Alt` no lugar, ou não tem tecla.

Comandos como **Salvar tudo**, **Nova pasta** e **Modo Vim** não têm tecla até você dar uma a eles. **Mostrar todos os comandos** lista cada comando com a tecla atual, então você pode executar qualquer um deles pelo teclado.

## Alterar um atalho

Abra as Configurações pela engrenagem na barra lateral esquerda ou com `Ctrl + ,`, e escolha **Atalhos de teclado**. A lista mostra cada comando por categoria, com suas teclas. O campo no topo, **Pesquisar comandos ou teclas**, filtra a lista pelo nome de um comando ou por uma tecla, então você pode descobrir o que `Ctrl + L` faz.

### Adicionar uma tecla

1. Deixe o ponteiro sobre a linha do comando, ou chegue até ela pelo teclado, e escolha **Adicionar atalho**.
2. Pressione as teclas que quiser, como `Ctrl + L`.

A tecla é adicionada na hora e funciona em todo lugar. Para cancelar, pressione Escape ou clique em outro lugar. Escape e Tab não podem ser gravados, porque encerram a gravação e movem o foco.

Uma tecla nova entra depois das outras teclas do comando. Menus e dicas mostram só a primeira tecla; as Configurações mostram todas.

### Uma tecla que outro comando usa

Se a tecla pertence a outro comando, o Vista diz qual, como em `Ctrl + G é usado por Ir para linha.` Escolha **Substituir** para passar a tecla para este comando. O outro comando mantém as outras teclas dele. **Cancelar** continua a gravação, para que você pressione outra tecla.

### Remover uma tecla

Deixe o ponteiro sobre a tecla que quer remover e escolha o ✕ que aparece no lugar dela. Um comando pode ficar sem nenhuma tecla.

### Restaurar

Um comando alterado mostra o padrão dele abaixo do nome, como em `Padrão: Ctrl + G`. **Restaurar padrão**, ao lado de **Adicionar atalho**, o restaura. Se outro comando tiver ficado com uma das teclas padrão dele nesse meio-tempo, o Vista pergunta antes de tomá-la de volta.

**Restaurar tudo**, no grupo **Restaurar** no fim da seção, restaura todos os comandos depois que você confirma.

## Teclas que o Vista recusa

Algumas teclas não podem ser gravadas. O Vista mostra o motivo abaixo da tecla.

- **Uma tecla sem Ctrl ou Alt.** Uma letra, um dígito ou um símbolo sozinho, ou só com Shift, impediria que esse caractere fosse digitado. `F1` a `F12` são permitidas sozinhas.
- **Ctrl + Alt com uma letra, um dígito ou um símbolo.** No Windows, a tecla AltGr funciona como `Ctrl + Alt`, e muitos layouts de teclado a usam para digitar caracteres, como o `@` em um teclado espanhol. `Ctrl + Alt` com uma seta ou uma tecla de função é permitido.
- **Teclas que o navegador reserva.** No navegador, `Ctrl + N`, `Ctrl + Shift + N`, `Ctrl + T`, `Ctrl + Shift + T`, `Ctrl + W`, `Ctrl + Shift + W`, `Ctrl + Tab` e `Ctrl + Shift + Tab` nunca chegam ao Vista. Pressionar uma delas durante a gravação faz o que o navegador faz com ela, como abrir uma nova aba. O app para desktop não tem esse limite, mas as teclas que o seu sistema usa, como `Alt + F4`, nunca chegam a ele.
- **As teclas do próprio editor,** listadas abaixo.
- **Uma tecla que o comando já tem.**

## Teclas que não podem ser alteradas

Estas teclas pertencem aos editores e a todos os campos de texto, então não podem ser alteradas nem dadas a outro comando. As Configurações as listam com `O editor cuida desta tecla.`

| Comando                         | Teclas               |
| ------------------------------- | -------------------- |
| Desfazer                        | `Ctrl + Z`           |
| Refazer                         | `Ctrl + Y`           |
| Recortar                        | `Ctrl + X`           |
| Copiar                          | `Ctrl + C`           |
| Colar                           | `Ctrl + V`           |
| Selecionar tudo                 | `Ctrl + A`           |
| Selecionar linha                | `Alt + L`            |
| Adicionar próxima ocorrência    | `Ctrl + D`           |
| Selecionar todas as ocorrências | `Ctrl + Shift + L`   |
| Adicionar cursor acima          | `Ctrl + Alt + Up`    |
| Adicionar cursor abaixo         | `Ctrl + Alt + Down`  |
| Negrito                         | `Ctrl + B`           |
| Itálico                         | `Ctrl + I`           |
| Tachado                         | `Ctrl + Alt + X`     |
| Código em linha                 | `Ctrl + E`           |
| Link                            | `Ctrl + K`           |
| Texto                           | `Ctrl + Alt + 0`     |
| Título 1                        | `Ctrl + Alt + 1`     |
| Título 2                        | `Ctrl + Alt + 2`     |
| Título 3                        | `Ctrl + Alt + 3`     |
| Lista com marcadores            | `Ctrl + Alt + 8`     |
| Lista numerada                  | `Ctrl + Alt + 7`     |
| Citação                         | `Ctrl + Shift + B`   |
| Bloco de código                 | `Ctrl + Alt + C`     |
| Mover para cima                 | `Alt + Shift + Up`   |
| Mover para baixo                | `Alt + Shift + Down` |

Selecionar linha e os comandos de ocorrência e de cursor só funcionam na visualização de texto bruto. As teclas de formatação, de **Negrito** a **Mover para baixo**, só funcionam na visualização de texto formatado.

Outras teclas que o editor de texto bruto ou o modo Vim usam, como o `Ctrl + R` do Vim, podem ser dadas a um comando. Nesse caso, o comando tem prioridade sobre o editor para essa tecla.

## Outras teclas

Algumas teclas funcionam em um só lugar e não são comandos:

- `Shift + Left` e `Shift + Right` movem a aba com foco.
- Em uma tabela CSV, as setas, Tab e Enter passam de uma célula a outra, `Ctrl` com uma seta vai até a borda dos dados, e Shift com uma seta amplia a seleção. Delete limpa as células selecionadas.
- `F6` vai de uma tabela CSV para a barra acima dela, e `Shift + F6` volta.
- Esquerda na primeira coluna de uma tabela CSV leva o foco ao número da linha, e Para cima no nome de uma coluna leva o foco à coluna. Ali, `Shift + Up` e `Shift + Down` movem a linha, e `Shift + Left` e `Shift + Right`, a coluna.
- `Shift + Delete` remove dos recentes o espaço de trabalho destacado no seletor de espaços de trabalho.
- Enter e `Shift + Enter` vão para a ocorrência seguinte e a anterior na barra de localizar.

## Onde suas escolhas ficam guardadas

Seus atalhos são salvos com as outras configurações do Vista. O navegador e o app para desktop guardam configurações separadas, então uma alteração em um não chega ao outro. Combinações em sequência, como `Ctrl + K` seguido de `Ctrl + S`, não são compatíveis.
