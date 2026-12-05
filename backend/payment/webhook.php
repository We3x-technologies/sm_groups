<?php



header("Content-Type: application/json; charset=utf-8");
header("Cache-Control: no-store");

/*
|--------------------------------------------------------------------------
| JSON Response Helper
|--------------------------------------------------------------------------
*/

function webhookResponse($status, $message, $httpCode = 200, $data = null)
{
    http_response_code($httpCode);

    $response = [
        'status'  => (bool) $status,
        'message' => $message
    ];

    if ($data !== null) {
        $response['data'] = $data;
    }

    echo json_encode(
        $response,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;
}

function webhookError($message, $httpCode = 400)
{
    webhookResponse(false, $message, $httpCode);
}

function webhookConfirmPaidOnlineBooking(mysqli $conn, int $bookingId): void
{
    $stmt = $conn->prepare("
        UPDATE room_bookings
        SET
            booking_status = 'confirmed',
            booking_expires_at = NULL
        WHERE id = ?
          AND booking_source = 'online'
          AND payment_status = 'paid'
          AND booking_status = 'pending'
    ");

    if (!$stmt) {
        throw new RuntimeException(
            'Failed to prepare paid booking confirmation.'
        );
    }

    if (!$stmt->bind_param('i', $bookingId) || !$stmt->execute()) {
        $stmt->close();
        throw new RuntimeException(
            'Failed to confirm paid booking.'
        );
    }

    $stmt->close();
}

/*
|--------------------------------------------------------------------------
| Request Method Validation
|--------------------------------------------------------------------------
*/

if (
    !isset($_SERVER['REQUEST_METHOD']) ||
    strtoupper($_SERVER['REQUEST_METHOD']) !== 'POST'
) {
    header('Allow: POST');
    webhookError('Only POST method is allowed.', 405);
}

/*
|--------------------------------------------------------------------------
| Content Length Validation
|--------------------------------------------------------------------------
*/

if (
    isset($_SERVER['CONTENT_LENGTH']) &&
    is_numeric($_SERVER['CONTENT_LENGTH']) &&
    (float) $_SERVER['CONTENT_LENGTH'] > 1048576
) {
    webhookError('Webhook request body is too large.', 413);
}

/*
|--------------------------------------------------------------------------
| Database Connection
|--------------------------------------------------------------------------
*/

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/booking_invoice.php';

if (!isset($conn) || !($conn instanceof mysqli)) {
    error_log('Razorpay webhook: Database connection is unavailable.');
    webhookError('Database connection is unavailable.', 500);
}

mysqli_report(MYSQLI_REPORT_OFF);

/*
|--------------------------------------------------------------------------
| Razorpay Webhook Secret
|--------------------------------------------------------------------------
*/

$webhookSecret = '';

if (isset($_ENV['RAZORPAY_WEBHOOK_SECRET'])) {
    $webhookSecret = trim((string) $_ENV['RAZORPAY_WEBHOOK_SECRET']);
}

if (
    $webhookSecret === '' &&
    getenv('RAZORPAY_WEBHOOK_SECRET') !== false
) {
    $webhookSecret = trim(
        (string) getenv('RAZORPAY_WEBHOOK_SECRET')
    );
}

if ($webhookSecret === '') {
    error_log('Razorpay webhook: Webhook secret is missing.');
    webhookError('Webhook configuration is missing.', 500);
}

/*
|--------------------------------------------------------------------------
| Read RAW Request Body
|--------------------------------------------------------------------------
*/

$rawBody = file_get_contents('php://input');

if ($rawBody === false || $rawBody === '') {
    webhookError('Webhook request body is empty.', 400);
}

if (strlen($rawBody) > 1048576) {
    webhookError('Webhook request body is too large.', 413);
}

/*
|--------------------------------------------------------------------------
| Razorpay Signature Validation
|--------------------------------------------------------------------------
*/

$razorpaySignature = '';

if (isset($_SERVER['HTTP_X_RAZORPAY_SIGNATURE'])) {
    $razorpaySignature = trim(
        (string) $_SERVER['HTTP_X_RAZORPAY_SIGNATURE']
    );
}

if ($razorpaySignature === '') {
    webhookError('Razorpay webhook signature is missing.', 400);
}

if (!preg_match('/^[a-fA-F0-9]{64}$/', $razorpaySignature)) {
    webhookError('Invalid Razorpay webhook signature format.', 400);
}

$generatedSignature = hash_hmac(
    'sha256',
    $rawBody,
    $webhookSecret
);

if (!hash_equals($generatedSignature, $razorpaySignature)) {
    error_log('Razorpay webhook: Invalid webhook signature.');

    webhookError('Invalid webhook signature.', 400);
}

/*
|--------------------------------------------------------------------------
| Decode JSON Payload
|--------------------------------------------------------------------------
*/

try {
    $payload = json_decode(
        $rawBody,
        true,
        512,
        JSON_THROW_ON_ERROR
    );
} catch (JsonException $e) {
    webhookError('Invalid webhook JSON payload.', 400);
}

if (!is_array($payload)) {
    webhookError('Invalid webhook JSON structure.', 400);
}

/*
|--------------------------------------------------------------------------
| Validate Event
|--------------------------------------------------------------------------
*/

$event = $payload['event'] ?? null;

if (
    !is_string($event) ||
    trim($event) === '' ||
    strlen($event) > 100
) {
    webhookError('Webhook event is missing or invalid.', 400);
}

$event = trim($event);

$allowedEvents = [
    'payment.captured',
    'order.paid',
    'payment.failed'
];

if (!in_array($event, $allowedEvents, true)) {
    /*
     * Unknown events are acknowledged after signature verification
     * to avoid unnecessary Razorpay retries.
     */
    webhookResponse(
        true,
        'Webhook received. Event is not handled.',
        200,
        ['event' => $event]
    );
}

/*
|--------------------------------------------------------------------------
| Extract Payment Entity
|--------------------------------------------------------------------------
|
| Supported events must contain a payment entity so the payment can
| be matched against the order already stored in our database.
|
*/

$paymentEntity =
    $payload['payload']['payment']['entity'] ?? null;

$orderEntity =
    $payload['payload']['order']['entity'] ?? null;

if (
    !is_array($paymentEntity) &&
    is_array($orderEntity)
) {
    /*
     * Do not fabricate a payment ID from an order entity.
     * A payment entity is required to reconcile this transaction.
     */
    error_log(
        'Razorpay webhook: Payment entity missing for event ' . $event
    );

    webhookError(
        'Payment entity is missing from webhook payload.',
        400
    );
}

if (!is_array($paymentEntity)) {
    webhookError(
        'Payment entity is missing from webhook payload.',
        400
    );
}

/*
|--------------------------------------------------------------------------
| Validate Razorpay Payment ID
|--------------------------------------------------------------------------
*/

$razorpayPaymentId = $paymentEntity['id'] ?? null;

if (
    !is_string($razorpayPaymentId) ||
    trim($razorpayPaymentId) === ''
) {
    webhookError('Razorpay payment ID is missing.', 400);
}

$razorpayPaymentId = trim($razorpayPaymentId);

if (
    strlen($razorpayPaymentId) > 100 ||
    !preg_match('/^[A-Za-z0-9_-]+$/', $razorpayPaymentId)
) {
    webhookError('Invalid Razorpay payment ID.', 400);
}

/*
|--------------------------------------------------------------------------
| Validate Razorpay Order ID
|--------------------------------------------------------------------------
*/

$razorpayOrderId = $paymentEntity['order_id'] ?? null;

if (
    !is_string($razorpayOrderId) ||
    trim($razorpayOrderId) === ''
) {
    /*
     * Do not process an order-only event without a matching order ID
     * from its payment entity.
     */
    webhookError('Razorpay order ID is missing.', 400);
}

$razorpayOrderId = trim($razorpayOrderId);

if (
    strlen($razorpayOrderId) > 100 ||
    !preg_match('/^[A-Za-z0-9_-]+$/', $razorpayOrderId)
) {
    webhookError('Invalid Razorpay order ID.', 400);
}

/*
|--------------------------------------------------------------------------
| Validate Gateway Amount
|--------------------------------------------------------------------------
*/

$gatewayAmount = $paymentEntity['amount'] ?? null;

if (
    !is_int($gatewayAmount) &&
    !(is_string($gatewayAmount) && ctype_digit($gatewayAmount))
) {
    webhookError('Payment amount is missing or invalid.', 400);
}

if (strlen((string) $gatewayAmount) > 15) {
    webhookError('Payment amount is outside the supported range.', 400);
}

$gatewayAmount = (int) $gatewayAmount;

if ($gatewayAmount <= 0) {
    webhookError('Payment amount must be greater than zero.', 400);
}

/*
|--------------------------------------------------------------------------
| Validate Currency
|--------------------------------------------------------------------------
*/

$gatewayCurrency = strtoupper(
    trim((string) ($paymentEntity['currency'] ?? ''))
);

if ($gatewayCurrency === '') {
    webhookError('Payment currency is missing.', 400);
}

if ($gatewayCurrency !== 'INR') {
    webhookError('Unsupported payment currency.', 400);
}

/*
|--------------------------------------------------------------------------
| Validate Payment Method
|--------------------------------------------------------------------------
*/

$paymentMethod = $paymentEntity['method'] ?? null;

if ($paymentMethod !== null && !is_string($paymentMethod)) {
    $paymentMethod = null;
}

if (is_string($paymentMethod)) {
    $paymentMethod = trim($paymentMethod);

    if ($paymentMethod === '') {
        $paymentMethod = null;
    }

    if ($paymentMethod !== null && strlen($paymentMethod) > 100) {
        $paymentMethod = substr($paymentMethod, 0, 100);
    }
}

/*
|--------------------------------------------------------------------------
| Validate Gateway Payment Status
|--------------------------------------------------------------------------
*/

$gatewayPaymentStatus = strtolower(
    trim((string) ($paymentEntity['status'] ?? ''))
);

if (
    $gatewayPaymentStatus !== '' &&
    !in_array(
        $gatewayPaymentStatus,
        ['created', 'authorized', 'captured', 'failed', 'refunded'],
        true
    )
) {
    webhookError('Invalid gateway payment status.', 400);
}

/*
|--------------------------------------------------------------------------
| Validate Event Against Payment Status
|--------------------------------------------------------------------------
*/

if (
    $event === 'payment.captured' &&
    $gatewayPaymentStatus !== 'captured'
) {
    webhookResponse(
        true,
        'Webhook received but payment is not captured.',
        200,
        [
            'event' => $event,
            'payment_status' => $gatewayPaymentStatus
        ]
    );
}

if (
    $event === 'payment.failed' &&
    $gatewayPaymentStatus !== 'failed'
) {
    webhookResponse(
        true,
        'Webhook received but payment status does not indicate failure.',
        200,
        [
            'event' => $event,
            'payment_status' => $gatewayPaymentStatus
        ]
    );
}

if (
    $event === 'order.paid' &&
    $gatewayPaymentStatus !== 'captured'
) {
    webhookResponse(
        true,
        'Order paid event received, but payment is not captured.',
        200,
        [
            'event' => $event,
            'payment_status' => $gatewayPaymentStatus
        ]
    );
}

/*
|--------------------------------------------------------------------------
| Encode Gateway Response
|--------------------------------------------------------------------------
*/

$gatewayResponseJson = json_encode(
    $paymentEntity,
    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
);

if ($gatewayResponseJson === false) {
    webhookError('Failed to encode gateway response.', 500);
}

/*
|--------------------------------------------------------------------------
| Determine New Payment Status
|--------------------------------------------------------------------------
|
| This code follows the payment status values used by the existing
| payment workflow:
|   payments.payment_status: captured / failed
|   room_bookings.payment_status: pending / partial / paid
|
*/

$newPaymentStatus = (
    $event === 'payment.failed'
) ? 'failed' : 'captured';

/*
|--------------------------------------------------------------------------
| Start Database Transaction
|--------------------------------------------------------------------------
*/

$transactionStarted = false;

try {
    if (!$conn->begin_transaction()) {
        throw new Exception('Failed to start database transaction.');
    }

    $transactionStarted = true;

    /*
    |--------------------------------------------------------------------------
    | Find Payment By Razorpay Order ID
    |--------------------------------------------------------------------------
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
        WHERE razorpay_order_id = ?
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE
    ";

    $paymentStmt = $conn->prepare($paymentSql);

    if (!$paymentStmt) {
        throw new Exception('Failed to prepare payment lookup.');
    }

    $paymentStmt->bind_param('s', $razorpayOrderId);

    if (!$paymentStmt->execute()) {
        $paymentStmt->close();
        throw new Exception('Failed to execute payment lookup.');
    }

    $paymentResult = $paymentStmt->get_result();
    $payment = $paymentResult->fetch_assoc();

    $paymentStmt->close();

    /*
    |--------------------------------------------------------------------------
    | Payment Not Found
    |--------------------------------------------------------------------------
    */

    if (!$payment) {
        $conn->rollback();
        $transactionStarted = false;

        error_log(
            'Razorpay webhook: Matching payment not found. Order ID: ' .
            $razorpayOrderId
        );

        /*
         * Acknowledge unknown local orders to prevent endless retries.
         * Do not create a payment record from webhook data alone.
         */
        webhookResponse(
            true,
            'Webhook received but matching payment order was not found.',
            200
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Database Payment Fields
    |--------------------------------------------------------------------------
    */

    if (
        strtolower(trim((string) $payment['payment_gateway'])) !==
        'razorpay'
    ) {
        throw new Exception('Payment gateway mismatch.');
    }

    if (
        !is_string($payment['razorpay_order_id']) ||
        !hash_equals(
            (string) $payment['razorpay_order_id'],
            $razorpayOrderId
        )
    ) {
        throw new Exception('Razorpay order ID mismatch.');
    }

    if (
        strtoupper(trim((string) $payment['currency'])) !==
        $gatewayCurrency
    ) {
        throw new Exception('Payment currency mismatch.');
    }

    $databaseAmount = (float) $payment['amount'];

    if (!is_finite($databaseAmount) || $databaseAmount <= 0) {
        throw new Exception('Invalid payment amount in database.');
    }

    /*
     * Database amount is in INR.
     * Razorpay amount is in paise.
     */
    $expectedPaise = (int) round($databaseAmount * 100);

    if ($expectedPaise !== $gatewayAmount) {
        throw new Exception('Payment amount mismatch.');
    }

    /*
    |--------------------------------------------------------------------------
    | Idempotency - Same Payment Already Processed
    |--------------------------------------------------------------------------
    */

    $existingPaymentStatus = strtolower(
        trim((string) $payment['payment_status'])
    );

    $existingRazorpayPaymentId = trim(
        (string) ($payment['razorpay_payment_id'] ?? '')
    );

    if (
        $existingPaymentStatus === 'captured' &&
        $newPaymentStatus === 'captured'
    ) {
        if (
            $existingRazorpayPaymentId !== '' &&
            hash_equals(
                $existingRazorpayPaymentId,
                $razorpayPaymentId
            )
        ) {
            webhookConfirmPaidOnlineBooking(
                $conn,
                (int) $payment['booking_id']
            );

            $conn->commit();
            $transactionStarted = false;

            sendConfirmedBookingNotifications($conn, (int) $payment['booking_id']);

            webhookResponse(
                true,
                'Webhook already processed.',
                200,
                [
                    'event' => $event,
                    'payment_status' => 'captured',
                    'razorpay_order_id' => $razorpayOrderId,
                    'razorpay_payment_id' => $razorpayPaymentId
                ]
            );
        }

        throw new Exception(
            'Payment order is already captured with another payment ID.'
        );
    }

    /*
     * A failure event must not downgrade an already captured payment.
     */
    if (
        $existingPaymentStatus === 'captured' &&
        $newPaymentStatus === 'failed'
    ) {
        webhookConfirmPaidOnlineBooking(
            $conn,
            (int) $payment['booking_id']
        );

        $conn->commit();
        $transactionStarted = false;

        sendConfirmedBookingNotifications($conn, (int) $payment['booking_id']);

        webhookResponse(
            true,
            'Failure event ignored because the payment is already captured.',
            200,
            [
                'event' => $event,
                'payment_status' => 'captured',
                'razorpay_order_id' => $razorpayOrderId
            ]
        );
    }

    /*
     * If this order was already recorded as failed, a later captured
     * event may represent a successful retry. Update it only after
     * validating the order, amount, currency and payment ID above.
     */

    /*
    |--------------------------------------------------------------------------
    | Fetch Related Booking
    |--------------------------------------------------------------------------
    */

    $bookingId = (int) $payment['booking_id'];

    if ($bookingId <= 0) {
        throw new Exception('Invalid booking ID in payment record.');
    }

    $bookingSql = "
        SELECT
            id,
            booking_reference,
            customer_id,
            total_amount,
            booking_source,
            payment_status,
            booking_status
        FROM room_bookings
        WHERE id = ?
        FOR UPDATE
    ";

    $bookingStmt = $conn->prepare($bookingSql);

    if (!$bookingStmt) {
        throw new Exception('Failed to prepare booking lookup.');
    }

    $bookingStmt->bind_param('i', $bookingId);

    if (!$bookingStmt->execute()) {
        $bookingStmt->close();
        throw new Exception('Failed to execute booking lookup.');
    }

    $bookingResult = $bookingStmt->get_result();
    $booking = $bookingResult->fetch_assoc();

    $bookingStmt->close();

    if (!$booking) {
        throw new Exception('Related booking was not found.');
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Booking Total
    |--------------------------------------------------------------------------
    */

    $bookingTotal = (float) $booking['total_amount'];

    if (!is_finite($bookingTotal) || $bookingTotal <= 0) {
        throw new Exception('Invalid booking total.');
    }

    /*
    |--------------------------------------------------------------------------
    | Update Payment Record
    |--------------------------------------------------------------------------
    |
    | Use "captured" for a successful Razorpay capture, rather than
    | "paid", so the value is consistent with the existing payment
    | status convention.
    |
    */

    if ($newPaymentStatus === 'captured') {
        $paymentUpdateSql = "
            UPDATE payments
            SET
                razorpay_payment_id = ?,
                payment_status = 'captured',
                payment_method = ?,
                gateway_response = ?,
                paid_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        ";
    } else {
        $paymentUpdateSql = "
            UPDATE payments
            SET
                razorpay_payment_id = ?,
                payment_status = 'failed',
                payment_method = ?,
                gateway_response = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        ";
    }

    $paymentUpdateStmt = $conn->prepare($paymentUpdateSql);

    if (!$paymentUpdateStmt) {
        throw new Exception('Failed to prepare payment update.');
    }

    $paymentRecordId = (int) $payment['id'];

    $paymentUpdateStmt->bind_param(
        'sssi',
        $razorpayPaymentId,
        $paymentMethod,
        $gatewayResponseJson,
        $paymentRecordId
    );

    if (!$paymentUpdateStmt->execute()) {
        $paymentUpdateStmt->close();
        throw new Exception('Failed to update payment.');
    }

    $paymentUpdateStmt->close();

    /*
    |--------------------------------------------------------------------------
    | Calculate Total Captured Amount For Booking
    |--------------------------------------------------------------------------
    */

    $paidAmountSql = "
        SELECT
            COALESCE(
                SUM(
                    CASE
                        WHEN payment_status = 'captured'
                        THEN amount
                        ELSE 0
                    END
                ),
                0
            ) AS paid_amount
        FROM payments
        WHERE booking_id = ?
    ";

    $paidAmountStmt = $conn->prepare($paidAmountSql);

    if (!$paidAmountStmt) {
        throw new Exception('Failed to prepare captured amount query.');
    }

    $paidAmountStmt->bind_param('i', $bookingId);

    if (!$paidAmountStmt->execute()) {
        $paidAmountStmt->close();
        throw new Exception('Failed to calculate captured amount.');
    }

    $paidResult = $paidAmountStmt->get_result();
    $paidRow = $paidResult->fetch_assoc();

    $paidAmountStmt->close();

    $paidAmount = (float) ($paidRow['paid_amount'] ?? 0);

    if (!is_finite($paidAmount) || $paidAmount < 0) {
        throw new Exception('Invalid captured amount.');
    }

    /*
    |--------------------------------------------------------------------------
    | Prevent Overpayment
    |--------------------------------------------------------------------------
    */

    if ($paidAmount > ($bookingTotal + 0.01)) {
        throw new Exception(
            'Captured amount exceeds the booking total.'
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Determine Booking Payment Status
    |--------------------------------------------------------------------------
    |
    | Expected room_bookings.payment_status values:
    | pending, partial, paid
    |
    | A failed individual attempt does not make the whole booking
    | "failed" if the booking has no captured payments.
    |
    */

    if ($paidAmount >= ($bookingTotal - 0.01)) {
        $bookingPaymentStatus = 'paid';
    } elseif ($paidAmount > 0) {
        $bookingPaymentStatus = 'partial';
    } else {
        $bookingPaymentStatus = 'pending';
    }

    /*
    |--------------------------------------------------------------------------
    | Update Booking Payment Status
    |--------------------------------------------------------------------------
    */

    $bookingUpdateSql = "
        UPDATE room_bookings
        SET payment_status = ?
        WHERE id = ?
    ";

    $bookingUpdateStmt = $conn->prepare($bookingUpdateSql);

    if (!$bookingUpdateStmt) {
        throw new Exception('Failed to prepare booking payment update.');
    }

    $bookingUpdateStmt->bind_param(
        'si',
        $bookingPaymentStatus,
        $bookingId
    );

    if (!$bookingUpdateStmt->execute()) {
        $bookingUpdateStmt->close();
        throw new Exception('Failed to update booking payment status.');
    }

    $bookingUpdateStmt->close();

    webhookConfirmPaidOnlineBooking($conn, $bookingId);

    /*
    |--------------------------------------------------------------------------
    | Activity Log
    |--------------------------------------------------------------------------
    */

    if ($newPaymentStatus === 'captured') {
        $activityAction = 'razorpay_webhook_payment_captured';

        $activityDescription =
            'Razorpay webhook confirmed a captured payment. Payment ID: ' .
            $razorpayPaymentId;
    } else {
        $activityAction = 'razorpay_webhook_payment_failed';

        $activityDescription =
            'Razorpay webhook reported a failed payment. Payment ID: ' .
            $razorpayPaymentId;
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

    if (!$activityStmt) {
        throw new Exception('Failed to prepare activity log.');
    }

    $activityStmt->bind_param(
        'iss',
        $bookingId,
        $activityAction,
        $activityDescription
    );

    if (!$activityStmt->execute()) {
        $activityStmt->close();
        throw new Exception('Failed to create activity log.');
    }

    $activityStmt->close();

    /*
    |--------------------------------------------------------------------------
    | Commit Transaction
    |--------------------------------------------------------------------------
    */

    if (!$conn->commit()) {
        throw new Exception('Failed to commit webhook transaction.');
    }

    $transactionStarted = false;

    if (
        $bookingPaymentStatus === 'paid'
        && ($booking['booking_source'] ?? '') === 'online'
    ) {
        sendConfirmedBookingNotifications($conn, $bookingId);
    }

    /*
    |--------------------------------------------------------------------------
    | Success Response
    |--------------------------------------------------------------------------
    */

    http_response_code(200);

    echo json_encode(
        [
            'status' => true,
            'message' => 'Razorpay webhook processed successfully.',
            'data' => [
                'event' => $event,
                'booking_id' => $bookingId,
                'booking_reference' => $booking['booking_reference'],
                'payment_id' => $paymentRecordId,
                'razorpay_order_id' => $razorpayOrderId,
                'razorpay_payment_id' => $razorpayPaymentId,
                'amount' => $databaseAmount,
                'amount_in_paise' => $gatewayAmount,
                'currency' => $gatewayCurrency,
                'payment_status' => $newPaymentStatus,
                'booking_payment_status' => $bookingPaymentStatus,
                'total_paid_amount' => round($paidAmount, 2),
                'outstanding_amount' => max(
                    0,
                    round($bookingTotal - $paidAmount, 2)
                )
            ]
        ],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;

} catch (Throwable $e) {
    /*
    |--------------------------------------------------------------------------
    | Rollback
    |--------------------------------------------------------------------------
    */

    if ($transactionStarted) {
        try {
            $conn->rollback();
        } catch (Throwable $rollbackError) {
            error_log(
                'Razorpay webhook rollback error: ' .
                $rollbackError->getMessage()
            );
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Log Internal Error
    |--------------------------------------------------------------------------
    |
    | Do not return SQL details or internal exception messages to the
    | webhook caller.
    |
    */

    error_log(
        'Razorpay webhook processing error: ' .
        $e->getMessage()
    );

    webhookResponse(
        false,
        'Unable to process Razorpay webhook.',
        500
    );
}