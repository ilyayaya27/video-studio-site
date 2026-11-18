-- Public requests wait for manual confirmation. Only confirmed intervals
-- participate in the existing exclusion constraint.
ALTER TABLE studio_reservations
  DROP CONSTRAINT studio_reservations_status_check,
  DROP CONSTRAINT studio_reservations_is_test_check,
  ADD CONSTRAINT studio_reservations_status_check CHECK (
    status IN ('confirmed', 'cancelled')
    OR (status = 'pending' AND kind = 'booking' AND NOT is_test)
  ),
  ADD CONSTRAINT studio_reservations_live_kind_check CHECK (is_test OR kind = 'booking');
