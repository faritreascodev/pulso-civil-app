from django.urls import path

from pulso.web.views import accounts, ops, panel, public

handler400 = "pulso.web.views.errors.bad_request"
handler403 = "pulso.web.views.errors.forbidden"
handler404 = "pulso.web.views.errors.not_found"
handler500 = "pulso.web.views.errors.server_error"

urlpatterns = [
    path("", public.home, name="home"),
    path("reportes", public.submit, name="submit"),
    path("reportes/foto", public.upload_photo, name="upload_photo"),
    path("recibo", public.receipt, name="receipt"),
    path("privacidad", public.privacy, name="privacy"),
    path("sin-conexion", public.offline, name="offline"),
    path("manifest.webmanifest", public.manifest, name="manifest"),
    path("sw.js", public.service_worker, name="service_worker"),
    path("cuenta/ingresar", accounts.login_view, name="login"),
    path("cuenta/verificar", accounts.verify, name="verify"),
    path("cuenta/salir", accounts.logout_view, name="logout"),
    path("cuenta/activar", accounts.activate, name="activate"),
    path("cuenta/activar/segundo-factor", accounts.activate_mfa, name="activate_mfa"),
    path("cuentas", accounts.account_list, name="accounts"),
    path("cuentas/invitar", accounts.account_invite, name="account_invite"),
    path("cuentas/<uuid:user_id>", accounts.account_detail, name="account_detail"),
    path("panel", panel.tray_view, name="panel"),
    path("panel/cambios", panel.changes, name="changes"),
    path("panel/avisos", panel.alerts, name="alerts"),
    path("panel/avisos/<uuid:event_id>/reintentar", panel.retry_alert, name="retry_alert"),
    path("panel/<uuid:report_id>", panel.detail, name="case"),
    path("panel/<uuid:report_id>/acciones", panel.act, name="case_action"),
    path("panel/<uuid:report_id>/derivar", panel.refer_view, name="refer"),
    path("panel/<uuid:report_id>/foto", panel.photo, name="case_photo"),
    path("salud/viva", ops.alive, name="alive"),
    path("salud/lista", ops.ready, name="ready"),
    path("salud/avisos", ops.queue, name="queue_health"),
    path("metricas", ops.metrics, name="metrics"),
]
