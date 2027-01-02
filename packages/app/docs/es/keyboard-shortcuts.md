---
title: Atajos de teclado
description: Los atajos de teclado predeterminados de Vista, y cómo añadir, quitar y restablecer las teclas de cualquier comando en la Configuración.
order: 5
---

# Atajos de teclado

A cualquier comando de Vista se le pueden asignar teclas, incluidos los muchos que no tienen ninguna de forma predeterminada. Un comando puede tener varias teclas, y cualquiera de ellas lo ejecuta.

## Atajos predeterminados

| Comando                      | Teclas                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| Abrir carpeta…               | `Ctrl + O`                                                                                           |
| Nuevo archivo                | `Ctrl + N` en la aplicación de escritorio, ninguna en el navegador                                   |
| Guardar                      | `Ctrl + S`                                                                                           |
| Cerrar pestaña               | `Ctrl + W` en la aplicación de escritorio, `Alt + W` en el navegador                                 |
| Cerrar todas las pestañas    | `Ctrl + Shift + W` en la aplicación de escritorio, `Alt + Shift + W` en el navegador                 |
| Pestaña siguiente            | `Ctrl + Tab`, `Ctrl + PageDown` en la aplicación de escritorio, `Alt + PageDown` en el navegador     |
| Pestaña anterior             | `Ctrl + Shift + Tab`, `Ctrl + PageUp` en la aplicación de escritorio, `Alt + PageUp` en el navegador |
| Mover pestaña a la izquierda | `Ctrl + Shift + PageUp` en la aplicación de escritorio, ninguna en el navegador                      |
| Mover pestaña a la derecha   | `Ctrl + Shift + PageDown` en la aplicación de escritorio, ninguna en el navegador                    |
| Buscar                       | `Ctrl + F`                                                                                           |
| Reemplazar                   | `Ctrl + H`                                                                                           |
| Buscar en archivos           | `Ctrl + Shift + F`                                                                                   |
| Reemplazar en archivos       | `Ctrl + Shift + H`                                                                                   |
| Ir al archivo                | `Ctrl + P`                                                                                           |
| Ir a la línea                | `Ctrl + G`                                                                                           |
| Mostrar todos los comandos   | `Ctrl + Shift + P`                                                                                   |
| Explorador                   | `Ctrl + Shift + E`                                                                                   |
| Texto sin formato            | `Ctrl + /`                                                                                           |
| Ajuste de línea              | `Alt + Z`                                                                                            |
| Configuración…               | `Ctrl + ,`                                                                                           |

Algunas teclas son distintas en el navegador, porque el navegador las reserva para sí, como `Ctrl + W` para cerrar su propia pestaña y `Ctrl + N` para una ventana nueva. En esos casos, Vista usa `Alt` en su lugar, o no tiene tecla.

Comandos como **Guardar todo**, **Nueva carpeta** y **Modo Vim** no tienen tecla hasta que les asignas una. **Mostrar todos los comandos** muestra cada comando con su tecla actual, así que puedes ejecutar cualquiera de ellos desde el teclado.

## Cambia un atajo

Abre la Configuración con el engranaje de la barra de actividades o con `Ctrl + ,`, y elige **Atajos de teclado**. La lista muestra todos los comandos por categoría, con sus teclas. El campo de arriba, **Buscar comandos o teclas**, la filtra por el nombre de un comando o por una tecla, para que puedas averiguar qué hace `Ctrl + L`.

### Añade una tecla

1. Deja el puntero sobre la fila del comando, o llega a ella con el teclado, y elige **Añadir atajo**.
2. Pulsa las teclas que quieras, como `Ctrl + L`.

La tecla se añade al instante y funciona en todas partes. Para cancelar, pulsa Escape o haz clic en otro lugar. Escape y Tab no se pueden grabar, porque terminan la grabación y mueven el foco.

Una tecla nueva va después de las demás teclas del comando. Los menús y las descripciones emergentes solo muestran la primera tecla; la Configuración las muestra todas.

### Una tecla que usa otro comando

Si la tecla pertenece a otro comando, Vista dice cuál, como en `Ctrl + G lo usa Ir a la línea.` Elige **Reemplazar** para pasar la tecla a este comando. El otro comando conserva sus demás teclas. **Cancelar** sigue grabando, para que puedas pulsar otra tecla.

### Quita una tecla

Deja el puntero sobre la tecla que quieres quitar y elige la ✕ que aparece en su lugar. Un comando puede quedarse sin ninguna tecla.

### Restablece

Un comando cambiado muestra su valor predeterminado bajo su nombre, como en `Predeterminado: Ctrl + G`. **Restablecer predeterminado**, junto a **Añadir atajo**, lo restaura. Si otro comando ha tomado mientras tanto una de sus teclas predeterminadas, Vista pregunta antes de recuperarla.

**Restablecer todo**, en el grupo **Restablecer** al final de la sección, restaura todos los comandos después de que lo confirmes.

