---
title: Configurações
description: O que cada seção das Configurações do Vista faz, da aparência e do idioma ao editor, ao limite de tamanho dos arquivos, às atualizações e ao Sobre.
order: 6
---

# Configurações

As Configurações reúnem todas as opções do Vista. Abra-as pela engrenagem embaixo da barra lateral esquerda ou com `Ctrl + ,`. Na tela inicial, escolha **Configurações**. As Configurações ocupam o lugar do documento; suas abas continuam como estavam. Feche-as pela engrenagem, pelo botão de fechar no cabeçalho delas ou com Escape.

As seções ficam em dois grupos. **Espaços de trabalho** lista seus espaços de trabalho, cada um com a própria página. As seções em **Vista** valem para todos os espaços de trabalho, exceto onde um espaço de trabalho define o próprio valor na página dele. Toda alteração vale na hora.

## Espaços de trabalho

A página de cada espaço de trabalho edita o nome, o ícone, a cor e as pastas dele, escolhe onde os detalhes dele ficam guardados e o exclui. **Novo espaço de trabalho** e **Pesquisar espaços de trabalho** ficam ao lado do nome do grupo. [Espaços de trabalho](/pt-BR/docs/workspaces/) explica cada um deles.

## Aparência

A Aparência tem quatro opções.

- **Esquema**: claro ou escuro. **Sistema** segue o seu sistema operacional e muda junto com ele. É o padrão.
- **Tema**: as cores da interface. Escolha entre Luz do dia, o padrão, Neutro, Meia-noite, Oceano, Floresta, Brasa e Cappuccino. Cada tema tem uma versão clara e uma escura, e o esquema escolhe qual aparece.
- **Contraste**: **Padrão** ou **Mais**. **Mais** reforça textos, linhas e bordas fracos.
- **Movimento**: **Todo**, **Reduzido** ou **Nenhum**. **Reduzido** mantém os esmaecimentos e remove movimentos como deslizar e crescer. **Nenhum** remove todas as animações.

Contraste e Movimento têm cada um um botão **Seguir o sistema**, ativado por padrão, que segue a configuração do seu sistema operacional. Ele mostra uma marca de seleção enquanto está ativado. Escolher um cartão o desativa. O modo de alto contraste do seu sistema sempre vale, seja qual for o Contraste escolhido.

## Idioma

O Vista está disponível em English, Português (Brasil) e Español. Cada idioma aparece com o próprio nome.

**Sistema**, o padrão, usa o idioma do seu sistema operacional ou navegador quando é um dos três, e inglês nos outros casos. Ele mostra qual idioma escolheu, como em `Sistema (English)`. Escolher um idioma o mantém até você escolher **Sistema** de novo.

Os menus, as mensagens e as notas de Novidades são traduzidos. As chaves de filtro da pesquisa, como `in:` e `modified:`, ficam em inglês em todos os idiomas, para que uma pesquisa compartilhada funcione para qualquer pessoa.

## Editor

Estas configurações alteram o editor de texto bruto:

- **Números de linha**, ativado por padrão.
- **Quebra de linha**, ativada por padrão. Quebra as linhas longas na borda da janela em vez de rolar para o lado. `Alt + Z` ativa e desativa.
- **Minimapa**, desativado por padrão. Mostra um contorno do arquivo inteiro ao lado dele.
- **Modo Vim**, desativado por padrão. Permite editar com as teclas e os modos do Vim.

Enquanto a visualização de texto bruto está aberta, a engrenagem na ponta direita da linha de abas tem as mesmas quatro chaves, para que você veja a alteração no documento.

## Arquivos

**Maior arquivo a abrir (MB)** é o limite de tamanho para abrir um arquivo. O Vista não abre um arquivo maior, e a pesquisa o pula. O padrão é 10 MB; digite um número inteiro de 1 a 512. Aumente-o para uma pasta de exportações grandes, ou diminua-o para manter um computador lento ágil.

**Metadados no texto formatado** define o que a visualização de texto formatado faz com o frontmatter, o bloco de campos entre linhas `---` no início de uma nota Markdown. **Propriedades**, o padrão, mostra os campos acima do texto, onde podem ser editados. **Ocultos** mostra só o texto. **Abrir bruto** abre essas notas na visualização **Bruto**. Seja qual for a escolha, o texto formatado regrava o bloco exatamente como estava, exceto os campos que você edita nas propriedades.

## Atalhos de teclado

Todos os comandos com suas teclas, que você pode adicionar, remover e restaurar. [Atalhos de teclado](/pt-BR/docs/keyboard-shortcuts/) descreve como.

## Sobre

O Sobre mostra a versão do Vista e se ele está rodando no navegador ou no app para desktop. Ele tem links para esta documentação, o código-fonte no GitHub, a página de download e a licença. **Registro de alterações** mostra as mudanças desta versão. O [histórico de versões](/pt-BR/docs/changelog/) lista todas as versões.

### Atualizações no app para desktop

O app para desktop tem dois controles de atualização no Sobre:

- **Verificar atualizações** pergunta a vista.coden.dev se há uma versão mais nova agora e diz o que encontrou.
- **Verificar ao iniciar**, desativado por padrão, pergunta toda vez que o Vista inicia. Até você ativá-lo, o Vista não verifica atualizações por conta própria.

Quando uma verificação ao iniciar encontra uma nova versão, um pequeno aviso **Atualizar para** aparece na ponta direita da barra de título. Ele não interrompe o seu trabalho. A nova versão também aparece primeiro em **Atualizações** no Sobre, com a data de lançamento, um botão **Registro de alterações** com as mudanças dela e **Instalar**. Escolha o aviso, **Instalar** ou **Verificar atualizações** para ver a oferta, e então **Instalar e reiniciar** ou **Depois**. O Vista pergunta sobre alterações não salvas antes de reiniciar. O botão de fechar do aviso o oculta até sair uma versão mais nova.

Uma nova versão só é instalada quando você a aceita, e só se a assinatura dela corresponder à que o Vista espera.

A versão do navegador não tem controles de atualização. Ela é a versão que o site entrega quando você carrega a página.

## Onde as configurações ficam guardadas

As configurações ficam guardadas no seu dispositivo: no armazenamento do navegador, para o app web, e nos dados do próprio app, para o app para desktop. Os dois guardam configurações separadas. As pastas dos seus espaços de trabalho não guardam nenhuma delas, exceto as configurações próprias de um espaço de trabalho quando você guarda os detalhes dele na pasta. Veja [Seus arquivos e sua privacidade](/pt-BR/docs/your-files-and-privacy/).
