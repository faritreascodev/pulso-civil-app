# Pulso Civil | Diseño del piloto

Una organización, varios operadores y reportes ciudadanos sin cuenta. Objetivo de usabilidad de la prueba piloto de texto simple de menos de 30 segundos desde apertura hasta recibo con red disponible. Medir con personas. No prometer asistencia ni tiempos de respuesta. Confirmar antes de operar la jurisdicción, cobertura horaria, responsable de datos y canal oficial de emergencia.

## Componentes

~~~mermaid
flowchart LR
    C[Ciudadanía] -->|HTTPS| W[Django web]
    O[Personal con MFA] -->|HTTPS| W
    W -->|transacción| P[(PostgreSQL)]
    W -->|imagen saneada| S[(S3 privado)]
    T[Worker Django] -->|reclama eventos| P
    T -->|aviso sin datos personales| M[SMTP]
    T -->|limpieza| S
~~~

Monolito modular con dos procesos desde la misma imagen. Django LTS, plantillas HTML renderizadas en servidor, CSS propio y JavaScript pequeño con mejora progresiva. Manifest e iconos instalables, service worker limitado a estáticos versionados y página sin conexión. Nada sensible en caché. El formulario básico funciona sin JS. Sin Redis ni framework SPA para este volumen. PostgreSQL sirve como cola transaccional. La bandeja consulta cambios cada 10 s mientras está visible y al recuperar foco, con espera progresiva ante fallos, última sincronización y actualización manual. La bandeja es la fuente de verdad aunque caiga el correo.

## Límites y SOLID

- reports posee Report, validación, CreateReport y AttachPhoto. review posee transiciones, asignación, derivaciones e historial. notifications posee OutboxEvent y entrega. accounts posee identidad, MFA y permisos. web adapta HTTP a casos de uso y renderiza vistas.
- Una vista traduce entradas y errores. El caso de uso decide y delimita transaction.atomic. Las reglas de transición son funciones puras. Consultas de lectura separadas. Usa ORM directamente dentro del módulo propietario, sin repositorios genéricos.
- Puertos Python Protocol pequeños para PhotoStore y AlertSender. Inyecta adaptadores S3 y SMTP. Añade canales implementando el contrato. Prueba que todos los adaptadores respetan las mismas garantías de privacidad, errores y reintento. Evita herencia de vistas con reglas de negocio y signals para efectos críticos.

## Contratos y consistencia

- GET / genera clave aleatoria por formulario y CSRF. POST /reportes recibe relato obligatorio de 1 a 600 caracteres útiles, alias opcional hasta 60, referencia hasta 180 y par lat/lon opcional válido con precisión en metros. Rechaza campos de control inesperados. Sin ubicación marca «Falta ubicación». Sin GPS siempre permite escribir. Guardar UTC y mostrar zona configurada.
- Report tiene UUID interno, código de recibo aleatorio único de 96 bits sin acceso de lectura, hash de clave único, huella HMAC del contenido normalizado, estado, prioridad sin evaluar, responsable nullable, versión y fechas. Índice (estado, fecha, id). Inserta reporte, evento de auditoría y aviso pendiente en una transacción. Resuelve carreras por restricción única. Misma clave y contenido devuelve el recibo original, cambio con misma clave da 409. HTML usa 303 a recibo vinculado a sesión, JSON 201 o 200 al repetir. Errores 422 por campo, 429 con Retry-After, 503 temporal. Nunca mostrar éxito sin commit.
- Con JS enviar texto primero. Tras recibir confirmación, POST /reportes/foto con autorización efímera vinculada a sesión y reporte, CSRF y vencimiento de 15 min. Una foto por reporte, reintento idempotente por huella. Sin JS ofrecer foto en recibo. Separar «Reporte recibido» de «Foto pendiente / falló». Sin red conservar campos y clave en memoria mientras siga abierta la página. Si se pierde la respuesta, ofrecer reintento con la misma clave. Evitar cualquier envío automático al reconectar.
- GET /panel y /panel/<uuid> requieren sesión y MFA. Lista paginada por cursor y filtros por estado, prioridad, ubicación disponible y antigüedad. Mostrar primero nuevos sin evaluar y destacar urgentes revisados. POST /panel/<uuid>/acciones exige permiso y versión. Bloqueo de fila y 409 si otro usuario se adelantó. Nuevo → En revisión → Derivado → Cerrado. Permitir cierre desde revisión por duplicado, insuficiente o descartado con motivo. Supervisor puede reabrir a revisión con motivo. Registrar responsable al tomar caso. Prioridad humana alta, normal o baja.
- Para derivar, preparar resumen editable sin alias, foto ni GPS por defecto. Revisar el texto libre por datos personales. Operador comunica por canal institucional autorizado fuera del sistema y confirma entidad, canal, fecha y referencia. Solo entonces registrar Derivado. No implica aceptación ni resolución. Historial append-only con actor, acción, estados, fecha y motivo estructurado, sin copiar relato. Auditoría y cambio en la misma transacción.
- Worker reclama por lotes con skip_locked y arrendamiento recuperable, envía fuera de transacción y confirma con token de arrendamiento. Un evento por reporte y canal, índice por estado y próxima ejecución. Correo a buzón de guardia con enlace al panel que exige login. Entrega al menos una vez, posible duplicado SMTP. Reintentos a 1, 5, 15, 30 y 60 min, luego cola de fallos visible y reintento supervisado. Alertar por monitor independiente si el worker pierde pulso o la cola supera 2 min.

## Infraestructura

Para piloto con poco mantenimiento usar Render Web Service + Background Worker + PostgreSQL gestionado en la misma región, bucket privado S3 compatible y SMTP transaccional con dominio verificado. Configurar red interna, secretos, HTTPS, migración única previa al arranque, health checks, métricas y rollback compatible con migraciones aditivas. Local con Compose, MinIO y Mailpit. Validar región, precios y límites vigentes antes de contratar. Para demo sin presupuesto basta Compose. Un VPS con Compose y Caddy reduce servicios contratados pero exige parches, copias externas y recuperación propia y tiene un único punto de fallo.

Para servicio continuo evitar suspensión por inactividad. Antes de recibir casos reales acordar disponibilidad, guardias, escalamiento, RPO y RTO. Probar restauración de base y objetos cifrados en entorno aislado, expiración de respaldos y borrado tras restauración. Medir latencia p95 de recepción, errores, edad del caso más antiguo sin revisar y retraso de avisos. Escalar web y workers por separado tras medir. El piloto no acredita capacidad para despacho oficial de emergencias.
