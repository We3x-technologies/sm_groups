
<?php

// ============================================================
// CORS
// ============================================================

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, PUT, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

// ============================================================
// OPTIONS
// ============================================================

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// ============================================================
// METHOD VALIDATION
// ============================================================

if (
    $_SERVER['REQUEST_METHOD'] !== 'POST' &&
    $_SERVER['REQUEST_METHOD'] !== 'PUT'
) {
    http_response_code(405);

    header('Allow: POST, PUT, OPTIONS');

    echo json_encode([
        'status' => false,
        'message' => 'Only POST or PUT method is allowed.'
    ]);

    exit;
}

// ============================================================
// CONFIG
// ============================================================

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';

// ============================================================
// RESPONSE HELPER
// ============================================================

function cancelResponse(
    int $httpCode,
    string $message,
    array $extra = []
): void {
    http_response_code($httpCode);

    echo json_encode(
        array_merge(
            [
                'status' => false,
                'message' => $message
            ],
            $extra
        ),
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );

    exit;
}

// ============================================================
// AUTHENTICATION
// ============================================================

try {
    $user = requireAnyUser();
} catch (Throwable $e) {
    error_log(
        'Booking cancellation authentication error: ' .
        $e->getMessage()
    );

    cancelResponse(
        401,
        'Authentication is required.'
    );
}

// ============================================================
// USER DETAILS
// ============================================================

if (
    !is_array($user) ||
    !isset($user['sub']) ||
    !isset($user['role']) ||
    !is_numeric($user['sub']) ||
    (int) $user['sub'] <= 0
) {
    cancelResponse(
        401,
        'Invalid user information.'
    );
}

$userId = (int) $user['sub'];
$userRole = $user['role'];

// ============================================================
// ROLE VALIDATION
// ============================================================

if (
    !is_string($userRole) ||
    !in_array(
        $userRole,
        [
            'admin',
            'staff',
            'customer'
        ],
        true
    )
) {
    cancelResponse(
        403,
        'Invalid user role.'
    );
}

// ============================================================
// DATABASE VALIDATION
// ============================================================

if (
    !isset($conn) ||
    !($conn instanceof mysqli)
) {
    cancelResponse(
        500,
        'Database connection is not available.'
    );
}

$conn->set_charset('utf8mb4');

// ============================================================
// READ JSON BODY
// ============================================================

$rawInput = file_get_contents('php://input');

if (
    $rawInput === false ||
    trim($rawInput) === ''
) {
    cancelResponse(
        400,
        'Request body is required.'
    );
}

// ============================================================
// JSON DECODE
// ============================================================

$input = json_decode(
    $rawInput,
    true
);

if (
    json_last_error() !== JSON_ERROR_NONE ||
    !is_array($input) ||
    array_is_list($input)
) {
    cancelResponse(
        400,
        'Request body must be a valid JSON object.'
    );
}

// ============================================================
// ALLOWED FIELDS
// ============================================================

$allowedFields = [
    'booking_id',
    'reason'
];

$unknownFields = array_diff(
    array_keys($input),
    $allowedFields
);

if (!empty($unknownFields)) {
    cancelResponse(
        400,
        'Unknown field(s) found in request.',
        [
            'unknown_fields' => array_values(
                $unknownFields
            )
        ]
    );
}

// ============================================================
// BOOKING ID REQUIRED
// ============================================================

if (!array_key_exists('booking_id', $input)) {
    cancelResponse(
        422,
        'booking_id is required.'
    );
}

// ============================================================
// BOOKING ID VALIDATION
// ============================================================

$bookingIdValue = $input['booking_id'];

if (
    !is_int($bookingIdValue) &&
    !is_string($bookingIdValue)
) {
    cancelResponse(
        422,
        'booking_id must be a positive integer.'
    );
}

$bookingIdString = (string) $bookingIdValue;

if (
    preg_match(
        '/^[1-9][0-9]*$/',
        $bookingIdString
    ) !== 1
) {
    cancelResponse(
        422,
        'booking_id must be a positive integer.'
    );
}

$bookingId = filter_var(
    $bookingIdString,
    FILTER_VALIDATE_INT
);

if (
    $bookingId === false ||
    $bookingId <= 0
) {
    cancelResponse(
        422,
        'booking_id must be a valid positive integer.'
    );
}

// ============================================================
// REASON REQUIRED
// ============================================================

if (!array_key_exists('reason', $input)) {
    cancelResponse(
        422,
        'Cancellation reason is required.'
    );
}

// ============================================================
// REASON TYPE VALIDATION
// ============================================================

