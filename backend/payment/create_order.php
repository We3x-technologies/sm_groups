
<?php

header("Content-Type: application/json; charset=utf-8");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

/*
|--------------------------------------------------------------------------
| CORS / HTTP METHOD
|--------------------------------------------------------------------------
*/

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'status' => false,
        'message' => 'Only POST method is allowed.'
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';

/*
|--------------------------------------------------------------------------
| Helper Functions
|--------------------------------------------------------------------------
*/

function paymentError($message, $code = 400, $extra = [])
{
    http_response_code($code);

    echo json_encode(
        array_merge([
            'status' => false,
            'message' => $message
        ], $extra),
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;
}

function paymentJsonResponse($data, $code = 200)
{
    http_response_code($code);

    echo json_encode(
        $data,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;
}

function paymentIsValidPositiveInteger($value)
{
    if (
        is_array($value) ||
        is_object($value) ||
        is_bool($value) ||
        $value === null
    ) {
        return false;
    }

    $value = (string) $value;

    if (!preg_match('/^[1-9][0-9]*$/', $value)) {
        return false;
    }

    return filter_var(
        $value,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1]]
    ) !== false;
}

function paymentAmountToPaise($amount)
{
    if (!is_numeric($amount) || !is_finite((float) $amount)) {
        throw new RuntimeException('Invalid payment amount.');
    }

    $amount = (float) $amount;

    if ($amount <= 0) {
        throw new RuntimeException('Payment amount must be positive.');
    }

    if ($amount > (PHP_INT_MAX / 100)) {
        throw new RuntimeException('Payment amount exceeds supported limit.');
    }

    $paise = round($amount * 100);

    if ($paise <= 0 || $paise > PHP_INT_MAX) {
        throw new RuntimeException('Invalid payment amount in paise.');
    }

    if (abs(($amount * 100) - $paise) > 0.000001) {
        throw new RuntimeException(
            'Payment amount has invalid decimal precision.'
        );
    }

    return (int) $paise;
}

function paymentRollbackIfActive($conn, &$transactionActive)
{
    if ($transactionActive) {
        try {
            $conn->rollback();
        } catch (Throwable $rollbackError) {
            error_log(
                'Payment rollback error: ' .
                $rollbackError->getMessage()
            );
        }

        $transactionActive = false;
    }
}

/*
|--------------------------------------------------------------------------
| Authentication
|--------------------------------------------------------------------------
*/

try {
    $user = requireCustomer();
} catch (Throwable $e) {
    paymentError('Customer authentication failed.', 401);
}

$customerId = (int) ($user['sub'] ?? 0);

if ($customerId <= 0) {
    paymentError('Invalid customer information.', 401);
}

/*
|--------------------------------------------------------------------------
| Validate Database Connection
|--------------------------------------------------------------------------
*/

if (!isset($conn) || !($conn instanceof mysqli)) {
    error_log('Payment create order: Invalid database connection.');
    paymentError('Database connection is unavailable.', 500);
}

$conn->set_charset('utf8mb4');

/*
|--------------------------------------------------------------------------
| Read and Validate JSON Request
|--------------------------------------------------------------------------
*/

$rawBody = file_get_contents('php://input');

if ($rawBody === false || trim($rawBody) === '') {
    paymentError('Request body is required.');
}

$data = json_decode($rawBody, true);

if (json_last_error() !== JSON_ERROR_NONE || !is_array($data)) {
    paymentError('Invalid JSON request body.');
}

if (array_is_list($data) || count($data) === 0) {
    paymentError('Request body must be a JSON object.');
}

$allowedFields = ['booking_id'];

foreach ($data as $key => $value) {
    if (!in_array($key, $allowedFields, true)) {
        paymentError("Unknown field: {$key}");
    }
}

if (!array_key_exists('booking_id', $data)) {
    paymentError('booking_id is required.');
}

if (!paymentIsValidPositiveInteger($data['booking_id'])) {
    paymentError('booking_id must be a positive integer.');
}

$bookingId = (int) $data['booking_id'];

/*
|--------------------------------------------------------------------------
| Razorpay Configuration
|--------------------------------------------------------------------------
*/

$requiredRazorpayEnv = [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_CURRENCY'
];

