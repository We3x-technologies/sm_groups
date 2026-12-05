
<?php


header("Content-Type: application/json; charset=UTF-8");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");

if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
    http_response_code(204);
    exit;
}

function refundResponse(
    int $httpCode,
    bool $status,
    string $message,
    array $data = []
): void {
    http_response_code($httpCode);

    echo json_encode(
        [
            "status" => $status,
            "message" => $message,
            "data" => (object) $data
        ],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    header("Allow: POST, OPTIONS");

    refundResponse(
        405,
        false,
        "Method not allowed. Use POST."
    );
}

require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/../config/middleware.php";

/*
|--------------------------------------------------------------------------
| Authentication
|--------------------------------------------------------------------------
*/

try {
    $authUser = requireAnyUser();
} catch (Throwable $e) {
    refundResponse(401, false, "Authentication required.");
}

if (!is_array($authUser)) {
    refundResponse(401, false, "Invalid authentication response.");
}

$userId = filter_var(
    $authUser["sub"] ?? null,
    FILTER_VALIDATE_INT
);

$role = strtolower(trim((string) ($authUser["role"] ?? "")));

if (!$userId || !in_array($role, ["admin", "staff"], true)) {
    refundResponse(
        403,
        false,
        "Only admin or staff can process booking refunds."
    );
}

if (!isset($conn) || !($conn instanceof mysqli)) {
    refundResponse(500, false, "Database connection unavailable.");
}

$conn->set_charset("utf8mb4");

/*
|--------------------------------------------------------------------------
| Request validation
|--------------------------------------------------------------------------
*/

$rawBody = file_get_contents("php://input");
$body = json_decode($rawBody, true);

if (
    !is_array($body) ||
    json_last_error() !== JSON_ERROR_NONE ||
    array_is_list($body)
) {
    refundResponse(400, false, "Request body must be a valid JSON object.");
}

$allowedFields = [
    "booking_id",
    "refund_method",
    "confirm_cash_refund",
    "notes"
];

$unknownFields = array_diff(array_keys($body), $allowedFields);

if (!empty($unknownFields)) {
    refundResponse(
        422,
        false,
        "Unknown request field(s): " . implode(", ", $unknownFields)
    );
}

$bookingId = filter_var(
    $body["booking_id"] ?? null,
    FILTER_VALIDATE_INT
);

if (!$bookingId || $bookingId < 1) {
    refundResponse(422, false, "booking_id must be a positive integer.");
}

$refundMethod = strtolower(
    trim((string) ($body["refund_method"] ?? ""))
);

if (!in_array($refundMethod, ["cash", "razorpay"], true)) {
    refundResponse(
        422,
        false,
        "refund_method must be cash or razorpay."
    );
}

$notes = trim((string) ($body["notes"] ?? ""));

if (mb_strlen($notes) > 1000) {
    refundResponse(422, false, "notes cannot exceed 1000 characters.");
}

if (
    $refundMethod === "cash" &&
    ($body["confirm_cash_refund"] ?? null) !== true
) {
    refundResponse(
        422,
        false,
        "For a cash refund, confirm_cash_refund must be true after the cash is returned."
    );
}

/*
|--------------------------------------------------------------------------
| Razorpay credentials
|--------------------------------------------------------------------------
|
| Configure these environment variables on the server:
| RAZORPAY_KEY_ID
| RAZORPAY_KEY_SECRET
|
| Never send the secret key from the frontend.
|--------------------------------------------------------------------------
*/

$razorpayKeyId = getenv("RAZORPAY_KEY_ID") ?: "";
$razorpayKeySecret = getenv("RAZORPAY_KEY_SECRET") ?: "";

/*
|--------------------------------------------------------------------------
| Transaction and duplicate-refund protection
|--------------------------------------------------------------------------
*/

$transactionStarted = false;

try {
    $conn->begin_transaction();
    $transactionStarted = true;

    /*
     * Lock the booking to prevent simultaneous refund requests.
     * Use only columns present in the supplied sm_groups schema.
     */
    $bookingStmt = $conn->prepare(
        "SELECT
            id,
            booking_reference,
            customer_id,
            total_amount,
            payment_status,
            booking_status
         FROM room_bookings
         WHERE id = ?
         FOR UPDATE"
    );

    if (!$bookingStmt) {
        throw new RuntimeException("Unable to prepare booking query.");
    }

    $bookingStmt->bind_param("i", $bookingId);
    $bookingStmt->execute();

    $bookingResult = $bookingStmt->get_result();
    $booking = $bookingResult->fetch_assoc();

    $bookingStmt->close();

    if (!$booking) {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(404, false, "Booking not found.");
    }

    if ($booking["booking_status"] !== "cancelled") {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "Only cancelled bookings can be refunded."
        );
    }

    if ($booking["payment_status"] === "refunded") {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "This booking has already been marked as refunded."
        );
    }

    if (!in_array($booking["payment_status"], ["paid"], true)) {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "Only fully paid bookings can receive a full refund through this API."
        );
    }

    /*
     * Also check the activity log. This protects cash refunds and
     * prevents a second refund after a previous request was processed.
     */
    $duplicateStmt = $conn->prepare(
        "SELECT id, action, description, created_at
         FROM booking_activity_logs
         WHERE booking_id = ?
           AND action IN (
               'refund_completed',
               'refund_pending',
               'refund_failed'
           )
         ORDER BY id DESC
         LIMIT 1"
    );

    if (!$duplicateStmt) {
        throw new RuntimeException("Unable to prepare refund history query.");
    }

    $duplicateStmt->bind_param("i", $bookingId);
    $duplicateStmt->execute();

    $duplicateResult = $duplicateStmt->get_result();
    $previousRefund = $duplicateResult->fetch_assoc();

    $duplicateStmt->close();

    if ($previousRefund) {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "A refund request already exists for this booking. Check its existing refund record before retrying.",
            [
                "booking_id" => (int) $bookingId,
                "previous_refund_action" => $previousRefund["action"],
                "previous_refund_date" => $previousRefund["created_at"]
            ]
        );
    }

    $refundAmount = (float) $booking["total_amount"];

    if ($refundAmount <= 0) {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "Booking total amount must be greater than zero."
        );
    }

    /*
    |--------------------------------------------------------------------------
    | CASH REFUND
    |--------------------------------------------------------------------------
    |
    | The admin/staff confirms the cash was actually returned.
    | The supplied schema has no dedicated refund columns, so the
    | activity log records the refund method, amount, and notes.
    |--------------------------------------------------------------------------
    */

    if ($refundMethod === "cash") {
        $description = json_encode(
            [
                "refund_method" => "cash",
                "refund_amount" => number_format($refundAmount, 2, ".", ""),
                "currency" => "INR",
                "refund_status" => "completed",
                "notes" => $notes,
                "performed_by_user_id" => (int) $userId,
                "performed_by_role" => $role,
                "recorded_at" => date("Y-m-d H:i:s")
            ],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        );

        /*
         * Update payment status only after cash has been returned
         * and the staff member has explicitly confirmed it.
         */
        $updateBooking = $conn->prepare(
            "UPDATE room_bookings
             SET payment_status = 'refunded',
                 updated_at = NOW()
             WHERE id = ?
               AND booking_status = 'cancelled'
               AND payment_status = 'paid'"
        );

        if (!$updateBooking) {
            throw new RuntimeException("Unable to prepare booking update.");
        }

        $updateBooking->bind_param("i", $bookingId);
        $updateBooking->execute();

        if ($updateBooking->affected_rows !== 1) {
            $updateBooking->close();

            throw new RuntimeException(
                "Booking payment status changed or could not be updated."
            );
        }

        $updateBooking->close();

        $action = "refund_completed";

        $logStmt = $conn->prepare(
            "INSERT INTO booking_activity_logs
                (booking_id, action, description, performed_by_admin_id)
             VALUES (?, ?, ?, ?)"
        );

        if (!$logStmt) {
            throw new RuntimeException("Unable to prepare refund activity log.");
        }

        $logStmt->bind_param(
            "issi",
            $bookingId,
            $action,
            $description,
            $userId
        );

        $logStmt->execute();
        $logStmt->close();

        $conn->commit();
        $transactionStarted = false;

        refundResponse(
            200,
            true,
            "Cash refund recorded successfully.",
            [
                "booking_id" => (int) $bookingId,
                "booking_reference" => $booking["booking_reference"],
                "refund_method" => "cash",
                "refund_amount" => number_format($refundAmount, 2, ".", ""),
                "currency" => "INR",
                "refund_status" => "completed",
                "payment_status" => "refunded",
                "processed_by" => [
                    "user_id" => (int) $userId,
                    "role" => $role
                ]
            ]
        );
    }

    /*
    |--------------------------------------------------------------------------
    | RAZORPAY REFUND
    |--------------------------------------------------------------------------
    |
    | Find a captured payment, call Razorpay's refund API, and then
    | persist the gateway response. The gateway's actual result is
    | used; the request cannot simply declare a refund completed.
    |--------------------------------------------------------------------------
    */

    if ($razorpayKeyId === "" || $razorpayKeySecret === "") {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            500,
            false,
            "Razorpay credentials are not configured on the server."
        );
    }

    $paymentStmt = $conn->prepare(
        "SELECT
            id,
            booking_id,
            razorpay_payment_id,
            amount,
            currency,
            payment_status,
            gateway_response
         FROM payments
         WHERE booking_id = ?
           AND payment_status = 'captured'
           AND razorpay_payment_id IS NOT NULL
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE"
    );

    if (!$paymentStmt) {
        throw new RuntimeException("Unable to prepare payment query.");
    }

    $paymentStmt->bind_param("i", $bookingId);
    $paymentStmt->execute();

    $paymentResult = $paymentStmt->get_result();
    $payment = $paymentResult->fetch_assoc();

    $paymentStmt->close();

    if (!$payment) {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "No captured Razorpay payment was found for this booking."
        );
    }

    $gatewayAmount = (float) $payment["amount"];
    $razorpayPaymentId = trim(
        (string) $payment["razorpay_payment_id"]
    );

    if ($gatewayAmount <= 0 || $razorpayPaymentId === "") {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "The captured Razorpay payment details are invalid."
        );
    }

    /*
     * A full gateway refund must not exceed the captured payment.
     * If the booking amount and captured payment amount differ,
     * stop rather than accidentally issue an incorrect refund.
     */
    if (round($gatewayAmount, 2) !== round($refundAmount, 2)) {
        $conn->rollback();
        $transactionStarted = false;

        refundResponse(
            409,
            false,
            "Booking total and captured Razorpay payment amount do not match. Reconcile the amounts before refunding.",
            [
                "booking_total" => number_format($refundAmount, 2, ".", ""),
                "captured_payment_amount" => number_format($gatewayAmount, 2, ".", "")
            ]
        );
    }

    /*
     * Razorpay accepts refund amounts in paise.
     * A full refund is requested by passing the captured amount.
     */
    $payload = json_encode(
        [
            "amount" => (int) round($gatewayAmount * 100),
            "notes" => [
                "booking_id" => (string) $bookingId,
                "booking_reference" => $booking["booking_reference"],
                "reason" => $notes !== "" ? $notes : "Booking cancelled"
            ]
        ],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    $curl = curl_init(
        "https://api.razorpay.com/v1/payments/" .
        rawurlencode($razorpayPaymentId) .
        "/refund"
    );

    curl_setopt_array(
        $curl,
        [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_USERPWD => $razorpayKeyId . ":" . $razorpayKeySecret,
            CURLOPT_HTTPAUTH => CURLAUTH_BASIC,
            CURLOPT_HTTPHEADER => [
                "Content-Type: application/json",
                "Accept: application/json"
            ],
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => 30
        ]
    );

    $gatewayResponseBody = curl_exec($curl);
    $curlError = curl_error($curl);
    $gatewayHttpCode = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);

    curl_close($curl);

    if ($gatewayResponseBody === false || $curlError !== "") {
        /*
         * The request may have reached Razorpay despite a network
         * timeout. Do not blindly retry; reconcile with Razorpay first.
         */
        throw new RuntimeException(
            "Razorpay refund request outcome is uncertain. Check the Razorpay dashboard before retrying."
        );
    }

    $gatewayData = json_decode($gatewayResponseBody, true);

    if (
        !is_array($gatewayData) ||
        $gatewayHttpCode < 200 ||
        $gatewayHttpCode >= 300
    ) {
        /*
         * Do not mark the booking as refunded when Razorpay rejects
         * the request. The database transaction will roll back.
         */
        refundResponse(
            502,
            false,
            "Razorpay did not accept the refund request. Check the gateway response.",
            [
                "booking_id" => (int) $bookingId,
                "gateway_http_status" => $gatewayHttpCode,
                "gateway_error" => is_array($gatewayData)
                    ? ($gatewayData["error"]["description"] ?? "Gateway error")
                    : "Invalid gateway response"
            ]
        );
    }

    $gatewayRefundId = (string) ($gatewayData["id"] ?? "");
    $gatewayRefundStatus = strtolower(
        (string) ($gatewayData["status"] ?? "")
    );

    if ($gatewayRefundId === "") {
        throw new RuntimeException(
            "Razorpay response did not contain a refund ID. Reconcile with the gateway before retrying."
        );
    }

    /*
     * Preserve the existing gateway response JSON and append the
     * latest refund response instead of discarding payment metadata.
     */
    $oldGatewayResponse = json_decode(
        (string) ($payment["gateway_response"] ?? ""),
        true
    );

    if (!is_array($oldGatewayResponse)) {
        $oldGatewayResponse = [];
    }

    $oldGatewayResponse["refund"] = [
        "refund_id" => $gatewayRefundId,
        "refund_status" => $gatewayRefundStatus,
        "refund_amount" => number_format($gatewayAmount, 2, ".", ""),
        "currency" => $payment["currency"] ?: "INR",
        "refund_method" => "razorpay",
        "gateway_response" => $gatewayData,
        "recorded_at" => date("Y-m-d H:i:s"),
        "performed_by_user_id" => (int) $userId,
        "performed_by_role" => $role
    ];

    $updatedGatewayResponse = json_encode(
        $oldGatewayResponse,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    /*
     * Razorpay refund statuses commonly include:
     * processed, pending, failed.
     *
     * Only processed is treated as completed here.
     */
    if ($gatewayRefundStatus === "processed") {
        $updatePayment = $conn->prepare(
            "UPDATE payments
             SET payment_status = 'refunded',
                 gateway_response = ?
             WHERE id = ?
               AND payment_status = 'captured'"
        );

        if (!$updatePayment) {
            throw new RuntimeException("Unable to prepare payment update.");
        }

        $paymentId = (int) $payment["id"];

        $updatePayment->bind_param(
            "si",
            $updatedGatewayResponse,
            $paymentId
        );

        $updatePayment->execute();

        if ($updatePayment->affected_rows !== 1) {
            $updatePayment->close();

            throw new RuntimeException(
                "Payment status could not be updated after the gateway refund."
            );
        }

        $updatePayment->close();

        $updateBooking = $conn->prepare(
            "UPDATE room_bookings
             SET payment_status = 'refunded',
                 updated_at = NOW()
             WHERE id = ?
               AND booking_status = 'cancelled'
               AND payment_status = 'paid'"
        );

        if (!$updateBooking) {
            throw new RuntimeException("Unable to prepare booking update.");
        }

        $updateBooking->bind_param("i", $bookingId);
        $updateBooking->execute();

        if ($updateBooking->affected_rows !== 1) {
            $updateBooking->close();

            throw new RuntimeException(
                "Booking status could not be updated after the gateway refund."
            );
        }

        $updateBooking->close();

        $action = "refund_completed";
        $refundMessage = "Razorpay refund processed successfully.";
        $apiRefundStatus = "completed";
        $httpCode = 200;
        $apiSuccess = true;
    } elseif ($gatewayRefundStatus === "pending") {
        /*
         * Keep payment_status as captured until Razorpay confirms
         * processing. Save the refund response for reconciliation.
         */
        $updatePayment = $conn->prepare(
            "UPDATE payments
             SET gateway_response = ?
             WHERE id = ?
               AND payment_status = 'captured'"
        );

        if (!$updatePayment) {
            throw new RuntimeException("Unable to prepare pending refund update.");
        }

        $paymentId = (int) $payment["id"];

        $updatePayment->bind_param(
            "si",
            $updatedGatewayResponse,
            $paymentId
        );

        $updatePayment->execute();
        $updatePayment->close();

        $action = "refund_pending";
        $refundMessage = "Razorpay accepted the refund request; processing is pending.";
        $apiRefundStatus = "pending";
        $httpCode = 202;
        $apiSuccess = true;
    } else {
        /*
         * Store a failed refund attempt for audit/reconciliation.
         * The booking remains paid in the database.
         */
        $updatePayment = $conn->prepare(
            "UPDATE payments
             SET gateway_response = ?
             WHERE id = ?"
        );

        if (!$updatePayment) {
            throw new RuntimeException("Unable to prepare failed refund update.");
        }

        $paymentId = (int) $payment["id"];

        $updatePayment->bind_param(
            "si",
            $updatedGatewayResponse,
            $paymentId
        );

        $updatePayment->execute();
        $updatePayment->close();

        $action = "refund_failed";
        $refundMessage = "Razorpay refund was not completed. Check the gateway status.";
        $apiRefundStatus = "failed";
        $httpCode = 502;
        $apiSuccess = false;
    }

    $logDescription = json_encode(
        [
            "refund_method" => "razorpay",
            "refund_id" => $gatewayRefundId,
            "refund_amount" => number_format($gatewayAmount, 2, ".", ""),
            "currency" => $payment["currency"] ?: "INR",
            "gateway_status" => $gatewayRefundStatus,
            "refund_status" => $apiRefundStatus,
            "notes" => $notes,
            "performed_by_user_id" => (int) $userId,
            "performed_by_role" => $role,
            "recorded_at" => date("Y-m-d H:i:s")
        ],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    $logStmt = $conn->prepare(
        "INSERT INTO booking_activity_logs
            (booking_id, action, description, performed_by_admin_id)
         VALUES (?, ?, ?, ?)"
    );

    if (!$logStmt) {
        throw new RuntimeException("Unable to prepare refund activity log.");
    }

    $logStmt->bind_param(
        "issi",
        $bookingId,
        $action,
        $logDescription,
        $userId
    );

    $logStmt->execute();
    $logStmt->close();

    $conn->commit();
    $transactionStarted = false;

    refundResponse(
        $httpCode,
        $apiSuccess,
        $refundMessage,
        [
            "booking_id" => (int) $bookingId,
            "booking_reference" => $booking["booking_reference"],
            "refund_method" => "razorpay",
            "refund_id" => $gatewayRefundId,
            "refund_amount" => number_format($gatewayAmount, 2, ".", ""),
            "currency" => $payment["currency"] ?: "INR",
            "gateway_status" => $gatewayRefundStatus,
            "refund_status" => $apiRefundStatus,
            "payment_status" => $apiRefundStatus === "completed"
                ? "refunded"
                : $booking["payment_status"],
            "processed_by" => [
                "user_id" => (int) $userId,
                "role" => $role
            ]
        ]
    );
} catch (Throwable $e) {
    if ($transactionStarted) {
        try {
            $conn->rollback();
        } catch (Throwable $rollbackError) {
            error_log(
                "Refund rollback error: " . $rollbackError->getMessage()
            );
        }
    }

    error_log(
        "SM GROUP refund API error: " . $e->getMessage()
    );

    refundResponse(
        500,
        false,
        "Refund processing could not be completed. Check the booking and gateway status before retrying."
    );
}
