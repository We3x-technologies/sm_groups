
<?php

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

/*
|--------------------------------------------------------------------------
| CORS PREFLIGHT
|--------------------------------------------------------------------------
*/

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

/*
|--------------------------------------------------------------------------
| METHOD VALIDATION
|--------------------------------------------------------------------------
*/

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    header('Allow: GET, OPTIONS');

    echo json_encode([
        'status' => false,
        'message' => 'Only GET method is allowed.'
    ]);

    exit;
}

/*
|--------------------------------------------------------------------------
| CONFIGURATION
|--------------------------------------------------------------------------
*/

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';
require_once __DIR__ . '/../config/room_beds.php';
require_once __DIR__ . '/../config/room_pricing.php';

/*
|--------------------------------------------------------------------------
| RESPONSE HELPER
|--------------------------------------------------------------------------
*/

function bookingViewError(
    int $httpCode,
    string $message
): void {
    http_response_code($httpCode);

    echo json_encode([
        'status' => false,
        'message' => $message
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    exit;
}

/*
|--------------------------------------------------------------------------
| AUTHENTICATION
|--------------------------------------------------------------------------
*/

try {
    $user = requireAnyUser();
} catch (Throwable $e) {
    bookingViewError(
        401,
        'Authentication is required.'
    );
}

if (
    !is_array($user) ||
    !isset($user['sub'], $user['role'])
) {
    bookingViewError(
        401,
        'Invalid authentication information.'
    );
}

$userId = filter_var(
    $user['sub'],
    FILTER_VALIDATE_INT
);

$userRole = $user['role'];

if (
    $userId === false ||
    $userId <= 0
) {
    bookingViewError(
        401,
        'Invalid user information.'
    );
}

if (
    !is_string($userRole) ||
    !in_array(
        $userRole,
        ['admin', 'staff', 'customer'],
        true
    )
) {
    bookingViewError(
        403,
        'Invalid user role.'
    );
}

/*
|--------------------------------------------------------------------------
| DATABASE VALIDATION
|--------------------------------------------------------------------------
*/

if (
    !isset($conn) ||
    !($conn instanceof mysqli)
) {
    bookingViewError(
        500,
        'Database connection is not available.'
    );
}

$conn->set_charset('utf8mb4');

/*
|--------------------------------------------------------------------------
| QUERY PARAMETER VALIDATION
|--------------------------------------------------------------------------
*/

$allowedParams = [
    'booking_id'
];

$unknownParams = array_values(
    array_diff(
        array_keys($_GET),
        $allowedParams
    )
);

if (!empty($unknownParams)) {
    http_response_code(400);

    echo json_encode([
        'status' => false,
        'message' => 'Unknown query parameter(s) found.',
        'unknown_parameters' => $unknownParams
    ]);

    exit;
}

/*
|--------------------------------------------------------------------------
| BOOKING ID REQUIRED
|--------------------------------------------------------------------------
*/

if (
    !isset($_GET['booking_id']) ||
    is_array($_GET['booking_id'])
) {
    bookingViewError(
        422,
        'booking_id is required.'
    );
}

$bookingIdInput = $_GET['booking_id'];

/*
|--------------------------------------------------------------------------
| BOOKING ID FORMAT VALIDATION
|--------------------------------------------------------------------------
*/

if (
    !is_string($bookingIdInput) ||
    preg_match(
        '/^[1-9][0-9]*$/',
        $bookingIdInput
    ) !== 1
) {
    bookingViewError(
        422,
        'booking_id must be a positive integer.'
    );
}

$bookingId = filter_var(
    $bookingIdInput,
    FILTER_VALIDATE_INT
);

if (
    $bookingId === false ||
    $bookingId <= 0
) {
    bookingViewError(
        422,
        'booking_id is outside the valid integer range.'
    );
}

/*
|--------------------------------------------------------------------------
| FETCH BOOKING
|--------------------------------------------------------------------------
| Customers can view only their own bookings.
| Admin and staff can view any booking.
|--------------------------------------------------------------------------
*/

$bookingSql = "
    SELECT
        rb.id,
        rb.booking_reference,
        rb.customer_id,
        rb.booking_source,
        rb.created_by_admin_id,

        rb.check_in_date,
        rb.check_out_date,
        rb.total_guests,
        rb.special_request,

        rb.room_subtotal,
        rb.gst_rate,
        rb.gst_amount,

        rb.gross_room_amount,
        rb.discount_amount,
        rb.discount_type,
        rb.discount_value,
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
";

if ($userRole === 'customer') {
    $bookingSql .= "
        AND rb.customer_id = ?
    ";
}

$bookingSql .= "
    LIMIT 1
";

$bookingQuery = $conn->prepare($bookingSql);

if (!$bookingQuery) {
    bookingViewError(
        500,
        'Failed to prepare booking query.'
    );
}

if ($userRole === 'customer') {
    $bookingQuery->bind_param(
        'ii',
        $bookingId,
        $userId
    );
} else {
    $bookingQuery->bind_param(
        'i',
        $bookingId
    );
}

if (!$bookingQuery->execute()) {
    $bookingQuery->close();

    bookingViewError(
        500,
        'Failed to fetch booking.'
    );
}

$bookingResult = $bookingQuery->get_result();

$booking = $bookingResult->fetch_assoc();

$bookingQuery->close();

/*
|--------------------------------------------------------------------------
| BOOKING NOT FOUND / ACCESS DENIED
|--------------------------------------------------------------------------
*/

if (!$booking) {
    bookingViewError(
        404,
        'Booking not found.'
    );
}

/*
|--------------------------------------------------------------------------
| DATE VALIDATION
|--------------------------------------------------------------------------
*/

$checkInObject = DateTime::createFromFormat(
    '!Y-m-d',
    $booking['check_in_date']
);

$checkOutObject = DateTime::createFromFormat(
    '!Y-m-d',
    $booking['check_out_date']
);

if (
    !$checkInObject ||
    !$checkOutObject ||
    $checkInObject->format('Y-m-d') !== $booking['check_in_date'] ||
    $checkOutObject->format('Y-m-d') !== $booking['check_out_date'] ||
    $checkOutObject <= $checkInObject
) {
    bookingViewError(
        500,
        'Invalid booking date data.'
    );
}

$numberOfNights = (int) $checkInObject->diff(
    $checkOutObject
)->days;

/*
|--------------------------------------------------------------------------
| PRICING DATA
|--------------------------------------------------------------------------
*/

$totalAmount = (float) $booking['total_amount'];

$grossRoomAmount = (float) $booking['gross_room_amount'];

$discountAmount = (float) $booking['discount_amount'];

$amountReceived = (float) $booking['amount_received'];

$balanceAmount = (float) $booking['balance_amount'];

$calculatedBalance = round(
    max(
        0,
        $totalAmount - $amountReceived
    ),
    2
);

/*
|--------------------------------------------------------------------------
| BUILD BASIC BOOKING RESPONSE
|--------------------------------------------------------------------------
*/

$bookingData = [
    'id' => (int) $booking['id'],

    'booking_reference' =>
        $booking['booking_reference'],

    'booking_source' =>
        $booking['booking_source'],

    'created_by_admin_id' =>
        $booking['created_by_admin_id'] !== null
            ? (int) $booking['created_by_admin_id']
            : null,

    'customer' => [
        'id' => (int) $booking['customer_id'],

        'name' =>
            $booking['customer_name'],

        'email' =>
            $booking['customer_email'],

        'phone' =>
            $booking['customer_phone']
    ],

    'check_in_date' =>
        $booking['check_in_date'],

    'check_out_date' =>
        $booking['check_out_date'],

    'number_of_nights' =>
        $numberOfNights,

    'total_guests' =>
        (int) $booking['total_guests'],

    'special_request' =>
        $booking['special_request'],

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
                $grossRoomAmount,
                2,
                '.',
                ''
            ),

        'discount_amount' =>
            number_format(
                $discountAmount,
                2,
                '.',
                ''
            ),

        'discount_type' =>
            normalizeRoomDiscountType((string) $booking['discount_type']),

        'discount_value' =>
            number_format(
                (float) $booking['discount_value'],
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

        'calculated_balance_amount' =>
            number_format(
                $calculatedBalance,
                2,
                '.',
                ''
            ),

        'manual_payment_method' =>
            $booking['manual_payment_method'],

        'currency' => 'INR',

        'price_includes_gst' => true
    ],

    'payment_status' =>
        $booking['payment_status'],

    'booking_status' =>
        $booking['booking_status'],

    'cancellation_reason' =>
        $booking['cancellation_reason'],

    'rooms' => [],

    'food_packages' => [],

    'food_items' => [],

    'payments' => [],

    'activity_logs' => [],

    'created_at' =>
        $booking['created_at'],

    'updated_at' =>
        $booking['updated_at']
];

/*
|--------------------------------------------------------------------------
| FETCH BOOKING ROOMS
|--------------------------------------------------------------------------
*/

$roomSql = "
    SELECT
        br.id,
        br.booking_id,
        br.room_id,
        br.room_price_per_night,
        br.number_of_nights,
        br.room_total,

        r.room_number,
        r.name AS room_name,
        r.description AS room_description,
        r.bed_count,
        r.guest_capacity,

        rt.id AS room_type_id,
        rt.name AS room_type_name,
        rt.slug AS room_type_slug

    FROM booking_rooms br

    INNER JOIN rooms r
        ON r.id = br.room_id

    INNER JOIN room_types rt
        ON rt.id = r.room_type_id

    WHERE br.booking_id = ?

    ORDER BY br.id ASC
";

$roomQuery = $conn->prepare($roomSql);

if (!$roomQuery) {
    bookingViewError(
        500,
        'Failed to prepare booking room query.'
    );
}

$roomQuery->bind_param(
    'i',
    $bookingId
);

if (!$roomQuery->execute()) {
    $roomQuery->close();

    bookingViewError(
        500,
        'Failed to fetch booking rooms.'
    );
}

$roomResult = $roomQuery->get_result();

while ($room = $roomResult->fetch_assoc()) {
    $bookingData['rooms'][] = [
        'id' => (int) $room['id'],

        'room_id' =>
            (int) $room['room_id'],

        'room_number' =>
            $room['room_number'],

        'room_name' =>
            $room['room_name'],

        'room_description' =>
            $room['room_description'],

        'bed_count' =>
            (int) $room['bed_count'],

        'bed_types' => [],

        'guest_capacity' =>
            (int) $room['guest_capacity'],

        'room_type' => [
            'id' =>
                (int) $room['room_type_id'],

            'name' =>
                $room['room_type_name'],

            'slug' =>
                $room['room_type_slug']
        ],

        'room_price_per_night' =>
            number_format(
                (float) $room['room_price_per_night'],
                2,
                '.',
                ''
            ),

        'number_of_nights' =>
            (int) $room['number_of_nights'],

        'room_total' =>
            number_format(
                (float) $room['room_total'],
                2,
                '.',
                ''
            )
    ];
}

$roomQuery->close();

$bookingBedTypes = loadRoomBedTypesByRoomIds(
    $conn,
    array_map(static function (array $room): int {
        return (int) $room['room_id'];
    }, $bookingData['rooms'])
);
foreach ($bookingData['rooms'] as &$bookingRoom) {
    $bookingRoom['bed_types'] = $bookingBedTypes[$bookingRoom['room_id']] ?? [];
    $bookingRoom['bed_type'] = count(array_unique($bookingRoom['bed_types'])) === 1
        ? ($bookingRoom['bed_types'][0] ?? 'King Bed')
        : implode(' / ', $bookingRoom['bed_types']);
}
unset($bookingRoom);

/*
|--------------------------------------------------------------------------
| FETCH FOOD PACKAGES
|--------------------------------------------------------------------------
*/

$packageSql = "
    SELECT
        bfp.id,
        bfp.booking_id,
        bfp.package_id,
        bfp.quantity,
        bfp.notes,

        rfp.name AS package_name,
        rfp.description AS package_description,
        rfp.meal_type,
        rfp.status AS package_status

    FROM booking_food_packages bfp

    INNER JOIN room_food_packages rfp
        ON rfp.id = bfp.package_id

    WHERE bfp.booking_id = ?

    ORDER BY bfp.id ASC
";

$packageQuery = $conn->prepare($packageSql);

if (!$packageQuery) {
    bookingViewError(
        500,
        'Failed to prepare food package query.'
    );
}

$packageQuery->bind_param(
    'i',
    $bookingId
);

if (!$packageQuery->execute()) {
    $packageQuery->close();

    bookingViewError(
        500,
        'Failed to fetch booking food packages.'
    );
}

$packageResult = $packageQuery->get_result();

while ($package = $packageResult->fetch_assoc()) {
    $bookingData['food_packages'][] = [
        'id' =>
            (int) $package['id'],

        'package_id' =>
            (int) $package['package_id'],

        'name' =>
            $package['package_name'],

        'description' =>
            $package['package_description'],

        'meal_type' =>
            $package['meal_type'],

        'quantity' =>
            (int) $package['quantity'],

        'notes' =>
            $package['notes'],

        'status' =>
            $package['package_status']
    ];
}

$packageQuery->close();

/*
|--------------------------------------------------------------------------
| FETCH CUSTOM FOOD ITEMS
|--------------------------------------------------------------------------
*/

$foodSql = "
    SELECT
        bfi.id,
        bfi.booking_id,
        bfi.food_item_id,
        bfi.quantity,
        bfi.notes,

        fi.name AS food_item_name,
        fi.description AS food_item_description,
        fi.image_path AS food_item_image,
        fi.food_type,
        fi.status AS food_item_status,

        fc.id AS category_id,
        fc.name AS category_name

    FROM booking_food_items bfi

    INNER JOIN food_items fi
        ON fi.id = bfi.food_item_id

    LEFT JOIN food_categories fc
        ON fc.id = fi.food_category_id

    WHERE bfi.booking_id = ?

    ORDER BY bfi.id ASC
";

$foodQuery = $conn->prepare($foodSql);

if (!$foodQuery) {
    bookingViewError(
        500,
        'Failed to prepare food item query.'
    );
}

$foodQuery->bind_param(
    'i',
    $bookingId
);

if (!$foodQuery->execute()) {
    $foodQuery->close();

    bookingViewError(
        500,
        'Failed to fetch booking food items.'
    );
}

$foodResult = $foodQuery->get_result();

while ($food = $foodResult->fetch_assoc()) {
    $category = null;

    if ($food['category_id'] !== null) {
        $category = [
            'id' =>
                (int) $food['category_id'],

            'name' =>
                $food['category_name']
        ];
    }

    $bookingData['food_items'][] = [
        'id' =>
            (int) $food['id'],

        'food_item_id' =>
            (int) $food['food_item_id'],

        'name' =>
            $food['food_item_name'],

        'description' =>
            $food['food_item_description'],

        'image_path' =>
            $food['food_item_image'],

        'food_type' =>
            $food['food_type'],

        'quantity' =>
            (int) $food['quantity'],

        'notes' =>
            $food['notes'],

        'status' =>
            $food['food_item_status'],

        'category' =>
            $category
    ];
}

$foodQuery->close();

/*
|--------------------------------------------------------------------------
| FETCH PAYMENTS
|--------------------------------------------------------------------------
| gateway_response is not exposed in the API response.
|--------------------------------------------------------------------------
*/

$paymentSql = "
    SELECT
        p.id,
        p.booking_id,
        p.payment_gateway,
        p.razorpay_order_id,
        p.razorpay_payment_id,
        p.razorpay_signature,
        p.amount,
        p.currency,
        p.payment_status,
        p.payment_method,
        p.paid_at,
        p.created_at,
        p.updated_at

    FROM payments p

    WHERE p.booking_id = ?

    ORDER BY p.id DESC
";

$paymentQuery = $conn->prepare($paymentSql);

if (!$paymentQuery) {
    bookingViewError(
        500,
        'Failed to prepare payment query.'
    );
}

$paymentQuery->bind_param(
    'i',
    $bookingId
);

if (!$paymentQuery->execute()) {
    $paymentQuery->close();

    bookingViewError(
        500,
        'Failed to fetch booking payments.'
    );
}

$paymentResult = $paymentQuery->get_result();

while ($payment = $paymentResult->fetch_assoc()) {
    $bookingData['payments'][] = [
        'id' =>
            (int) $payment['id'],

        'payment_gateway' =>
            $payment['payment_gateway'],

        'razorpay_order_id' =>
            $payment['razorpay_order_id'],

        'razorpay_payment_id' =>
            $payment['razorpay_payment_id'],

        'razorpay_signature' =>
            $payment['razorpay_signature'],

        'amount' =>
            number_format(
                (float) $payment['amount'],
                2,
                '.',
                ''
            ),

        'currency' =>
            $payment['currency'],

        'payment_status' =>
            $payment['payment_status'],

        'payment_method' =>
            $payment['payment_method'],

        'paid_at' =>
            $payment['paid_at'],

        'created_at' =>
            $payment['created_at'],

        'updated_at' =>
            $payment['updated_at']
    ];
}

$paymentQuery->close();

/*
|--------------------------------------------------------------------------
| FETCH ACTIVITY LOGS
|--------------------------------------------------------------------------
*/

$activitySql = "
    SELECT
        bal.id,
        bal.booking_id,
        bal.action,
        bal.description,
        bal.performed_by_admin_id,
        bal.created_at,

        au.name AS performed_by_admin_name,
        au.email AS performed_by_admin_email

    FROM booking_activity_logs bal

    LEFT JOIN admin_users au
        ON au.id = bal.performed_by_admin_id

    WHERE bal.booking_id = ?

    ORDER BY bal.id DESC
";

$activityQuery = $conn->prepare($activitySql);

if (!$activityQuery) {
    bookingViewError(
        500,
        'Failed to prepare activity log query.'
    );
}

$activityQuery->bind_param(
    'i',
    $bookingId
);

if (!$activityQuery->execute()) {
    $activityQuery->close();

    bookingViewError(
        500,
        'Failed to fetch booking activity logs.'
    );
}

$activityResult = $activityQuery->get_result();

while ($activity = $activityResult->fetch_assoc()) {
    $performedBy = null;

    if ($activity['performed_by_admin_id'] !== null) {
        $performedBy = [
            'id' =>
                (int) $activity['performed_by_admin_id'],

            'name' =>
                $activity['performed_by_admin_name'],

            'email' =>
                $activity['performed_by_admin_email']
        ];
    }

    $bookingData['activity_logs'][] = [
        'id' =>
            (int) $activity['id'],

        'action' =>
            $activity['action'],

        'description' =>
            $activity['description'],

        'performed_by' =>
            $performedBy,

        'created_at' =>
            $activity['created_at']
    ];
}

$activityQuery->close();

/*
|--------------------------------------------------------------------------
| FINAL RESPONSE
|--------------------------------------------------------------------------
*/

http_response_code(200);

echo json_encode([
    'status' => true,

    'message' =>
        'Booking details fetched successfully.',

    'data' =>
        $bookingData
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

exit;
