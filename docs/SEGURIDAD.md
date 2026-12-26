# Seguridad y privacidad

## Quién ve qué

| Dato | Público | Institución aprobada | Quien pidió |
|---|---|---|---|
| Ayuda, barrio, detalle, cantidad | Sí | Sí | Sí |
| Nombre | Solo el primero | Completo | Sí |
| Celular, calle, ubicación exacta, atención especial | No | Sí, con registro | Sí |
| Ubicación en el mapa | Celda de unos 300 m | Exacta | |
| Fotos | Tras revisarlas | Sí | |
| Ofertas de particulares | Solo cuántas | La que está a cargo | Sí |

A los 60 días del cierre se borran nombre, celular, calle, detalle, fotos y ofertas.

## Amenazas

| | Amenaza | Defensa | Riesgo que queda |
|---|---|---|---|
| Suplantación | Institución falsa que busca contactos | Aprobación manual; suspensión inmediata; registro de cada consulta | Depende de que la revisión sea seria |
| Suplantación | Robo de contraseña | Límite de intentos, scrypt, sesión de 12 h | **No hay segundo factor.** Conviene añadirlo antes de operar a gran escala |
| Manipulación | Pedidos falsos | Cuota por conexión, reportes, ocultar | No se verifica el celular por SMS |
| Manipulación | Envío desde otro sitio, XSS | Control de origen, política de contenido con código por respuesta | |
| Repudio | Negar una acción | Historial por ayuda | La administración de la base puede alterarlo |
| Fuga | Teléfonos en el detalle público | Se ocultan números largos y correos | Un número escrito en palabras pasa |
| Fuga | GPS en las fotos | Se recodifican en el teléfono y en el servidor | El contenido visible puede identificar |
| Fuga | Llave de seguimiento | Va en el cuerpo, nunca en la URL; se guarda con hash | Quien use el mismo teléfono ve las ayudas |
| Denegación | Muchos envíos, imágenes enormes | Cuotas, 8 MB, 40 megapíxeles | Un ataque distribuido requiere protección del proveedor |
| Denegación | Silenciar una ayuda real con reportes | Los reportes solo avisan | |
| Elevación | Usar el servidor para llamar a otras direcciones por push | Solo se aceptan los cuatro servicios conocidos | |

Personas particulares que ofrecen ayuda no están verificadas. La aplicación lo advierte y recomienda no enviar dinero.
