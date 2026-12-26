-- Un aviso sin destinatario vigente no cuenta como enviado.
alter table outbox drop constraint outbox_status_check;
alter table outbox add constraint outbox_status_check check (status in ('pending', 'sent', 'failed', 'skipped'));
