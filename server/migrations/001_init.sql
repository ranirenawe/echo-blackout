-- Accounts, sessions, player progress and match history.

create table users (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  display_name  text not null check (display_name ~ '^[A-Za-z0-9_]{3,16}$'),
  google_sub    text unique,
  email         text unique,
  password_hash text
);
create unique index users_display_name_lower on users (lower(display_name));

create table sessions (
  token_hash text primary key,
  user_id    uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
create index sessions_user on sessions (user_id);

create table profiles (
  user_id      uuid primary key references users(id) on delete cascade,
  xp           int not null default 0 check (xp >= 0),
  level        int not null default 1 check (level >= 1),
  coins        int not null default 0 check (coins >= 0),
  gems         int not null default 0 check (gems >= 0),
  sp           int not null default 0 check (sp >= 0),
  boost        int not null default 0 check (boost >= 0),
  nodes        text[] not null default '{}',
  guns         text[] not null default '{pistol}',
  gun          text not null default 'pistol',
  skill        text not null default 'dash',
  skills_owned text[] not null default '{dash}',
  skins        text[] not null default '{cyan}',
  skin         text not null default 'cyan',
  trails       text[] not null default '{none}',
  trail        text not null default 'none',
  rp_solo      int not null default 0 check (rp_solo >= 0),
  rp_duo       int not null default 0 check (rp_duo >= 0),
  rp_squad     int not null default 0 check (rp_squad >= 0),
  settings     jsonb not null default '{}'
);

create table matches (
  id         uuid primary key default gen_random_uuid(),
  mode       text not null,
  started_at timestamptz not null,
  ended_at   timestamptz,
  result     jsonb
);
