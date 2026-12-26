# Modelo de amenazas

```mermaid
flowchart LR
  subgraph I[Internet, no confiable]
    B[Navegador ciudadano]
    S[Navegador del personal]
  end
  subgraph A[Aplicación]
    P[Proxy TLS] --> W[Web]
    W --> D[Decodificador aislado]
    K[Worker]
    M[Monitor]
  end
  subgraph G[Datos]
    Q[(PostgreSQL)]
    O[(Bucket privado)]
  end
  B --> P
  S --> P
  W --> Q
  W --> O
  K --> Q
  K --> O
  M --> Q
  K --> C[SMTP, tercero]
  M --> C
```

Cada flecha que cruza un recuadro es una frontera. Todo reporte es información sin verificar.

## STRIDE

| | Activo | Amenaza | Mitigación | Prueba | Riesgo residual |
|---|---|---|---|---|---|
| **S** | Panel | Usar una contraseña robada | Segundo factor obligatorio; la sesión no existe hasta validarlo; código de un solo uso | `test_password_alone_opens_nothing`, `test_every_private_route_needs_session_and_second_factor` | TOTP no resiste phishing en tiempo real. Evaluar passkeys. |
| **S** | Cuentas | Adivinar contraseña o enumerar correos | Cuota por origen y cuenta; misma respuesta y costo | `test_login_attempts_are_limited`, `test_same_answer_for_unknown_account` | Un atacante puede agotar la cuota de una cuenta y retrasar su ingreso. |
| **S** | Caso | Reporte falso | «Sin verificar» en panel y resumen; revisión humana | `test_full_review_flow_with_history` | Inherente al canal abierto. |
| **T** | Reporte | CSRF, campos o estados manipulados | Token CSRF; lista cerrada de campos; reglas puras; restricciones en base | `test_csrf_is_enforced`, `test_tampered_state_is_refused` | |
| **T** | Caso | Dos personas cambian a la vez | Bloqueo de fila y versión; 409 | `test_two_operators_take_at_once` | |
| **T** | Página | XSS o framing | Autoescape; CSP sin `unsafe`; `frame-ancestors 'none'` | `test_story_is_escaped`, `test_security_headers` | |
| **R** | Historial | Borrar o alterar huellas | Rol de ejecución sin UPDATE ni DELETE; purga con otro rol | `test_runtime_role_cannot_rewrite_history` | Quien tenga el rol propietario puede alterarlo. Exportar a almacenamiento externo inmutable si se requiere. |
| **R** | Lecturas | Consultar sin dejar rastro | Se registra cada detalle y foto. La bandeja muestra extractos y no registra cada fila | `test_photo_access_by_case` | La lectura del extracto en la lista no queda registrada. |
| **I** | Relato | Fuga por registros, URL o correo | Registros sin mensajes interpolados ni excepciones; correo solo con enlace | `test_logs_hold_no_case_content`, `test_real_email_has_no_case_data` | El identificador interno viaja en la URL del panel; no da acceso. El registro del proveedor SQL debe configurarse. |
| **I** | Foto | EXIF, GPS o URL pública | Recodificación sobre lienzo nuevo; bucket privado; descarga mediada | `test_metadata_removed_and_orientation_applied`, `test_bucket_is_private`, `test_photo_access_by_case` | El contenido visible puede identificar personas. |
| **I** | Dispositivo compartido | Ver datos tras salir | `no-store`; `Clear-Site-Data`; el service worker solo guarda estáticos | `test_nothing_recoverable_after_logout`, `test_offline_page_and_nothing_sensitive_cached` | El recibo queda visible dos horas en el navegador que envió. |
| **I** | Código de recibo | Usarlo para leer el caso | No existe consulta por código | `test_receipt_code_grants_no_access` | |
| **D** | Formulario | Inundación | Cuotas compartidas por origen y sesión; reintentar no gasta cuota; límite de cuerpo | `test_rate_limit_tells_when_to_retry`, `test_shared_network_quota_is_independent_of_session` | Un ataque distribuido exige protección del proveedor. Una red compartida grande puede alcanzar la cuota: ajustar `RATE_REPORTS_PER_ORIGIN`. |
| **D** | Servidor | Bomba de descompresión | Firma, 8 MiB, 20 MP, proceso con límites | `test_hostile_images_rejected` | |
| **D** | Avisos | Caída de SMTP o worker | Cola transaccional, arrendamiento, reintentos y vigilancia externa | `test_smtp_down_keeps_report_and_reschedules`, `test_lease_is_exclusive_and_recoverable` | Si cae el correo también cae la alerta por correo: vigilar `/salud/avisos` desde fuera. |
| **E** | Panel | Cruzar permisos | Denegado por defecto en cada ruta; permisos leídos en cada solicitud | `test_roles_do_not_cross`, `test_revocation_is_immediate`, `test_role_removed_mid_session` | |
| **E** | Cuentas | Autoasignarse roles o dejar el sistema sin administración | Nadie cambia su propia cuenta; siempre queda una administración activa | `test_admin_cannot_change_self_nor_vanish` | Una administración maliciosa puede crear otra cuenta con acceso; queda en el historial. |
| **E** | Contenedor | Escape o persistencia | Sin root, sistema de solo lectura, sin capacidades | Ensayo de producción | Mantener parches del host. |

## Controles que dependen del proveedor

- Cifrado en reposo de base, bucket y copias. Bloqueo de acceso público del bucket.
- Base gestionada: `log_error_verbosity=terse` y `log_min_error_statement=panic`, o el relato podría quedar en el registro de errores SQL.
- Protección contra denegación distribuida, parches y registro de accesos administrativos.
- Tratamiento de datos del proveedor SMTP. Solo recibe el enlace y los buzones del personal.

## Dependencias

`GHSA-rr9w-vmjp-9cg9` (Pillow) no tiene versión corregida al 26 de diciembre de 2026. Exige `ImageMath` y una imagen TIFF: el proyecto no usa lo primero ni acepta lo segundo. `ops/quality.sh` falla si alguien introduce `ImageMath`. Retirar la excepción cuando haya parche.
