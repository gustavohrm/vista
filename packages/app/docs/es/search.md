---
title: Buscar en el espacio de trabajo
description: Busca en todos los archivos de un espacio de trabajo por palabras, frases, carpetas, tipo, fecha y tamaño, ordena los resultados y reemplaza en varios archivos.
order: 4
---

# Buscar en el espacio de trabajo

La búsqueda mira dentro de todos los archivos Markdown, CSV y demás archivos de texto, como `.json`, del espacio de trabajo abierto, en todas sus carpetas. También busca en lo que una nota dice de sí misma, como su título y sus etiquetas.

Para encontrar un archivo por su nombre, usa en su lugar **Ir al archivo** (`Ctrl + P`). Para encontrar texto en el archivo abierto, usa la barra de búsqueda (`Ctrl + F`), como describe [Archivos y vistas](/es/docs/files-and-views/).

## Abre la vista Buscar

Elige **Buscar** en la barra de actividades, o pulsa `Ctrl + Shift + F` (**Buscar en archivos**). La vista ocupa el lugar del explorador. **Explorador** en la barra de actividades vuelve a mostrar el árbol de archivos, y cada uno conserva su estado mientras se muestra el otro.

Si seleccionaste texto en una línea de un documento, `Ctrl + Shift + F` empieza la búsqueda con él.

Para buscar en una carpeta, haz clic derecho en ella en el explorador y elige **Buscar en la carpeta**.

Vista lee los archivos del espacio de trabajo cuando este se abre, y muestra `Indexando … archivos…` hasta que termina. Mientras tanto se muestran los resultados encontrados hasta ese momento.

## Escribe una consulta

Escribe en el campo. Vista busca un momento después de que dejas de escribir, o al instante cuando pulsas Enter.

- **Palabras.** `notas reunión` encuentra los archivos que contienen las dos palabras, en cualquier lugar y en cualquier orden.
- **Frases.** `"reunión semanal"` encuentra esas palabras juntas, en ese orden.
- **Dejar fuera una palabra.** `-borrador` deja fuera los archivos que contienen `borrador`.
- **Las mayúsculas y los acentos** no importan, así que `programacao` encuentra `Programação`.

Los tres botones del campo distinguen mayúsculas y minúsculas, buscan solo palabras completas y tratan el texto como una expresión regular. Se quedan como los dejes hasta que Vista se cierre.

El **?** junto al título muestra consultas de ejemplo.

### Filtros

Un filtro es una clave, dos puntos y un valor, sin espacios, como en `in:trabajo`. Una coma entre valores significa cualquiera de ellos: `type:md,csv`. Un `-` antes de la clave deja fuera esos archivos: `-in:archivo`.

| Filtro      | Ejemplo               | Encuentra                                                                                                     |
| ----------- | --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `in:`       | `in:trabajo`          | Archivos de una carpeta del espacio de trabajo, o de una carpeta dentro de ella, como `in:trabajo/borradores` |
| `type:`     | `type:md`             | Archivos de un formato: `md`, `csv`, `txt`, o `markdown`, `text`; o cualquier otra extensión, como `json`     |
| `modified:` | `modified:<7d`        | Archivos cambiados en los últimos 7 días                                                                      |
| `created:`  | `created:2026`        | Archivos creados en 2026; solo en la aplicación de escritorio                                                 |
| `size:`     | `size:>1mb`           | Archivos de más de 1 MB                                                                                       |
| `name:`     | `name:readme`         | Texto solo en el nombre del archivo                                                                           |
| `path:`     | `path:proyectos`      | Texto solo en la ruta del archivo                                                                             |
| `title:`    | `title:planificación` | El título de una nota                                                                                         |
| `heading:`  | `heading:objetivos`   | Cualquier encabezado de una nota                                                                              |
| `tag:`      | `tag:trabajo,ideas`   | Las etiquetas de una nota                                                                                     |
| `header:`   | `header:correo`       | La primera fila de un archivo CSV                                                                             |

Las **fechas**, para `modified:` y `created:`, pueden ser:

- `today`;
- un número de días, semanas o años: `<7d` es en los últimos 7 días, `>2w` hace más de dos semanas, `<1y` en el último año;
- un año, un mes o un día: `2026`, `2026-03`, `2026-03-15`;
- antes o después de una fecha: `<2026-03-15`, `>2026-01-15`.

Los **tamaños**, para `size:`, llevan `<` o `>` y un número con `kb`, `mb` o `gb`, como en `<10kb`.

