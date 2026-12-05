START TRANSACTION;

UPDATE room_bookings
SET
    booking_status = 'confirmed',
    booking_expires_at = NULL
WHERE booking_source = 'online'
  AND payment_status = 'paid'
  AND booking_status = 'pending';

COMMIT;
