-- For databases created before bookings had a range; fresh installs get this from schema.sql
BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE bookings ADD COLUMN end_hour integer;
UPDATE bookings SET end_hour = start_hour + 1;
ALTER TABLE bookings
  ALTER COLUMN end_hour SET NOT NULL,
  ADD CONSTRAINT bookings_end_hour_check CHECK (end_hour > start_hour AND end_hour <= 24),
  ADD CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    turf_id WITH =,
    booking_date WITH =,
    int4range(start_hour, end_hour) WITH &&
  ) WHERE (status <> 'cancelled');

DROP INDEX bookings_active_slot_key;

COMMIT;
