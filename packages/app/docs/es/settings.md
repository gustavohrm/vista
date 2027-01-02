---
title: Configuración
description: Qué hace cada sección de la Configuración de Vista, desde la apariencia y el idioma hasta el editor, el límite de tamaño de archivo, las actualizaciones y Acerca de.
order: 6
---

# Configuración

La Configuración contiene todas las opciones de Vista. Ábrela con el engranaje de la parte inferior de la barra de actividades, o con `Ctrl + ,`. En la pantalla de inicio, elige **Configuración**. La Configuración ocupa el lugar del documento; tus pestañas se quedan como estaban. Ciérrala con el engranaje, con el botón de cerrar de su cabecera o con Escape.

Las secciones están en dos grupos. **Espacios de trabajo** muestra tus espacios de trabajo, cada uno con su propia página. Las secciones de **Vista** se aplican en todos los espacios de trabajo, salvo donde un espacio de trabajo define su propio valor en su página. Cada cambio se aplica al instante.

## Espacios de trabajo

La página de cada espacio de trabajo edita su nombre, icono, color y carpetas, elige dónde se guardan sus detalles y lo elimina. **Nuevo espacio de trabajo** y **Buscar espacios de trabajo** están junto al nombre del grupo. [Espacios de trabajo](/es/docs/workspaces/) explica cada una de estas opciones.

## Apariencia

Apariencia tiene cuatro opciones.

- **Esquema**: claro u oscuro. **Sistema** sigue tu sistema operativo y cambia con él. Es la opción predeterminada.
- **Tema**: los colores de la interfaz. Elige entre Luz de día, el predeterminado, Neutro, Medianoche, Océano, Bosque, Brasa y Capuchino. Cada tema tiene una versión clara y una oscura, y el esquema decide cuál se muestra.
- **Contraste**: **Estándar** o **Más**. **Más** refuerza el texto tenue, las líneas y los bordes.
- **Movimiento**: **Todo**, **Reducido** o **Ninguno**. **Reducido** mantiene los fundidos y quita los movimientos como deslizar y crecer. **Ninguno** quita todas las animaciones.

Contraste y Movimiento tienen cada uno un botón **Seguir el sistema**, activado de forma predeterminada, que sigue el ajuste de tu sistema operativo. Muestra una marca de verificación mientras está activado. Elegir una tarjeta lo desactiva. El modo de alto contraste de tu sistema siempre se aplica, diga lo que diga Contraste.

## Idioma

Vista está disponible en English, Português (Brasil) y Español. Cada idioma aparece con su propio nombre.

**Sistema**, la opción predeterminada, usa el idioma de tu sistema operativo o de tu navegador cuando es uno de los tres, y si no, inglés. Muestra qué idioma eligió, como en `Sistema (English)`. Un idioma que eliges se mantiene hasta que vuelves a elegir **Sistema**.

Los menús, los mensajes y las notas de Novedades están traducidos. Las claves de los filtros de búsqueda, como `in:` y `modified:`, se quedan en inglés en todos los idiomas, para que una consulta que compartes funcione para cualquiera.

## Editor

Estos ajustes cambian el editor de texto sin formato:

- **Números de línea**, activado de forma predeterminada.
- **Ajuste de línea**, activado de forma predeterminada. Divide las líneas largas en el borde de la ventana en lugar de desplazarse hacia el lado. `Alt + Z` lo activa y desactiva.
- **Minimapa**, desactivado de forma predeterminada. Muestra un esquema de todo el archivo a su lado.
- **Modo Vim**, desactivado de forma predeterminada. Te permite editar con las teclas y los modos de Vim.

Mientras se muestra la vista sin formato, el engranaje al final derecho de la fila de pestañas tiene los mismos cuatro interruptores, para que veas el cambio en el documento.

## Archivos

**Archivo más grande que se abre (MB)** es el límite de tamaño para abrir un archivo. Vista no abre un archivo más grande, y la búsqueda lo omite. El valor predeterminado es 10 MB; escribe un número entero de 1 a 512. Súbelo para una carpeta de exportaciones grandes, o bájalo para que una computadora lenta siga respondiendo con fluidez.

**Metadatos en texto enriquecido** decide qué hace la vista de texto enriquecido con el frontmatter, el bloque de campos entre líneas `---` al principio de una nota Markdown. **Propiedades**, el valor predeterminado, muestra sus campos encima del texto, donde puedes editarlos. **Ocultos** muestra solo el texto. **Abrir sin formato** abre esas notas en la vista **Sin formato**. Elijas lo que elijas, el texto enriquecido vuelve a escribir el bloque exactamente como estaba, salvo los campos que edites en sus propiedades.

## Atajos de teclado

Todos los comandos con sus teclas, que puedes añadir, quitar y restablecer. [Atajos de teclado](/es/docs/keyboard-shortcuts/) explica cómo.

## Acerca de

Acerca de muestra la versión de Vista y si se está ejecutando en el navegador o en la aplicación de escritorio. Enlaza a esta documentación, al código fuente en GitHub, a la página de descarga y a la licencia. **Registro de cambios** muestra los cambios de esta versión. El [registro de cambios](/es/docs/changelog/) muestra todas las versiones.

### Actualizaciones en la aplicación de escritorio

La aplicación de escritorio tiene dos controles de actualización en Acerca de:

- **Buscar actualizaciones** pregunta a vista.coden.dev si hay una versión más reciente en ese momento, y dice qué encontró.
- **Buscar al iniciar**, desactivado de forma predeterminada, pregunta cada vez que Vista se inicia. Hasta que lo activas, Vista no busca actualizaciones por su cuenta.

Cuando una búsqueda al iniciar encuentra una versión nueva, aparece un pequeño aviso **Actualizar a** al final derecho de la barra de título. No interrumpe tu trabajo. La versión nueva también aparece primero en **Actualizaciones** en Acerca de, con su fecha de publicación, un botón **Registro de cambios** con sus cambios e **Instalar**. Elige el aviso, **Instalar** o **Buscar actualizaciones** para ver la oferta, y luego **Instalar y reiniciar** o **Más tarde**. Vista pregunta por los cambios sin guardar antes de reiniciarse. El botón de cerrar del aviso lo oculta hasta que sale una versión más reciente.

Una versión nueva solo se instala cuando la aceptas, y solo si su firma coincide con la que Vista espera.

La versión del navegador no tiene controles de actualización. Es la versión que el sitio sirve cuando cargas la página.

## Dónde se guarda la configuración

La configuración se guarda en tu dispositivo: en el almacenamiento del navegador para la aplicación web, y en los datos propios de la aplicación para la aplicación de escritorio. Las dos tienen configuraciones separadas. Las carpetas de tus espacios de trabajo no guardan nada de ella, salvo los ajustes propios de un espacio de trabajo cuando guardas sus detalles en la carpeta. Consulta [Tus archivos y tu privacidad](/es/docs/your-files-and-privacy/).
