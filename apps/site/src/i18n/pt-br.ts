// The site's Brazilian Portuguese text, translated from `en.ts`.
import type { SiteMessages } from "./en";

const messages: SiteMessages = {
  shell: {
    skipToContent: "Pular para o conteúdo",
    home: "Página inicial do Vista",
    primaryNav: "Principal",
    download: "Baixar",
    docs: "Documentação",
    changelog: "Histórico de versões",
    openApp: "Abrir o Vista",
    language: "Idioma",
    menu: "Menu",
  },
  footer: {
    product: "Produto",
    docs: "Documentação",
    project: "Projeto",
    openApp: "Abrir o Vista no navegador",
    download: "Baixar para desktop",
    changelog: "Histórico de versões",
    source: "Código-fonte",
    issues: "Relatar um problema",
    license: "Licença Apache 2.0",
    madeBy: "Feito pela Coden. O Vista é de código aberto.",
  },
  landing: {
    title: "Vista: seus arquivos são a visualização",
    description:
      "O Vista abre uma pasta que você já tem e mostra o que há nela: Markdown como documentos, CSV como tabelas. Gratuito, de código aberto, para o navegador, Windows e Linux.",
    heading: "Seus arquivos são a visualização.",
    lead: "O Vista abre uma pasta que você já tem e mostra o que há nela: Markdown como documentos, CSV como tabelas. Feche-o, e cada arquivo continua exatamente onde estava.",
    openApp: "Abrir o Vista",
    openAppNote: "No Chrome ou no Edge. Nada para instalar.",
    download: "Baixar para desktop",
    downloadNote: "Windows e Linux.",
    heroAlt:
      "O Vista com um espaço de trabalho aberto: a árvore de arquivos à esquerda e uma nota em Markdown sobre o planejamento de uma viagem exibida como documento.",
    ownershipHeading: "Suas notas continuam suas.",
    ownership: [
      {
        title: "Arquivos comuns, nas suas pastas.",
        text: "O Vista lê e grava os arquivos nas pastas que você escolhe, como os arquivos que eles são. Ele não mantém banco de dados e não converte nada para um formato próprio.",
      },
      {
        title: "Nada sai do seu computador.",
        text: "Não há conta nem nuvem. Seus arquivos nunca são enviados a lugar nenhum. O app para desktop só verifica atualizações quando você pede, ou ao iniciar, se você ativar essa opção.",
      },
      {
        title: "Abra-os em qualquer lugar.",
        text: "Todo arquivo abre em qualquer outro programa: um editor de texto, uma planilha, o Git ou o próximo app que você experimentar. Feche o Vista e não sobra nada para exportar.",
      },
    ],
    viewsHeading: "Um arquivo, duas visualizações.",
    viewsLead:
      "Alterne qualquer arquivo Markdown entre o documento e o texto bruto. Os dois são o mesmo arquivo no disco, então o que você escreve em um aparece no outro.",
    viewsRawLabel: "No disco",
    viewsRenderedLabel: "No Vista",
    viewsRenderedAlt:
      "A mesma nota exibida pelo Vista como documento, com os cabeçalhos, a lista de tarefas e a tabela renderizados.",
    featuresHeading: "Tudo o que há na pasta, em um só lugar.",
    features: [
      {
        title: "Markdown como documentos",
        text: "Cabeçalhos, listas, listas de tarefas, tabelas e imagens, editados como um documento. O Vista salva quando você pede e avisa antes de substituir um arquivo que foi alterado no disco.",
        alt: "Um documento Markdown aberto no Vista com um cabeçalho, uma lista de tarefas e uma tabela.",
      },
      {
        title: "CSV como tabelas",
        text: "Uma planilha guardada ou exportada como CSV abre como uma tabela que você pode ler e editar, e continua sendo um arquivo CSV.",
        alt: "Um arquivo CSV com uma lista de leituras exibido pelo Vista como tabela.",
      },
      {
        title: "Pesquise em todas as pastas",
        text: "Encontre texto em todo o espaço de trabalho, refine por pasta, tipo de arquivo, data ou tamanho, e substitua em vários arquivos.",
        alt: "A visualização Pesquisar do Vista listando ocorrências de uma palavra em várias notas.",
      },
      {
        title: "Várias pastas, um espaço de trabalho",
        text: "Mantenha suas notas, um projeto e uma unidade compartilhada lado a lado, e troque de espaço de trabalho pela barra de título.",
        alt: "O seletor de espaços de trabalho do Vista listando vários espaços de trabalho.",
      },
    ],
    personalHeading: "Do seu jeito.",
    personal: [
      {
        title: "Temas",
        text: "Sete temas, cada um claro e escuro, com configurações de contraste e movimento, ou siga o seu sistema.",
      },
      {
        title: "Seu idioma",
        text: "English, Português (Brasil) e Español, com datas e números no formato de cada um.",
      },
      {
        title: "Atalhos de teclado",
        text: "Dê a qualquer comando uma ou mais teclas suas, ou restaure as padrão.",
      },
    ],
    personalAlt: "As Configurações do Vista, abertas em Aparência, com as opções de tema exibidas como prévias.",
    closingHeading: "Abra uma pasta e veja.",
    closingLead: "O Vista é gratuito e de código aberto. Comece no navegador ou instale no Windows ou no Linux.",
  },
  download: {
    title: "Baixar o Vista",
    description: "Baixe o Vista para Windows ou Linux, ou abra-o no navegador, sem instalar nada.",
    heading: "Baixar o Vista",
    lead: "O app para desktop lembra as pastas que você abre, salva os arquivos no lugar e se atualiza.",
    version: "Versão {version}, lançada em {date}.",
    whatsNew: "Novidades",
    windowsTitle: "Windows",
    windowsText: "Windows 10 e 11, 64 bits, por meio de um instalador.",
    windowsAction: "Baixar para Windows",
    linuxTitle: "Linux",
    linuxText: "x86 de 64 bits (x86_64). Escolha o pacote que a sua distribuição instala.",
    appImage: "AppImage",
    appImageNote: "Roda na maioria das distribuições sem instalar.",
    deb: ".deb",
    debNote: "Debian, Ubuntu e Linux Mint.",
    rpm: ".rpm",
    rpmNote: "Fedora, openSUSE e Red Hat Enterprise Linux.",
    browserTitle: "No navegador",
    browserText:
      "O Chrome e o Edge para desktop abrem e salvam pastas diretamente. Outros navegadores abrem uma pasta para leitura e baixam uma cópia do arquivo quando você salva.",
    browserAction: "Abrir o Vista",
    macTitle: "Ainda não disponível",
    macText:
      "Ainda não há versão para macOS, Android ou iOS. Em um Mac, enquanto isso, o Vista roda no Chrome ou no Edge.",
    updatesHeading: "Atualizações",
    updatesText:
      "O app para desktop verifica se há uma nova versão quando você pede nas Configurações, ou ao iniciar, se você ativar essa opção, e só a instala se a assinatura dela corresponder à do Vista.",
  },
  docs: {
    title: "Documentação",
    description:
      "Guias do Vista: abrir pastas, espaços de trabalho, arquivos e visualizações, pesquisa, atalhos, configurações e privacidade.",
    heading: "Documentação do Vista",
    lead: "Como abrir suas pastas no Vista e se orientar nelas, e o que o Vista faz com seus arquivos.",
    guides: "Guias",
    browse: "Ver a documentação",
    onThisPage: "Nesta página",
    untranslated: "Esta página ainda não foi traduzida, então é exibida em inglês.",
    latestRelease: "Versão mais recente",
    allReleases: "Todas as versões",
  },
  changelog: {
    title: "Histórico de versões",
    description: "O que cada versão do Vista adicionou, alterou e corrigiu, da mais nova para a mais antiga.",
    heading: "Histórico de versões",
    lead: "O que cada versão do Vista adicionou, alterou e corrigiu, da mais nova para a mais antiga.",
    released: "Lançada em {date}",
    versionTitle: "Vista {version}",
    newer: "Mais nova: {version}",
    older: "Mais antiga: {version}",
    all: "Todas as versões",
    untranslated: "As notas desta versão não foram traduzidas, então são exibidas em inglês.",
    sections: {
      Added: "Adicionado",
      Changed: "Alterado",
      Deprecated: "Obsoleto",
      Removed: "Removido",
      Fixed: "Corrigido",
      Security: "Segurança",
    },
  },
  notFound: {
    title: "Página não encontrada",
    heading: "Página não encontrada",
    lead: "Não há nada neste endereço. Se você seguiu um link antigo para o app, ele agora tem um endereço próprio.",
    openApp: "Abrir o Vista",
    home: "Ir para a página inicial",
    docs: "Ler a documentação",
  },
};

export default messages;
