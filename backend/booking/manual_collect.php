
<?php



header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}


/* -------------------------------------------------------
   JSON RESPONSE
------------------------------------------------------- */

function jsonResponse(
    int $httpCode,
    bool $status,
    string $message,
    array $extra = []
): void {

    http_response_code($httpCode);

    echo json_encode(
        array_merge(
            [
                'status' => $status,
                'message' => $message
            ],
            $extra
        ),
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );

    exit;
}


/* -------------------------------------------------------
   VALIDATION HELPERS
------------------------------------------------------- */

function isPositiveInteger($value): bool
{
    return (
        is_int($value) ||
        (
            is_string($value) &&
            ctype_digit($value)
        )
    ) && (int)$value > 0;
}


function isValidMoney($value): bool
{
    if (
        !is_int($value) &&
        !is_float($value) &&
        !is_string($value)
    ) {
        return false;
    }

    $value = trim((string)$value);

    if (
        !preg_match(
            '/^\d{1,10}(?:\.\d{1,2})?$/',
            $value
        )
    ) {
        return false;
    }

    $amount = (float)$value;

    return (
        is_finite($amount) &&
        $amount > 0 &&
        $amount <= 1000000000
    );
}


/* -------------------------------------------------------
   REQUEST METHOD
------------------------------------------------------- */

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {

    header('Allow: POST, OPTIONS');

    jsonResponse(
        405,
        false,
        'Only POST method is allowed.'
    );
}


/* -------------------------------------------------------
   CONFIGURATION AND ADMIN AUTHENTICATION
------------------------------------------------------- */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';

try {

    $admin = requireAdmin();

} catch (Throwable $e) {

    jsonResponse(
        401,
        false,
        'Admin authentication is required.'
    );
}


$adminId = (int)(
    $admin['sub'] ??
    $admin['id'] ??
    0
);

if ($adminId <= 0) {

    jsonResponse(
        401,
        false,
        'Invalid admin token information.'
    );
}


/* -------------------------------------------------------
   DATABASE CONNECTION
------------------------------------------------------- */

if (
    !isset($conn) ||
    !($conn instanceof mysqli)
) {

    jsonResponse(
        500,
        false,
        'Database connection is not available.'
    );
}

$conn->set_charset('utf8mb4');


/* -------------------------------------------------------
   READ JSON INPUT
------------------------------------------------------- */

$rawInput = file_get_contents('php://input');

if (
    $rawInput === false ||
    trim($rawInput) === ''
) {

    jsonResponse(
        400,
        false,
        'Request body is required.'
    );
}

$data = json_decode($rawInput, true);

if (
    json_last_error() !== JSON_ERROR_NONE ||
    !is_array($data) ||
    array_is_list($data)
) {

    jsonResponse(
        400,
        false,
        'Request body must be a valid JSON object.'
    );
}


/* -------------------------------------------------------
   ALLOWED INPUT FIELDS
------------------------------------------------------- */

$allowedKeys = [
    'booking_id',
    'booking_reference',
    'amount',
    'payment_method',
    'payment_reference',
    'notes'
];

$unknownKeys = array_values(
    array_diff(
        array_keys($data),
        $allowedKeys
    )
);

if (!empty($unknownKeys)) {

    jsonResponse(
        422,
        false,
        'Unknown field(s) found in request.',
        [
            'fields' => $unknownKeys
        ]
    );
}


/* -------------------------------------------------------
   BOOKING IDENTIFIER VALIDATION
   Provide booking_id OR booking_reference, not both.
------------------------------------------------------- */

$hasBookingId = array_key_exists(
    'booking_id',
    $data
);

$hasBookingReference = array_key_exists(
    'booking_reference',
    $data
);

if ($hasBookingId === $hasBookingReference) {

    jsonResponse(
        422,
        false,
        'Provide exactly one of booking_id or booking_reference.'
    );
}


$bookingId = null;
$bookingReference = null;

if ($hasBookingId) {

    if (!isPositiveInteger($data['booking_id'])) {

        jsonResponse(
            422,
            false,
            'booking_id must be a positive integer.'
        );
    }

    $bookingId = (int)$data['booking_id'];

} else {

    if (
        !is_string($data['booking_reference']) ||
        trim($data['booking_reference']) === ''
    ) {

        jsonResponse(
            422,
            false,
            'booking_reference must be a non-empty string.'
        );
    }

    $bookingReference = trim(
        $data['booking_reference']
    );

    if (mb_strlen($bookingReference) > 50) {

        jsonResponse(
            422,
            false,
            'booking_reference cannot exceed 50 characters.'
        );
    }
}


/* -------------------------------------------------------
   PAYMENT AMOUNT VALIDATION
------------------------------------------------------- */

if (
    !array_key_exists('amount', $data) ||
    !isValidMoney($data['amount'])
) {

    jsonResponse(
        422,
        false,
        'amount must be a positive amount with up to 2 decimal places.'
    );
}

$amount = round(
    (float)$data['amount'],
    2
);


/* -------------------------------------------------------
   PAYMENT METHOD VALIDATION
------------------------------------------------------- */

