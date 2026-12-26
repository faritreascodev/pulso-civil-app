# Decisiones

Versiones verificadas el 26 de diciembre de 2026. Las dependencias de Python están fijadas en `uv.lock` con sus huellas.

| Tema | Decisión | Motivo |
|---|---|---|
| Framework | Django 5.2 LTS | La arquitectura pide LTS. Django 6.1 no lo es. |
| Lenguaje y base | Python 3.13, PostgreSQL 17 | Con soporte de seguridad y mismas herramientas de copia en Debian. |
| S3 local | Fork comunitario `pgsty/minio` | MinIO está archivado y sus imágenes ya no se publican. Solo se usa en desarrollo, sin puerto expuesto. En producción va un S3 gestionado. |
| Segundo factor | django-otp, TOTP y códigos de respaldo | Biblioteca mantenida, sin servicio externo. Los códigos de respaldo se guardan como HMAC. |
| Sesión tras la contraseña | No se abre hasta validar el segundo factor | Una sesión a medias no llega a existir. |
| Invitaciones | El correo lleva instrucciones; el código lo entrega quien administra | Ningún secreto viaja en URL ni en correo, y se necesitan dos canales. |
| Admin de Django | No está instalado | Reduce superficie y evita saltarse el historial. |
| Foto visible | Solo responsable del caso y supervisión | Ante la duda, menos exposición. El operador la ve al tomar el caso. |
| Mapa para el personal | No hay; se copian las coordenadas | Un mapa externo enviaría la ubicación a un tercero. |
| Orden de la bandeja | Nuevos, urgentes en revisión, resto. Dentro de cada grupo, lo más reciente primero | Se compensa con un acceso fijo al caso más antiguo sin revisar. |
| Detección de cambios | Conteo sobre una ventana fija | Una marca de tiempo perdería reportes confirmados fuera de orden. |
| Reapertura | Vuelve a revisión sin responsable | Cualquiera del turno puede tomarlo. |
| Cierre desde derivado | Motivo único: seguimiento concluido | Evita confundir derivar con resolver. |
| Foto en el teléfono | Se reduce antes de enviarla si pesa más de 1,5 MB | Ahorra datos en redes débiles. El servidor la sanea igual. |
| JPEG de varias imágenes (MPO) | Se acepta y se usa solo la principal | Lo generan muchos teléfonos y no es una animación. |
| Decodificación | Proceso aparte con límite de memoria, CPU y tiempo | Una imagen hostil no tumba el servidor. |
| Historial y purga | El historial sobrevive al caso hasta su propio plazo | Conserva la rendición de cuentas sin conservar el relato. |
| Copias | `pg_dump` y tar de fotos cifrados con age | La clave privada no necesita estar en el servidor. |
