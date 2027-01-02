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

La vista de texto enriquecido muestra encabezados, énfasis, listas, enlaces, bloques de código, citas, tablas, listas de tareas y texto tachado. Haz clic en la casilla de una tarea para marcarla.

Las imágenes de un documento se muestran en su lugar. Una ruta relativa se lee desde la carpeta del propio documento, y una ruta que empieza por `/`, desde la raíz de la carpeta de su espacio de trabajo. Las imágenes de la web, con una dirección `https`, se muestran en el navegador; la aplicación de escritorio no las carga. Una imagen que falta o no se carga muestra su descripción en su lugar. Vista nunca cambia la ruta de la imagen en tu texto. No se puede pegar ni soltar una imagen en un documento, y los archivos de imagen no se pueden abrir por sí solos.

**Qué puede cambiar la edición de texto enriquecido.** Vista solo vuelve a escribir los bloques que editas, como un párrafo, una lista o una tabla, y deja el resto de la nota como estaba. Dentro de un bloque que editas, puede cambiar cómo se escriben algunas partes, sin cambiar lo que significan. Por ejemplo, al editar una celda de una tabla, sus columnas se alinean con espacios. Una nota que empieza con frontmatter, un bloque de campos entre líneas `---`, conserva ese bloque exactamente como está escrito, salvo los campos que edites en sus propiedades, descritas abajo. La [Configuración](/es/docs/settings/#archivos) puede ocultar el bloque, o abrir esas notas en la vista **Sin formato**. Si necesitas conservar exactamente los caracteres de un archivo, edítalo en la vista **Sin formato**.

**Propiedades.** Encima del texto, la vista de texto enriquecido muestra los campos del frontmatter como una tabla de **Propiedad** y **Valor**, y puedes editar ambos ahí mismo. Un valor se muestra exactamente como está escrito, como `true`, `2026-12-03`, `[draft, ideas]` o `"A title: with a colon"`, y lo cambias escribiendo: para pasar `true` a `false`, escribe `false`. Un valor escrito en varias líneas, como una lista de líneas `- item`, muestra esas líneas en un campo que crece para que quepan. Un valor pasa a la nota mientras lo escribes, y Escape lo devuelve a como estaba; un nombre nuevo se aplica cuando sales de su campo o pulsas Enter. Solo se vuelven a escribir las líneas del campo que cambiaste, así que los comentarios, las comillas y el orden de los demás campos quedan como estaban. Escribe un nombre en **Añadir propiedad** para añadir un campo al final, y usa el botón de quitar al final de una fila para quitar uno; quitar el último campo quita el bloque entero. Un nombre no puede estar vacío, tener dos puntos ni repetir el de otro campo. Un bloque que Vista no puede leer como una lista simple de campos, como uno con campos anidados, se muestra como está escrito, y **Editar sin formato** lo abre en la vista **Sin formato**. Para empezar un frontmatter en una nota que no lo tiene, escríbelo en la vista **Sin formato**.

### CSV

La tabla trata la primera fila como los nombres de las columnas. Los editas como cualquier otra celda.

- **Añadir columna**, el signo más al final de la cabecera, añade una columna al final.
- **Añadir fila**, debajo de la tabla, añade una fila al final.
- Para mover una fila, arrastra su número, o pon el foco en el número y pulsa `Shift + Up` o `Shift + Down`.

Al guardar se conservan el separador del archivo, como `;` o un tabulador, y sus saltos de línea.

Un archivo con más de 10.000 celdas se abre solo en la vista sin formato, porque una tabla tan grande haría lenta la ventana. La barra de estado muestra entonces **Solo sin formato**.

### El editor de texto sin formato

La vista sin formato es un editor de texto con números de línea, ajuste de línea, varios cursores y deshacer. En la Configuración, en **Editor**, puedes desactivar los números de línea y el ajuste de línea, y activar **Minimapa** y **Modo Vim**. Mientras se muestra la vista sin formato, el engranaje al final derecho de la fila de pestañas tiene los mismos cuatro interruptores. `Alt + Z` activa y desactiva el ajuste de línea.

`Ctrl + G` va a una línea: escribe un número de línea y, si quieres, `:` y una columna, y pulsa Enter. En **Ir al archivo**, escribir `readme:12` abre el archivo elegido en la línea 12. Ir a una línea cambia la pestaña a la vista sin formato.

### Buscar en un archivo

`Ctrl + F` abre la barra de búsqueda sobre el documento, y `Ctrl + H` la abre con una fila para reemplazar. Enter y `Shift + Enter` pasan de una coincidencia a otra. Puedes distinguir mayúsculas y minúsculas, buscar solo palabras completas o usar una expresión regular. Reemplazar solo funciona en la vista sin formato. Para buscar en todos los archivos, consulta [Buscar en el espacio de trabajo](/es/docs/search/).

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
