---
title: Seus arquivos e sua privacidade
description: O que o Vista lê e grava nas suas pastas, o que ele guarda no seu dispositivo e o que passa pela rede.
order: 7
---

# Seus arquivos e sua privacidade

O Vista trabalha em pastas que você já tem. Ele não tem conta, nem banco de dados próprio, nem cópia das suas notas em nenhum outro lugar. Esta página lista o que ele lê, o que grava, o que guarda e o que passa pela rede.

## O que o Vista lê

O Vista lê só as pastas que você escolhe, e tudo o que há dentro delas.

- **No Chrome e no Edge**, o navegador pede que você permita o acesso a cada pasta. O Vista primeiro pede para ver a pasta, e pede para editar arquivos na primeira vez que você salva.
- **No app para desktop**, escolher uma pasta no seletor do sistema dá ao Vista acesso a ela. O app mantém esse acesso para as pastas que você escolheu, para poder reabri-las depois de reiniciar, e não tem acesso a mais nada no seu computador além da pasta onde guarda as próprias configurações.
- **Em outros navegadores**, você entrega ao Vista uma cópia dos arquivos da pasta, que ele mantém na página até você fechá-la.

O Vista lê um arquivo para mostrá-lo, e lê todos os arquivos Markdown, CSV e de texto simples do espaço de trabalho para pesquisá-los. O que a pesquisa aprende fica só na memória e some quando o Vista fecha.

Os detalhes de um espaço de trabalho podem citar outras pastas, como descreve [Espaços de trabalho](/pt-BR/docs/workspaces/). Abrir um espaço de trabalho assim nunca dá ao Vista acesso a uma pasta por si só: no navegador, você escolhe cada uma, e o app para desktop só abre pastas que você já escolheu.

## O que o Vista grava

O Vista só altera seus arquivos quando você pede:

- **Salvar** grava o arquivo que você salva. Nada é salvo automaticamente.
- **Substituir tudo**, na pesquisa, grava cada arquivo que altera, depois que você confirma.
- **Novo arquivo**, **Nova pasta**, **Renomear** e **Excluir**, no explorador, fazem o que dizem. A exclusão é permanente; nada vai para a lixeira do sistema.
- **Colar ou soltar uma imagem** em uma nota salva a imagem na hora, em uma pasta chamada `assets` ao lado da nota. A nota só é gravada quando você a salva.
- **Os detalhes de um espaço de trabalho** guardados na pasta são gravados em `.vista/workspace.json`, na primeira pasta do espaço de trabalho. O Vista regrava esse arquivo sempre que você muda o espaço de trabalho, como o nome, as pastas ou as configurações próprias dele. [Espaços de trabalho](/pt-BR/docs/workspaces/) descreve essa opção.

Antes de gravar sobre qualquer outro arquivo, o Vista verifica se outro programa o alterou depois que o Vista o leu, e, se sim, pergunta antes.

### Como um salvamento grava um arquivo

Um salvamento só substitui o arquivo quando a nova versão está completa, então uma falha ou um disco cheio deixa a versão antiga intacta. A única exceção é um arquivo que é um link simbólico, no app para desktop: o Vista grava pelo link no arquivo para o qual ele aponta, no próprio lugar, então uma falha ou um disco cheio durante o salvamento pode deixar esse arquivo incompleto.

- **O app para desktop** grava a nova versão em um arquivo temporário ao lado do original, com o nome dele acrescido de `.vista-save-` e um código, e depois o põe no lugar do original. O arquivo temporário é removido se isso falhar. Como o arquivo salvo é um arquivo novo, no Windows, as permissões definidas nesse arquivo específico, e não na pasta dele, não são mantidas.
- **O Chrome e o Edge** gravam a nova versão por meio do navegador, que a põe no lugar quando a gravação termina.
- **Outros navegadores** não conseguem gravar na sua pasta. Em vez disso, salvar baixa uma cópia do arquivo, como o navegador baixa qualquer arquivo.

### O arquivo do próprio Vista

Por padrão, o Vista não grava nada próprio nas suas pastas. A única exceção é um espaço de trabalho cujos detalhes você escolhe guardar **Na pasta**: o Vista então grava o nome, o ícone, a cor, as configurações próprias e os locais das outras pastas do espaço de trabalho em `.vista/workspace.json`, na primeira pasta dele, para que o espaço de trabalho acompanhe a pasta. Ele nunca grava ali suas abas abertas nem as configurações do Vista. Escolher **Neste dispositivo** de novo exclui esse arquivo, depois de perguntar.

## O que o Vista guarda no seu dispositivo

O Vista guarda algumas coisas próprias, fora das suas pastas:

- seus espaços de trabalho: os nomes, ícones e cores deles e quais pastas eles têm;
- como chegar a cada pasta: o local da pasta no disco, no app para desktop, ou o registro de permissão do navegador para ela, no Chrome e no Edge;
- as abas abertas de cada espaço de trabalho, a visualização de cada uma e quais pastas estavam expandidas;
- a aparência de cada tabela CSV: o alinhamento, as larguras das colunas e as colunas com quebra de texto;
- suas configurações, tema, idioma e atalhos de teclado.

O app web guarda isso no armazenamento do navegador para vista.coden.dev, e o app para desktop, nos próprios dados do app. Os dois não compartilham nada. Limpar os dados do site no navegador faz o app web esquecê-los; suas pastas e arquivos não são afetados.

As alterações não salvas existem só na janela aberta. O Vista pergunta sobre elas antes de fechar uma aba, um espaço de trabalho ou a janela.

## O que passa pela rede

Suas notas e documentos nunca saem do seu dispositivo pelo Vista.

- **O app web** é carregado de vista.coden.dev, como qualquer página web. Depois disso, ele lê e grava suas pastas no seu computador.
- **Imagens da web.** No navegador, um documento Markdown que mostra uma imagem de um endereço `https` a carrega desse endereço, como qualquer página web faria. O app para desktop não carrega imagens da web.
- **Atualizações no app para desktop.** O app pergunta a vista.coden.dev se há uma versão mais nova quando você escolhe **Verificar atualizações**, e a cada início só se você ativou **Verificar ao iniciar**, que vem desativado por padrão. Ele só baixa uma nova versão quando você a aceita, e só a instala se a assinatura dela corresponder.

O app para desktop não faz nenhuma outra requisição de rede.

## Seus arquivos continuam sendo arquivos comuns

O Vista não tem formato próprio. Uma nota Markdown é um arquivo `.md`, uma tabela é um arquivo `.csv` e um arquivo de texto é um arquivo `.txt`, nas pastas onde você os guarda. Qualquer outro programa pode abri-los, editá-los, sincronizá-los ou fazer backup deles enquanto o Vista está aberto ou depois que você parar de usá-lo. Quando outro programa altera um arquivo que você tem aberto, o Vista detecta a mudança, como descreve [Arquivos e visualizações](/pt-BR/docs/files-and-views/).

O explorador oculta algumas pastas, como `.git` e `node_modules`, para manter a árvore legível. O Vista não as altera, mas excluir uma pasta exclui tudo o que há nela, incluindo essas pastas ocultas.

Um detalhe ao editar Markdown na visualização de texto formatado: salvar pode reescrever parte da formatação dos blocos que você editou sem mudar o significado, como os espaços que alinham as colunas de uma tabela. O resto da nota fica como estava. A visualização de texto bruto mantém seus caracteres exatamente como você os digita. O frontmatter de uma nota, os campos entre linhas `---` no início, nunca é regravado pela visualização de texto formatado, exceto os campos que você edita nas propriedades dele.