foreach ($requiredRazorpayEnv as $envKey) {
    if (
        !isset($_ENV[$envKey]) ||
        !is_string($_ENV[$envKey]) ||
        trim($_ENV[$envKey]) === ''
    ) {
        error_log('Payment create order: Missing Razorpay configuration.');
        paymentError('Razorpay configuration is missing.', 500);
    }
}

$razorpayKeyId = trim($_ENV['RAZORPAY_KEY_ID']);
$razorpayKeySecret = trim($_ENV['RAZORPAY_KEY_SECRET']);
$razorpayCurrency = strtoupper(trim($_ENV['RAZORPAY_CURRENCY']));

if ($razorpayCurrency !== 'INR') {
    paymentError(
        'Only INR payments are supported for room bookings.',
        500
    );
}

if (
    preg_match('/\s/', $razorpayKeyId) ||
    preg_match('/\s/', $razorpayKeySecret)
) {
    error_log('Payment create order: Invalid Razorpay key configuration.');
    paymentError('Razorpay configuration is invalid.', 500);
}

if (
    !extension_loaded('curl') ||
    !function_exists('curl_init')
) {
    error_log('Payment create order: cURL extension unavailable.');
    paymentError('Payment gateway is temporarily unavailable.', 500);
}

/*
|--------------------------------------------------------------------------
| Transaction State
|--------------------------------------------------------------------------
*/

$transactionActive = false;
$ch = null;

