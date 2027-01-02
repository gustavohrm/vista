---
title: Tus archivos y tu privacidad
description: Qué lee y escribe Vista en tus carpetas, qué guarda en tu dispositivo y qué pasa por la red.
order: 7
---

# Tus archivos y tu privacidad

Vista trabaja con carpetas que ya tienes. No tiene cuenta, ni base de datos propia, ni ninguna copia de tus notas en otro lugar. Esta página explica qué lee, qué escribe, qué guarda y qué pasa por la red.

## Qué lee Vista

Vista solo lee las carpetas que eliges, y todo lo que contienen.

- **En Chrome y Edge**, el navegador te pide que permitas el acceso a cada carpeta. Vista primero pide ver la carpeta, y pide editar archivos la primera vez que guardas.
- **En la aplicación de escritorio**, elegir una carpeta en el selector del sistema le da a Vista acceso a ella. La aplicación conserva ese acceso para las carpetas que elegiste, para poder volver a abrirlas después de reiniciar, y no tiene acceso a nada más de tu computadora, aparte de la carpeta donde guarda su propia configuración.
- **En otros navegadores**, le das a Vista una copia de los archivos de la carpeta, que guarda en la página hasta que la cierras.

Vista lee un archivo para mostrarlo, y lee todos los archivos Markdown, CSV y de texto sin formato del espacio de trabajo para buscar en ellos. Lo que la búsqueda aprende se guarda solo en memoria y desaparece cuando Vista se cierra.

Los detalles de un espacio de trabajo pueden mencionar otras carpetas, como describe [Espacios de trabajo](/es/docs/workspaces/). Abrir un espacio de trabajo así nunca le da a Vista acceso a una carpeta por sí solo: en el navegador eliges cada una, y la aplicación de escritorio solo abre carpetas que ya elegiste.

## Qué escribe Vista

Vista solo cambia tus archivos cuando se lo pides:

- **Guardar** escribe el archivo que guardas. Nada se guarda automáticamente.
- **Reemplazar todo** en la búsqueda escribe cada archivo que cambia, después de que lo confirmes.
- **Nuevo archivo**, **Nueva carpeta**, **Cambiar nombre** y **Eliminar** en el explorador hacen lo que dicen. La eliminación es permanente; nada va a la papelera de tu sistema.
- **Pegar o soltar una imagen** en una nota guarda la imagen al instante, en una carpeta llamada `assets` junto a la nota. La nota solo se escribe cuando la guardas.
- **Los detalles de un espacio de trabajo** guardados en la carpeta se escriben en `.vista/workspace.json`, en la primera carpeta del espacio de trabajo. Vista reescribe ese archivo cada vez que cambias el espacio de trabajo, como su nombre, sus carpetas o sus ajustes propios. [Espacios de trabajo](/es/docs/workspaces/) describe esta opción.

Antes de sobrescribir cualquier otro archivo, Vista comprueba si otro programa lo cambió desde que Vista lo leyó, y si fue así, te pregunta antes.

### Cómo se escribe un archivo al guardar

Al guardar, el archivo solo se reemplaza cuando la versión nueva está completa, así que un fallo o un disco lleno dejan intacta la versión anterior. La única excepción es un archivo que es un enlace simbólico, en la aplicación de escritorio: Vista escribe a través del enlace en el archivo al que apunta, en su lugar, así que un fallo o un disco lleno durante el guardado puede dejar ese archivo incompleto.

- **La aplicación de escritorio** escribe la versión nueva en un archivo temporal junto al original, con el mismo nombre más `.vista-save-` y un código, y luego lo pone en el lugar del original. El archivo temporal se elimina si eso falla. Como el archivo guardado es un archivo nuevo, en Windows no se conservan los permisos definidos en ese archivo concreto, y no en su carpeta.
- **Chrome y Edge** escriben la versión nueva a través del navegador, que la pone en su lugar cuando termina la escritura.
- **Otros navegadores** no pueden escribir en tu carpeta. Al guardar se descarga una copia del archivo, como el navegador descarga cualquier archivo.

