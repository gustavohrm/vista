---
title: Archivos y vistas
description: Los formatos de archivo que abre Vista, las vistas de cada uno, cómo trabajar con pestañas y cómo crear, renombrar y eliminar archivos y carpetas.
order: 3
---

# Archivos y vistas

Vista muestra cada archivo en la vista que conviene a su formato, y cualquier formato también se puede leer y editar como texto sin formato. Esta guía trata los formatos, las vistas, las pestañas y cómo administrar archivos desde el explorador.

## Formatos y vistas

| Formato                       | Se abre en                                                           | Otra vista                                   |
| ----------------------------- | -------------------------------------------------------------------- | -------------------------------------------- |
| Markdown (`.md`, `.markdown`) | **Texto enriquecido**: un documento con formato que editas ahí mismo | **Sin formato**: el código Markdown          |
| CSV (`.csv`)                  | **Tabla**: filas y columnas que editas celda a celda                 | **Sin formato**: el texto separado por comas |
| Texto sin formato (`.txt`)    | El editor de texto sin formato                                       | Ninguna                                      |

Otros archivos de texto, como `.json` o `.log`, se abren en el editor de texto sin formato como texto plano.

Para cambiar de vista, usa el selector al final derecho de la fila de pestañas: **Texto enriquecido** y **Sin formato** para Markdown, **Tabla** y **Sin formato** para CSV. Cada pestaña conserva su propia vista. Todas las vistas de un archivo editan el mismo texto, así que un cambio hecho en una aparece en la otra.

### Markdown

La vista de texto enriquecido muestra encabezados, énfasis, listas, enlaces, bloques de código, citas, tablas, listas de tareas, texto tachado, destacados, secciones plegables, fórmulas y notas al pie. Haz clic en la casilla de una tarea para marcarla.

**Añadir y cambiar bloques.** Deja el puntero sobre un bloque, como un párrafo o una tabla, para ver dos botones a su izquierda. El **+** abre un menú de bloques para insertar: títulos, listas, **Cita**, **Destacado**, **Sección plegable**, **Bloque de código**, **Bloque de fórmula**, **Tabla**, **Imagen**, **Divisor** y **Nota al pie**. Escribir `/` al principio de una línea o después de un espacio abre el mismo menú, y lo que escribas a continuación lo filtra. Arrastra el asa junto al **+** para mover el bloque, o haz clic en ella para ver **Convertir en**, **Duplicar**, **Mover arriba**, **Mover abajo** y **Eliminar**. En una pantalla táctil, los dos botones aparecen junto al bloque que estás editando, y el menú lo mueve.

**Dar formato al texto y a los enlaces.** Selecciona texto para ver la barra de formato: **Negrita**, **Cursiva**, **Tachado**, **Código en línea**, **Fórmula en línea** y **Enlace**. Pegar una dirección web sobre el texto seleccionado lo convierte en un enlace a ella. Haz clic en un enlace para abrirlo, editarlo o quitarlo, o ábrelo directamente con `Ctrl` y un clic. Un enlace a un archivo del espacio de trabajo abre ese archivo en una pestaña. [Atajos de teclado](/es/docs/keyboard-shortcuts/) muestra las teclas de formato.

**Destacados, secciones plegables, código y fórmulas.** Haz clic en el icono de un destacado para cambiar su tipo, como **Nota** o **Advertencia**. El triángulo de una sección plegable muestra u oculta su contenido sin cambiar el archivo. Un bloque de código tiene una lista de lenguajes, que colorea el código, y un botón que lo copia. Haz clic en una fórmula para editar su TeX.

**Tablas.** Deja el puntero sobre una celda para ver un asa para su fila y otra para su columna. Haz clic en un asa para insertar o eliminar una fila o una columna, o para alinear una columna, y arrástrala para mover la fila o la columna. Los botones **+** de los bordes de la tabla añaden una fila o una columna al final.

