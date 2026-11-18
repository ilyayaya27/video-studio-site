ALTER TABLE studio_reservations
  ADD COLUMN customer_phone text,
  ADD COLUMN customer_telegram text,
  DROP CONSTRAINT studio_reservations_check1,
  DROP CONSTRAINT studio_reservations_check2,
  ADD CONSTRAINT studio_reservations_booking_details CHECK (
    kind <> 'booking' OR (
      reference IS NOT NULL AND service_id IS NOT NULL AND service_name IS NOT NULL
      AND customer_name IS NOT NULL AND idempotency_key IS NOT NULL AND request_fingerprint IS NOT NULL
      AND (
        (customer_email IS NOT NULL AND customer_phone IS NULL AND customer_telegram IS NULL)
        OR (
          customer_email IS NULL AND customer_phone IS NOT NULL AND customer_telegram IS NOT NULL
          AND customer_phone ~ '^[+][1-9][0-9]{6,14}$'
          AND customer_telegram ~ '^[a-z0-9_]{1,32}$'
          AND customer_telegram ~ '[a-z0-9]'
        )
      )
    )
  ),
  ADD CONSTRAINT studio_reservations_block_details CHECK (
    kind <> 'block' OR (
      service_id IS NULL AND customer_name IS NULL AND customer_email IS NULL
      AND customer_phone IS NULL AND customer_telegram IS NULL AND idempotency_key IS NULL
    )
  );
