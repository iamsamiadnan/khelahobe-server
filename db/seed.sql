CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Every account uses the password "password123"; bf hashes are readable by bcryptjs
INSERT INTO users (name, email, password_hash, phone, role) VALUES
  ('Admin',  'admin@turf.test',  crypt('password123', gen_salt('bf', 10)), '01700000001', 'admin'),
  ('Owner',  'owner@turf.test',  crypt('password123', gen_salt('bf', 10)), '01700000002', 'owner'),
  ('Player', 'player@turf.test', crypt('password123', gen_salt('bf', 10)), '01700000003', 'player');

INSERT INTO turfs (owner_id, name, city, address, sport, description, price_per_hour, open_hour, close_hour)
SELECT users.id, turf.*
FROM users, (VALUES
  ('Kick Off Arena',     'Dhaka',      'Road 11, Banani',          'football',  'Floodlit 5-a-side artificial grass pitch.',  2500, 6, 24),
  ('Uttara Sports Hub',  'Dhaka',      'Sector 7, Uttara',         'cricket',   'Netted indoor cricket with bowling machine.', 1800, 8, 23),
  ('Shuttle Point',      'Dhaka',      'Road 27, Dhanmondi',       'badminton', 'Two indoor courts with wooden flooring.',      600, 7, 22),
  ('Port City Turf',     'Chattogram', 'GEC Circle, Nasirabad',    'football',  '7-a-side pitch with changing rooms.',         2200, 6, 23),
  ('Surma Cricket Yard', 'Sylhet',     'Zindabazar',               'cricket',   'Open-air turf for short-format matches.',     1500, 7, 21),
  ('Padma Court',        'Rajshahi',   'Shaheb Bazar',             'badminton', 'Indoor court with rackets for rent.',          400, 8, 22)
) AS turf (name, city, address, sport, description, price_per_hour, open_hour, close_hour)
WHERE users.email = 'owner@turf.test';