**Pegar.** El Markdown y el texto copiado de una página web o de un procesador de textos se pegan con su formato. `Ctrl + Shift + V` pega texto sin formato.

**Esquema.** En una ventana ancha, una nota más larga que la vista y con dos títulos o más muestra una raya por cada título en su borde derecho. Deja el puntero ahí para ver la lista de títulos, y haz clic en uno para ir a él.

Las imágenes de un documento se muestran en su lugar. Una ruta relativa se lee desde la carpeta del propio documento, y una ruta que empieza por `/`, desde la raíz de la carpeta de su espacio de trabajo. Las imágenes de la web, con una dirección `https`, se muestran en el navegador; la aplicación de escritorio no las carga. Una imagen que falta o no se carga muestra su descripción en su lugar. Haz clic en una imagen para cambiar su ruta o su descripción, o para quitarla; Vista nunca cambia la ruta por su cuenta. Los archivos de imagen no se pueden abrir por sí solos.

Pegar o soltar una imagen PNG, JPEG, GIF, WebP o SVG en una nota guarda la imagen al instante, en una carpeta llamada `assets` junto a la nota. El texto de la nota solo se guarda cuando guardas la nota, y una imagen que ya no usas se queda en `assets` hasta que la elimines. No se añade una imagen que supere el **Archivo más grande que se abre (MB)** de la [Configuración](/es/docs/settings/#archivos). En navegadores distintos de Chrome y Edge, no se pueden añadir imágenes de esta forma.

**Qué puede cambiar la edición de texto enriquecido.** Vista solo vuelve a escribir los bloques que editas, como un párrafo, una lista o una tabla, y deja el resto de la nota como estaba. Dentro de un bloque que editas, puede cambiar cómo se escriben algunas partes, sin cambiar lo que significan. Por ejemplo, al editar una celda de una tabla, sus columnas se alinean con espacios. Una nota que empieza con frontmatter, un bloque de campos entre líneas `---`, conserva ese bloque exactamente como está escrito, salvo los campos que edites en sus propiedades, descritas abajo. La [Configuración](/es/docs/settings/#archivos) puede ocultar el bloque, o abrir esas notas en la vista **Sin formato**. Si necesitas conservar exactamente los caracteres de un archivo, edítalo en la vista **Sin formato**.

**Propiedades.** Encima del texto, la vista de texto enriquecido muestra los campos del frontmatter como una tabla de **Propiedad** y **Valor**, y puedes editar ambos ahí mismo. Un valor `true` o `false` se muestra como una casilla, una fecha como `2026-12-03`, como un campo de fecha, y una lista, como `[draft, ideas]` o líneas `- item`, como sus elementos, cada uno con un botón que lo quita, y un campo que añade otro. Cualquier otro valor se muestra exactamente como está escrito, como `"A title: with a colon"`, en un campo que crece para que quepa. Para escribir tú uno de los tres primeros, abre las opciones al final de su fila y elige **Editar como texto**. Un valor pasa a la nota mientras lo escribes, y Escape lo devuelve a como estaba; un nombre nuevo se aplica cuando sales de su campo o pulsas Enter. Solo se vuelven a escribir las líneas del campo que cambiaste, así que los comentarios, las comillas y el orden de los demás campos quedan como estaban. Escribe un nombre en **Añadir propiedad** para añadir un campo al final, y usa el botón de quitar al final de una fila para quitar uno; quitar el último campo quita el bloque entero. Un nombre no puede estar vacío, tener dos puntos ni repetir el de otro campo. Un bloque que Vista no puede leer como una lista simple de campos, como uno con campos anidados, se muestra como está escrito, y **Editar sin formato** lo abre en la vista **Sin formato**. Para empezar un frontmatter en una nota que no lo tiene, escríbelo en la vista **Sin formato**.

### CSV

La tabla funciona como una hoja de cálculo, mientras que el archivo sigue siendo un CSV simple, sin fórmulas. Trata la primera fila como los nombres de las columnas, que editas como cualquier otra celda.

- **Editar.** Escribe en una celda para reemplazar su valor, o pulsa Enter o `F2`, o haz doble clic en ella, para editarlo. `Alt + Enter` añade un salto de línea. La barra de encima de la tabla muestra el valor completo de la celda activa, y también puedes editarlo ahí.
- **Seleccionar.** Arrastra sobre las celdas, o haz clic con Shift pulsado. Haz clic en el nombre de una columna o en el número de una fila para seleccionarla entera, y mantén pulsado `Ctrl` para añadir a la selección. La barra de estado muestra la suma, el promedio y el recuento de los números seleccionados.
- **Copiar y pegar.** Las celdas copiadas de Excel, Google Sheets u otra tabla se pegan como celdas, y también al revés. La tabla crece para que quepa lo que pegas. Cuando seleccionas varios rangos separados, copiar y cortar toman solo el primero.
- **Rellenar.** Arrastra el cuadrado pequeño de la esquina de la selección para repetir sus valores, o para continuar una serie como `1, 2`.
- **Añadir y eliminar.** **Añadir columna**, el signo más al final de la cabecera, y **Añadir fila**, debajo de la tabla, añaden una al final. Haz clic en el número de una fila, o en la flecha de la cabecera de una columna, para abrir un menú que las inserta y elimina en otro lugar.
- **Mover.** Arrastra el número de una fila o la cabecera de una columna, o usa las teclas de [Atajos de teclado](/es/docs/keyboard-shortcuts/).
- **Ordenar y filtrar.** Están en el menú de la columna. **Ordenar de A a Z** y **Ordenar de Z a A** cambian el orden de las filas en el archivo. **Filtrar…** solo oculta filas, hasta que cierras la pestaña, y la barra de estado muestra cuántas quedan.
- **Alineación, ajuste de texto y anchos.** La barra de encima de la tabla alinea las celdas seleccionadas y ajusta su texto. Arrastra el borde de la cabecera de una columna para cambiar su ancho, o haz doble clic en el borde para ajustarla a su contenido. Esto se guarda en tu dispositivo, nunca en el archivo.

`Ctrl + Z` deshace cada uno de estos cambios en el archivo, y `Ctrl + Y` lo rehace.

Al guardar se conservan el separador del archivo, como `;` o un tabulador, y sus saltos de línea.

Un archivo con más de 1.000.000 de celdas se abre solo en la vista sin formato, porque una tabla tan grande haría lenta la ventana. La barra de estado muestra entonces **Solo sin formato**.

### El editor de texto sin formato

La vista sin formato es un editor de texto con números de línea, ajuste de línea, varios cursores y deshacer. En la Configuración, en **Editor**, puedes desactivar los números de línea y el ajuste de línea, y activar **Minimapa** y **Modo Vim**. Mientras se muestra la vista sin formato, el engranaje al final derecho de la fila de pestañas tiene los mismos cuatro interruptores. `Alt + Z` activa y desactiva el ajuste de línea.

`Ctrl + G` va a una línea: escribe un número de línea y, si quieres, `:` y una columna, y pulsa Enter. En **Ir al archivo**, escribir `readme:12` abre el archivo elegido en la línea 12. Ir a una línea cambia la pestaña a la vista sin formato.

### Buscar en un archivo

`Ctrl + F` abre la barra de búsqueda sobre el documento, y `Ctrl + H` la abre con una fila para reemplazar. Enter y `Shift + Enter` pasan de una coincidencia a otra. Puedes distinguir mayúsculas y minúsculas, buscar solo palabras completas o usar una expresión regular. Reemplazar funciona en todas las vistas, salvo en un archivo abierto en solo lectura. Deja las propiedades de una nota como están y, en una tabla CSV con un filtro, buscar y reemplazar se saltan las filas ocultas. Para buscar en todos los archivos, consulta [Buscar en el espacio de trabajo](/es/docs/search/).

## Archivos que Vista no abre, o que abre en solo lectura

- **Archivos grandes.** Vista no abre un archivo de más de 10 MB. Puedes cambiar el límite en la Configuración, en **Archivos**, con **Archivo más grande que se abre (MB)**, de 1 a 512.
- **Los archivos que no son texto**, como imágenes o archivos comprimidos, no se abren.
- **Texto en otra codificación.** Vista edita texto UTF-8. Un archivo en otra codificación, como Windows-1252, se abre en solo lectura para no dañar sus caracteres, y la barra de estado muestra **Solo lectura**.

## Pestañas

Cada archivo se abre en su propia pestaña. Abrir un archivo que ya está abierto cambia a su pestaña.

- Un punto en una pestaña indica cambios sin guardar. `Ctrl + S` guarda la pestaña activa.
- Cierra una pestaña con su botón de cerrar, con un clic central o con `Ctrl + W` en la aplicación de escritorio. En el navegador es `Alt + W`, porque el navegador usa `Ctrl + W` para cerrar su propia pestaña.
- Arrastra una pestaña para cambiarla de orden, o pulsa `Shift + Left` o `Shift + Right` con la pestaña enfocada.
- Haz clic derecho en una pestaña para ver **Cerrar las demás**, **Cerrar las de la derecha**, **Cerrar las guardadas**, **Cerrar todas** y **Copiar ruta relativa**. La aplicación de escritorio añade **Copiar ruta** y **Mostrar en el Explorador de archivos**.

Cuando dos pestañas tienen el mismo nombre de archivo, cada una muestra también su carpeta.

## Administra archivos y carpetas

El explorador crea, renombra y elimina archivos y carpetas en las carpetas de tu espacio de trabajo.

- **Crear.** Deja el puntero sobre una carpeta y elige **Nuevo archivo** o **Nueva carpeta**, y escribe el nombre. También puedes hacer clic derecho en una carpeta, o en el espacio vacío debajo del árbol.
- **Cambiar nombre.** Haz clic derecho en el archivo o la carpeta y elige **Cambiar nombre**.
- **Eliminar.** Haz clic derecho, elige **Eliminar** y confirma. La eliminación es permanente: el archivo o la carpeta no va a la papelera de tu sistema. Una carpeta se elimina con todo su contenido.

Los nombres no pueden contener `" * / : < > ? \ |`, ni empezar o terminar con un espacio, ni terminar en punto. Estos caracteres se rechazan en todos los sistemas, para que una carpeta abierta después en otro sistema siga funcionando. Un nombre no puede coincidir con otro elemento de la misma carpeta, sin distinguir mayúsculas y minúsculas.

Vista no permite mover un archivo a otra carpeta. Usa el gestor de archivos de tu sistema; Vista detecta el cambio cuando vuelves a él.

La fila de primer nivel de una carpeta del espacio de trabajo no se puede renombrar ni eliminar desde Vista. Su menú tiene **Quitar carpeta del espacio de trabajo**, que deja la carpeta y sus archivos como están.

### Cambios hechos por otros programas

Cuando vuelves a Vista desde otro programa, Vista revisa de nuevo tus carpetas. Un archivo abierto que cambió y no tiene cambios sin guardar en Vista se vuelve a cargar. Si tiene cambios sin guardar, Vista los conserva y la barra de estado muestra **Cambiado en el disco**. Al guardar, Vista pregunta antes de sobrescribir la otra versión.

### En navegadores distintos de Chrome y Edge

Vista trabaja con una copia de la carpeta guardada en la página. Crear, renombrar y eliminar solo cambian esa copia, y al guardar se descarga el archivo en lugar de escribirlo en su sitio. Consulta [Primeros pasos](/es/docs/getting-started/).