if (!is_string($input['reason'])) {
    cancelResponse(
        422,
        'Cancellation reason must be a string.'
    );
}

$reason = trim($input['reason']);

// ============================================================
// REASON EMPTY VALIDATION
// ============================================================

if ($reason === '') {
    cancelResponse(
        422,
        'Cancellation reason cannot be empty.'
    );
}

// ============================================================
// REASON LENGTH VALIDATION
// ============================================================

$reasonLength = strlen($reason);

if ($reasonLength < 3) {
    cancelResponse(
        422,
        'Cancellation reason must contain at least 3 characters.'
    );
}

if ($reasonLength > 1000) {
    cancelResponse(
        422,
        'Cancellation reason cannot exceed 1000 characters.'
    );
}

// ============================================================
// MULTIPLE SPACE VALIDATION
// ============================================================

if (preg_match('/\s{2,}/', $reason) === 1) {
    cancelResponse(
        422,
        'Cancellation reason cannot contain consecutive spaces.'
    );
}

// ============================================================
// DATABASE TRANSACTION
// ============================================================

try {
    if (!$conn->begin_transaction()) {
        throw new Exception(
            'Failed to start cancellation transaction.'
        );
    }

    // ========================================================
    // FETCH BOOKING WITH ROW LOCK
    // ========================================================

    if ($userRole === 'customer') {

        /*
         * Customer can only cancel their own booking.
         */

        $bookingQuery = $conn->prepare("
            SELECT
                rb.id,
                rb.booking_reference,
                rb.customer_id,
                rb.check_in_date,
                rb.check_out_date,
                rb.total_guests,

                rb.room_subtotal,
                rb.gst_rate,
                rb.gst_amount,

                rb.gross_room_amount,
                rb.discount_amount,
                rb.discount_reason,

                rb.total_amount,
                rb.amount_received,
                rb.balance_amount,
                rb.manual_payment_method,

                rb.payment_status,
                rb.booking_status,
                rb.cancellation_reason,

                rb.created_at,
                rb.updated_at,

                c.name AS customer_name,
                c.email AS customer_email,
                c.phone AS customer_phone

            FROM room_bookings rb

            INNER JOIN customers c
                ON c.id = rb.customer_id

            WHERE rb.id = ?
              AND rb.customer_id = ?

            LIMIT 1

            FOR UPDATE
        ");

        if (!$bookingQuery) {
            throw new Exception(
                'Failed to prepare customer booking query.'
            );
        }

        $bookingQuery->bind_param(
            'ii',
            $bookingId,
            $userId
        );

    } else {

        /*
         * Admin / staff can cancel any booking.
         */

        $bookingQuery = $conn->prepare("
            SELECT
                rb.id,
                rb.booking_reference,
                rb.customer_id,
                rb.check_in_date,
                rb.check_out_date,
                rb.total_guests,

                rb.room_subtotal,
                rb.gst_rate,
                rb.gst_amount,

                rb.gross_room_amount,
                rb.discount_amount,
                rb.discount_reason,

                rb.total_amount,
                rb.amount_received,
                rb.balance_amount,
                rb.manual_payment_method,

                rb.payment_status,
                rb.booking_status,
                rb.cancellation_reason,

                rb.created_at,
                rb.updated_at,

                c.name AS customer_name,
                c.email AS customer_email,
                c.phone AS customer_phone

            FROM room_bookings rb

            INNER JOIN customers c
                ON c.id = rb.customer_id

            WHERE rb.id = ?

            LIMIT 1

            FOR UPDATE
        ");

        if (!$bookingQuery) {
            throw new Exception(
                'Failed to prepare booking query.'
            );
        }

        $bookingQuery->bind_param(
            'i',
            $bookingId
        );
    }

    // ========================================================
    // EXECUTE BOOKING QUERY
    // ========================================================

    if (!$bookingQuery->execute()) {
        $bookingQuery->close();

        throw new Exception(
            'Failed to fetch booking.'
        );
    }

    $result = $bookingQuery->get_result();
    $booking = $result->fetch_assoc();

    $bookingQuery->close();

    // ========================================================
    // BOOKING NOT FOUND
    // ========================================================

    if (!$booking) {
        $conn->rollback();

        cancelResponse(
            404,
            'Booking not found.'
        );
    }

    // ========================================================
    // CURRENT BOOKING STATUS
    // ========================================================

    $currentBookingStatus =
        $booking['booking_status'];

    // ========================================================
    // ALREADY CANCELLED
    // ========================================================

    if ($currentBookingStatus === 'cancelled') {
        $conn->rollback();

        cancelResponse(
            409,
            'Booking is already cancelled.',
            [
                'data' => [
                    'booking_id' =>
                        (int) $booking['id'],

                    'booking_reference' =>
                        $booking['booking_reference'],

                    'booking_status' =>
                        $currentBookingStatus,

                    'cancellation_reason' =>
                        $booking['cancellation_reason']
                ]
            ]
        );
    }

    // ========================================================
    // CHECKED-IN VALIDATION
    // ========================================================

    if ($currentBookingStatus === 'checked_in') {
        $conn->rollback();

        cancelResponse(
            409,
            'A checked-in booking cannot be cancelled.'
        );
    }

    // ========================================================
    // CHECKED-OUT VALIDATION
    // ========================================================

    if ($currentBookingStatus === 'checked_out') {
        $conn->rollback();

        cancelResponse(
            409,
            'A checked-out booking cannot be cancelled.'
        );
    }

    // ========================================================
    // NO-SHOW VALIDATION
    // ========================================================

    if ($currentBookingStatus === 'no_show') {
        $conn->rollback();

        cancelResponse(
            409,
            'A no-show booking cannot be cancelled.'
        );
    }

    // ========================================================
    // ALLOWED CANCELLATION STATUSES
    // ========================================================

    if (
        !in_array(
            $currentBookingStatus,
            [
                'pending',
                'confirmed'
            ],
            true
        )
    ) {
        $conn->rollback();

        cancelResponse(
            409,
            'This booking cannot be cancelled in its current status.',
            [
                'current_status' =>
                    $currentBookingStatus
            ]
        );
    }

    // ========================================================
    // CHECK-IN DATE VALIDATION
    // ========================================================

    $checkInDate = $booking['check_in_date'];

    $checkInObject = DateTime::createFromFormat(
        '!Y-m-d',
        $checkInDate
    );

    if (
        !$checkInObject ||
        $checkInObject->format('Y-m-d') !== $checkInDate
    ) {
        $conn->rollback();

        cancelResponse(
            500,
            'Invalid booking check-in date.'
        );
    }

    // ========================================================
    // CURRENT DATE
    // ========================================================

    $today = new DateTime(
        'today',
        new DateTimeZone('Asia/Kolkata')
    );

    // ========================================================
    // SAME-DAY / PAST CHECK-IN VALIDATION
    // ========================================================
    //
    // Once the check-in date has arrived, cancellation is
    // blocked for customers, admin, and staff.
    //
    // ========================================================

    if ($checkInObject <= $today) {
        $conn->rollback();

        cancelResponse(
            409,
            'Booking cannot be cancelled on or after the check-in date.',
            [
                'check_in_date' => $checkInDate
            ]
        );
    }

    // ========================================================
    // UPDATE BOOKING
    // ========================================================
    //
    // Manual pricing and payment fields are intentionally
    // not modified during cancellation.
    //
    // ========================================================

    $updateQuery = $conn->prepare("
        UPDATE room_bookings

        SET
            booking_status = 'cancelled',
            cancellation_reason = ?,
            updated_at = CURRENT_TIMESTAMP

        WHERE id = ?
          AND booking_status IN (
              'pending',
              'confirmed'
          )
    ");

    if (!$updateQuery) {
        throw new Exception(
            'Failed to prepare cancellation update.'
        );
    }

    $updateQuery->bind_param(
        'si',
        $reason,
        $bookingId
    );

    if (!$updateQuery->execute()) {
        $updateQuery->close();

        throw new Exception(
            'Failed to cancel booking.'
        );
    }

    $affectedRows = $updateQuery->affected_rows;

    $updateQuery->close();

    // ========================================================
    // RACE CONDITION CHECK
    // ========================================================

    if ($affectedRows !== 1) {
        throw new Exception(
            'Booking cancellation could not be completed.'
        );
    }

    // ========================================================
    // PAYMENT INFORMATION
    // ========================================================
    //
    // Cancellation does not automatically issue a refund.
    // Payment history and manual amounts remain unchanged.
    //
    // ========================================================

    $paymentStatus = $booking['payment_status'];

    $amountReceived = (float) $booking['amount_received'];

    $totalAmount = (float) $booking['total_amount'];

    $balanceAmount = (float) $booking['balance_amount'];

    $refundRequired = (
        $amountReceived > 0 ||
        in_array(
            $paymentStatus,
            [
                'paid',
                'partial'
            ],
            true
        )
    );

    // ========================================================
    // ACTIVITY LOG
    // ========================================================

    if (
        $userRole === 'admin' ||
        $userRole === 'staff'
    ) {
        $adminId = $userId;

        $activityQuery = $conn->prepare("
            INSERT INTO booking_activity_logs
            (
                booking_id,
                action,
                description,
                performed_by_admin_id
            )
            VALUES
            (
                ?,
                'booking_cancelled',
                ?,
                ?
            )
        ");

        if (!$activityQuery) {
            throw new Exception(
                'Failed to prepare activity log.'
            );
        }

        $description =
            "Booking cancelled by {$userRole}. Reason: {$reason}";

        $activityQuery->bind_param(
            'isi',
            $bookingId,
            $description,
            $adminId
        );

    } else {

        /*
         * Customer does not have an admin_users ID.
         * Therefore performed_by_admin_id remains NULL.
         */

        $activityQuery = $conn->prepare("
            INSERT INTO booking_activity_logs
            (
                booking_id,
                action,
                description,
                performed_by_admin_id
            )
            VALUES
            (
                ?,
                'booking_cancelled',
                ?,
                NULL
            )
        ");

        if (!$activityQuery) {
            throw new Exception(
                'Failed to prepare activity log.'
            );
        }

        $description =
            "Booking cancelled by customer. Reason: {$reason}";

        $activityQuery->bind_param(
            'is',
            $bookingId,
            $description
        );
    }

    if (!$activityQuery->execute()) {
        $activityQuery->close();

        throw new Exception(
            'Failed to create booking activity log.'
        );
    }

    $activityQuery->close();

    // ========================================================
    // COMMIT
    // ========================================================

    if (!$conn->commit()) {
        throw new Exception(
            'Failed to commit booking cancellation.'
        );
    }

    // ========================================================
    // SUCCESS RESPONSE
    // ========================================================

    http_response_code(200);

    echo json_encode([
        'status' => true,

        'message' =>
            'Booking cancelled successfully.',

        'data' => [
            'booking_id' =>
                (int) $booking['id'],

            'booking_reference' =>
                $booking['booking_reference'],

            'customer_id' =>
                (int) $booking['customer_id'],

            'customer' => [
                'name' =>
                    $booking['customer_name'],

                'email' =>
                    $booking['customer_email'],

                'phone' =>
                    $booking['customer_phone']
            ],

            'previous_booking_status' =>
                $currentBookingStatus,

            'booking_status' =>
                'cancelled',

            'cancellation_reason' =>
                $reason,

            'pricing' => [
                'room_subtotal' =>
                    number_format(
                        (float) $booking['room_subtotal'],
                        2,
                        '.',
                        ''
                    ),

                'gst_rate' =>
                    number_format(
                        (float) $booking['gst_rate'],
                        2,
                        '.',
                        ''
                    ),

                'gst_amount' =>
                    number_format(
                        (float) $booking['gst_amount'],
                        2,
                        '.',
                        ''
                    ),

                'gross_room_amount' =>
                    number_format(
                        (float) $booking['gross_room_amount'],
                        2,
                        '.',
                        ''
                    ),

                'discount_amount' =>
                    number_format(
                        (float) $booking['discount_amount'],
                        2,
                        '.',
                        ''
                    ),

                'discount_reason' =>
                    $booking['discount_reason'],

                'total_amount' =>
                    number_format(
                        $totalAmount,
                        2,
                        '.',
                        ''
                    ),

                'amount_received' =>
                    number_format(
                        $amountReceived,
                        2,
                        '.',
                        ''
                    ),

                'balance_amount' =>
                    number_format(
                        $balanceAmount,
                        2,
                        '.',
                        ''
                    ),

                'manual_payment_method' =>
                    $booking['manual_payment_method'],

                'currency' => 'INR'
            ],

            'payment_status' =>
                $paymentStatus,

            'refund_required' =>
                $refundRequired,

            'refund_status' =>
                $refundRequired
                    ? 'pending'
                    : 'not_required',

            'cancelled_by' => [
                'user_id' =>
                    $userId,

                'role' =>
                    $userRole
            ],

            'cancelled_at' =>
                date(
                    'Y-m-d H:i:s',
                    time()
                )
        ]
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    exit;

} catch (Throwable $e) {

    // ========================================================
    // ROLLBACK
    // ========================================================

    try {
        $conn->rollback();
    } catch (Throwable $rollbackError) {
        error_log(
            'Booking cancellation rollback error: ' .
            $rollbackError->getMessage()
        );
    }

    // ========================================================
    // LOG INTERNAL ERROR
    // ========================================================

    error_log(
        'Booking cancellation error: ' .
        $e->getMessage()
    );

    // ========================================================
    // ERROR RESPONSE
    // ========================================================

    cancelResponse(
        500,
        'Unable to cancel booking at this time.'
    );
}