**Campos de las notas.** El título de una nota Markdown sale del `title` de su front matter o, si no lo tiene, de su primer encabezado. Sus etiquetas salen de los `tags` del front matter y de las `#etiquetas` del texto. Cualquier otra clave del front matter también se puede buscar por su nombre: una nota con `estado: hecho` se encuentra con `estado:hecho`. Si una clave tiene el mismo nombre que uno de los filtros de arriba, como `type`, escribe `field.type:` para buscar en el campo de la nota.

Una consulta puede tener solo filtros. `type:md modified:today` muestra todos los archivos Markdown cambiados hoy.

Si Vista no entiende una parte de la consulta, lo indica debajo del campo. Una clave desconocida, como `colr:rojo`, se busca como texto.

El navegador no sabe cuándo se crearon los archivos, así que `created:` no encuentra nada allí.

### El panel Filtros

**Filtros**, en la cabecera de la vista, abre un panel con **Carpetas**, **Tipo**, **Modificado**, **Tamaño** y, en la aplicación de escritorio, **Creado**. El panel escribe los filtros en el campo por ti, y el campo sigue siendo el único lugar donde está la consulta: borra el texto y la opción se quita. El botón muestra cuántos filtros del panel están aplicados.

### Expresiones regulares

Con el botón de expresión regular activado, el texto que no es un filtro es un solo patrón, con la sintaxis de JavaScript. Los filtros se siguen aplicando. Una coincidencia nunca abarca dos líneas. Si un patrón tarda más de 3 segundos, Vista lo detiene, muestra lo que encontró y dice `Esta expresión regular tardó demasiado. Prueba una más sencilla.`

## Resultados

Los resultados se agrupan por archivo. Cada archivo muestra su número de coincidencias, y cada coincidencia muestra su línea con la coincidencia resaltada. Una coincidencia encontrada en un título, un encabezado, una etiqueta o un nombre de archivo lleva una etiqueta que dice dónde se encontró.

- **Abrir una coincidencia.** Haz clic en ella, o selecciónala con las flechas y pulsa Enter. El archivo se abre en la vista sin formato, en la coincidencia. Elegir la fila del propio archivo lo abre en su vista habitual.
- **Abrir varias.** Haz `Ctrl`-clic o `Shift`-clic para seleccionar filas, y pulsa Enter. Vista pregunta antes de abrir más de 20 archivos.
- **Descartar.** La X de una fila, o `Delete` en la fila resaltada, quita una coincidencia o un archivo de los resultados, y también de un reemplazo.

**Ordenar** ordena los resultados por **Relevancia**, **Nombre**, **Modificación**, **Tamaño**, **Coincidencias** o, en la aplicación de escritorio, **Creación**. La flecha de al lado invierte el orden. La relevancia pone una coincidencia en el nombre o el título de un archivo por encima de una en su texto.

**Ver como árbol** muestra los resultados dentro de sus carpetas. **Ver como lista**, la opción predeterminada, muestra cada archivo con sus carpetas junto a su nombre. **Contraer todo** pliega todos los archivos.

Los resultados muestran hasta 10.000 coincidencias. Acota la consulta para ver más allá.

### Qué no se busca

El pie de la vista indica qué se omitió, para que un resultado que falta tenga un motivo. Vista no busca en:

- los archivos que superan el límite de **Archivo más grande que se abre (MB)** de la Configuración;
- los archivos que no son texto;
- las carpetas a las que no puede acceder, como una que necesita permiso de nuevo en el navegador.

Los archivos abiertos con cambios sin guardar se buscan tal como los ves en Vista. Los cambios que hacen otros programas se detectan cuando vuelves a Vista después de 30 segundos o más, o cuando eliges **Actualizar**.

## Reemplazar en varios archivos

Elige la flecha al principio del campo, o pulsa `Ctrl + Shift + H` (**Reemplazar en archivos**), para mostrar la fila de reemplazo. Cada coincidencia aparece entonces tachada, seguida de lo que pasará a ser. Con las expresiones regulares activadas, `$1` representa el primer grupo y `$&` la coincidencia completa.

**Reemplazar todo** pregunta antes, como en `¿Reemplazar 214 coincidencias en 80 archivos? Los archivos se guardan.` Cuando confirmas, Vista escribe directamente los archivos cambiados. No se puede deshacer en varios archivos.

Vista omite un archivo, y lo deja en los resultados con el motivo, cuando:

- cambió en el disco desde la búsqueda (`Cambió desde la búsqueda`);
- está abierto en una pestaña con cambios sin guardar (`Tiene cambios sin guardar`);
- se abrió en solo lectura porque no es texto UTF-8.

Una coincidencia en un nombre de archivo no se reemplaza.

En navegadores distintos de Chrome y Edge, Reemplazar todo no está disponible, porque Vista no puede escribir archivos allí.