$allowedMethods = [
    'cash',
    'upi',
    'card',
    'bank_transfer',
    'cheque',
    'other'
];

if (
    !isset($data['payment_method']) ||
    !is_string($data['payment_method'])
) {

    jsonResponse(
        422,
        false,
        'payment_method is required.'
    );
}

$paymentMethod = strtolower(
    trim($data['payment_method'])
);

if (
    !in_array(
        $paymentMethod,
        $allowedMethods,
        true
    )
) {

    jsonResponse(
        422,
        false,
        'Invalid payment_method. Allowed: cash, upi, card, bank_transfer, cheque, other.'
    );
}


/* -------------------------------------------------------
   PAYMENT REFERENCE VALIDATION
------------------------------------------------------- */

$paymentReference = null;

if (
    array_key_exists('payment_reference', $data) &&
    $data['payment_reference'] !== null &&
    $data['payment_reference'] !== ''
) {

    if (!is_string($data['payment_reference'])) {

        jsonResponse(
            422,
            false,
            'payment_reference must be a string or null.'
        );
    }

    $paymentReference = trim(
        $data['payment_reference']
    );

    if (mb_strlen($paymentReference) > 150) {

        jsonResponse(
            422,
            false,
            'payment_reference cannot exceed 150 characters.'
        );
    }

    if ($paymentReference === '') {
        $paymentReference = null;
    }
}


/* -------------------------------------------------------
   NOTES VALIDATION
------------------------------------------------------- */

$notes = null;

if (
    array_key_exists('notes', $data) &&
    $data['notes'] !== null &&
    $data['notes'] !== ''
) {

    if (!is_string($data['notes'])) {

        jsonResponse(
            422,
            false,
            'notes must be a string or null.'
        );
    }

    $notes = trim($data['notes']);

    if (mb_strlen($notes) > 2000) {

        jsonResponse(
            422,
            false,
            'notes cannot exceed 2000 characters.'
        );
    }

    if ($notes === '') {
        $notes = null;
    }
}


/* -------------------------------------------------------
   PAYMENT COLLECTION
------------------------------------------------------- */

$transactionStarted = false;

