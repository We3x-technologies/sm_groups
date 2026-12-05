<?php
/**
 * SM GROUP - Admin-created room booking
 * POST JSON endpoint. Uses the existing Core PHP + MySQL schema.
 */

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

function jsonResponse(int $statusCode, bool $status, string $message, array $extra = []): void
{
    http_response_code($statusCode);
    echo json_encode(array_merge([
        'status' => $status,
        'message' => $message
    ], $extra), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function positiveInt($value): bool
{
    return (is_int($value) || (is_string($value) && ctype_digit($value))) && (int)$value > 0;
}

function validDate(string $date): bool
{
    $parsed = DateTime::createFromFormat('!Y-m-d', $date);
    return $parsed !== false && $parsed->format('Y-m-d') === $date;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST, OPTIONS');
    jsonResponse(405, false, 'Only POST method is allowed.');
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';
require_once __DIR__ . '/../config/room_pricing.php';
require_once __DIR__ . '/../config/room_beds.php';

// ADMIN AUTHENTICATION: endpoint must never be accessible to customers.
try {
    $admin = requireAdmin();
} catch (Throwable $e) {
    jsonResponse(401, false, 'Admin authentication is required.');
}

$adminId = (int)($admin['sub'] ?? $admin['id'] ?? 0);
if ($adminId <= 0) {
    jsonResponse(401, false, 'Invalid admin token information.');
}

$rawInput = file_get_contents('php://input');
if ($rawInput === false || trim($rawInput) === '') {
    jsonResponse(400, false, 'Request body is required.');
}

$data = json_decode($rawInput, true);
if (json_last_error() !== JSON_ERROR_NONE || !is_array($data)) {
    jsonResponse(400, false, 'Request body must contain valid JSON object data.');
}

$allowedKeys = [
    'customer_id', 'customer_name', 'customer_phone', 'customer_email',
    'check_in_date', 'check_out_date', 'total_guests', 'room_ids',
    'special_request', 'food_packages', 'food_items',
    'manual_room_amount', 'discount_amount', 'amount_received',
    'payment_method', 'discount_reason'
];
$unknownKeys = array_values(array_diff(array_keys($data), $allowedKeys));
if ($unknownKeys) {
    jsonResponse(422, false, 'Unknown field(s) found in request.', ['fields' => $unknownKeys]);
}

// Validate check-in/check-out dates.
$checkInDate = isset($data['check_in_date']) && is_string($data['check_in_date']) ? trim($data['check_in_date']) : '';
$checkOutDate = isset($data['check_out_date']) && is_string($data['check_out_date']) ? trim($data['check_out_date']) : '';
if (!validDate($checkInDate)) {
    jsonResponse(422, false, 'check_in_date must be a valid date in YYYY-MM-DD format.');
}
if (!validDate($checkOutDate)) {
    jsonResponse(422, false, 'check_out_date must be a valid date in YYYY-MM-DD format.');
}
$today = date('Y-m-d');
if ($checkInDate < $today) {
    jsonResponse(422, false, 'Check-in date cannot be in the past.');
}
if ($checkOutDate <= $checkInDate) {
    jsonResponse(422, false, 'Check-out date must be later than check-in date.');
}
$checkIn = new DateTime($checkInDate);
$checkOut = new DateTime($checkOutDate);
$numberOfNights = (int)$checkIn->diff($checkOut)->days;
if ($numberOfNights < 1 || $numberOfNights > 365) {
    jsonResponse(422, false, 'Booking duration must be between 1 and 365 nights.');
}

// Validate guest count.
$totalGuestsRaw = $data['total_guests'] ?? 1;
if (!positiveInt($totalGuestsRaw) || (int)$totalGuestsRaw > 1000) {
    jsonResponse(422, false, 'total_guests must be an integer between 1 and 1000.');
}
$totalGuests = (int)$totalGuestsRaw;

// Validate selected room IDs.
if (!isset($data['room_ids']) || !is_array($data['room_ids']) || count($data['room_ids']) < 1) {
    jsonResponse(422, false, 'room_ids must be a non-empty array of room IDs.');
}
if (count($data['room_ids']) > 20) {
    jsonResponse(422, false, 'A maximum of 20 rooms can be included in one booking.');
}
$roomIds = [];
foreach ($data['room_ids'] as $index => $roomIdValue) {
    if (!positiveInt($roomIdValue)) {
        jsonResponse(422, false, "room_ids[$index] must be a positive integer.");
    }
    $roomId = (int)$roomIdValue;
    if (in_array($roomId, $roomIds, true)) {
        jsonResponse(422, false, "Duplicate room ID $roomId is not allowed.");
    }
    $roomIds[] = $roomId;
}

// Validate manual pricing and payment inputs.
function validMoneyInput($value): bool
{
    return (is_int($value) || is_float($value) || (is_string($value) && trim($value) !== ''))
        && is_numeric($value)
        && is_finite((float)$value)
        && (float)$value >= 0
        && (float)$value <= 100000000;
}

$manualRoomAmount = null;
if (array_key_exists('manual_room_amount', $data) && $data['manual_room_amount'] !== null && $data['manual_room_amount'] !== '') {
    if (!validMoneyInput($data['manual_room_amount'])) {
        jsonResponse(422, false, 'manual_room_amount must be a valid amount between 0 and 100000000.');
    }
    $manualRoomAmount = round((float)$data['manual_room_amount'], 2);
    if ($manualRoomAmount <= 0) {
        jsonResponse(422, false, 'manual_room_amount must be greater than 0 when provided.');
    }
}

$discountAmount = 0.00;
if (array_key_exists('discount_amount', $data)) {
    if (!validMoneyInput($data['discount_amount'])) {
        jsonResponse(422, false, 'discount_amount must be a valid amount between 0 and 100000000.');
    }
    $discountAmount = round((float)$data['discount_amount'], 2);
}

$amountReceived = 0.00;
if (array_key_exists('amount_received', $data)) {
    if (!validMoneyInput($data['amount_received'])) {
        jsonResponse(422, false, 'amount_received must be a valid amount between 0 and 100000000.');
    }
    $amountReceived = round((float)$data['amount_received'], 2);
}

$paymentMethod = null;
if (array_key_exists('payment_method', $data) && $data['payment_method'] !== null && $data['payment_method'] !== '') {
    if (!is_string($data['payment_method'])) {
        jsonResponse(422, false, 'payment_method must be a string or null.');
    }
    $paymentMethod = strtolower(trim($data['payment_method']));
    $allowedPaymentMethods = ['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other'];
    if (!in_array($paymentMethod, $allowedPaymentMethods, true)) {
        jsonResponse(422, false, 'payment_method must be one of: cash, upi, card, bank_transfer, cheque, other.');
    }
}

$discountReason = null;
if (array_key_exists('discount_reason', $data) && $data['discount_reason'] !== null) {
    if (!is_string($data['discount_reason'])) {
        jsonResponse(422, false, 'discount_reason must be a string or null.');
    }
    $discountReason = trim($data['discount_reason']);
    if ($discountReason === '') $discountReason = null;
    if ($discountReason !== null && mb_strlen($discountReason) > 500) {
        jsonResponse(422, false, 'discount_reason cannot exceed 500 characters.');
    }
}
if ($amountReceived > 0 && $paymentMethod === null) {
    jsonResponse(422, false, 'payment_method is required when amount_received is greater than 0.');
}
if ($discountAmount > 0 && $discountReason === null) {
    // The reason is optional for operational flexibility; no error is raised.
}

// Validate optional special request.
$specialRequest = null;
if (array_key_exists('special_request', $data) && $data['special_request'] !== null) {
    if (!is_string($data['special_request'])) {
        jsonResponse(422, false, 'special_request must be a string or null.');
    }
    $specialRequest = trim($data['special_request']);
    if ($specialRequest === '') $specialRequest = null;
    if ($specialRequest !== null && mb_strlen($specialRequest) > 2000) {
        jsonResponse(422, false, 'special_request cannot exceed 2000 characters.');
    }
}

// Customer can be selected by customer_id, or resolved/created using customer details.
$customerId = 0;
$customerName = isset($data['customer_name']) && is_string($data['customer_name']) ? trim($data['customer_name']) : '';
$customerPhone = isset($data['customer_phone']) && is_string($data['customer_phone']) ? trim($data['customer_phone']) : '';
$customerEmail = isset($data['customer_email']) && is_string($data['customer_email']) ? strtolower(trim($data['customer_email'])) : '';

if (isset($data['customer_id'])) {
    if (!positiveInt($data['customer_id'])) {
        jsonResponse(422, false, 'customer_id must be a positive integer.');
    }
    if ($customerName !== '' || $customerPhone !== '' || $customerEmail !== '') {
        jsonResponse(422, false, 'Send either customer_id or customer details, not both.');
    }
    $customerId = (int)$data['customer_id'];
} else {
    if ($customerName === '' || $customerPhone === '') {
        jsonResponse(422, false, 'customer_name and customer_phone are required when customer_id is not provided.');
    }
    if (mb_strlen($customerName) < 2 || mb_strlen($customerName) > 150 || !preg_match("/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u", $customerName) || preg_match('/\s{2,}/u', $customerName)) {
        jsonResponse(422, false, 'customer_name must be 2-150 characters and contain only valid name characters with single spaces.');
    }
    if (!preg_match('/^[6-9][0-9]{9}$/', $customerPhone) || preg_match('/^(\d)\1{9}$/', $customerPhone)) {
        jsonResponse(422, false, 'customer_phone must be a valid 10-digit Indian mobile number.');
    }
    if ($customerEmail !== '' && (mb_strlen($customerEmail) > 150 || !filter_var($customerEmail, FILTER_VALIDATE_EMAIL))) {
        jsonResponse(422, false, 'customer_email must be a valid email address or empty.');
    }
    if ($customerEmail === '') $customerEmail = '';
}

// Validate optional food selections. Food prices are not added to the room total by design.
$foodPackages = $data['food_packages'] ?? [];
if (!is_array($foodPackages) || count($foodPackages) > 100) {
    jsonResponse(422, false, 'food_packages must be an array containing no more than 100 entries.');
}
$normalizedPackages = [];
foreach ($foodPackages as $i => $item) {
    if (!is_array($item)) jsonResponse(422, false, "food_packages[$i] must be an object.");
    $unknown = array_diff(array_keys($item), ['package_id', 'quantity', 'notes']);
    if ($unknown) jsonResponse(422, false, "Unknown field(s) found in food_packages[$i].", ['fields' => array_values($unknown)]);
    if (!isset($item['package_id']) || !positiveInt($item['package_id'])) jsonResponse(422, false, "food_packages[$i].package_id must be a positive integer.");
    $quantity = $item['quantity'] ?? 1;
    if (!positiveInt($quantity) || (int)$quantity > 1000) jsonResponse(422, false, "food_packages[$i].quantity must be between 1 and 1000.");
    $notes = $item['notes'] ?? null;
    if ($notes !== null && !is_string($notes)) jsonResponse(422, false, "food_packages[$i].notes must be a string or null.");
    if (is_string($notes)) {
        $notes = trim($notes);
        if ($notes === '') $notes = null;
        if ($notes !== null && mb_strlen($notes) > 2000) jsonResponse(422, false, "food_packages[$i].notes cannot exceed 2000 characters.");
    }
    $normalizedPackages[] = ['package_id' => (int)$item['package_id'], 'quantity' => (int)$quantity, 'notes' => $notes];
}

$foodItems = $data['food_items'] ?? [];
if (!is_array($foodItems) || count($foodItems) > 100) {
    jsonResponse(422, false, 'food_items must be an array containing no more than 100 entries.');
}
$normalizedFoodItems = [];
foreach ($foodItems as $i => $item) {
    if (!is_array($item)) jsonResponse(422, false, "food_items[$i] must be an object.");
    $unknown = array_diff(array_keys($item), ['food_item_id', 'quantity', 'notes']);
    if ($unknown) jsonResponse(422, false, "Unknown field(s) found in food_items[$i].", ['fields' => array_values($unknown)]);
    if (!isset($item['food_item_id']) || !positiveInt($item['food_item_id'])) jsonResponse(422, false, "food_items[$i].food_item_id must be a positive integer.");
    $quantity = $item['quantity'] ?? 1;
    if (!positiveInt($quantity) || (int)$quantity > 1000) jsonResponse(422, false, "food_items[$i].quantity must be between 1 and 1000.");
    $notes = $item['notes'] ?? null;
    if ($notes !== null && !is_string($notes)) jsonResponse(422, false, "food_items[$i].notes must be a string or null.");
    if (is_string($notes)) {
        $notes = trim($notes);
        if ($notes === '') $notes = null;
        if ($notes !== null && mb_strlen($notes) > 2000) jsonResponse(422, false, "food_items[$i].notes cannot exceed 2000 characters.");
    }
    $normalizedFoodItems[] = ['food_item_id' => (int)$item['food_item_id'], 'quantity' => (int)$quantity, 'notes' => $notes];
}

if (!isset($conn) || !($conn instanceof mysqli)) {
    jsonResponse(500, false, 'Database connection is not available.');
}
$conn->set_charset('utf8mb4');

try {
    $conn->begin_transaction();

    // Verify admin still exists and is active, if the admin table has an active status column.
    $stmt = $conn->prepare("SELECT id FROM admin_users WHERE id = ? LIMIT 1");
    if (!$stmt) throw new RuntimeException('Failed to prepare admin validation query.');
    $stmt->bind_param('i', $adminId);
    if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to validate admin account.'); }
    $adminResult = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$adminResult) throw new RuntimeException('Admin account was not found.');

    // Resolve customer inside transaction to avoid duplicate customer creation races.
    if ($customerId > 0) {
        $stmt = $conn->prepare("SELECT id, status FROM customers WHERE id = ? LIMIT 1 FOR UPDATE");
        if (!$stmt) throw new RuntimeException('Failed to prepare customer validation query.');
        $stmt->bind_param('i', $customerId);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to validate customer.'); }
        $customer = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$customer) throw new RuntimeException('Customer account was not found.');
        if ($customer['status'] !== 'active') throw new RuntimeException('Customer account is not active.');
    } else {
        $stmt = $conn->prepare("SELECT id, name, email, phone, status FROM customers WHERE phone = ? LIMIT 1 FOR UPDATE");
        if (!$stmt) throw new RuntimeException('Failed to prepare customer lookup query.');
        $stmt->bind_param('s', $customerPhone);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to look up customer.'); }
        $existingCustomer = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if ($existingCustomer) {
            if ($existingCustomer['status'] !== 'active') throw new RuntimeException('A customer with this phone number exists but is not active.');
            if ($customerEmail !== '' && !empty($existingCustomer['email']) && strtolower($existingCustomer['email']) !== $customerEmail) {
                throw new RuntimeException('This phone number already belongs to a customer with a different email address.');
            }
            $customerId = (int)$existingCustomer['id'];
        } else {
            if ($customerEmail !== '') {
                $stmt = $conn->prepare("SELECT id FROM customers WHERE email = ? LIMIT 1");
                if (!$stmt) throw new RuntimeException('Failed to prepare customer email validation query.');
                $stmt->bind_param('s', $customerEmail);
                if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to validate customer email.'); }
                $emailCustomer = $stmt->get_result()->fetch_assoc();
                $stmt->close();
                if ($emailCustomer) throw new RuntimeException('This email address is already registered to another customer.');
            }
            $randomPassword = bin2hex(random_bytes(24));
            $passwordHash = password_hash($randomPassword, PASSWORD_DEFAULT);
            $emailValue = $customerEmail !== '' ? $customerEmail : null;
            $stmt = $conn->prepare("INSERT INTO customers (name, email, phone, password_hash, status) VALUES (?, ?, ?, ?, 'active')");
            if (!$stmt) throw new RuntimeException('Failed to prepare customer creation query.');
            $stmt->bind_param('ssss', $customerName, $emailValue, $customerPhone, $passwordHash);
            if (!$stmt->execute()) {
                $errorCode = $stmt->errno;
                $stmt->close();
                if ($errorCode === 1062) throw new RuntimeException('Customer phone or email is already registered. Please refresh and try again.');
                throw new RuntimeException('Failed to create customer record.');
            }
            $customerId = (int)$stmt->insert_id;
            $stmt->close();
        }
    }

    // Lock each room and validate status, type, tariff, and GST configuration.
    $lockedRooms = [];
    $totalCapacity = 0;
    foreach ($roomIds as $roomId) {
        $stmt = $conn->prepare("SELECT r.id, r.room_number, r.name, r.guest_capacity, r.price_per_night, r.gst_rate, r.price_includes_gst, r.discount_type, r.discount_value, r.status, rt.status AS room_type_status FROM rooms r INNER JOIN room_types rt ON rt.id = r.room_type_id WHERE r.id = ? LIMIT 1 FOR UPDATE");
        if (!$stmt) throw new RuntimeException('Failed to prepare room validation query.');
        $stmt->bind_param('i', $roomId);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to validate selected room.'); }
        $room = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$room) throw new RuntimeException("Room ID $roomId was not found.");
        if ($room['status'] !== 'available') throw new RuntimeException("Room {$room['room_number']} is not available for booking.");
        if ($room['room_type_status'] !== 'active') throw new RuntimeException("Room type for room {$room['room_number']} is inactive.");
        $price = (float)$room['price_per_night'];
        $gstRate = (float)$room['gst_rate'];
        if (!is_finite($price) || $price <= 0 || $price > 10000000) throw new RuntimeException("Room {$room['room_number']} has an invalid tariff.");
        if (!is_finite($gstRate) || $gstRate < 0 || $gstRate > 100) throw new RuntimeException("Room {$room['room_number']} has an invalid GST rate.");
        $room['discount_type'] = normalizeRoomDiscountType((string) $room['discount_type']);
        $totalCapacity += (int)$room['guest_capacity'];
        $room['price_per_night'] = $price;
        $lockedRooms[] = $room;
    }
    if ($totalCapacity < $totalGuests) {
        throw new RuntimeException("Selected rooms can accommodate only $totalCapacity guests; requested guests: $totalGuests.");
    }

    // Availability overlap check, consistent with bookings/create.php and availability.php.
    foreach ($lockedRooms as $room) {
        $roomId = (int)$room['id'];
        $stmt = $conn->prepare("SELECT rb.booking_reference FROM booking_rooms br INNER JOIN room_bookings rb ON rb.id = br.booking_id WHERE br.room_id = ? AND rb.check_in_date < ? AND rb.check_out_date > ? AND (rb.booking_status IN ('confirmed','checked_in') OR (rb.booking_status = 'pending' AND (rb.booking_source = 'admin_manual' OR rb.payment_status IN ('paid','partial') OR EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = rb.id AND p.payment_status = 'captured') OR COALESCE(rb.booking_expires_at, DATE_ADD(rb.created_at, INTERVAL 15 MINUTE)) > NOW()))) LIMIT 1");
        if (!$stmt) throw new RuntimeException('Failed to prepare room availability query.');
        $stmt->bind_param('iss', $roomId, $checkOutDate, $checkInDate);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to check room availability.'); }
        $conflict = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if ($conflict) throw new RuntimeException("Room {$room['room_number']} is already booked for the selected dates (reference: {$conflict['booking_reference']}).");

        $stmt = $conn->prepare("SELECT id FROM room_availability_blocks WHERE room_id = ? AND status = 'active' AND end_date > CURDATE() AND start_date < ? AND end_date > ? LIMIT 1");
        if (!$stmt) throw new RuntimeException('Failed to prepare room availability block query.');
        $stmt->bind_param('iss', $roomId, $checkOutDate, $checkInDate);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to check room availability blocks.'); }
        $blockConflict = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if ($blockConflict) throw new RuntimeException('Room is unavailable for the selected dates.');
    }

    // Validate selected food packages and items are active. Food is stored with booking but not added to room tariff.
    foreach ($normalizedPackages as $package) {
        $packageId = $package['package_id'];
        $stmt = $conn->prepare("SELECT id, name, status FROM room_food_packages WHERE id = ? LIMIT 1");
        if (!$stmt) throw new RuntimeException('Failed to prepare food package validation query.');
        $stmt->bind_param('i', $packageId);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to validate food package.'); }
        $record = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$record) throw new RuntimeException("Food package ID $packageId was not found.");
        if ($record['status'] !== 'active') throw new RuntimeException("Food package '{$record['name']}' is inactive.");
    }
    foreach ($normalizedFoodItems as $foodItem) {
        $foodItemId = $foodItem['food_item_id'];
        $stmt = $conn->prepare("SELECT id, name, status FROM food_items WHERE id = ? LIMIT 1");
        if (!$stmt) throw new RuntimeException('Failed to prepare food item validation query.');
        $stmt->bind_param('i', $foodItemId);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to validate food item.'); }
        $record = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$record) throw new RuntimeException("Food item ID $foodItemId was not found.");
        if ($record['status'] !== 'active') throw new RuntimeException("Food item '{$record['name']}' is inactive.");
    }

    // Apply each room's configured discount according to its GST inclusion setting.
    $grossRoomTotal = 0.00;
    $configuredDiscountAmount = 0.00;
    $configuredRoomSubtotal = 0.00;
    $configuredGstAmount = 0.00;
    $configuredTotalAmount = 0.00;
    $weightedGstRateAmount = 0.00;
    $discountConfigurations = [];
    $roomBookingRows = [];
    foreach ($lockedRooms as $room) {
        $nightlyPrice = round((float)$room['price_per_night'], 2);
        $roomTotal = round($nightlyPrice * $numberOfNights, 2);
        $pricing = calculateRoomPricing(
            $nightlyPrice,
            (float) $room['gst_rate'],
            (int) $room['price_includes_gst'] === 1,
            (string) $room['discount_type'],
            (float) $room['discount_value'],
            $numberOfNights
        );
        $grossRoomTotal += $pricing['gross_room_amount'];
        $configuredDiscountAmount += $pricing['discount_amount'];
        $configuredRoomSubtotal += $pricing['room_subtotal'];
        $configuredGstAmount += $pricing['gst_amount'];
        $configuredTotalAmount += $pricing['total_amount'];
        $weightedGstRateAmount += $pricing['room_subtotal'] * (float) $room['gst_rate'];
        $discountConfigurations[] = [
            'type' => $pricing['discount_type'],
            'value' => $pricing['discount_value']
        ];
        $roomBookingRows[] = [
            'room_id' => (int)$room['id'],
            'room_price_per_night' => $nightlyPrice,
            'number_of_nights' => $numberOfNights,
            'room_total' => $roomTotal
        ];
    }
    $grossRoomTotal = round($grossRoomTotal, 2);
    $configuredDiscountAmount = round($configuredDiscountAmount, 2);
    $configuredRoomSubtotal = round($configuredRoomSubtotal, 2);
    $configuredGstAmount = round($configuredGstAmount, 2);
    $configuredTotalAmount = round($configuredTotalAmount, 2);
    if (!is_finite($grossRoomTotal) || $grossRoomTotal <= 0 || $grossRoomTotal > 100000000) {
        throw new RuntimeException('Calculated booking amount is invalid or exceeds the maximum allowed amount.');
    }
    $bookingGstRate = $configuredRoomSubtotal > 0
        ? round($weightedGstRateAmount / $configuredRoomSubtotal, 2)
        : 0.00;

    // A negotiated tariff override is GST-inclusive; deduct its counter discount directly.
    $manualPricingBase = $manualRoomAmount !== null
        ? $manualRoomAmount
        : $configuredTotalAmount;
    $grossRoomAmount = $manualRoomAmount !== null ? $manualPricingBase : $grossRoomTotal;
    $manualDiscountAmount = round($discountAmount, 2);
    if ($manualRoomAmount !== null) {
        if ($manualDiscountAmount > $manualPricingBase) {
            throw new RuntimeException('discount_amount cannot be greater than the negotiated room tariff.');
        }
        $configuredDiscountAmount = 0.00;
        $discountAmount = $manualDiscountAmount;
        $totalAmount = round($manualPricingBase - $manualDiscountAmount, 2);
        $roomSubtotal = round($totalAmount / (1 + ($bookingGstRate / 100)), 2);
        $gstAmount = round($totalAmount - $roomSubtotal, 2);
    } else {
        if ($manualDiscountAmount > $configuredRoomSubtotal) {
            throw new RuntimeException('discount_amount cannot be greater than the calculated taxable room tariff.');
        }
        $roomSubtotal = round($configuredRoomSubtotal - $manualDiscountAmount, 2);
        $discountAmount = round($configuredDiscountAmount + $manualDiscountAmount, 2);
        if ($manualDiscountAmount === 0.0) {
            $gstAmount = $configuredGstAmount;
            $totalAmount = $configuredTotalAmount;
        } else {
            $gstAmount = round($roomSubtotal * ($bookingGstRate / 100), 2);
            $totalAmount = round($roomSubtotal + $gstAmount, 2);
        }
    }

    if ($totalAmount <= 0) {
        throw new RuntimeException('Final booking amount must be greater than 0 after discount.');
    }
    if ($amountReceived > $totalAmount) {
        throw new RuntimeException('amount_received cannot be greater than the final booking amount after discount.');
    }

    $balanceAmount = round($totalAmount - $amountReceived, 2);
    $paymentStatus = $amountReceived <= 0
        ? 'pending'
        : ($balanceAmount <= 0 ? 'paid' : 'partial');

    $firstDiscountConfiguration = $discountConfigurations[0] ?? ['type' => 'none', 'value' => 0.00];
    $bookingDiscountType = $manualRoomAmount !== null
        ? ($manualDiscountAmount > 0 ? 'fixed_amount' : 'none')
        : ($manualDiscountAmount > 0
            ? ($configuredDiscountAmount > 0 ? 'mixed' : 'fixed_amount')
            : (string) $firstDiscountConfiguration['type']);
    if ($manualRoomAmount === null) {
        foreach ($discountConfigurations as $configuration) {
            if (
                $configuration['type'] !== $firstDiscountConfiguration['type']
                || abs((float) $configuration['value'] - (float) $firstDiscountConfiguration['value']) > 0.001
            ) {
                $bookingDiscountType = 'mixed';
                break;
            }
        }
    }
    $bookingDiscountValue = $manualRoomAmount !== null
        ? $manualDiscountAmount
        : ($bookingDiscountType === 'mixed'
            ? $discountAmount
            : ($manualDiscountAmount > 0
                ? $manualDiscountAmount
                : (float) $firstDiscountConfiguration['value']));
    $bookingDiscountTypeForDatabase = roomBookingDiscountTypeForDatabase($conn, $bookingDiscountType);

    // Generate unique booking reference.
    $bookingReference = null;
    for ($attempt = 0; $attempt < 10; $attempt++) {
        $candidate = 'SMB-' . date('Ymd') . '-' . strtoupper(substr(bin2hex(random_bytes(6)), 0, 8));
        $stmt = $conn->prepare('SELECT id FROM room_bookings WHERE booking_reference = ? LIMIT 1');
        if (!$stmt) throw new RuntimeException('Failed to prepare booking reference validation query.');
        $stmt->bind_param('s', $candidate);
        if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to validate booking reference.'); }
        $exists = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$exists) { $bookingReference = $candidate; break; }
    }
    if ($bookingReference === null) throw new RuntimeException('Unable to generate a unique booking reference. Please retry.');

    // Admin-created bookings are confirmed immediately and never expire automatically.
    $stmt = $conn->prepare("INSERT INTO room_bookings (booking_reference, customer_id, check_in_date, check_out_date, total_guests, special_request, room_subtotal, gst_rate, gst_amount, total_amount, payment_status, booking_status, booking_source, booking_expires_at, created_by_admin_id, gross_room_amount, discount_amount, discount_type, discount_value, amount_received, balance_amount, manual_payment_method, discount_reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'admin_manual', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    if (!$stmt) throw new RuntimeException('Failed to prepare booking insert query.');
    $stmt->bind_param(
        'sissisddddsiddsdddss',
        $bookingReference,
        $customerId,
        $checkInDate,
        $checkOutDate,
        $totalGuests,
        $specialRequest,
        $roomSubtotal,
        $bookingGstRate,
        $gstAmount,
        $totalAmount,
        $paymentStatus,
        $adminId,
        $grossRoomAmount,
        $discountAmount,
        $bookingDiscountTypeForDatabase,
        $bookingDiscountValue,
        $amountReceived,
        $balanceAmount,
        $paymentMethod,
        $discountReason
    );
    if (!$stmt->execute()) {
        $errorCode = $stmt->errno;
        $stmt->close();
        if ($errorCode === 1062) throw new RuntimeException('Booking reference already exists. Please try again.');
        if ($errorCode === 1054) throw new RuntimeException('Required booking columns are missing. Apply the admin booking and manual pricing migrations before using this API.');
        throw new RuntimeException('Failed to create room booking.');
    }
    $bookingId = (int)$stmt->insert_id;
    $stmt->close();
    if ($bookingId <= 0) throw new RuntimeException('Failed to generate booking ID.');

    foreach ($roomBookingRows as $row) {
        $stmt = $conn->prepare('INSERT INTO booking_rooms (booking_id, room_id, room_price_per_night, number_of_nights, room_total) VALUES (?, ?, ?, ?, ?)');
        if (!$stmt) throw new RuntimeException('Failed to prepare booking room insert query.');
        $stmt->bind_param('iidid', $bookingId, $row['room_id'], $row['room_price_per_night'], $row['number_of_nights'], $row['room_total']);
        if (!$stmt->execute()) { $errorCode = $stmt->errno; $stmt->close(); if ($errorCode === 1452) throw new RuntimeException('Invalid room reference.'); throw new RuntimeException('Failed to add room to booking.'); }
        $stmt->close();
    }

    foreach ($normalizedPackages as $package) {
        $stmt = $conn->prepare('INSERT INTO booking_food_packages (booking_id, package_id, quantity, notes) VALUES (?, ?, ?, ?)');
        if (!$stmt) throw new RuntimeException('Failed to prepare booking food package insert query.');
        $packageId = $package['package_id']; $quantity = $package['quantity']; $notes = $package['notes'];
        $stmt->bind_param('iiis', $bookingId, $packageId, $quantity, $notes);
        if (!$stmt->execute()) { $errorCode = $stmt->errno; $stmt->close(); if ($errorCode === 1452) throw new RuntimeException('Invalid food package reference.'); throw new RuntimeException('Failed to add food package to booking.'); }
        $stmt->close();
    }

    foreach ($normalizedFoodItems as $foodItem) {
        $stmt = $conn->prepare('INSERT INTO booking_food_items (booking_id, food_item_id, quantity, notes) VALUES (?, ?, ?, ?)');
        if (!$stmt) throw new RuntimeException('Failed to prepare booking food item insert query.');
        $foodItemId = $foodItem['food_item_id']; $quantity = $foodItem['quantity']; $notes = $foodItem['notes'];
        $stmt->bind_param('iiis', $bookingId, $foodItemId, $quantity, $notes);
        if (!$stmt->execute()) { $errorCode = $stmt->errno; $stmt->close(); if ($errorCode === 1452) throw new RuntimeException('Invalid food item reference.'); throw new RuntimeException('Failed to add food item to booking.'); }
        $stmt->close();
    }

    $activityAction = 'admin_booking_created';
    $activityDescription = 'Manual room booking created. Reference: ' . $bookingReference
        . '; tariff/base amount: ' . number_format($grossRoomAmount, 2, '.', '')
        . '; discount: ' . number_format($discountAmount, 2, '.', '')
        . '; final amount: ' . number_format($totalAmount, 2, '.', '')
        . '; received: ' . number_format($amountReceived, 2, '.', '')
        . '; balance: ' . number_format($balanceAmount, 2, '.', '')
        . '; payment method: ' . ($paymentMethod ?? 'not_received');
    $stmt = $conn->prepare('INSERT INTO booking_activity_logs (booking_id, action, description, performed_by_admin_id) VALUES (?, ?, ?, ?)');
    if (!$stmt) throw new RuntimeException('Failed to prepare booking activity log query.');
    $stmt->bind_param('issi', $bookingId, $activityAction, $activityDescription, $adminId);
    if (!$stmt->execute()) { $stmt->close(); throw new RuntimeException('Failed to write booking activity log.'); }
    $stmt->close();

    $conn->commit();

    jsonResponse(201, true, 'Manual room booking created successfully.', [
        'data' => [
            'booking_id' => $bookingId,
            'booking_reference' => $bookingReference,
            'customer_id' => $customerId,
            'check_in_date' => $checkInDate,
            'check_out_date' => $checkOutDate,
            'number_of_nights' => $numberOfNights,
            'total_guests' => $totalGuests,
            'room_ids' => $roomIds,
            'calculated_room_tariff' => number_format($grossRoomTotal, 2, '.', ''),
            'manual_room_amount' => number_format($manualPricingBase, 2, '.', ''),
            'discount_amount' => number_format($discountAmount, 2, '.', ''),
            'discount_type' => $bookingDiscountType,
            'discount_value' => number_format($bookingDiscountValue, 2, '.', ''),
            'discount_reason' => $discountReason,
            'room_subtotal' => number_format($roomSubtotal, 2, '.', ''),
            'gst_rate' => number_format($bookingGstRate, 2, '.', ''),
            'gst_amount' => number_format($gstAmount, 2, '.', ''),
            'total_amount' => number_format($totalAmount, 2, '.', ''),
            'amount_received' => number_format($amountReceived, 2, '.', ''),
            'balance_amount' => number_format($balanceAmount, 2, '.', ''),
            'payment_method' => $paymentMethod,
            'payment_status' => $paymentStatus,
            'booking_status' => 'confirmed',
            'booking_source' => 'admin_manual',
            'food_packages_count' => count($normalizedPackages),
            'food_items_count' => count($normalizedFoodItems)
        ]
    ]);
} catch (Throwable $e) {
    try { $conn->rollback(); } catch (Throwable $ignored) {}
    $message = $e->getMessage();
    $statusCode = 422;
    if (strpos($message, 'not found') !== false) $statusCode = 404;
    if (strpos($message, 'Failed to') === 0 || strpos($message, 'Required booking columns') === 0) $statusCode = 500;
    if (strpos($message, 'already booked') !== false || strpos($message, 'not available') !== false || $message === 'Room is unavailable for the selected dates.') $statusCode = 409;
    if (strpos($message, 'Admin account') !== false) $statusCode = 401;
    jsonResponse($statusCode, false, $message);
}
