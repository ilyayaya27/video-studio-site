CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE studio_resources (
  id text PRIMARY KEY,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  is_test boolean NOT NULL DEFAULT true CHECK (is_test)
);
INSERT INTO studio_resources (id, label) VALUES ('main', 'Тестовая видеостудия');

CREATE TABLE studio_services (
  id text PRIMARY KEY,
  resource_id text NOT NULL DEFAULT 'main' REFERENCES studio_resources(id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  active boolean NOT NULL DEFAULT true,
  price_rub integer CHECK (price_rub BETWEEN 0 AND 10000000),
  min_duration_minutes integer NOT NULL CHECK (min_duration_minutes BETWEEN 15 AND 720),
  max_duration_minutes integer NOT NULL CHECK (max_duration_minutes BETWEEN 15 AND 720),
  step_minutes integer NOT NULL CHECK (step_minutes BETWEEN 15 AND 240),
  buffer_minutes integer NOT NULL DEFAULT 0 CHECK (buffer_minutes BETWEEN 0 AND 180),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_duration_minutes >= min_duration_minutes),
  CHECK ((max_duration_minutes-min_duration_minutes) % step_minutes = 0)
);

CREATE TABLE studio_weekly_hours (
  resource_id text NOT NULL DEFAULT 'main' REFERENCES studio_resources(id),
  weekday integer NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  opens_at time,
  closes_at time,
  PRIMARY KEY (resource_id, weekday),
  CHECK ((opens_at IS NULL AND closes_at IS NULL) OR (opens_at IS NOT NULL AND closes_at IS NOT NULL AND closes_at > opens_at))
);

CREATE TABLE studio_reservations (
  id uuid PRIMARY KEY,
  resource_id text NOT NULL DEFAULT 'main' REFERENCES studio_resources(id),
  kind text NOT NULL CHECK (kind IN ('booking', 'block')),
  reference text UNIQUE,
  service_id text REFERENCES studio_services(id),
  service_name text,
  customer_name text,
  customer_email text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  blocked_until timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  price_rub integer CHECK (price_rub BETWEEN 0 AND 10000000),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  idempotency_key text UNIQUE,
  request_fingerprint text,
  is_test boolean NOT NULL DEFAULT true CHECK (is_test),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at AND blocked_until >= ends_at),
  CHECK (kind <> 'booking' OR (reference IS NOT NULL AND service_id IS NOT NULL AND service_name IS NOT NULL AND customer_name IS NOT NULL AND customer_email IS NOT NULL AND idempotency_key IS NOT NULL AND request_fingerprint IS NOT NULL)),
  CHECK (kind <> 'block' OR (service_id IS NULL AND customer_name IS NULL AND customer_email IS NULL AND idempotency_key IS NULL)),
  CONSTRAINT studio_reservations_no_overlap EXCLUDE USING gist (
    resource_id WITH =,
    tstzrange(starts_at, blocked_until, '[)') WITH &&
  ) WHERE (status = 'confirmed')
);
CREATE INDEX studio_reservations_start_idx ON studio_reservations(resource_id, starts_at);
CREATE INDEX studio_reservations_created_idx ON studio_reservations(created_at DESC);
