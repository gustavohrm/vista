---
title: Primeros pasos
description: Abre Vista en el navegador o instala la aplicación de escritorio, abre una carpeta y conoce las partes de la ventana.
order: 1
---

# Primeros pasos

Vista abre una carpeta que ya tienes y muestra lo que contiene. Los archivos Markdown se muestran como documentos con formato, los CSV como tablas y el texto sin formato como texto. Tus archivos se quedan donde están, y Vista solo los cambia cuando se lo pides, como al guardar o al confirmar **Reemplazar todo** en la búsqueda.

## Elige dónde usar Vista

Vista funciona en dos lugares. Los dos tienen la misma interfaz.

- **En el navegador.** Abre [la aplicación web](/app/) en una versión actual de Chrome o Edge en una computadora de escritorio. No hay nada que instalar.
- **Como aplicación de escritorio.** Descarga el instalador desde [la página de descarga](/es/download/). Windows tiene un instalador. Linux en x86_64 tiene un AppImage, un paquete `.deb` y uno `.rpm`. No hay versión para macOS. Cuando abres la aplicación web en Chrome o Edge en Windows o Linux, hay un botón de descarga para tu sistema en la barra de actividades de la izquierda y en la pantalla de inicio.

Los instaladores no están firmados con un certificado del sistema operativo, así que Windows SmartScreen puede mostrarte una advertencia la primera vez que ejecutes uno.

### Qué cambia entre ellos

|                                                                           | Aplicación de escritorio | Chrome o Edge          | Otros navegadores                    |
| ------------------------------------------------------------------------- | ------------------------ | ---------------------- | ------------------------------------ |
| Abre una carpeta                                                          | Sí                       | Sí                     | Sí                                   |
| Guarda en el archivo                                                      | Sí                       | Sí, cuando lo permites | No, al guardar se descarga una copia |
| Recuerda las carpetas                                                     | Sí                       | Sí, con tu permiso     | No, solo hasta que cierras la página |
| Reemplazar en varios archivos                                             | Sí                       | Sí                     | No                                   |
| Copiar la ruta completa de un archivo, mostrarlo en el gestor de archivos | Sí                       | No                     | No                                   |

Chrome y Edge permiten que una página web lea y escriba en una carpeta que eliges, mediante una función del navegador llamada File System Access API. Otros navegadores, como Firefox y Safari, solo pueden darle a Vista una copia de los archivos de la carpeta. Vista la abre de todos modos, y avisa una vez de que al guardar se descargará una copia en lugar de escribir en el archivo. Los navegadores móviles no son compatibles.

## Abre una carpeta

La primera pantalla es la pantalla de inicio. Elige **Abrir carpeta…** y selecciona una carpeta en el selector de tu sistema.

En Chrome y Edge, el navegador pregunta si Vista puede ver la carpeta. Vuelve a preguntar, aparte, la primera vez que guardas, porque guardar necesita permiso para editar archivos. La aplicación de escritorio no pregunta nada más allá del selector.

La carpeta se convierte en un espacio de trabajo con su mismo nombre. Un espacio de trabajo es una o más carpetas que Vista recuerda, junto con las pestañas que tenías abiertas. [Espacios de trabajo](/es/docs/workspaces/) explica cómo añadir más carpetas y cambiar de espacio de trabajo.

## La ventana

Con una carpeta abierta, la ventana tiene estas partes:

- **La barra de título.** A la izquierda, el selector de espacios de trabajo muestra el espacio de trabajo actual y abre los demás. En el centro, **Ir al archivo** encuentra cualquier archivo por su nombre. `Ctrl + P` hace lo mismo.
- **La barra de actividades.** **Explorador** muestra tus archivos. **Buscar** busca dentro de todos los archivos del espacio de trabajo, como describe [Buscar en el espacio de trabajo](/es/docs/search/). **Grafo** aún no está disponible. El engranaje de abajo abre la **Configuración**.
- **El explorador.** Todas las carpetas del espacio de trabajo, en forma de árbol. Haz clic en un archivo para abrirlo. Haz clic derecho en un archivo o una carpeta para ver más acciones, como **Cambiar nombre** y **Eliminar**. Arrastra su borde derecho para ensancharlo o estrecharlo.
- **Las pestañas.** Cada archivo que abres tiene una pestaña. Un punto en una pestaña indica que tiene cambios sin guardar.
- **El documento.** El archivo abierto. Al final derecho de la fila de pestañas, un selector cambia cómo se muestra el archivo, como **Texto enriquecido** o **Sin formato** para Markdown. [Archivos y vistas](/es/docs/files-and-views/) describe cada formato.
- **La barra de estado.** Debajo del documento: en qué parte del archivo estás y datos sobre él, como su número de líneas, su tamaño y, en Markdown, su número de palabras.

`Ctrl + Shift + P` abre la lista de todos los comandos, con sus atajos de teclado.

En una ventana estrecha, el explorador se convierte en un panel sobre el documento. Ábrelo desde la barra de título.

## Guarda

Vista solo guarda cuando se lo pides. Pulsa `Ctrl + S`, o elige **Guardar** en la lista de comandos, para escribir la pestaña activa en su archivo. **Guardar todo** guarda todas las pestañas con cambios.

Nada se guarda en segundo plano. Si cierras una pestaña o cambias de espacio de trabajo mientras una pestaña tiene cambios sin guardar, Vista pregunta antes, con **Guardar**, **No guardar** y **Cancelar**. La aplicación de escritorio pregunta igual cuando cierras su ventana. En el navegador, cerrar la pestaña o la ventana muestra el aviso del propio navegador, que solo permite salir o quedarse, así que guarda antes.

Si otro programa cambió el archivo desde que Vista lo leyó, al guardar se te pregunta antes de sobrescribirlo.

## Siguientes pasos

- [Espacios de trabajo](/es/docs/workspaces/): más carpetas, cambiar de espacio de trabajo y qué recuerda Vista.
- [Archivos y vistas](/es/docs/files-and-views/): los formatos y cómo crear, renombrar y eliminar archivos.
- [Buscar en el espacio de trabajo](/es/docs/search/): buscar y reemplazar en varios archivos.
- [Tus archivos y tu privacidad](/es/docs/your-files-and-privacy/): qué lee, escribe y guarda Vista.
