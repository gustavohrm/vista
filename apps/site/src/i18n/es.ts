// The site's Spanish text, translated from `en.ts`.
import type { SiteMessages } from "./en";

const messages: SiteMessages = {
  shell: {
    skipToContent: "Saltar al contenido",
    home: "Inicio de Vista",
    primaryNav: "Principal",
    download: "Descargar",
    docs: "Documentación",
    changelog: "Registro de cambios",
    openApp: "Abrir Vista",
    language: "Idioma",
    menu: "Menú",
  },
  footer: {
    product: "Producto",
    docs: "Documentación",
    project: "Proyecto",
    openApp: "Abrir Vista en el navegador",
    download: "Descargar para escritorio",
    changelog: "Registro de cambios",
    source: "Código fuente",
    issues: "Informar de un problema",
    license: "Licencia Apache 2.0",
    madeBy: "Hecho por Coden. Vista es de código abierto.",
  },
  landing: {
    title: "Vista: tus archivos son la vista",
    description:
      "Vista abre una carpeta que ya tienes y muestra lo que contiene: Markdown como documentos, CSV como tablas. Gratis, de código abierto, para el navegador, Windows y Linux.",
    heading: "Tus archivos son la vista.",
    lead: "Vista abre una carpeta que ya tienes y muestra lo que contiene: Markdown como documentos, CSV como tablas. Ciérralo y cada archivo sigue exactamente donde estaba.",
    openApp: "Abrir Vista",
    openAppNote: "En Chrome o Edge. Nada que instalar.",
    download: "Descargar para escritorio",
    downloadNote: "Windows y Linux.",
    heroAlt:
      "Vista con un espacio de trabajo abierto: el árbol de archivos a la izquierda y una nota en Markdown sobre la planificación de un viaje mostrada como documento.",
    ownershipHeading: "Tus notas siguen siendo tuyas.",
    ownership: [
      {
        title: "Archivos normales, en tus carpetas.",
        text: "Vista lee y escribe los archivos de las carpetas que eliges, tal como son. No tiene base de datos y no convierte nada a un formato propio.",
      },
      {
        title: "Nada sale de tu computadora.",
        text: "No hay cuenta ni nube. Tus archivos nunca se envían a ningún sitio. La aplicación de escritorio busca actualizaciones solo cuando se lo pides, o al iniciar si activas esa opción.",
      },
      {
        title: "Ábrelos en cualquier lugar.",
        text: "Cada archivo se abre en cualquier otro programa: un editor de texto, una hoja de cálculo, Git o la próxima aplicación que pruebes. Cierra Vista y no queda nada por exportar.",
      },
    ],
    viewsHeading: "Un archivo, dos vistas.",
    viewsLead:
      "Cambia cualquier archivo Markdown entre el documento y su texto sin formato. Los dos son el mismo archivo en el disco, así que lo que escribes en uno está en el otro.",
    viewsRawLabel: "En el disco",
    viewsRenderedLabel: "En Vista",
    viewsRenderedAlt:
      "La misma nota mostrada por Vista como documento, con sus encabezados, su lista de tareas y su tabla renderizados.",
    featuresHeading: "Todo lo de la carpeta, en un solo lugar.",
    features: [
      {
        title: "Markdown como documentos",
        text: "Encabezados, listas, listas de tareas, tablas e imágenes, editados como un documento. Vista guarda cuando se lo pides y te avisa antes de sobrescribir un archivo que cambió en el disco.",
        alt: "Un documento Markdown abierto en Vista con un encabezado, una lista de tareas y una tabla.",
      },
      {
        title: "CSV como tablas",
        text: "Una hoja de cálculo guardada o exportada como CSV se abre como una tabla que puedes leer y editar, y sigue siendo un archivo CSV.",
        alt: "Un archivo CSV con una lista de lecturas mostrado por Vista como tabla.",
      },
      {
        title: "Busca en todas las carpetas",
        text: "Encuentra texto en todo el espacio de trabajo, acótalo por carpeta, tipo de archivo, fecha o tamaño, y reemplázalo en varios archivos.",
        alt: "La vista Buscar de Vista con las coincidencias de una palabra en varias notas.",
      },
      {
        title: "Varias carpetas, un espacio de trabajo",
        text: "Ten tus notas, un proyecto y una unidad compartida lado a lado, y cambia de espacio de trabajo desde la barra de título.",
        alt: "El selector de espacios de trabajo de Vista con varios espacios de trabajo.",
      },
    ],
    personalHeading: "Ajústalo a tu manera.",
    personal: [
      {
        title: "Temas",
        text: "Siete temas, cada uno claro y oscuro, con ajustes de contraste y movimiento, o que siguen a tu sistema.",
      },
      {
        title: "Tu idioma",
        text: "English, Português (Brasil) y Español, con fechas y números a juego.",
      },
      {
        title: "Atajos de teclado",
        text: "Asigna a cualquier comando una o más teclas propias, o restablécelas.",
      },
    ],
    personalAlt:
      "La Configuración de Vista, abierta en Apariencia, con las opciones de tema mostradas como vistas previas.",
    closingHeading: "Abre una carpeta y compruébalo.",
    closingLead: "Vista es gratis y de código abierto. Empieza en el navegador o instálalo en Windows o Linux.",
  },
  download: {
    title: "Descargar Vista",
    description: "Descarga Vista para Windows o Linux, o ábrelo en el navegador sin instalar nada.",
    heading: "Descargar Vista",
    lead: "La aplicación de escritorio recuerda las carpetas que abres, guarda los archivos en su lugar y se actualiza sola.",
    version: "Versión {version}, publicada el {date}.",
    whatsNew: "Novedades",
    windowsTitle: "Windows",
    windowsText: "Windows 10 y 11, de 64 bits, con un instalador.",
    windowsAction: "Descargar para Windows",
    linuxTitle: "Linux",
    linuxText: "x86 de 64 bits (x86_64). Elige el paquete que instala tu distribución.",
    appImage: "AppImage",
    appImageNote: "Funciona en la mayoría de las distribuciones sin instalar nada.",
    deb: ".deb",
    debNote: "Debian, Ubuntu y Linux Mint.",
    rpm: ".rpm",
    rpmNote: "Fedora, openSUSE y Red Hat Enterprise Linux.",
    browserTitle: "En el navegador",
    browserText:
      "Chrome y Edge de escritorio abren y guardan carpetas directamente. Otros navegadores abren una carpeta para leerla y descargan una copia de un archivo cuando lo guardas.",
    browserAction: "Abrir Vista",
    macTitle: "Aún no disponible",
    macText:
      "Todavía no hay versión para macOS, Android ni iOS. En una Mac, mientras tanto, Vista funciona en Chrome o Edge.",
    updatesHeading: "Actualizaciones",
    updatesText:
      "La aplicación de escritorio busca una versión nueva cuando lo pides en la Configuración, o al iniciar si activas esa opción, y solo la instala si su firma coincide con la de Vista.",
  },
  docs: {
    title: "Documentación",
    description:
      "Guías de Vista: abrir carpetas, espacios de trabajo, archivos y vistas, búsqueda, atajos, configuración y privacidad.",
    heading: "Documentación de Vista",
    lead: "Cómo abrir tus carpetas en Vista y moverte por ellas, y qué hace Vista con tus archivos.",
    guides: "Guías",
    browse: "Explorar la documentación",
    onThisPage: "En esta página",
    untranslated: "Esta página aún no está traducida, así que se muestra en inglés.",
    latestRelease: "Última versión",
    allReleases: "Todas las versiones",
  },
  changelog: {
    title: "Registro de cambios",
    description: "Lo que cada versión de Vista añadió, cambió y corrigió, de la más reciente a la más antigua.",
    heading: "Registro de cambios",
    lead: "Lo que cada versión de Vista añadió, cambió y corrigió, de la más reciente a la más antigua.",
    released: "Publicado el {date}",
    versionTitle: "Vista {version}",
    newer: "Más reciente: {version}",
    older: "Anterior: {version}",
    all: "Todas las versiones",
    untranslated: "Las notas de esta versión no están traducidas, así que se muestran en inglés.",
    sections: {
      Added: "Añadido",
      Changed: "Cambiado",
      Deprecated: "Obsoleto",
      Removed: "Eliminado",
      Fixed: "Corregido",
      Security: "Seguridad",
    },
  },
  notFound: {
    title: "Página no encontrada",
    heading: "Página no encontrada",
    lead: "No hay nada en esta dirección. Si seguiste un enlace antiguo a la aplicación, ahora está en su propia dirección.",
    openApp: "Abrir Vista",
    home: "Ir a la página de inicio",
    docs: "Leer la documentación",
  },
};

export default messages;