### El archivo propio de Vista

De forma predeterminada, Vista no escribe nada propio en tus carpetas. La única excepción es un espacio de trabajo cuyos detalles eliges guardar **En la carpeta**: entonces Vista escribe el nombre, el icono, el color, los ajustes propios y las ubicaciones de las demás carpetas del espacio de trabajo en `.vista/workspace.json` dentro de su primera carpeta, para que el espacio de trabajo viaje con la carpeta. Nunca escribe ahí tus pestañas abiertas ni la configuración de Vista. Volver a elegir **En este dispositivo** elimina ese archivo, después de preguntar.

## Qué guarda Vista en tu dispositivo

Vista guarda algunas cosas propias, fuera de tus carpetas:

- tus espacios de trabajo: sus nombres, iconos, colores y qué carpetas contienen;
- cómo llegar a cada carpeta: la ubicación de la carpeta en el disco en la aplicación de escritorio, o el registro de permiso del navegador para ella en Chrome y Edge;
- las pestañas abiertas de cada espacio de trabajo, la vista de cada una y qué carpetas estaban expandidas;
- el aspecto de cada tabla CSV: su alineación, los anchos de sus columnas y las columnas con texto ajustado;
- tu configuración, tema, idioma y atajos de teclado.

La aplicación web los guarda en el almacenamiento del navegador para vista.coden.dev, y la aplicación de escritorio en sus propios datos de aplicación. Las dos no comparten nada. Borrar los datos del sitio en el navegador hace que la aplicación web los olvide; tus carpetas y archivos no se ven afectados.

Los cambios sin guardar solo existen en la ventana abierta. Vista pregunta por ellos antes de cerrar una pestaña, un espacio de trabajo o la ventana.

## Qué pasa por la red

Tus notas y documentos nunca salen de tu dispositivo a través de Vista.

- **La aplicación web** se carga desde vista.coden.dev, como cualquier página web. Después, lee y escribe tus carpetas en tu computadora.
- **Imágenes de la web.** En el navegador, un documento Markdown que muestra una imagen de una dirección `https` la carga desde esa dirección, como lo haría cualquier página web. La aplicación de escritorio no carga imágenes de la web.
- **Actualizaciones en la aplicación de escritorio.** La aplicación pregunta a vista.coden.dev si hay una versión más reciente cuando eliges **Buscar actualizaciones**, y en cada inicio solo si activaste **Buscar al iniciar**, que está desactivado de forma predeterminada. Solo descarga una versión nueva cuando la aceptas, y solo la instala si su firma coincide.

La aplicación de escritorio no hace ninguna otra solicitud de red.

## Tus archivos siguen siendo archivos normales

Vista no tiene un formato propio. Una nota Markdown es un archivo `.md`, una tabla es un archivo `.csv` y un archivo de texto es un archivo `.txt`, en las carpetas donde los guardas. Cualquier otro programa puede abrirlos, editarlos, sincronizarlos o hacer copias de seguridad de ellos mientras Vista está abierto o después de que dejes de usarlo. Cuando otro programa cambia un archivo que tienes abierto, Vista detecta el cambio, como describe [Archivos y vistas](/es/docs/files-and-views/).

El explorador oculta algunas carpetas, como `.git` y `node_modules`, para que el árbol sea fácil de leer. Vista no las cambia, pero eliminar una carpeta elimina todo lo que contiene, incluidas esas carpetas ocultas.

Algo que conviene saber al editar Markdown en la vista de texto enriquecido: al guardar se puede reescribir parte del formato de los bloques que editaste sin cambiar su significado, como los espacios que alinean las columnas de una tabla. El resto de la nota queda como estaba. La vista sin formato conserva tus caracteres exactamente como los escribes. El frontmatter de una nota, los campos entre líneas `---` al principio, nunca lo reescribe la vista de texto enriquecido, salvo los campos que edites en sus propiedades.