try {

    $conn->begin_transaction();

    $transactionStarted = true;


    /* -----------------------------------------------
       FETCH AND LOCK BOOKING
    ----------------------------------------------- */

    if ($bookingId !== null) {

        $stmt = $conn->prepare(
            "SELECT
                id,
                booking_reference,
                booking_source,
                total_amount,
                amount_received,
                balance_amount,
                payment_status,
                booking_status
             FROM room_bookings
             WHERE id = ?
             LIMIT 1
             FOR UPDATE"
        );

        if (!$stmt) {
            throw new RuntimeException(
                'Failed to prepare booking lookup.'
            );
        }

        $stmt->bind_param(
            'i',
            $bookingId
        );

    } else {

        $stmt = $conn->prepare(
            "SELECT
                id,
                booking_reference,
                booking_source,
                total_amount,
                amount_received,
                balance_amount,
                payment_status,
                booking_status
             FROM room_bookings
             WHERE booking_reference = ?
             LIMIT 1
             FOR UPDATE"
        );

        if (!$stmt) {
            throw new RuntimeException(
                'Failed to prepare booking lookup.'
            );
        }

        $stmt->bind_param(
            's',
            $bookingReference
        );
    }


    if (!$stmt->execute()) {

        $stmt->close();

        throw new RuntimeException(
            'Failed to fetch booking.'
        );
    }

    $result = $stmt->get_result();

    $booking = $result->fetch_assoc();

    $stmt->close();


    /* -----------------------------------------------
       BOOKING EXISTS
    ----------------------------------------------- */

    if (!$booking) {

        throw new DomainException(
            'Booking was not found.'
        );
    }


    /* -----------------------------------------------
       ONLY MANUAL BOOKINGS
    ----------------------------------------------- */

    if (
        $booking['booking_source'] !== 'admin_manual'
    ) {

        throw new DomainException(
            'This API supports admin manual bookings only.'
        );
    }


    /* -----------------------------------------------
       BOOKING STATUS VALIDATION
    ----------------------------------------------- */

    if (
        in_array(
            $booking['booking_status'],
            [
                'cancelled',
                'no_show'
            ],
            true
        )
    ) {

        throw new DomainException(
            'Payment cannot be collected for cancelled or no-show bookings.'
        );
    }


    /* -----------------------------------------------
       PAYMENT STATUS VALIDATION
    ----------------------------------------------- */

    if (
        in_array(
            $booking['payment_status'],
            [
                'refunded',
                'failed'
            ],
            true
        )
    ) {

        throw new DomainException(
            'Payment cannot be collected for this payment status.'
        );
    }


    /* -----------------------------------------------
       EXISTING AMOUNTS
    ----------------------------------------------- */

    $totalAmount = round(
        (float)$booking['total_amount'],
        2
    );

    $amountReceivedBefore = round(
        (float)$booking['amount_received'],
        2
    );

    $storedBalance = round(
        (float)$booking['balance_amount'],
        2
    );


    if (
        !is_finite($totalAmount) ||
        !is_finite($amountReceivedBefore) ||
        !is_finite($storedBalance) ||
        $totalAmount <= 0 ||
        $amountReceivedBefore < 0 ||
        $storedBalance < 0
    ) {

        throw new RuntimeException(
            'Booking contains invalid stored payment values.'
        );
    }


    /* -----------------------------------------------
       CALCULATE BALANCE FROM SOURCE AMOUNTS
       Avoid trusting a potentially stale balance field.
    ----------------------------------------------- */

    $balanceBefore = round(
        $totalAmount - $amountReceivedBefore,
        2
    );

    if ($balanceBefore < 0) {

        throw new RuntimeException(
            'Received amount exceeds the booking total. Please verify the booking data.'
        );
    }


    /* -----------------------------------------------
       ALREADY PAID
    ----------------------------------------------- */

    if ($balanceBefore <= 0) {

        throw new DomainException(
            'This booking is already fully paid.'
        );
    }


    /* -----------------------------------------------
       PAYMENT MUST NOT EXCEED BALANCE
    ----------------------------------------------- */

    if ($amount > $balanceBefore) {

        throw new DomainException(
            'Payment amount cannot exceed the remaining balance.'
        );
    }


    /* -----------------------------------------------
       CALCULATE NEW PAYMENT VALUES
    ----------------------------------------------- */

    $amountReceivedAfter = round(
        $amountReceivedBefore + $amount,
        2
    );

    $balanceAfter = round(
        max(
            0,
            $totalAmount - $amountReceivedAfter
        ),
        2
    );


    if ($balanceAfter <= 0) {

        $paymentStatus = 'paid';

    } elseif ($amountReceivedAfter > 0) {

        $paymentStatus = 'partial';

    } else {

        $paymentStatus = 'pending';
    }


    /* -----------------------------------------------
       UPDATE EXISTING ROOM BOOKING
       No new payment table is required by this API.
    ----------------------------------------------- */

    $update = $conn->prepare(
        "UPDATE room_bookings
         SET
            amount_received = ?,
            balance_amount = ?,
            payment_status = ?,
            manual_payment_method = ?,
            updated_at = CURRENT_TIMESTAMP
         WHERE id = ?"
    );

    if (!$update) {

        throw new RuntimeException(
            'Failed to prepare payment update.'
        );
    }

    $bookingPrimaryKey = (int)$booking['id'];

    $update->bind_param(
        'ddssi',
        $amountReceivedAfter,
        $balanceAfter,
        $paymentStatus,
        $paymentMethod,
        $bookingPrimaryKey
    );


    if (!$update->execute()) {

        $update->close();

        throw new RuntimeException(
            'Failed to update booking payment details.'
        );
    }

    $update->close();


    /* -----------------------------------------------
       COMMIT TRANSACTION
    ----------------------------------------------- */

    $conn->commit();

    $transactionStarted = false;


    /* -----------------------------------------------
       SUCCESS RESPONSE
    ----------------------------------------------- */

    jsonResponse(
        200,
        true,
        $balanceAfter <= 0
            ? 'Payment collected successfully. Booking is fully paid.'
            : 'Payment collected successfully. Remaining balance is pending.',
        [
            'data' => [
                'booking_id' => (int)$booking['id'],

                'booking_reference' =>
                    $booking['booking_reference'],

                'booking_source' =>
                    $booking['booking_source'],

                'booking_status' =>
                    $booking['booking_status'],

                'total_amount' =>
                    number_format(
                        $totalAmount,
                        2,
                        '.',
                        ''
                    ),

                'previous_amount_received' =>
                    number_format(
                        $amountReceivedBefore,
                        2,
                        '.',
                        ''
                    ),

                'collected_now' =>
                    number_format(
                        $amount,
                        2,
                        '.',
                        ''
                    ),

                'amount_received' =>
                    number_format(
                        $amountReceivedAfter,
                        2,
                        '.',
                        ''
                    ),

                'previous_balance' =>
                    number_format(
                        $balanceBefore,
                        2,
                        '.',
                        ''
                    ),

                'balance_amount' =>
                    number_format(
                        $balanceAfter,
                        2,
                        '.',
                        ''
                    ),

                'payment_method' =>
                    $paymentMethod,

                'payment_reference' =>
                    $paymentReference,

                'notes' =>
                    $notes,

                'payment_status' =>
                    $paymentStatus
            ]
        ]
    );


} catch (DomainException $e) {

    if ($transactionStarted) {
        $conn->rollback();
    }

    $message = $e->getMessage();

    $httpCode = (
        $message === 'Booking was not found.'
    ) ? 404 : 422;

    jsonResponse(
        $httpCode,
        false,
        $message
    );


} catch (Throwable $e) {

    if ($transactionStarted) {
        $conn->rollback();
    }

    error_log(
        'Manual payment collection error: ' .
        $e->getMessage()
    );

    jsonResponse(
        500,
        false,
        'An internal error occurred while collecting payment.'
    );
}
