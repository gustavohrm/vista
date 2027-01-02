---
title: Espacios de trabajo
description: Agrupa una o varias carpetas en un espacio de trabajo, cambia de espacio de trabajo y elige dónde guarda Vista los detalles de cada uno.
order: 2
---

# Espacios de trabajo

Un espacio de trabajo es una o más carpetas, con un nombre, un icono, un color y las pestañas que tenías abiertas. Cada carpeta que abres en Vista pertenece a un espacio de trabajo, así que no hay nada que configurar antes. Tus archivos se quedan donde están.

## Abre una carpeta

Elige **Abrir carpeta…** en la pantalla de inicio o en el selector de espacios de trabajo, y selecciona una carpeta.

- Si ya tienes un espacio de trabajo que es exactamente esa carpeta, Vista lo abre. Abrir la misma carpeta dos veces nunca crea un segundo espacio de trabajo.
- Si no, Vista crea un espacio de trabajo nuevo que contiene solo esa carpeta, con su mismo nombre, y lo abre.

Para crear un segundo espacio de trabajo a partir de una carpeta que ya tiene uno, usa **Nuevo espacio de trabajo…** en la Configuración, como se describe más abajo.

## Añade más carpetas

Un espacio de trabajo puede contener varias carpetas, como una carpeta `notes` y una carpeta `projects` guardadas en lugares distintos. Para añadir una, elige **Añadir carpeta al espacio de trabajo** en la cabecera del explorador y selecciona la carpeta. Cada carpeta aparece como su propia fila de primer nivel en el explorador.

Hay algunas reglas:

- **Las carpetas no pueden solaparse.** No puedes añadir una carpeta que está dentro de una carpeta que ya forma parte del espacio de trabajo, ni una que la contiene. El mismo archivo aparecería dos veces, y guardarlo en una pestaña podría sobrescribir los cambios hechos en la otra.
- **Una carpeta puede estar en varios espacios de trabajo.** Una carpeta `notes` compartida puede formar parte de un espacio de trabajo Trabajo y de uno Personal. Cada espacio de trabajo conserva sus propias pestañas.
- **Los archivos se quedan en su carpeta.** Vista puede cambiar el nombre de un archivo, pero no moverlo de una carpeta del espacio de trabajo a otra. Usa para eso el gestor de archivos de tu sistema; Vista detecta el cambio cuando vuelves a él.

Para quitar una carpeta, haz clic derecho en su fila de primer nivel y elige **Quitar carpeta del espacio de trabajo**. La carpeta y sus archivos no cambian.

## Cambia de espacio de trabajo

El selector de espacios de trabajo, arriba a la izquierda en la barra de título, muestra el espacio de trabajo actual. Haz clic en él para ver tus espacios de trabajo recientes, y escribe para buscar cualquier espacio de trabajo por su nombre. Las mayúsculas y los acentos no importan, así que `programacao` encuentra `Programação`. Usa las flechas y Enter para elegir uno.

La ventana muestra un espacio de trabajo a la vez. Al cambiar, se cierran las pestañas del espacio de trabajo actual, después de preguntar por los cambios sin guardar, y se abre el otro espacio de trabajo con las pestañas que tenía.

**Cerrar espacio de trabajo**, en el mismo menú, cierra las pestañas y vuelve a la pantalla de inicio. El espacio de trabajo no se olvida; solo deja de abrirse al iniciar la próxima vez.

## Espacios de trabajo recientes

El selector y la pantalla de inicio muestran tus cinco espacios de trabajo abiertos más recientemente, del más nuevo al más antiguo.

Para quitar uno de la lista, haz clic en la X al final de su fila, o pulsa `Shift + Delete` en la fila resaltada del selector. Esto solo lo oculta de los recientes. Vuelve la próxima vez que lo abres, y puedes seguir encontrándolo escribiendo su nombre.

## Administra los espacios de trabajo en la Configuración

La Configuración muestra todos los espacios de trabajo en su grupo **Espacios de trabajo**, ordenados por nombre. Abre la Configuración con el engranaje de la barra de actividades, o con `Ctrl + ,`. En el selector, la fila de cada espacio de trabajo también tiene un botón **Configuración** que lleva directamente a su página.

En la parte superior del grupo:

- **Nuevo espacio de trabajo** pide una carpeta y crea con ella un espacio de trabajo nuevo, aunque esa carpeta ya pertenezca a otro espacio de trabajo. No abre el espacio de trabajo nuevo; elige **Abrir** en su página cuando quieras.
- **Buscar espacios de trabajo** filtra la lista por nombre.

