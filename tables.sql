-- Accounts, scores and answer counts. accounts.mjs runs this file when the database is still empty.
-- On Replit that happens in the workspace, on the first Run. Publishing then gives the live database the same tables.

create table if not exists players (
  id text primary key,
  name text not null,
  handle text not null unique,             -- the name in small letters, without spaces and signs, so that no two look alike
  password text not null,                  -- salt and scrypt hash
  recovery text not null,                  -- hash of the code that lets a player choose a new password
  record text not null default '{}',       -- everything the player did, as site/js/core.js keeps it
  rev integer not null default 0,          -- goes up whenever the record changes
  rank integer not null default 0,
  look text not null default '{}',
  joined timestamptz not null default now()
);

create table if not exists sessions (
  token text primary key,                  -- hash of what the browser's cookie holds
  player text not null references players (id) on delete cascade,
  until timestamptz not null
);
create index if not exists sessions_player on sessions (player);

create table if not exists scores (
  period text not null,                    -- d-2026-12-24, w-2026-12-21 (a week, named after its Monday) or all
  player text not null references players (id) on delete cascade,
  points integer not null,
  games integer not null,
  primary key (period, player)
);
create index if not exists scores_best on scores (period, points);
create index if not exists scores_player on scores (player);

create table if not exists votes (
  prompt text not null,                    -- a Grand Rounds question
  player text not null references players (id) on delete cascade,
  answer text not null,
  primary key (prompt, player)
);
create index if not exists votes_player on votes (player);

create table if not exists reports (       -- "this should count": answers that players miss in Grand Rounds
  player text not null references players (id) on delete cascade,
  item text not null,
  text text not null,
  at timestamptz not null default now(),
  primary key (player, item)
);

create table if not exists tries (         -- slows down guessing; every row lives for a quarter of an hour
  who text primary key,
  n integer not null,
  until timestamptz not null
);

create table if not exists about (
  key text primary key,
  value text not null
);
insert into about values ('tables', '1') on conflict do nothing;
