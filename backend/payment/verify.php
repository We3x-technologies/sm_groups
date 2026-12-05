<?php
declare(strict_types=1);



header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST, OPTIONS');
    http_response_code(405);

    echo json_encode([
        'status' => false,
        'message' => 'Only POST method is allowed.'
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    exit;
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';
require_once __DIR__ . '/../config/booking_invoice.php';

/**
 * Emit a JSON response and stop execution.
 */
function verifyJsonResponse(
    int $httpCode,
    bool $status,
    string $message,
    array $data = []
): never {
    http_response_code($httpCode);

    $response = [
        'status' => $status,
        'message' => $message
    ];

    if ($data !== []) {
        $response['data'] = $data;
    }

    echo json_encode(
        $response,
        JSON_UNESCAPED_UNICODE
        | JSON_UNESCAPED_SLASHES
        | JSON_INVALID_UTF8_SUBSTITUTE
    );

    exit;
}

/**
 * Safely decode JSON into an array.
 */
function verifyDecodeJson(string $json): ?array
{
    $decoded = json_decode($json, true);

    return (
        json_last_error() === JSON_ERROR_NONE
        && is_array($decoded)
    ) ? $decoded : null;
}

function verifyUpdateBookingPaymentStatus(
    mysqli $conn,
    int $bookingId,
    string $paymentStatus,
    string $bookingSource,
    string $bookingStatus
): string {
    $confirmBooking = (
        $paymentStatus === 'paid'
        && $bookingSource === 'online'
        && $bookingStatus === 'pending'
    );

    $stmt = $conn->prepare("
        UPDATE room_bookings
        SET
            payment_status = ?,
            booking_status = IF(? = 1, 'confirmed', booking_status),
            booking_expires_at = IF(? = 1, NULL, booking_expires_at)
        WHERE id = ?
    ");

    if (!$stmt) {
        throw new RuntimeException(
            'Failed to prepare booking payment update.'
        );
    }

    $confirmValue = $confirmBooking ? 1 : 0;
    $stmt->bind_param(
        'siii',
        $paymentStatus,
        $confirmValue,
        $confirmValue,
        $bookingId
    );
    $stmt->execute();
    $stmt->close();

    return $confirmBooking ? 'confirmed' : $bookingStatus;
}

/**
 * Make an authenticated Razorpay API GET request.
 *
 * Returns:
 * [HTTP status code, decoded response, cURL error]
 */
function verifyRazorpayGet(
    string $url,
    string $keyId,
    string $keySecret
): array {
    if (!function_exists('curl_init')) {
        throw new RuntimeException(
            'PHP cURL extension is not enabled.'
        );
    }

    $ch = curl_init($url);

    if ($ch === false) {
        throw new RuntimeException(
            'Unable to initialize Razorpay request.'
        );
    }

    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPAUTH => CURLAUTH_BASIC,
        CURLOPT_USERPWD => $keyId . ':' . $keySecret,

        CURLOPT_HTTPHEADER => [
            'Accept: application/json',
            'User-Agent: SM-GROUPS-Payment-Verification/1.0'
        ],

        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30,

        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,

        CURLOPT_FOLLOWLOCATION => false
    ]);

    $rawResponse = curl_exec($ch);
    $curlError = curl_error($ch);
    $curlErrno = curl_errno($ch);
    $httpCode = (int) curl_getinfo(
        $ch,
        CURLINFO_HTTP_CODE
    );

    curl_close($ch);

    if ($rawResponse === false || $curlErrno !== 0) {
        error_log(
            'SM GROUPS Razorpay cURL error: ' . $curlError
        );

        throw new RuntimeException(
            'Unable to connect to Razorpay.'
        );
    }

    $decoded = verifyDecodeJson((string) $rawResponse);

    if ($decoded === null) {
        throw new RuntimeException(
            'Razorpay returned an invalid response.'
        );
    }

    return [
        $httpCode,
        $decoded,
        $curlError
    ];
}

/**
 * Validate database connection.
 */
if (!isset($conn) || !($conn instanceof mysqli)) {
    error_log(
        'SM GROUPS verify.php: database connection is unavailable.'
    );

    verifyJsonResponse(
        500,
        false,
        'Database connection is unavailable.'
    );
}

mysqli_report(
    MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT
);

$conn->set_charset('utf8mb4');

/**
 * Customer authentication.
 */
try {
    $user = requireCustomer();
} catch (Throwable $e) {
    error_log(
        'SM GROUPS verify.php authentication error: '
        . $e->getMessage()
    );

    verifyJsonResponse(
        401,
        false,
        'Authentication failed. Please log in again.'
    );
}

$customerId = filter_var(
    $user['sub'] ?? null,
    FILTER_VALIDATE_INT,
    [
        'options' => [
            'min_range' => 1
        ]
    ]
);

if ($customerId === false || $customerId === null) {
    verifyJsonResponse(
        401,
        false,
        'Invalid customer information.'
    );
}

$customerId = (int) $customerId;

/**
 * Read and validate JSON request body.
 */
$rawBody = file_get_contents('php://input');

if ($rawBody === false || trim($rawBody) === '') {
    verifyJsonResponse(
        400,
        false,
        'Request body is required.'
    );
}

if (strlen($rawBody) > 16384) {
    verifyJsonResponse(
        413,
        false,
        'Request body is too large.'
    );
}

$data = verifyDecodeJson($rawBody);

if ($data === null || array_is_list($data)) {
    verifyJsonResponse(
        400,
        false,
        'Invalid JSON object.'
    );
}

/**
 * Allow only the required request fields.
 */
$allowedFields = [
    'booking_id',
    'razorpay_order_id',
    'razorpay_payment_id',
    'razorpay_signature'
];

foreach (array_keys($data) as $key) {
    if (!in_array($key, $allowedFields, true)) {
        verifyJsonResponse(
            400,
            false,
            'Unknown field: ' . (string) $key
        );
    }
}

foreach ($allowedFields as $field) {
    if (
        !array_key_exists($field, $data)
        || !is_scalar($data[$field])
    ) {
        verifyJsonResponse(
            400,
            false,
            $field . ' is required and must be a scalar value.'
        );
    }
}

/**
 * Validate booking ID.
 */
$bookingIdRaw = (string) $data['booking_id'];

if (!preg_match('/^[1-9][0-9]{0,18}$/', $bookingIdRaw)) {
    verifyJsonResponse(
        422,
        false,
        'booking_id must be a positive integer.'
    );
}

$bookingId = filter_var(
    $bookingIdRaw,
    FILTER_VALIDATE_INT,
    [
        'options' => [
            'min_range' => 1
        ]
    ]
);

if ($bookingId === false || $bookingId === null) {
    verifyJsonResponse(
        422,
        false,
        'booking_id is outside the supported range.'
    );
}

$bookingId = (int) $bookingId;

/**
 * Validate Razorpay order ID.
 */
$razorpayOrderId = trim(
    (string) $data['razorpay_order_id']
);

if (
    $razorpayOrderId === ''
    || strlen($razorpayOrderId) > 150
    || !preg_match(
        '/^order_[A-Za-z0-9]+$/',
        $razorpayOrderId
    )
) {
    verifyJsonResponse(
        422,
        false,
        'Invalid razorpay_order_id format.'
    );
}

/**
 * Validate Razorpay payment ID.
 */
$razorpayPaymentId = trim(
    (string) $data['razorpay_payment_id']
);

if (
    $razorpayPaymentId === ''
    || strlen($razorpayPaymentId) > 150
    || !preg_match(
        '/^pay_[A-Za-z0-9]+$/',
        $razorpayPaymentId
    )
) {
    verifyJsonResponse(
        422,
        false,
        'Invalid razorpay_payment_id format.'
    );
}

/**
 * Validate Razorpay signature.
 */
$razorpaySignature = trim(
    (string) $data['razorpay_signature']
);

if (
    !preg_match(
        '/^[a-fA-F0-9]{64}$/',
        $razorpaySignature
    )
) {
    verifyJsonResponse(
        422,
        false,
        'Invalid razorpay_signature format.'
    );
}

/**
 * Load Razorpay credentials from environment configuration.
 */
$razorpayKeyId = trim(
    (string) (
        $_ENV['RAZORPAY_KEY_ID']
        ?? getenv('RAZORPAY_KEY_ID')
        ?: ''
    )
);

$razorpayKeySecret = trim(
    (string) (
        $_ENV['RAZORPAY_KEY_SECRET']
        ?? getenv('RAZORPAY_KEY_SECRET')
        ?: ''
    )
);

$currency = strtoupper(
    trim(
        (string) (
            $_ENV['RAZORPAY_CURRENCY']
            ?? getenv('RAZORPAY_CURRENCY')
            ?: 'INR'
        )
    )
);

if (
    $razorpayKeyId === ''
    || $razorpayKeySecret === ''
) {
    error_log(
        'SM GROUPS verify.php: Razorpay key configuration is missing.'
    );

    verifyJsonResponse(
        500,
        false,
        'Razorpay configuration is missing.'
    );
}

if ($currency !== 'INR') {
    error_log(
        'SM GROUPS verify.php: unsupported configured currency: '
        . $currency
    );

    verifyJsonResponse(
        500,
        false,
        'Only INR payments are supported.'
    );
}

/**
 * Verify Razorpay callback signature.
 *
 * Signature format:
 * HMAC-SHA256(order_id|payment_id, key_secret)
 *
 * Do not mark the payment failed merely because a callback signature
 * is invalid. The gateway may independently have captured the payment.
 */
$signaturePayload =
    $razorpayOrderId . '|' . $razorpayPaymentId;

$expectedSignature = hash_hmac(
    'sha256',
    $signaturePayload,
    $razorpayKeySecret
);

if (
    !hash_equals(
        strtolower($expectedSignature),
        strtolower($razorpaySignature)
    )
) {
    error_log(
        'SM GROUPS verify.php: invalid callback signature for order '
        . $razorpayOrderId
        . ', booking '
        . $bookingId
    );

    verifyJsonResponse(
        400,
        false,
        'Payment signature verification failed.'
    );
}

/**
 * Query Razorpay independently.
 *
 * Do not mark the database payment as captured until gateway payment ID,
 * order ID, amount, currency and payment status have been validated.
 */
try {
    [
        $gatewayHttpCode,
        $gatewayPayment,
        $unusedCurlError
    ] = verifyRazorpayGet(
        'https://api.razorpay.com/v1/payments/'
        . rawurlencode($razorpayPaymentId),
        $razorpayKeyId,
        $razorpayKeySecret
    );
} catch (Throwable $e) {
    error_log(
        'SM GROUPS verify.php Razorpay API error: '
        . $e->getMessage()
    );

    verifyJsonResponse(
        502,
        false,
        'Unable to verify payment with Razorpay. Please retry.'
    );
}

/**
 * Validate Razorpay API response status.
 */
if (
    $gatewayHttpCode < 200
    || $gatewayHttpCode >= 300
) {
    $gatewayError = (string) (
        $gatewayPayment['error']['description']
        ?? $gatewayPayment['error']['reason']
        ?? ''
    );

    error_log(
        'SM GROUPS verify.php Razorpay HTTP '
        . $gatewayHttpCode
        . (
            $gatewayError !== ''
                ? ': ' . $gatewayError
                : ''
        )
    );

    verifyJsonResponse(
        502,
        false,
        'Razorpay could not confirm this payment.'
    );
}

/**
 * Extract gateway payment information.
 */
$gatewayPaymentId = $gatewayPayment['id'] ?? null;
$gatewayOrderId = $gatewayPayment['order_id'] ?? null;
$gatewayAmount = $gatewayPayment['amount'] ?? null;

$gatewayCurrency = strtoupper(
    (string) ($gatewayPayment['currency'] ?? '')
);

$gatewayStatus = strtolower(
    (string) ($gatewayPayment['status'] ?? '')
);

$paymentMethod = $gatewayPayment['method'] ?? null;

/**
 * Validate payment ID against the actual gateway response.
 *
 * This compares the requested ID with the ID returned by Razorpay,
 * rather than comparing a variable with itself.
 */
if (
    !is_string($gatewayPaymentId)
    || $gatewayPaymentId === ''
    || !hash_equals(
        $razorpayPaymentId,
        $gatewayPaymentId
    )
) {
    verifyJsonResponse(
        409,
        false,
        'Razorpay payment ID does not match.'
    );
}

/**
 * Validate order ID against the actual gateway response.
 */
if (
    !is_string($gatewayOrderId)
    || $gatewayOrderId === ''
    || !hash_equals(
        $razorpayOrderId,
        $gatewayOrderId
    )
) {
    verifyJsonResponse(
        409,
        false,
        'Razorpay order ID does not match this payment.'
    );
}

/**
 * Validate gateway amount in paise.
 */
if (
    !is_int($gatewayAmount)
    && !(
        is_string($gatewayAmount)
        && ctype_digit($gatewayAmount)
    )
) {
    verifyJsonResponse(
        502,
        false,
        'Razorpay returned an invalid payment amount.'
    );
}

$gatewayAmount = (int) $gatewayAmount;

if ($gatewayAmount <= 0) {
    verifyJsonResponse(
        502,
        false,
        'Razorpay returned an invalid payment amount.'
    );
}

/**
 * Validate gateway currency.
 */
if ($gatewayCurrency !== $currency) {
    verifyJsonResponse(
        409,
        false,
        'Payment currency does not match.'
    );
}

/**
 * Validate payment method.
 */
if (
    $paymentMethod !== null
    && !is_string($paymentMethod)
) {
    $paymentMethod = null;
}

if (is_string($paymentMethod)) {
    $paymentMethod = substr(
        $paymentMethod,
        0,
        50
    );
}

/**
 * Encode the gateway response for database storage.
 */
$gatewayResponseJson = json_encode(
    $gatewayPayment,
    JSON_UNESCAPED_UNICODE
    | JSON_UNESCAPED_SLASHES
    | JSON_INVALID_UTF8_SUBSTITUTE
);

if ($gatewayResponseJson === false) {
    verifyJsonResponse(
        502,
        false,
        'Unable to process Razorpay response.'
    );
}

/**
 * Begin transaction only after gateway validation.
 *
 * Booking and payment rows are locked to avoid duplicate concurrent
 * verification requests.
 */
$transactionStarted = false;

try {
    $conn->begin_transaction();
    $transactionStarted = true;

    /**
     * Fetch booking and lock the row.
     */
    $bookingSql = "
        SELECT
            rb.id,
            rb.booking_reference,
            rb.customer_id,
            rb.total_amount,
            rb.payment_status,
            rb.booking_status,
            rb.booking_source
        FROM room_bookings rb
        WHERE rb.id = ?
        FOR UPDATE
    ";

    $bookingStmt = $conn->prepare($bookingSql);

    $bookingStmt->bind_param(
        'i',
        $bookingId
    );

    $bookingStmt->execute();

    $booking = $bookingStmt
        ->get_result()
        ->fetch_assoc();

    $bookingStmt->close();

    if (!$booking) {
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            404,
            false,
            'Booking not found.'
        );
    }

    /**
     * Verify booking ownership.
     */
    if (
        (int) $booking['customer_id']
        !== $customerId
    ) {
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            403,
            false,
            'You are not allowed to verify payment for this booking.'
        );
    }

    /**
     * Prevent payment verification for terminal booking states.
     */
    if (
        in_array(
            (string) $booking['booking_status'],
            [
                'cancelled',
                'checked_out',
                'no_show'
            ],
            true
        )
    ) {
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            409,
            false,
            'Payment cannot be verified for the current booking status.'
        );
    }

    /**
     * Fetch the payment associated with this booking and Razorpay order.
     */
    $paymentSql = "
        SELECT
            id,
            booking_id,
            payment_gateway,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
            amount,
            currency,
            payment_status,
            payment_method,
            gateway_response,
            paid_at,
            created_at,
            updated_at
        FROM payments
        WHERE booking_id = ?
          AND razorpay_order_id = ?
          AND payment_gateway = 'razorpay'
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE
    ";

    $paymentStmt = $conn->prepare($paymentSql);

    $paymentStmt->bind_param(
        'is',
        $bookingId,
        $razorpayOrderId
    );

    $paymentStmt->execute();

    $payment = $paymentStmt
        ->get_result()
        ->fetch_assoc();

    $paymentStmt->close();

    if (!$payment) {
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            404,
            false,
            'Payment order was not found for this booking.'
        );
    }

    /**
     * Convert stored INR amount to integer paise.
     * Avoid floating-point comparisons for payment verification.
     */
    $dbAmount = (string) $payment['amount'];

    if (
        !preg_match(
            '/^\d+(?:\.\d{1,2})?$/',
            $dbAmount
        )
    ) {
        throw new RuntimeException(
            'Invalid amount stored for payment ID '
            . (int) $payment['id']
        );
    }

    $amountParts = explode(
        '.',
        $dbAmount,
        2
    );

    $whole = (int) $amountParts[0];

    $fraction = str_pad(
        $amountParts[1] ?? '0',
        2,
        '0'
    );

    $expectedPaise =
        ($whole * 100)
        + (int) substr($fraction, 0, 2);

    if ($expectedPaise <= 0) {
        throw new RuntimeException(
            'Non-positive payment amount stored for payment ID '
            . (int) $payment['id']
        );
    }

    /**
     * Compare the actual Razorpay amount with the stored payment amount.
     */
    if ($gatewayAmount !== $expectedPaise) {
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            409,
            false,
            'Payment amount does not match the stored payment order.'
        );
    }

    /**
     * Verify stored payment currency.
     */
    if (
        strtoupper((string) $payment['currency'])
        !== $currency
    ) {
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            409,
            false,
            'Stored payment currency does not match.'
        );
    }

    $paymentStatus = strtolower(
        (string) $payment['payment_status']
    );

    /**
     * A refunded payment must not be captured again.
     */
    if ($paymentStatus === 'refunded') {
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            409,
            false,
            'This payment has already been refunded.'
        );
    }

    /**
     * Idempotent success.
     *
     * If this exact payment was already captured, return the existing
     * successful result without recording a second capture.
     */
    if ($paymentStatus === 'captured') {
        if (
            !empty($payment['razorpay_payment_id'])
            && hash_equals(
                (string) $payment['razorpay_payment_id'],
                $razorpayPaymentId
            )
        ) {
            $sumStmt = $conn->prepare("
                SELECT
                    COALESCE(SUM(amount), 0) AS total_paid
                FROM payments
                WHERE booking_id = ?
                  AND payment_status = 'captured'
            ");

            $sumStmt->bind_param(
                'i',
                $bookingId
            );

            $sumStmt->execute();

            $sumRow = $sumStmt
                ->get_result()
                ->fetch_assoc();

            $sumStmt->close();

            $totalPaid = round(
                (float) ($sumRow['total_paid'] ?? 0),
                2
            );

            $bookingTotal = round(
                (float) $booking['total_amount'],
                2
            );

            $bookingPaymentStatus =
                $totalPaid >= ($bookingTotal - 0.009)
                    ? 'paid'
                    : (
                        $totalPaid > 0
                            ? 'partial'
                            : 'pending'
                    );

            $bookingStatus = verifyUpdateBookingPaymentStatus(
                $conn,
                $bookingId,
                $bookingPaymentStatus,
                (string) $booking['booking_source'],
                (string) $booking['booking_status']
            );

            $conn->commit();
            $transactionStarted = false;

            if ($bookingPaymentStatus === 'paid' && $bookingStatus === 'confirmed') {
                sendConfirmedBookingNotifications($conn, $bookingId);
            }

            verifyJsonResponse(
                200,
                true,
                'Payment has already been verified.',
                [
                    'payment_id' => (int) $payment['id'],
                    'booking_id' => $bookingId,
                    'booking_reference' =>
                        (string) $booking['booking_reference'],
                    'razorpay_order_id' => $razorpayOrderId,
                    'razorpay_payment_id' => $razorpayPaymentId,
                    'amount' => round(
                        $expectedPaise / 100,
                        2
                    ),
                    'amount_in_paise' => $expectedPaise,
                    'currency' => $currency,
                    'payment_status' => 'captured',
                    'razorpay_status' => $gatewayStatus,
                    'booking_payment_status' =>
                        $bookingPaymentStatus,
                    'booking_status' => $bookingStatus,
                    'total_booking_amount' => $bookingTotal,
                    'total_paid_amount' => $totalPaid,
                    'outstanding_amount' => max(
                        0,
                        round(
                            $bookingTotal - $totalPaid,
                            2
                        )
                    ),
                    'payment_method' =>
                        $payment['payment_method']
                ]
            );
        }

        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            409,
            false,
            'This order is already associated with a different payment.'
        );
    }

    /**
     * Handle gateway statuses other than captured.
     */
    if ($gatewayStatus !== 'captured') {

        /**
         * Authorized does not mean captured.
         * Keep the payment authorized and allow later reconciliation.
         */
        if ($gatewayStatus === 'authorized') {
            $updateAuthorized = $conn->prepare("
                UPDATE payments
                SET
                    razorpay_payment_id = ?,
                    razorpay_signature = ?,
                    payment_method = ?,
                    gateway_response = ?,
                    payment_status = 'authorized'
                WHERE id = ?
                  AND payment_status <> 'captured'
                  AND payment_status <> 'refunded'
            ");

            $paymentRecordId = (int) $payment['id'];

            $updateAuthorized->bind_param(
                'ssssi',
                $razorpayPaymentId,
                $razorpaySignature,
                $paymentMethod,
                $gatewayResponseJson,
                $paymentRecordId
            );

            $updateAuthorized->execute();
            $updateAuthorized->close();

            $conn->commit();
            $transactionStarted = false;

            verifyJsonResponse(
                202,
                true,
                'Payment is authorized but not captured yet.',
                [
                    'payment_id' => $paymentRecordId,
                    'booking_id' => $bookingId,
                    'booking_reference' =>
                        (string) $booking['booking_reference'],
                    'razorpay_order_id' => $razorpayOrderId,
                    'razorpay_payment_id' => $razorpayPaymentId,
                    'amount' => round(
                        $expectedPaise / 100,
                        2
                    ),
                    'currency' => $currency,
                    'payment_status' => 'authorized',
                    'razorpay_status' => 'authorized'
                ]
            );
        }

        /**
         * Only a gateway-reported failed payment is recorded as failed.
         * Do not mark captured payments as failed.
         */
        if ($gatewayStatus === 'failed') {
            $updateFailed = $conn->prepare("
                UPDATE payments
                SET
                    razorpay_payment_id = ?,
                    razorpay_signature = ?,
                    payment_method = ?,
                    gateway_response = ?,
                    payment_status = 'failed'
                WHERE id = ?
                  AND payment_status <> 'captured'
                  AND payment_status <> 'refunded'
            ");

            $paymentRecordId = (int) $payment['id'];

            $updateFailed->bind_param(
                'ssssi',
                $razorpayPaymentId,
                $razorpaySignature,
                $paymentMethod,
                $gatewayResponseJson,
                $paymentRecordId
            );

            $updateFailed->execute();
            $updateFailed->close();

            /**
             * Recalculate successful payments for this booking.
             */
            $sumStmt = $conn->prepare("
                SELECT
                    COALESCE(SUM(amount), 0) AS total_paid
                FROM payments
                WHERE booking_id = ?
                  AND payment_status = 'captured'
            ");

            $sumStmt->bind_param(
                'i',
                $bookingId
            );

            $sumStmt->execute();

            $sumRow = $sumStmt
                ->get_result()
                ->fetch_assoc();

            $sumStmt->close();

            $totalPaid = round(
                (float) ($sumRow['total_paid'] ?? 0),
                2
            );

            $bookingPaymentStatus = $totalPaid > 0
                ? (
                    $totalPaid >= (
                        (float) $booking['total_amount'] - 0.009
                    )
                        ? 'paid'
                        : 'partial'
                )
                : 'failed';

            $bookingStatus = verifyUpdateBookingPaymentStatus(
                $conn,
                $bookingId,
                $bookingPaymentStatus,
                (string) $booking['booking_source'],
                (string) $booking['booking_status']
            );

            /**
             * Record failed payment activity.
             */
            $logAction = 'razorpay_payment_failed';

            $logDescription =
                'Razorpay reported that the payment was not successful.';

            $logStmt = $conn->prepare("
                INSERT INTO booking_activity_logs
                    (
                        booking_id,
                        action,
                        description,
                        performed_by_admin_id
                    )
                VALUES (?, ?, ?, NULL)
            ");

            $logStmt->bind_param(
                'iss',
                $bookingId,
                $logAction,
                $logDescription
            );

            $logStmt->execute();
            $logStmt->close();

            $conn->commit();
            $transactionStarted = false;

            verifyJsonResponse(
                409,
                false,
                'Razorpay payment was not captured.',
                [
                    'booking_id' => $bookingId,
                    'razorpay_order_id' => $razorpayOrderId,
                    'razorpay_payment_id' => $razorpayPaymentId,
                    'razorpay_status' => $gatewayStatus,
                    'booking_payment_status' =>
                        $bookingPaymentStatus,
                    'booking_status' => $bookingStatus
                ]
            );
        }

        /**
         * Pending or other gateway statuses are not successful payments.
         * Leave the stored payment state unchanged and allow a retry.
         */
        $conn->rollback();
        $transactionStarted = false;

        verifyJsonResponse(
            409,
            false,
            'Payment is not captured yet. Please retry verification later.',
            [
                'razorpay_status' => $gatewayStatus
            ]
        );
    }

    /**
     * Gateway confirms capture.
     *
     * Persist captured state and recompute aggregate booking payment
     * status from captured payment rows only.
     */
    $paymentRecordId = (int) $payment['id'];

    $updateCaptured = $conn->prepare("
        UPDATE payments
        SET
            razorpay_payment_id = ?,
            razorpay_signature = ?,
            payment_method = ?,
            gateway_response = ?,
            payment_status = 'captured',
            paid_at = COALESCE(
                paid_at,
                CURRENT_TIMESTAMP
            )
        WHERE id = ?
          AND payment_status <> 'refunded'
    ");

    $updateCaptured->bind_param(
        'ssssi',
        $razorpayPaymentId,
        $razorpaySignature,
        $paymentMethod,
        $gatewayResponseJson,
        $paymentRecordId
    );

    $updateCaptured->execute();

    if ($updateCaptured->affected_rows < 0) {
        $updateCaptured->close();

        throw new RuntimeException(
            'Failed to update captured payment record.'
        );
    }

    $updateCaptured->close();

    /**
     * Recalculate total captured payments.
     */
    $sumStmt = $conn->prepare("
        SELECT
            COALESCE(SUM(amount), 0) AS total_paid
        FROM payments
        WHERE booking_id = ?
          AND payment_status = 'captured'
    ");

    $sumStmt->bind_param(
        'i',
        $bookingId
    );

    $sumStmt->execute();

    $sumRow = $sumStmt
        ->get_result()
        ->fetch_assoc();

    $sumStmt->close();

    $totalPaid = round(
        (float) ($sumRow['total_paid'] ?? 0),
        2
    );

    $bookingTotal = round(
        (float) $booking['total_amount'],
        2
    );

    if (
        !is_finite($bookingTotal)
        || $bookingTotal <= 0
    ) {
        throw new RuntimeException(
            'Invalid booking total for booking ID '
            . $bookingId
        );
    }

    /**
     * Update booking payment status.
     */
    if ($totalPaid >= ($bookingTotal - 0.009)) {
        $bookingPaymentStatus = 'paid';
    } elseif ($totalPaid > 0) {
        $bookingPaymentStatus = 'partial';
    } else {
        $bookingPaymentStatus = 'pending';
    }

    $bookingStatus = verifyUpdateBookingPaymentStatus(
        $conn,
        $bookingId,
        $bookingPaymentStatus,
        (string) $booking['booking_source'],
        (string) $booking['booking_status']
    );

    /**
     * Insert successful verification activity log.
     */
    $activityAction = 'razorpay_payment_verified';

    $activityDescription =
        'Razorpay payment captured and verified successfully. '
        . 'Payment ID: '
        . $paymentRecordId;

    $activityStmt = $conn->prepare("
        INSERT INTO booking_activity_logs
            (
                booking_id,
                action,
                description,
                performed_by_admin_id
            )
        VALUES (?, ?, ?, NULL)
    ");

    $activityStmt->bind_param(
        'iss',
        $bookingId,
        $activityAction,
        $activityDescription
    );

    $activityStmt->execute();

    $activityLogId = (int) $activityStmt->insert_id;

    $activityStmt->close();

    /**
     * Commit database changes.
     */
    $conn->commit();
    $transactionStarted = false;

    if ($bookingPaymentStatus === 'paid' && $bookingStatus === 'confirmed') {
        sendConfirmedBookingNotifications($conn, $bookingId);
    }

    /**
     * Return successful verification response.
     */
    verifyJsonResponse(
        200,
        true,
        'Payment verified successfully.',
        [
            'payment_id' => $paymentRecordId,
            'booking_id' => $bookingId,
            'booking_reference' =>
                (string) $booking['booking_reference'],
            'razorpay_order_id' => $razorpayOrderId,
            'razorpay_payment_id' => $razorpayPaymentId,
            'amount' => round(
                $expectedPaise / 100,
                2
            ),
            'amount_in_paise' => $expectedPaise,
            'currency' => $currency,
            'payment_status' => 'captured',
            'razorpay_status' => 'captured',
            'booking_payment_status' =>
                $bookingPaymentStatus,
            'booking_status' => $bookingStatus,
            'total_booking_amount' => $bookingTotal,
            'total_paid_amount' => $totalPaid,
            'outstanding_amount' => max(
                0,
                round(
                    $bookingTotal - $totalPaid,
                    2
                )
            ),
            'payment_method' => $paymentMethod,
            'paid_at' => date('Y-m-d H:i:s'),
            'activity_log_id' => $activityLogId
        ]
    );

} catch (Throwable $e) {

    /**
     * Roll back only if a transaction is still active.
     */
    if ($transactionStarted) {
        try {
            $conn->rollback();
        } catch (Throwable $rollbackError) {
            error_log(
                'SM GROUPS verify.php rollback error: '
                . $rollbackError->getMessage()
            );
        }
    }

    error_log(
        'SM GROUPS Razorpay payment verification error: '
        . $e->getMessage()
    );

    verifyJsonResponse(
        500,
        false,
        'Unable to verify payment. Please try again.'
    );
}