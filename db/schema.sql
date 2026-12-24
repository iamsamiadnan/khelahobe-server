-- Lets the booking overlap constraint compare plain columns inside a GiST index
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- A table rather than a fixed list, so roles can be added without changing the schema
CREATE TABLE roles (
  id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (name <> '' AND name = lower(name))
);

CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL CHECK (name <> ''),
  -- Lowercase only, so the unique constraint ignores how the address was typed
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text,
  google_id     text UNIQUE,
  phone         text,
  role_id       integer NOT NULL REFERENCES roles (id),
  is_blocked    boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL)
);

CREATE TABLE turfs (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id       integer NOT NULL REFERENCES users (id),
  name           text NOT NULL CHECK (name <> ''),
  city           text NOT NULL CHECK (city <> ''),
  address        text NOT NULL CHECK (address <> ''),
  sport          text NOT NULL CHECK (sport IN ('football', 'cricket', 'badminton')),
  description    text NOT NULL DEFAULT '',
  price_per_hour integer NOT NULL CHECK (price_per_hour > 0),
  open_hour      integer NOT NULL CHECK (open_hour BETWEEN 0 AND 23),
  -- Exclusive end of the last slot, so 24 means open until midnight
  close_hour     integer NOT NULL CHECK (close_hour BETWEEN 1 AND 24),
  image_url      text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (close_hour > open_hour)
);

CREATE TABLE bookings (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- No cascade: a turf with bookings cannot be deleted
  turf_id      integer NOT NULL REFERENCES turfs (id),
  player_id    integer NOT NULL REFERENCES users (id),
  booking_date date NOT NULL,
  start_hour   integer NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
  -- Exclusive, so 10-12 and 12-13 do not clash. The turf's opening hours are checked by the API
  end_hour     integer NOT NULL,
  amount       integer NOT NULL CHECK (amount > 0),
  status       text NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'paid', 'approved', 'completed', 'cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_end_hour_check CHECK (end_hour > start_hour AND end_hour <= 24),
  -- Blocks double booking even under concurrent requests; cancelling frees the hours
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    turf_id WITH =,
    booking_date WITH =,
    int4range(start_hour, end_hour) WITH &&
  ) WHERE (status <> 'cancelled')
);

CREATE TABLE payments (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Only cancelled, unpaid bookings are deletable; their failed attempts go with them
  booking_id integer NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  tran_id    varchar(30) NOT NULL UNIQUE,
  amount     integer NOT NULL CHECK (amount > 0),
  status     text NOT NULL DEFAULT 'initiated'
             CHECK (status IN ('initiated', 'paid', 'failed', 'cancelled')),
  val_id     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at    timestamptz
);

CREATE TABLE notifications (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_id_idx ON notifications (user_id);
CREATE INDEX users_role_id_idx ON users (role_id);
CREATE INDEX turfs_owner_id_idx ON turfs (owner_id);
CREATE INDEX turfs_city_sport_idx ON turfs (city, sport);
CREATE INDEX turfs_price_per_hour_idx ON turfs (price_per_hour);
CREATE INDEX bookings_player_id_idx ON bookings (player_id);
CREATE INDEX bookings_turf_id_idx ON bookings (turf_id);
CREATE INDEX payments_booking_id_idx ON payments (booking_id);
