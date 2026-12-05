<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../config/database.php';

if (!isset($conn) || !($conn instanceof mysqli)) {
    fwrite(STDERR, "Database connection is unavailable.\n");
    exit(1);
}

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

try {
    $stmt = $conn->prepare("
        UPDATE room_bookings rb
        SET
            booking_status = 'cancelled',
            cancellation_reason = CASE
                WHEN cancellation_reason IS NULL
                    OR TRIM(cancellation_reason) = ''
                THEN 'Payment window expired before payment was completed.'
                ELSE cancellation_reason
            END,
            booking_expires_at = NULL
        WHERE rb.booking_source = 'online'
          AND rb.booking_status = 'pending'
          AND rb.payment_status IN ('pending', 'failed')
          AND COALESCE(
              rb.booking_expires_at,
              DATE_ADD(rb.created_at, INTERVAL 15 MINUTE)
          ) <= CURRENT_TIMESTAMP
          AND NOT EXISTS (
              SELECT 1
              FROM payments p
              WHERE p.booking_id = rb.id
                AND p.payment_status = 'captured'
          )
    ");

    $stmt->execute();
    $expiredCount = $stmt->affected_rows;
    $stmt->close();

    fwrite(STDOUT, "Expired {$expiredCount} unpaid online booking(s).\n");
    $conn->close();
} catch (Throwable $e) {
    error_log(
        'Pending booking expiry failed: ' . $e->getMessage()
    );
    fwrite(STDERR, "Pending booking expiry failed.\n");
    $conn->close();
    exit(1);
}