## Teclas que Vista rechaza

Algunas teclas no se pueden grabar. Vista muestra el motivo debajo de la tecla.

- **Una tecla sin Ctrl ni Alt.** Una letra, un dígito o un símbolo solos, o solo con Shift, impedirían escribir ese carácter. De `F1` a `F12` se permiten solas.
- **Ctrl + Alt con una letra, un dígito o un símbolo.** En Windows, la tecla AltGr funciona como `Ctrl + Alt`, y muchas distribuciones de teclado la usan para escribir caracteres, como `@` en un teclado español. Se permite `Ctrl + Alt` con una flecha o una tecla de función.
- **Teclas que el navegador reserva.** En el navegador, `Ctrl + N`, `Ctrl + Shift + N`, `Ctrl + T`, `Ctrl + Shift + T`, `Ctrl + W`, `Ctrl + Shift + W`, `Ctrl + Tab` y `Ctrl + Shift + Tab` nunca llegan a Vista. Pulsar una mientras se graba hace lo que el navegador hace con ella, como abrir una pestaña nueva. La aplicación de escritorio no tiene ese límite, pero las teclas que usa tu sistema, como `Alt + F4`, nunca le llegan.
- **Las teclas propias del editor,** que se muestran más abajo.
- **Una tecla que el comando ya tiene.**

## Teclas que no puedes cambiar

Estas teclas pertenecen a los editores y a todos los campos de texto, así que no se pueden cambiar ni asignar a otro comando. La Configuración las muestra con `El editor se encarga de esta tecla.`

| Comando                             | Teclas               |
| ----------------------------------- | -------------------- |
| Deshacer                            | `Ctrl + Z`           |
| Rehacer                             | `Ctrl + Y`           |
| Cortar                              | `Ctrl + X`           |
| Copiar                              | `Ctrl + C`           |
| Pegar                               | `Ctrl + V`           |
| Seleccionar todo                    | `Ctrl + A`           |
| Seleccionar línea                   | `Alt + L`            |
| Añadir siguiente coincidencia       | `Ctrl + D`           |
| Seleccionar todas las coincidencias | `Ctrl + Shift + L`   |
| Añadir cursor arriba                | `Ctrl + Alt + Up`    |
| Añadir cursor abajo                 | `Ctrl + Alt + Down`  |
| Negrita                             | `Ctrl + B`           |
| Cursiva                             | `Ctrl + I`           |
| Tachado                             | `Ctrl + Alt + X`     |
| Código en línea                     | `Ctrl + E`           |
| Enlace                              | `Ctrl + K`           |
| Texto                               | `Ctrl + Alt + 0`     |
| Título 1                            | `Ctrl + Alt + 1`     |
| Título 2                            | `Ctrl + Alt + 2`     |
| Título 3                            | `Ctrl + Alt + 3`     |
| Lista con viñetas                   | `Ctrl + Alt + 8`     |
| Lista numerada                      | `Ctrl + Alt + 7`     |
| Cita                                | `Ctrl + Shift + B`   |
| Bloque de código                    | `Ctrl + Alt + C`     |
| Mover arriba                        | `Alt + Shift + Up`   |
| Mover abajo                         | `Alt + Shift + Down` |

Seleccionar línea y los comandos de coincidencias y de cursores solo funcionan en la vista sin formato. Las teclas de formato, de **Negrita** a **Mover abajo**, solo funcionan en la vista de texto enriquecido.

Otras teclas que usan el editor de texto sin formato o el modo Vim, como `Ctrl + R` de Vim, se pueden asignar a un comando. Entonces el comando tiene prioridad sobre el editor para esa tecla.

## Otras teclas

Algunas teclas funcionan en un lugar concreto y no son comandos:

- `Shift + Left` y `Shift + Right` mueven la pestaña enfocada.
- En una tabla CSV, las flechas, Tab y Enter pasan de una celda a otra, `Ctrl` con una flecha va al borde de los datos, y Shift con una flecha amplía la selección. Supr borra el contenido de las celdas seleccionadas.
- `F6` pasa de una tabla CSV a la barra que tiene encima, y `Shift + F6` vuelve.
- Izquierda desde la primera columna de una tabla CSV enfoca el número de la fila, y Arriba desde el nombre de una columna enfoca la columna. Ahí, `Shift + Up` y `Shift + Down` mueven la fila, y `Shift + Left` y `Shift + Right`, la columna.
- `Shift + Delete` quita de los recientes el espacio de trabajo resaltado en el selector de espacios de trabajo.
- Enter y `Shift + Enter` van a la coincidencia siguiente y a la anterior en la barra de búsqueda.

## Dónde se guardan tus preferencias

Tus atajos se guardan con el resto de la configuración de Vista. El navegador y la aplicación de escritorio tienen configuraciones separadas, así que un cambio en uno no llega al otro. No se admiten las combinaciones encadenadas, una secuencia como `Ctrl + K` y luego `Ctrl + S`.
