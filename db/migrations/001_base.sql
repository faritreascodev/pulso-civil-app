create table cantons (id int primary key, name text not null unique);
create table parishes (
  id int primary key, canton_id int not null references cantons, name text not null,
  lat double precision not null, lng double precision not null
);
create table places (
  id serial primary key, canton_id int not null references cantons, parish_id int references parishes,
  name text not null, kind text not null, lat double precision, lng double precision,
  source text not null, approved boolean not null default true,
  unique nulls not distinct (canton_id, parish_id, name)
);
create table streets (
  id serial primary key, canton_id int not null references cantons, parish_id int not null references parishes,
  name text not null, lat double precision not null, lng double precision not null,
  unique (parish_id, name)
);

create table institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null, kind text not null, contact_name text not null, phone text not null, email text not null,
  about text not null default '', needs text[] not null default '{}', cantons int[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  last_digest_at timestamptz, created_at timestamptz not null default now(), approved_at timestamptz
);
create table users (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references institutions on delete cascade,
  name text not null, email text not null unique check (email = lower(email)), password_hash text not null,
  role text not null check (role in ('admin', 'member')), created_at timestamptz not null default now(),
  check ((role = 'admin') = (institution_id is null))
);
create table sessions (
  token_hash text primary key, user_id uuid not null references users on delete cascade,
  created_at timestamptz not null default now(), expires_at timestamptz not null
);
create table password_resets (
  token_hash text primary key, user_id uuid not null references users on delete cascade, expires_at timestamptz not null
);

create table requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, client_key uuid not null unique, token_hash text not null unique,
  needs text[] not null check (cardinality(needs) between 1 and 6),
  urgency text not null check (urgency in ('hoy', 'semana', 'puede_esperar')),
  people int not null check (people between 1 and 5000), groups text[] not null default '{}',
  details text not null default '' check (length(details) <= 400),
  name text, phone text,
  canton_id int not null references cantons, parish_id int references parishes, place_id int references places,
  reference text not null default '', lat double precision, lng double precision, accuracy int,
  status text not null default 'abierta' check (status in ('abierta', 'en_camino', 'resuelta', 'cancelada', 'vencida')),
  hidden boolean not null default false, photos_ok boolean not null default false,
  institution_id uuid references institutions,
  created_at timestamptz not null default now(), first_response_at timestamptz,
  taken_at timestamptz, closed_at timestamptz, purged_at timestamptz
);
create index requests_board on requests (created_at desc) where not hidden;
create index requests_filter on requests (canton_id, status, created_at desc);
create index requests_needs on requests using gin (needs);

create table request_photos (
  id uuid primary key default gen_random_uuid(), request_id uuid not null references requests on delete cascade,
  client_key uuid not null unique, image bytea not null, thumb bytea not null, created_at timestamptz not null default now()
);
create index on request_photos (request_id);
create table offers (
  id uuid primary key default gen_random_uuid(), request_id uuid not null references requests on delete cascade,
  client_key uuid not null unique, name text not null, phone text not null, message text not null default '',
  created_at timestamptz not null default now()
);
create index on offers (request_id);
create table request_events (
  id bigserial primary key, request_id uuid not null references requests on delete cascade,
  kind text not null, actor text not null, user_id uuid references users on delete set null,
  institution_id uuid references institutions on delete set null, note text not null default '',
  at timestamptz not null default now()
);
create index on request_events (request_id, at);
create index on request_events (kind, at);
create table flags (
  request_id uuid not null references requests on delete cascade, origin text not null,
  reason text not null, at timestamptz not null default now(), primary key (request_id, origin)
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(), endpoint text not null, p256dh text not null, auth text not null,
  user_id uuid references users on delete cascade, request_id uuid references requests on delete cascade,
  cantons int[] not null default '{}', needs text[] not null default '{}', created_at timestamptz not null default now(),
  check (num_nonnulls(user_id, request_id) <= 1)
);
create unique index push_once on push_subscriptions (endpoint, user_id, request_id) nulls not distinct;
create table notifications (
  id bigserial primary key, user_id uuid not null references users on delete cascade,
  title text not null, body text not null, url text not null, created_at timestamptz not null default now(), read_at timestamptz
);
create index on notifications (user_id, created_at desc);
create table outbox (
  id bigserial primary key, channel text not null check (channel in ('push', 'email', 'digest')),
  target text not null, payload jsonb not null, dedupe text,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts int not null default 0, next_at timestamptz not null default now(), last_error text,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create unique index outbox_dedupe on outbox (dedupe) where status = 'pending';
create index outbox_due on outbox (next_at) where status = 'pending';

-- Medición de uso sin identificar a nadie: no guarda IP, usuario ni navegador.
create table metrics (
  id bigserial primary key, name text not null, visit uuid not null, canton_id int references cantons,
  device text not null, at timestamptz not null default now()
);
create index on metrics (name, at);
create table rate_hits (bucket text primary key, hits int not null, resets_at timestamptz not null);
