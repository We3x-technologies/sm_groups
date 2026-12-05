
<?php

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    header('Allow: GET, OPTIONS');

    echo json_encode([
        'status' => false,
        'message' => 'Only GET method is allowed.'
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';
require_once __DIR__ . '/../config/room_pricing.php';

/*
|--------------------------------------------------------------------------
| AUTHENTICATION
|--------------------------------------------------------------------------
*/

try {
    $user = requireAnyUser();
} catch (Throwable $e) {
    http_response_code(401);

    echo json_encode([
        'status' => false,
        'message' => 'Authentication is required.'
    ]);
    exit;
}

$userId = (int) ($user['sub'] ?? 0);
$userRole = $user['role'] ?? '';

if ($userId <= 0) {
    http_response_code(401);

    echo json_encode([
        'status' => false,
        'message' => 'Invalid user information.'
    ]);
    exit;
}

/*
|--------------------------------------------------------------------------
| DATABASE CONNECTION
|--------------------------------------------------------------------------
*/

if (!isset($conn) || !($conn instanceof mysqli)) {
    http_response_code(500);

    echo json_encode([
        'status' => false,
        'message' => 'Database connection is not available.'
    ]);
    exit;
}

$conn->set_charset('utf8mb4');

/*
|--------------------------------------------------------------------------
| ROLE VALIDATION
|--------------------------------------------------------------------------
*/

if (
    !in_array(
        $userRole,
        ['admin', 'staff', 'customer'],
        true
    )
) {
    http_response_code(403);

    echo json_encode([
        'status' => false,
        'message' => 'Invalid user role.'
    ]);
    exit;
}

/*
|--------------------------------------------------------------------------
| ALLOWED QUERY PARAMETERS
|--------------------------------------------------------------------------
*/

$allowedParams = [
    'booking_id',
    'booking_reference',
    'customer_id',
    'customer_search',
    'search',
    'check_in_date',
    'check_out_date',
    'booking_status',
    'payment_status',
    'booking_source',
    'min_amount',
    'max_amount',
    'page',
    'limit',
    'sort_by',
    'sort_order'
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
| VALIDATION HELPERS
|--------------------------------------------------------------------------
*/

function listError(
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

function validatePositiveInt($value): bool
{
    return (
        is_string($value) &&
        preg_match('/^[1-9][0-9]*$/', $value) === 1
    );
}

function validateNonNegativeMoney($value): bool
{
    return (
        is_string($value) &&
        preg_match('/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/', $value) === 1 &&
        (float) $value <= 1000000000
    );
}

function validateDateValue($value): bool
{
    if (
        !is_string($value) ||
        !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)
    ) {
        return false;
    }

    $date = DateTime::createFromFormat('!Y-m-d', $value);

    return (
        $date !== false &&
        $date->format('Y-m-d') === $value
    );
}

function validEnumFilter(
    string $key,
    array $allowedValues
): ?string {
    if (!isset($_GET[$key])) {
        return null;
    }

    if (!is_string($_GET[$key])) {
        listError(
            422,
            $key . ' must be a string.'
        );
    }

    $value = trim($_GET[$key]);

    if (!in_array($value, $allowedValues, true)) {
        listError(
            422,
            'Invalid ' . $key . '.',
            [
                'allowed_values' => $allowedValues
            ]
        );
    }

    return $value;
}

function bindDynamicParams(
    mysqli_stmt $stmt,
    string $types,
    array &$params
): bool {
    if ($types === '') {
        return true;
    }

    $bindArgs = [$types];

    foreach ($params as $key => &$value) {
        $bindArgs[] = &$value;
    }

    return call_user_func_array(
        [$stmt, 'bind_param'],
        $bindArgs
    );
}

/*
|--------------------------------------------------------------------------
| BOOKING ID VALIDATION
|--------------------------------------------------------------------------
*/

$bookingId = null;

if (isset($_GET['booking_id'])) {
    if (!validatePositiveInt($_GET['booking_id'])) {
        listError(
            422,
            'booking_id must be a positive integer.'
        );
    }

    $bookingId = (int) $_GET['booking_id'];
}

/*
|--------------------------------------------------------------------------
| BOOKING REFERENCE VALIDATION
|--------------------------------------------------------------------------
*/

$bookingReference = null;

if (isset($_GET['booking_reference'])) {
    if (
        !is_string($_GET['booking_reference']) ||
        trim($_GET['booking_reference']) === '' ||
        strlen(trim($_GET['booking_reference'])) > 50
    ) {
        listError(
            422,
            'booking_reference must be a valid string of up to 50 characters.'
        );
    }

    $bookingReference = trim(
        $_GET['booking_reference']
    );
}

/*
|--------------------------------------------------------------------------
| CUSTOMER ID VALIDATION
|--------------------------------------------------------------------------
*/

$customerId = null;

if (isset($_GET['customer_id'])) {
    if (!validatePositiveInt($_GET['customer_id'])) {
        listError(
            422,
            'customer_id must be a positive integer.'
        );
    }

    $customerId = (int) $_GET['customer_id'];
}

/*
|--------------------------------------------------------------------------
| CUSTOMER SEARCH VALIDATION
|--------------------------------------------------------------------------
*/

$customerSearch = null;

if (isset($_GET['customer_search'])) {
    if (
        !is_string($_GET['customer_search']) ||
        strlen(trim($_GET['customer_search'])) > 100
    ) {
        listError(
            422,
            'customer_search must be a string of up to 100 characters.'
        );
    }

    $customerSearch = trim(
        $_GET['customer_search']
    );

    if ($customerSearch === '') {
        $customerSearch = null;
    }
}

/*
|--------------------------------------------------------------------------
| GENERAL SEARCH VALIDATION
|--------------------------------------------------------------------------
*/

$search = null;

if (isset($_GET['search'])) {
    if (
        !is_string($_GET['search']) ||
        strlen(trim($_GET['search'])) > 150
    ) {
        listError(
            422,
            'search must be a string of up to 150 characters.'
        );
    }

    $search = trim($_GET['search']);

    if ($search === '') {
        $search = null;
    }
}

/*
|--------------------------------------------------------------------------
| CHECK-IN DATE VALIDATION
|--------------------------------------------------------------------------
*/

$checkInDate = null;

if (isset($_GET['check_in_date'])) {
    if (!validateDateValue($_GET['check_in_date'])) {
        listError(
            422,
            'check_in_date must be a valid date in YYYY-MM-DD format.'
        );
    }

    $checkInDate = $_GET['check_in_date'];
}

/*
|--------------------------------------------------------------------------
| CHECK-OUT DATE VALIDATION
|--------------------------------------------------------------------------
*/

$checkOutDate = null;

if (isset($_GET['check_out_date'])) {
    if (!validateDateValue($_GET['check_out_date'])) {
        listError(
            422,
            'check_out_date must be a valid date in YYYY-MM-DD format.'
        );
    }

    $checkOutDate = $_GET['check_out_date'];
}

if (
    $checkInDate !== null &&
    $checkOutDate !== null &&
    $checkOutDate <= $checkInDate
) {
    listError(
        422,
        'check_out_date must be later than check_in_date.'
    );
}

/*
|--------------------------------------------------------------------------
| BOOKING STATUS VALIDATION
|--------------------------------------------------------------------------
*/

$bookingStatus = validEnumFilter(
    'booking_status',
    [
        'pending',
        'confirmed',
        'checked_in',
        'checked_out',
        'cancelled',
        'no_show'
    ]
);

/*
|--------------------------------------------------------------------------
| PAYMENT STATUS VALIDATION
|--------------------------------------------------------------------------
*/

$paymentStatus = validEnumFilter(
    'payment_status',
    [
        'pending',
        'partial',
        'paid',
        'failed',
        'refunded'
    ]
);

$bookingSource = validEnumFilter(
    'booking_source',
    [
        'online',
        'admin_manual'
    ]
);

/*
|--------------------------------------------------------------------------
| MINIMUM AMOUNT VALIDATION
|--------------------------------------------------------------------------
*/

$minAmount = null;

if (isset($_GET['min_amount'])) {
    if (!validateNonNegativeMoney($_GET['min_amount'])) {
        listError(
            422,
            'min_amount must be a non-negative amount with up to 2 decimal places.'
        );
    }

    $minAmount = (float) $_GET['min_amount'];
}

/*
|--------------------------------------------------------------------------
| MAXIMUM AMOUNT VALIDATION
|--------------------------------------------------------------------------
*/

$maxAmount = null;

if (isset($_GET['max_amount'])) {
    if (!validateNonNegativeMoney($_GET['max_amount'])) {
        listError(
            422,
            'max_amount must be a non-negative amount with up to 2 decimal places.'
        );
    }

    $maxAmount = (float) $_GET['max_amount'];
}

if (
    $minAmount !== null &&
    $maxAmount !== null &&
    $minAmount > $maxAmount
) {
    listError(
        422,
        'min_amount cannot be greater than max_amount.'
    );
}

/*
|--------------------------------------------------------------------------
| PAGINATION VALIDATION
|--------------------------------------------------------------------------
*/

$page = 1;

if (isset($_GET['page'])) {
    if (!validatePositiveInt($_GET['page'])) {
        listError(
            422,
            'page must be a positive integer.'
        );
    }

    $page = (int) $_GET['page'];
}

$limit = 10;

if (isset($_GET['limit'])) {
    if (!validatePositiveInt($_GET['limit'])) {
        listError(
            422,
            'limit must be a positive integer.'
        );
    }

    $limit = (int) $_GET['limit'];

    if ($limit > 100) {
        listError(
            422,
            'limit cannot exceed 100.'
        );
    }
}

if ($page > 1000000) {
    listError(
        422,
        'page value is too large.'
    );
}

$offset = ($page - 1) * $limit;

/*
|--------------------------------------------------------------------------
| SORT VALIDATION
|--------------------------------------------------------------------------
*/

$sortMap = [
    'id' => 'rb.id',
    'booking_reference' => 'rb.booking_reference',
    'check_in_date' => 'rb.check_in_date',
    'check_out_date' => 'rb.check_out_date',
    'total_amount' => 'rb.total_amount',
    'payment_status' => 'rb.payment_status',
    'booking_status' => 'rb.booking_status',
    'created_at' => 'rb.created_at'
];

$sortBy = $_GET['sort_by'] ?? 'created_at';

if (
    !is_string($sortBy) ||
    !array_key_exists($sortBy, $sortMap)
) {
    listError(
        422,
        'Invalid sort_by value.',
        [
            'allowed_values' => array_keys($sortMap)
        ]
    );
}

$sortOrder = strtoupper(
    $_GET['sort_order'] ?? 'DESC'
);

if (!in_array($sortOrder, ['ASC', 'DESC'], true)) {
    listError(
        422,
        'sort_order must be ASC or DESC.'
    );
}

/*
|--------------------------------------------------------------------------
| BUILD FILTERS
|--------------------------------------------------------------------------
*/

$where = [];
$types = '';
$params = [];

if ($bookingId !== null) {
    $where[] = 'rb.id = ?';
    $types .= 'i';
    $params[] = $bookingId;
}

if ($bookingReference !== null) {
    $where[] = 'rb.booking_reference = ?';
    $types .= 's';
    $params[] = $bookingReference;
}

if ($customerId !== null) {
    $where[] = 'rb.customer_id = ?';
    $types .= 'i';
    $params[] = $customerId;
}

if ($checkInDate !== null) {
    $where[] = 'rb.check_in_date >= ?';
    $types .= 's';
    $params[] = $checkInDate;
}

if ($checkOutDate !== null) {
    $where[] = 'rb.check_out_date <= ?';
    $types .= 's';
    $params[] = $checkOutDate;
}

if ($bookingStatus !== null) {
    $where[] = 'rb.booking_status = ?';
    $types .= 's';
    $params[] = $bookingStatus;
}

if ($paymentStatus !== null) {
    $where[] = 'rb.payment_status = ?';
    $types .= 's';
    $params[] = $paymentStatus;
}

if ($bookingSource !== null) {
    $where[] = 'rb.booking_source = ?';
    $types .= 's';
    $params[] = $bookingSource;
}

if ($minAmount !== null) {
    $where[] = 'rb.total_amount >= ?';
    $types .= 'd';
    $params[] = $minAmount;
}

if ($maxAmount !== null) {
    $where[] = 'rb.total_amount <= ?';
    $types .= 'd';
    $params[] = $maxAmount;
}

if ($customerSearch !== null) {
    $where[] = '(
        c.name LIKE ?
        OR c.email LIKE ?
        OR c.phone LIKE ?
    )';

    $searchValue = '%' . $customerSearch . '%';

    $types .= 'sss';
    $params[] = $searchValue;
    $params[] = $searchValue;
    $params[] = $searchValue;
}

if ($search !== null) {
    $where[] = '(
        rb.booking_reference LIKE ?
        OR c.name LIKE ?
        OR c.email LIKE ?
        OR c.phone LIKE ?
    )';

    $searchValue = '%' . $search . '%';

    $types .= 'ssss';
    $params[] = $searchValue;
    $params[] = $searchValue;
    $params[] = $searchValue;
    $params[] = $searchValue;
}

/*
|--------------------------------------------------------------------------
| CUSTOMER ROLE RESTRICTION
|--------------------------------------------------------------------------
*/

if ($userRole === 'customer') {
    $customerLookup = $conn->prepare(
        'SELECT id FROM customers WHERE id = ? LIMIT 1'
    );

    if (!$customerLookup) {
        listError(
            500,
            'Failed to prepare customer authorization query.'
        );
    }

    $customerLookup->bind_param('i', $userId);

    if (!$customerLookup->execute()) {
        $customerLookup->close();

        listError(
            500,
            'Failed to validate customer access.'
        );
    }

    $customerResult = $customerLookup->get_result();
    $customerRow = $customerResult->fetch_assoc();
    $customerLookup->close();

    if (!$customerRow) {
        listError(
            403,
            'Customer account was not found.'
        );
    }

    $where[] = 'rb.customer_id = ?';
    $types .= 'i';
    $params[] = $userId;
}

$whereSql = '';

if (!empty($where)) {
    $whereSql = ' WHERE ' . implode(' AND ', $where);
}

/*
|--------------------------------------------------------------------------
| COUNT BOOKINGS
|--------------------------------------------------------------------------
*/

$countSql = "
    SELECT COUNT(*) AS total
    FROM room_bookings rb
    INNER JOIN customers c
        ON c.id = rb.customer_id
    $whereSql
";

$stmt = $conn->prepare($countSql);

if (!$stmt) {
    listError(
        500,
        'Failed to prepare booking count query.'
    );
}

$countParams = $params;

if (!bindDynamicParams($stmt, $types, $countParams)) {
    $stmt->close();

    listError(
        500,
        'Failed to bind booking count parameters.'
    );
}

if (!$stmt->execute()) {
    $stmt->close();

    listError(
        500,
        'Failed to count bookings.'
    );
}

$result = $stmt->get_result();
$countData = $result->fetch_assoc();
$stmt->close();

$totalRecords = (int) ($countData['total'] ?? 0);

/*
|--------------------------------------------------------------------------
| FETCH BOOKINGS
| Added manual pricing and payment fields.
|--------------------------------------------------------------------------
*/

$mainSql = "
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

    $whereSql

    ORDER BY
        {$sortMap[$sortBy]} $sortOrder

    LIMIT ? OFFSET ?
";

$stmt = $conn->prepare($mainSql);

if (!$stmt) {
    listError(
        500,
        'Failed to prepare booking list query.'
    );
}

$listTypes = $types . 'ii';
$listParams = $params;
$listParams[] = $limit;
$listParams[] = $offset;

if (!bindDynamicParams($stmt, $listTypes, $listParams)) {
    $stmt->close();

    listError(
        500,
        'Failed to bind booking list parameters.'
    );
}

if (!$stmt->execute()) {
    $stmt->close();

    listError(
        500,
        'Failed to fetch bookings.'
    );
}

$result = $stmt->get_result();
$bookings = [];

while ($row = $result->fetch_assoc()) {
    $id = (int) $row['id'];

    $checkIn = new DateTime($row['check_in_date']);
    $checkOut = new DateTime($row['check_out_date']);

    $nights = (int) $checkIn->diff($checkOut)->days;

    $totalAmount = (float) $row['total_amount'];
    $amountReceived = (float) $row['amount_received'];
    $storedBalance = (float) $row['balance_amount'];

    /*
     * Response uses the stored balance, while also providing
     * a calculated balance for consistency checking.
     */
    $calculatedBalance = round(
        max(0, $totalAmount - $amountReceived),
        2
    );

    $bookings[$id] = [
        'id' => $id,

        'booking_reference' =>
            $row['booking_reference'],

        'booking_source' =>
            $row['booking_source'],

        'created_by_admin_id' =>
            $row['created_by_admin_id'] !== null
                ? (int) $row['created_by_admin_id']
                : null,

        'customer' => [
            'id' => (int) $row['customer_id'],
            'name' => $row['customer_name'],
            'email' => $row['customer_email'],
            'phone' => $row['customer_phone']
        ],

        'check_in_date' =>
            $row['check_in_date'],

        'check_out_date' =>
            $row['check_out_date'],

        'number_of_nights' =>
            $nights,

        'total_guests' =>
            (int) $row['total_guests'],

        'special_request' =>
            $row['special_request'],

        'pricing' => [
            'room_subtotal' =>
                number_format(
                    (float) $row['room_subtotal'],
                    2,
                    '.',
                    ''
                ),

            'gst_rate' =>
                number_format(
                    (float) $row['gst_rate'],
                    2,
                    '.',
                    ''
                ),

            'gst_amount' =>
                number_format(
                    (float) $row['gst_amount'],
                    2,
                    '.',
                    ''
                ),

            'gross_room_amount' =>
                number_format(
                    (float) $row['gross_room_amount'],
                    2,
                    '.',
                    ''
                ),

            'discount_amount' =>
                number_format(
                    (float) $row['discount_amount'],
                    2,
                    '.',
                    ''
                ),

            'discount_type' =>
                normalizeRoomDiscountType((string) $row['discount_type']),

            'discount_value' =>
                number_format(
                    (float) $row['discount_value'],
                    2,
                    '.',
                    ''
                ),

            'discount_reason' =>
                $row['discount_reason'],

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
                    $storedBalance,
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
                $row['manual_payment_method'],

            'currency' => 'INR',
            'price_includes_gst' => true
        ],

        'payment_status' =>
            $row['payment_status'],

        'booking_status' =>
            $row['booking_status'],

        'cancellation_reason' =>
            $row['cancellation_reason'],

        'rooms' => [],
        'food_packages' => [],
        'food_items' => [],
        'payments' => [],

        'created_at' =>
            $row['created_at'],

        'updated_at' =>
            $row['updated_at']
    ];
}

$stmt->close();

/*
|--------------------------------------------------------------------------
| NO RECORDS
|--------------------------------------------------------------------------
*/

if (empty($bookings)) {
    http_response_code(200);

    echo json_encode([
        'status' => true,
        'message' => 'No bookings found.',
        'data' => [],
        'pagination' => [
            'current_page' => $page,
            'per_page' => $limit,
            'total_records' => 0,
            'total_pages' => 0,
            'has_previous_page' => false,
            'has_next_page' => false
        ]
    ]);

    exit;
}

/*
|--------------------------------------------------------------------------
| BOOKING IDS FOR RELATED QUERIES
|--------------------------------------------------------------------------
*/

$bookingIds = array_keys($bookings);

$placeholders = implode(
    ',',
    array_fill(0, count($bookingIds), '?')
);

$idTypes = str_repeat('i', count($bookingIds));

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

        rt.id AS room_type_id,
        rt.name AS room_type_name

    FROM booking_rooms br

    INNER JOIN rooms r
        ON r.id = br.room_id

    INNER JOIN room_types rt
        ON rt.id = r.room_type_id

    WHERE br.booking_id IN ($placeholders)

    ORDER BY
        br.booking_id ASC,
        br.id ASC
";

$stmt = $conn->prepare($roomSql);

if (!$stmt) {
    listError(
        500,
        'Failed to prepare booking rooms query.'
    );
}

$roomParams = $bookingIds;

if (!bindDynamicParams($stmt, $idTypes, $roomParams)) {
    $stmt->close();

    listError(
        500,
        'Failed to bind booking room parameters.'
    );
}

if (!$stmt->execute()) {
    $stmt->close();

    listError(
        500,
        'Failed to fetch booking rooms.'
    );
}

$result = $stmt->get_result();

while ($row = $result->fetch_assoc()) {
    $bookingIdValue = (int) $row['booking_id'];

    if (!isset($bookings[$bookingIdValue])) {
        continue;
    }

    $bookings[$bookingIdValue]['rooms'][] = [
        'id' => (int) $row['id'],
        'room_id' => (int) $row['room_id'],
        'room_number' => $row['room_number'],
        'room_name' => $row['room_name'],

        'room_type' => [
            'id' => (int) $row['room_type_id'],
            'name' => $row['room_type_name']
        ],

        'room_price_per_night' =>
            number_format(
                (float) $row['room_price_per_night'],
                2,
                '.',
                ''
            ),

        'number_of_nights' =>
            (int) $row['number_of_nights'],

        'room_total' =>
            number_format(
                (float) $row['room_total'],
                2,
                '.',
                ''
            )
    ];
}

$stmt->close();

/*
|--------------------------------------------------------------------------
| FETCH BOOKING FOOD PACKAGES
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

    WHERE bfp.booking_id IN ($placeholders)

    ORDER BY
        bfp.booking_id ASC,
        bfp.id ASC
";

$stmt = $conn->prepare($packageSql);

if (!$stmt) {
    listError(
        500,
        'Failed to prepare booking food package query.'
    );
}

$packageParams = $bookingIds;

if (!bindDynamicParams($stmt, $idTypes, $packageParams)) {
    $stmt->close();

    listError(
        500,
        'Failed to bind food package parameters.'
    );
}

if (!$stmt->execute()) {
    $stmt->close();

    listError(
        500,
        'Failed to fetch booking food packages.'
    );
}

$result = $stmt->get_result();

while ($row = $result->fetch_assoc()) {
    $bookingIdValue = (int) $row['booking_id'];

    if (!isset($bookings[$bookingIdValue])) {
        continue;
    }

    $bookings[$bookingIdValue]['food_packages'][] = [
        'id' => (int) $row['id'],
        'package_id' => (int) $row['package_id'],
        'name' => $row['package_name'],
        'description' => $row['package_description'],
        'meal_type' => $row['meal_type'],
        'quantity' => (int) $row['quantity'],
        'notes' => $row['notes'],
        'status' => $row['package_status']
    ];
}

$stmt->close();

/*
|--------------------------------------------------------------------------
| FETCH BOOKING FOOD ITEMS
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

    WHERE bfi.booking_id IN ($placeholders)

    ORDER BY
        bfi.booking_id ASC,
        bfi.id ASC
";

$stmt = $conn->prepare($foodSql);

if (!$stmt) {
    listError(
        500,
        'Failed to prepare booking food item query.'
    );
}

$foodParams = $bookingIds;

if (!bindDynamicParams($stmt, $idTypes, $foodParams)) {
    $stmt->close();

    listError(
        500,
        'Failed to bind food item parameters.'
    );
}

if (!$stmt->execute()) {
    $stmt->close();

    listError(
        500,
        'Failed to fetch booking food items.'
    );
}

$result = $stmt->get_result();

while ($row = $result->fetch_assoc()) {
    $bookingIdValue = (int) $row['booking_id'];

    if (!isset($bookings[$bookingIdValue])) {
        continue;
    }

    $category = null;

    if ($row['category_id'] !== null) {
        $category = [
            'id' => (int) $row['category_id'],
            'name' => $row['category_name']
        ];
    }

    $bookings[$bookingIdValue]['food_items'][] = [
        'id' => (int) $row['id'],
        'food_item_id' => (int) $row['food_item_id'],
        'name' => $row['food_item_name'],
        'description' => $row['food_item_description'],
        'image_path' => $row['food_item_image'],
        'food_type' => $row['food_type'],
        'quantity' => (int) $row['quantity'],
        'notes' => $row['notes'],
        'status' => $row['food_item_status'],
        'category' => $category
    ];
}

$stmt->close();

/*
|--------------------------------------------------------------------------
| FETCH EXISTING PAYMENT RECORDS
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

    WHERE p.booking_id IN ($placeholders)

    ORDER BY
        p.booking_id ASC,
        p.id DESC
";

$stmt = $conn->prepare($paymentSql);

if (!$stmt) {
    listError(
        500,
        'Failed to prepare payment query.'
    );
}

$paymentParams = $bookingIds;

if (!bindDynamicParams($stmt, $idTypes, $paymentParams)) {
    $stmt->close();

    listError(
        500,
        'Failed to bind payment parameters.'
    );
}

if (!$stmt->execute()) {
    $stmt->close();

    listError(
        500,
        'Failed to fetch booking payments.'
    );
}

$result = $stmt->get_result();

while ($row = $result->fetch_assoc()) {
    $bookingIdValue = (int) $row['booking_id'];

    if (!isset($bookings[$bookingIdValue])) {
        continue;
    }

    $bookings[$bookingIdValue]['payments'][] = [
        'id' => (int) $row['id'],

        'payment_gateway' =>
            $row['payment_gateway'],

        'razorpay_order_id' =>
            $row['razorpay_order_id'],

        'razorpay_payment_id' =>
            $row['razorpay_payment_id'],

        'razorpay_signature' =>
            $row['razorpay_signature'],

        'amount' =>
            number_format(
                (float) $row['amount'],
                2,
                '.',
                ''
            ),

        'currency' =>
            $row['currency'],

        'payment_status' =>
            $row['payment_status'],

        'payment_method' =>
            $row['payment_method'],

        'paid_at' =>
            $row['paid_at'],

        'created_at' =>
            $row['created_at'],

        'updated_at' =>
            $row['updated_at']
    ];
}

$stmt->close();

/*
|--------------------------------------------------------------------------
| REINDEX BOOKINGS
|--------------------------------------------------------------------------
*/

$bookings = array_values($bookings);

/*
|--------------------------------------------------------------------------
| PAGINATION
|--------------------------------------------------------------------------
*/

$totalPages = $totalRecords > 0
    ? (int) ceil($totalRecords / $limit)
    : 0;

/*
|--------------------------------------------------------------------------
| FINAL RESPONSE
|--------------------------------------------------------------------------
*/

http_response_code(200);

echo json_encode(
    [
        'status' => true,

        'message' =>
            'Bookings fetched successfully.',

        'data' => $bookings,

        'pagination' => [
            'current_page' => $page,
            'per_page' => $limit,
            'total_records' => $totalRecords,
            'total_pages' => $totalPages,
            'has_previous_page' => $page > 1,
            'has_next_page' => $page < $totalPages
        ],

        'filters' => [
            'booking_id' => $bookingId,
            'booking_reference' => $bookingReference,
            'customer_id' => $customerId,
            'customer_search' => $customerSearch,
            'search' => $search,
            'check_in_date' => $checkInDate,
            'check_out_date' => $checkOutDate,
            'booking_status' => $bookingStatus,
            'payment_status' => $paymentStatus,
            'min_amount' => $minAmount,
            'max_amount' => $maxAmount
        ],

        'sorting' => [
            'sort_by' => $sortBy,
            'sort_order' => $sortOrder
        ]
    ],
    JSON_UNESCAPED_UNICODE |
    JSON_UNESCAPED_SLASHES
);

exit;