try {
    /*
    |--------------------------------------------------------------------------
    | Begin Transaction
    |--------------------------------------------------------------------------
    */

    $conn->begin_transaction();
    $transactionActive = true;

    /*
    |--------------------------------------------------------------------------
    | Fetch Booking and Customer
    |--------------------------------------------------------------------------
    */

    $bookingSql = "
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
            rb.total_amount,
            rb.payment_status,
            rb.booking_status,
            rb.cancellation_reason,
            c.name AS customer_name,
            c.email AS customer_email,
            c.phone AS customer_phone,
            c.status AS customer_status
        FROM room_bookings rb
        INNER JOIN customers c
            ON c.id = rb.customer_id
        WHERE rb.id = ?
        LIMIT 1
        FOR UPDATE
    ";

    $bookingStmt = $conn->prepare($bookingSql);
    $bookingStmt->bind_param('i', $bookingId);
    $bookingStmt->execute();

    $bookingResult = $bookingStmt->get_result();
    $booking = $bookingResult->fetch_assoc();

    $bookingStmt->close();

    if (!$booking) {
        paymentRollbackIfActive($conn, $transactionActive);
        paymentError('Booking not found.', 404);
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Booking Ownership
    |--------------------------------------------------------------------------
    */

    if ((int) $booking['customer_id'] !== $customerId) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'You are not allowed to make payment for this booking.',
            403
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Customer Account
    |--------------------------------------------------------------------------
    */

    if (($booking['customer_status'] ?? '') !== 'active') {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError('Customer account is not active.', 403);
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Booking Status
    |--------------------------------------------------------------------------
    */

    $allowedBookingStatuses = ['pending', 'confirmed'];

    if (
        !in_array(
            $booking['booking_status'],
            $allowedBookingStatuses,
            true
        )
    ) {
        paymentRollbackIfActive($conn, $transactionActive);

        $bookingStatusMessages = [
            'cancelled' => 'Cancelled bookings cannot be paid.',
            'checked_in' => 'Payment order cannot be created after check-in.',
            'checked_out' => 'Payment order cannot be created for a checked-out booking.',
            'no_show' => 'Payment order cannot be created for a no-show booking.'
        ];

        paymentError(
            $bookingStatusMessages[$booking['booking_status']]
                ?? 'Payment cannot be initiated for the current booking status.',
            409
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Booking Payment Status
    |--------------------------------------------------------------------------
    */

    $bookingPaymentStatus = strtolower(
        trim((string) ($booking['payment_status'] ?? ''))
    );

    if (
        !in_array(
            $bookingPaymentStatus,
            ['pending', 'partial', 'paid'],
            true
        )
    ) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Payment cannot be initiated for the current payment status.',
            409
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Booking Total
    |--------------------------------------------------------------------------
    */

    if (
        !isset($booking['total_amount']) ||
        !is_numeric($booking['total_amount'])
    ) {
        paymentRollbackIfActive($conn, $transactionActive);
        paymentError('Invalid booking amount.', 500);
    }

    $totalAmount = (float) $booking['total_amount'];

    if (!is_finite($totalAmount) || $totalAmount <= 0) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Booking amount must be greater than zero.',
            409
        );
    }

    try {
        $totalAmountPaise = paymentAmountToPaise($totalAmount);
    } catch (Throwable $e) {
        paymentRollbackIfActive($conn, $transactionActive);

        error_log(
            'Payment create order amount validation: ' .
            $e->getMessage()
        );

        paymentError('Invalid booking amount.', 409);
    }

    /*
    |--------------------------------------------------------------------------
    | Calculate Already Captured Amount
    |--------------------------------------------------------------------------
    |
    | payments.payment_status is an ENUM.
    | Successful Razorpay payments use "captured".
    | Do not use "paid" for payments.payment_status.
    |
    */

    $paidSql = "
        SELECT
            COALESCE(SUM(amount), 0) AS paid_amount
        FROM payments
        WHERE booking_id = ?
          AND payment_gateway = 'razorpay'
          AND payment_status = 'captured'
    ";

    $paidStmt = $conn->prepare($paidSql);
    $paidStmt->bind_param('i', $bookingId);
    $paidStmt->execute();

    $paidResult = $paidStmt->get_result();
    $paidRow = $paidResult->fetch_assoc();

    $paidStmt->close();

    $paidAmount = (float) ($paidRow['paid_amount'] ?? 0);

    if (!is_finite($paidAmount) || $paidAmount < 0) {
        paymentRollbackIfActive($conn, $transactionActive);
        paymentError('Invalid existing payment data.', 500);
    }

    if ($paidAmount > $totalAmount + 0.001) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Existing captured amount exceeds booking total. Please contact administrator.',
            409
        );
    }

    $paidAmountPaise = $paidAmount > 0
        ? paymentAmountToPaise($paidAmount)
        : 0;

    if ($paidAmountPaise > $totalAmountPaise) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Existing captured amount exceeds booking total.',
            409
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Calculate Outstanding Amount
    |--------------------------------------------------------------------------
    */

    $outstandingPaise = $totalAmountPaise - $paidAmountPaise;
    $outstandingAmount = round($outstandingPaise / 100, 2);

    /*
    |--------------------------------------------------------------------------
    | Already Fully Paid
    |--------------------------------------------------------------------------
    */

    if ($outstandingPaise <= 0) {
        $updateBookingSql = "
            UPDATE room_bookings
            SET
                payment_status = 'paid',
                booking_status = CASE
                    WHEN booking_source = 'online'
                        AND booking_status = 'pending'
                    THEN 'confirmed'
                    ELSE booking_status
                END,
                booking_expires_at = CASE
                    WHEN booking_source = 'online'
                        AND booking_status IN ('pending', 'confirmed')
                    THEN NULL
                    ELSE booking_expires_at
                END
            WHERE id = ?
        ";

        $updateStmt = $conn->prepare($updateBookingSql);
        $updateStmt->bind_param('i', $bookingId);
        $updateStmt->execute();
        $updateStmt->close();

        $conn->commit();
        $transactionActive = false;

        paymentError('This booking is already fully paid.', 409);
    }

    /*
    |--------------------------------------------------------------------------
    | Check Existing Open Razorpay Orders
    |--------------------------------------------------------------------------
    |
    | "created" is the valid initial payment status in the payments ENUM.
    | "authorized" must be reconciled before another order is created.
    | Empty legacy statuses are not trusted or silently treated as pending.
    |
    */

    $existingOrderSql = "
        SELECT
            id,
            razorpay_order_id,
            amount,
            currency,
            payment_status,
            created_at
        FROM payments
        WHERE booking_id = ?
          AND payment_gateway = 'razorpay'
          AND razorpay_order_id IS NOT NULL
          AND razorpay_order_id != ''
          AND payment_status IN ('created', 'authorized')
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE
    ";

    $existingStmt = $conn->prepare($existingOrderSql);
    $existingStmt->bind_param('i', $bookingId);
    $existingStmt->execute();

    $existingResult = $existingStmt->get_result();
    $existingOrder = $existingResult->fetch_assoc();

    $existingStmt->close();

    if ($existingOrder) {
        $existingOrderId = trim(
            (string) ($existingOrder['razorpay_order_id'] ?? '')
        );

        $existingCurrency = strtoupper(
            trim((string) ($existingOrder['currency'] ?? ''))
        );

        $existingStatus = strtolower(
            trim((string) ($existingOrder['payment_status'] ?? ''))
        );

        try {
            $existingAmountPaise = paymentAmountToPaise(
                $existingOrder['amount'] ?? 0
            );
        } catch (Throwable $e) {
            paymentRollbackIfActive($conn, $transactionActive);

            error_log(
                'Payment create order: Invalid existing order amount.'
            );

            paymentError(
                'An existing payment order has invalid data. Please contact support.',
                409
            );
        }

        if (
            $existingOrderId === '' ||
            !preg_match('/^order_[A-Za-z0-9]+$/', $existingOrderId)
        ) {
            paymentRollbackIfActive($conn, $transactionActive);

            paymentError(
                'An existing payment order is invalid. Please contact support.',
                409
            );
        }

        /*
         * Authorized payments must be verified/reconciled by the
         * verification endpoint or webhook before creating another order.
         */

        if ($existingStatus === 'authorized') {
            paymentRollbackIfActive($conn, $transactionActive);

            paymentError(
                'An existing payment is authorized. Verify its status before retrying.',
                409
            );
        }

        if (
            $existingAmountPaise === $outstandingPaise &&
            $existingCurrency === $razorpayCurrency
        ) {
            $conn->commit();
            $transactionActive = false;

            paymentJsonResponse([
                'status' => true,
                'message' => 'An existing payment order is already available.',
                'data' => [
                    'payment_id' => (int) $existingOrder['id'],
                    'booking_id' => $bookingId,
                    'booking_reference' => $booking['booking_reference'],
                    'razorpay_order_id' => $existingOrderId,
                    'razorpay_key_id' => $razorpayKeyId,
                    'amount' => $outstandingAmount,
                    'amount_in_paise' => $outstandingPaise,
                    'currency' => $razorpayCurrency,
                    'payment_status' => $existingStatus,
                    'paid_amount' => $paidAmount,
                    'outstanding_amount' => $outstandingAmount
                ]
            ], 200);
        }

        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'A previous payment order exists with a different amount. Verify its status before retrying.',
            409
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Check Legacy Empty Status Records
    |--------------------------------------------------------------------------
    |
    | A blank status may represent an old or inconsistent record.
    | Do not silently create another order until it is reconciled.
    |
    */

    $legacyOrderSql = "
        SELECT id, razorpay_order_id
        FROM payments
        WHERE booking_id = ?
          AND payment_gateway = 'razorpay'
          AND razorpay_order_id IS NOT NULL
          AND razorpay_order_id != ''
          AND (
              payment_status IS NULL
              OR TRIM(payment_status) = ''
          )
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE
    ";

    $legacyStmt = $conn->prepare($legacyOrderSql);
    $legacyStmt->bind_param('i', $bookingId);
    $legacyStmt->execute();

    $legacyResult = $legacyStmt->get_result();
    $legacyOrder = $legacyResult->fetch_assoc();

    $legacyStmt->close();

    if ($legacyOrder) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'A previous payment order has an invalid status. Verify it with Razorpay before retrying.',
            409
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Prepare Razorpay Order Payload
    |--------------------------------------------------------------------------
    */

    $razorpayAmount = $outstandingPaise;

    if ($razorpayAmount <= 0) {
        paymentRollbackIfActive($conn, $transactionActive);
        paymentError('Invalid payment amount.', 409);
    }

    $bookingReference = trim(
        (string) ($booking['booking_reference'] ?? '')
    );

    if ($bookingReference === '') {
        paymentRollbackIfActive($conn, $transactionActive);
        paymentError('Booking reference is missing.', 500);
    }

    $receipt = 'SMG-' . $bookingReference;

    if (strlen($receipt) > 40) {
        $receipt = substr($receipt, 0, 40);
    }

    $razorpayPayload = [
        'amount' => $razorpayAmount,
        'currency' => $razorpayCurrency,
        'receipt' => $receipt,
        'notes' => [
            'booking_id' => (string) $bookingId,
            'booking_reference' => $bookingReference,
            'customer_id' => (string) $customerId
        ]
    ];

    $payloadJson = json_encode(
        $razorpayPayload,
        JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
    );

    /*
    |--------------------------------------------------------------------------
    | Create Razorpay Order
    |--------------------------------------------------------------------------
    */

    $ch = curl_init('https://api.razorpay.com/v1/orders');

    if ($ch === false) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Failed to initialize payment gateway.',
            500
        );
    }

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPAUTH => CURLAUTH_BASIC,
        CURLOPT_USERPWD => $razorpayKeyId . ':' . $razorpayKeySecret,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: application/json'
        ],
        CURLOPT_POSTFIELDS => $payloadJson,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2
    ]);

    $razorpayResponse = curl_exec($ch);
    $curlErrorNo = curl_errno($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);

    curl_close($ch);
    $ch = null;

    if ($razorpayResponse === false || $curlErrorNo !== 0) {
        paymentRollbackIfActive($conn, $transactionActive);

        error_log(
            'Razorpay create order network error. Booking ID: ' .
            $bookingId .
            '; cURL error number: ' . $curlErrorNo .
            '; error: ' . $curlError
        );

        paymentError(
            'Unable to confirm the payment order with Razorpay. Check payment status before retrying.',
            502
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Decode Razorpay Response
    |--------------------------------------------------------------------------
    */

    $razorpayData = json_decode($razorpayResponse, true);

    if (
        json_last_error() !== JSON_ERROR_NONE ||
        !is_array($razorpayData)
    ) {
        paymentRollbackIfActive($conn, $transactionActive);

        error_log(
            'Razorpay returned invalid JSON. Booking ID: ' .
            $bookingId .
            '; HTTP code: ' . $httpCode
        );

        paymentError(
            'Invalid response received from Razorpay.',
            502
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Handle Razorpay API Failure
    |--------------------------------------------------------------------------
    */

    if ($httpCode < 200 || $httpCode >= 300) {
        paymentRollbackIfActive($conn, $transactionActive);

        $gatewayMessage =
            $razorpayData['error']['description']
            ?? $razorpayData['error']['reason']
            ?? 'Razorpay order creation failed.';

        error_log(
            'Razorpay order creation failed. Booking ID: ' .
            $bookingId .
            '; HTTP code: ' . $httpCode .
            '; gateway message: ' .
            substr((string) $gatewayMessage, 0, 500)
        );

        paymentError(
            'Razorpay order creation failed. Please try again.',
            502
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Razorpay Order Response
    |--------------------------------------------------------------------------
    */

    $razorpayOrderId = $razorpayData['id'] ?? null;
    $returnedAmount = $razorpayData['amount'] ?? null;
    $returnedCurrency = $razorpayData['currency'] ?? null;
    $returnedReceipt = $razorpayData['receipt'] ?? null;
    $returnedStatus = $razorpayData['status'] ?? null;

    if (
        !is_string($razorpayOrderId) ||
        !preg_match('/^order_[A-Za-z0-9]+$/', $razorpayOrderId)
    ) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Razorpay did not return a valid order ID.',
            502
        );
    }

    if (
        !is_int($returnedAmount) &&
        !(
            is_string($returnedAmount) &&
            ctype_digit($returnedAmount)
        )
    ) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Razorpay returned an invalid order amount.',
            502
        );
    }

    if ((int) $returnedAmount !== $razorpayAmount) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Razorpay returned an invalid order amount.',
            502
        );
    }

    if (
        !is_string($returnedCurrency) ||
        strtoupper($returnedCurrency) !== $razorpayCurrency
    ) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Razorpay returned an invalid currency.',
            502
        );
    }

    if (
        !is_string($returnedReceipt) ||
        $returnedReceipt !== $receipt
    ) {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Razorpay returned an invalid receipt.',
            502
        );
    }

    if ($returnedStatus !== 'created') {
        paymentRollbackIfActive($conn, $transactionActive);

        paymentError(
            'Razorpay order was not created successfully.',
            502
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Insert Payment Record
    |--------------------------------------------------------------------------
    |
    | payments.payment_status ENUM uses "created" for a new order.
    | The order being created does not mean the customer has paid.
    |
    */

    $paymentStatusForInsert = 'created';
    $paymentGateway = 'razorpay';

    $paymentAmount = number_format(
        $outstandingAmount,
        2,
        '.',
        ''
    );

    $paymentSql = "
        INSERT INTO payments
        (
            booking_id,
            payment_gateway,
            razorpay_order_id,
            amount,
            currency,
            payment_status
        )
        VALUES (?, ?, ?, ?, ?, ?)
    ";

    $paymentStmt = $conn->prepare($paymentSql);

    $paymentStmt->bind_param(
        'issdss',
        $bookingId,
        $paymentGateway,
        $razorpayOrderId,
        $paymentAmount,
        $razorpayCurrency,
        $paymentStatusForInsert
    );

    $paymentStmt->execute();

    $paymentId = (int) $conn->insert_id;

    $paymentStmt->close();

    if ($paymentId <= 0) {
        throw new RuntimeException('Payment record was not created.');
    }

    /*
    |--------------------------------------------------------------------------
    | Update Booking Payment Status
    |--------------------------------------------------------------------------
    |
    | room_bookings.payment_status is separate from
    | payments.payment_status.
    |
    */

    $bookingPaymentStatus = $paidAmountPaise > 0
        ? 'partial'
        : 'pending';

    if ($booking['payment_status'] !== $bookingPaymentStatus) {
        $bookingStatusSql = "
            UPDATE room_bookings
            SET payment_status = ?
            WHERE id = ?
        ";

        $bookingStatusStmt = $conn->prepare($bookingStatusSql);

        $bookingStatusStmt->bind_param(
            'si',
            $bookingPaymentStatus,
            $bookingId
        );

        $bookingStatusStmt->execute();
        $bookingStatusStmt->close();
    }

    /*
    |--------------------------------------------------------------------------
    | Booking Activity Log
    |--------------------------------------------------------------------------
    */

    $activityAction = 'razorpay_order_created';

    $activityDescription = json_encode([
        'message' => 'Razorpay payment order created for booking.',
        'payment_id' => $paymentId,
        'razorpay_order_id' => $razorpayOrderId,
        'amount' => $outstandingAmount,
        'currency' => $razorpayCurrency,
        'payment_status' => 'created'
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    if ($activityDescription === false) {
        throw new RuntimeException(
            'Failed to encode booking activity description.'
        );
    }

    $activitySql = "
        INSERT INTO booking_activity_logs
        (
            booking_id,
            action,
            description,
            performed_by_admin_id
        )
        VALUES (?, ?, ?, NULL)
    ";

    $activityStmt = $conn->prepare($activitySql);

    $activityStmt->bind_param(
        'iss',
        $bookingId,
        $activityAction,
        $activityDescription
    );

    $activityStmt->execute();

    $activityLogId = (int) $conn->insert_id;

    $activityStmt->close();

    /*
    |--------------------------------------------------------------------------
    | Commit Transaction
    |--------------------------------------------------------------------------
    */

    $conn->commit();
    $transactionActive = false;

    /*
    |--------------------------------------------------------------------------
    | Success Response
    |--------------------------------------------------------------------------
    */

    paymentJsonResponse([
        'status' => true,
        'message' => 'Razorpay order created successfully.',
        'data' => [
            'payment_id' => $paymentId,
            'booking_id' => $bookingId,
            'booking_reference' => $bookingReference,
            'razorpay_order_id' => $razorpayOrderId,
            'razorpay_key_id' => $razorpayKeyId,
            'amount' => $outstandingAmount,
            'amount_in_paise' => $razorpayAmount,
            'currency' => $razorpayCurrency,
            'payment_status' => 'created',
            'booking_payment_status' => $bookingPaymentStatus,
            'paid_amount' => $paidAmount,
            'outstanding_amount' => $outstandingAmount,
            'receipt' => $receipt,
            'activity_log_id' => $activityLogId
        ]
    ], 201);

} catch (Throwable $e) {
    /*
    |--------------------------------------------------------------------------
    | Cleanup and Rollback
    |--------------------------------------------------------------------------
    */

    if ($ch !== null && $ch !== false) {
        curl_close($ch);
    }

    paymentRollbackIfActive($conn, $transactionActive);

    error_log(
        'Razorpay create order error. Booking ID: ' .
        $bookingId .
        '; Error: ' .
        $e->getMessage()
    );

    paymentError(
        'Unable to create payment order. Check payment status before retrying.',
        500
    );
}
