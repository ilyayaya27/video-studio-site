-- Closed preview requests also wait for manual confirmation.
ALTER TABLE studio_reservations
  DROP CONSTRAINT studio_reservations_status_check,
  ADD CONSTRAINT studio_reservations_status_check CHECK (
    status IN ('confirmed', 'cancelled') OR (status = 'pending' AND kind = 'booking')
  );