Cuando hay más de ocho espacios de trabajo, **Ver todos** los muestra todos.

La página de un espacio de trabajo contiene:

- **Nombre**, de hasta 80 caracteres.
- **Icono** y **Color**. La última muestra de color abre el selector de colores de tu sistema.
- **Carpetas**, donde puedes añadir o quitar carpetas.
- **Dónde se guardan sus detalles**, que se describe más abajo.
- **Configuración**, donde el espacio de trabajo puede tener su propio ajuste de línea, números de línea, minimapa, modo Vim, archivo más grande que abrir y visualización del front matter. Al cambiar uno, muestra **Definido para este espacio de trabajo**; el botón de al lado, **Usar la configuración de Vista**, vuelve al valor de Vista. El resto de la configuración sigue la de Vista. Con el espacio de trabajo abierto, el menú de engranaje del editor, `Alt + Z` y la paleta de comandos cambian su propio valor para un ajuste que él define.
- **Eliminar**, en la fila **Eliminar espacio de trabajo**, que hace que Vista olvide el espacio de trabajo y sus pestañas. Tus carpetas y archivos no cambian.

Los cambios se aplican al instante, tanto si el espacio de trabajo está abierto como si no.

## Dónde se guardan los detalles de un espacio de trabajo

El nombre, el icono, el color, la lista de carpetas y los ajustes propios de un espacio de trabajo pueden guardarse en uno de dos lugares. Lo eliges en su página, en **Dónde se guardan sus detalles**.

- **En este dispositivo.** La opción predeterminada. Vista guarda los detalles en su propio almacenamiento y no escribe nada en tus carpetas.
- **En la carpeta**, la opción que se muestra con el nombre de la carpeta, como **En notes/.vista**. Vista escribe los detalles en un archivo llamado `workspace.json` dentro de una carpeta `.vista` en la primera carpeta del espacio de trabajo. Así los detalles viajan con la carpeta: si un servicio de sincronización o git lleva la carpeta a otra computadora, abrirla allí en Vista abre el mismo espacio de trabajo, con sus otras carpetas. Tus pestañas abiertas nunca se escriben en este archivo; se quedan en cada dispositivo.

El explorador oculta la carpeta `.vista`. Si vuelves a cambiar un espacio de trabajo a **En este dispositivo**, Vista pregunta y luego elimina ese archivo, y también la carpeta `.vista` si queda vacía. Eliminar un espacio de trabajo deja el archivo donde está, así que al volver a abrir la carpeta el espacio de trabajo regresa.

Vista nunca sobrescribe un `.vista/workspace.json` que no puede leer, como uno escrito por una versión más reciente. En ese caso abre la carpeta como un espacio de trabajo normal y deja el archivo como está.

## Qué recuerda Vista

Entre sesiones, Vista recuerda:

- cada espacio de trabajo, sus carpetas y sus detalles;
- las pestañas abiertas de cada espacio de trabajo, su orden, la pestaña activa, la vista de cada pestaña y qué carpetas estaban expandidas en el explorador;
- el último espacio de trabajo que usaste.

Los cambios sin guardar no se recuerdan. Vista pregunta por ellos antes de que salgas de un espacio de trabajo o cierres la ventana.

Al iniciarse, Vista vuelve a abrir el último espacio de trabajo si puede acceder a todas sus carpetas sin preguntar. Si no, muestra la pantalla de inicio con tus espacios de trabajo recientes. Si un archivo de tu última sesión ya no existe, su pestaña se descarta y Vista lo avisa.

### En el navegador

Chrome y Edge recuerdan una carpeta, pero, salvo que hayas permitido el acceso en todas las visitas, vuelven a pedir permiso cuando Vista la abre de nuevo. Un espacio de trabajo reciente que lo necesita muestra `Haz clic para permitir el acceso`; haz clic en él y permite el acceso en el aviso del navegador. Vista nunca lo pide por su cuenta al iniciarse.

En navegadores distintos de Chrome y Edge, una carpeta solo está abierta hasta que cierras la página, así que su espacio de trabajo no se recuerda, y no se puede añadir a un espacio de trabajo que sí se recuerda.

### Carpetas que se movieron

Si una carpeta se movió, se renombró o se eliminó, sigue en su espacio de trabajo y su fila en el explorador indica qué pasó. Elige **Quitar carpeta del espacio de trabajo** o, para una carpeta incluida en el propio archivo del espacio de trabajo, **Ubicar…** para indicarle a Vista dónde está. Las demás carpetas del espacio de trabajo siguen funcionando.
