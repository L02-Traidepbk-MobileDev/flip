-- ============================================================================
-- Development seed data. Safe to run more than once. NEVER run in production.
--
--   docker compose cp backend/db/seeds/dev_seed.sql postgres:/tmp/dev_seed.sql
--   docker compose exec postgres psql -U flip -d flip -v ON_ERROR_STOP=1 -f /tmp/dev_seed.sql
--
-- Until the auth feature exists, the API identifies the caller with the
-- `X-Dev-User-Id` header (development only). Use one of the user ids below.
-- ============================================================================

INSERT INTO users (user_id, phone, display_name, bio, interests) VALUES
  ('00000000-0000-4000-8000-000000000001', '+84900000001', 'An',   'Thích cà phê và đọc sách', '{cà phê,đọc sách}'),
  ('00000000-0000-4000-8000-000000000002', '+84900000002', 'Bình', 'Sinh viên Bách Khoa',      '{nhiếp ảnh}'),
  ('00000000-0000-4000-8000-000000000003', '+84900000003', 'Chi',  NULL,                        '{}')
ON CONFLICT (user_id) DO NOTHING;

-- Venues around Ho Chi Minh City University of Technology (HCMUT), District 10.
-- The first two are about 80 m apart, so one GPS position can verify both.
INSERT INTO locations (location_id, name, address, category, latitude, longitude) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Thư viện Bách Khoa',  '268 Lý Thường Kiệt, Q.10, TP.HCM', 'LIBRARY', 10.7731000, 106.6596000),
  ('10000000-0000-4000-8000-000000000002', 'Căng tin Bách Khoa',  '268 Lý Thường Kiệt, Q.10, TP.HCM', 'CANTEEN', 10.7738000, 106.6599000),
  ('10000000-0000-4000-8000-000000000003', 'Highlands Coffee Lý Thường Kiệt', '280 Lý Thường Kiệt, Q.10, TP.HCM', 'CAFE', 10.7700000, 106.6575000)
ON CONFLICT (location_id) DO NOTHING;
