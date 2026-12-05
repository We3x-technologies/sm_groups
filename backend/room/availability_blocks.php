<?php

header('Content-Type: application/json; charset=UTF-8');

$requestMethod = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$allowedMethods = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'];
$allowedOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173'
];
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, $allowedOrigins, true)) {
    header("Access-Control-Allow-Origin: $origin");
    header('Access-Control-Allow-Credentials: true');
}

header('Vary: Origin');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Accept, Content-Type, Authorization, X-Requested-With');
header('Access-Control-Max-Age: 86400');

if ($requestMethod === 'OPTIONS') {
    $preflightMethod = strtoupper($_SERVER['HTTP_ACCESS_CONTROL_REQUEST_METHOD'] ?? '');
    if ($preflightMethod !== '' && !in_array($preflightMethod, $allowedMethods, true)) {
        http_response_code(405);
        exit;
    }

    http_response_code(204);
    exit;
}

if (!in_array($requestMethod, $allowedMethods, true)) {
    http_response_code(405);
    echo json_encode([
        'status' => false,
        'message' => 'Only GET, POST, PUT, and DELETE methods are allowed.'
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';

$admin = requireAdmin();

function respond($statusCode, $success, $message, $data = null)
{
    http_response_code($statusCode);
    $response = [
        'status' => $success,
        'message' => $message
    ];
    if ($data !== null) {
        $response['data'] = $data;
    }
    echo json_encode($response, JSON_UNESCAPED_UNICODE);
    exit;
}

function positiveId($value)
{
    return (is_int($value) || (is_string($value) && ctype_digit($value)))
        && (int) $value > 0;
}

function validDate($value)
{
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        return false;
    }
    $date = DateTime::createFromFormat('!Y-m-d', $value);
    return $date && $date->format('Y-m-d') === $value;
}

function readJsonBody($allowEmpty = false)
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        if ($allowEmpty) {
            return [];
        }
        respond(400, false, 'A JSON request body is required.');
    }
    $body = json_decode($raw, true);
    if (!is_array($body)) {
        respond(400, false, 'The request body must be a valid JSON object.');
    }
    return $body;
}

function requireTextOrNull($value, $field, $maxLength)
{
    if ($value !== null && !is_string($value)) {
        respond(422, false, "$field must be a string or null.");
    }
    if ($value === null) {
        return null;
    }
    $value = trim($value);
    if ($value === '') {
        return null;
    }
    if (mb_strlen($value, 'UTF-8') > $maxLength || strlen($value) > min($maxLength * 4, 60000)) {
        respond(422, false, "$field is too long.");
    }
    return $value;
}

function lockAndValidateRoom($conn, $roomId)
{
    $stmt = $conn->prepare('SELECT id, room_number FROM rooms WHERE id = ? LIMIT 1 FOR UPDATE');
    if (!$stmt) {
        throw new RuntimeException('Failed to prepare room validation query.');
    }
    $stmt->bind_param('i', $roomId);
    if (!$stmt->execute()) {
        $stmt->close();
        throw new RuntimeException('Failed to validate room.');
    }
    $room = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$room) {
        throw new AvailabilityBlockException(404, 'Room not found.');
    }
    return $room;
}

function rejectBookingConflict($conn, $roomId, $startDate, $endDate)
{
    $stmt = $conn->prepare("
        SELECT rb.booking_reference
        FROM booking_rooms br
        INNER JOIN room_bookings rb ON rb.id = br.booking_id
        WHERE br.room_id = ?
          AND rb.check_in_date < ?
          AND rb.check_out_date > ?
          AND (
              rb.booking_status IN ('confirmed', 'checked_in')
              OR (
                  rb.booking_status = 'pending'
                  AND (
                      rb.booking_source = 'admin_manual'
                      OR rb.payment_status IN ('paid', 'partial')
                      OR EXISTS (
                          SELECT 1 FROM payments p
                          WHERE p.booking_id = rb.id
                            AND p.payment_status = 'captured'
                      )
                      OR COALESCE(
                          rb.booking_expires_at,
                          DATE_ADD(rb.created_at, INTERVAL 15 MINUTE)
                      ) > NOW()
                  )
              )
          )
        LIMIT 1
    ");
    if (!$stmt) {
        throw new RuntimeException('Failed to prepare booking conflict query.');
    }
    $stmt->bind_param('iss', $roomId, $endDate, $startDate);
    if (!$stmt->execute()) {
        $stmt->close();
        throw new RuntimeException('Failed to check existing bookings.');
    }
    $booking = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if ($booking) {
        throw new AvailabilityBlockException(
            409,
            'The selected dates overlap an existing booking (' . $booking['booking_reference'] . ').'
        );
    }
}

class AvailabilityBlockException extends RuntimeException
{
    public $httpStatus;

    public function __construct($httpStatus, $message)
    {
        parent::__construct($message);
        $this->httpStatus = $httpStatus;
    }
}

if ($requestMethod === 'GET') {
    try {
        $roomId = $_GET['room_id'] ?? null;
        if ($roomId !== null && !positiveId($roomId)) {
            respond(422, false, 'room_id must be a positive integer.');
        }
        if ($roomId !== null) {
            $roomId = (int) $roomId;
            $roomCheck = $conn->prepare('SELECT id FROM rooms WHERE id = ? LIMIT 1');
            if (!$roomCheck) {
                throw new RuntimeException('Failed to prepare room validation query.');
            }
            $roomCheck->bind_param('i', $roomId);
            if (!$roomCheck->execute()) {
                $roomCheck->close();
                throw new RuntimeException('Failed to validate room.');
            }
            $roomExists = $roomCheck->get_result()->fetch_assoc();
            $roomCheck->close();
            if (!$roomExists) {
                respond(404, false, 'Room not found.');
            }
        }

        $sql = "
            SELECT
                b.id,
                b.room_id,
                r.room_number,
                r.name AS room_name,
                b.start_date,
                b.end_date,
                b.source,
                b.external_reference,
                b.notes,
                b.status,
                b.created_by_admin_id,
                b.created_at,
                b.updated_at,
                (b.status = 'active' AND b.end_date <= CURDATE()) AS is_expired
            FROM room_availability_blocks b
            LEFT JOIN rooms r ON r.id = b.room_id
        ";
        if ($roomId !== null) {
            $sql .= ' WHERE b.room_id = ?';
        }
        $sql .= ' ORDER BY b.start_date ASC, b.id ASC';

        $stmt = $conn->prepare($sql);
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare availability block query.');
        }
        if ($roomId !== null) {
            $stmt->bind_param('i', $roomId);
        }
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to load availability blocks.');
        }
        $result = $stmt->get_result();
        $blocks = [];
        while ($row = $result->fetch_assoc()) {
            $row['id'] = (int) $row['id'];
            $row['room_id'] = (int) $row['room_id'];
            $row['created_by_admin_id'] = $row['created_by_admin_id'] === null
                ? null
                : (int) $row['created_by_admin_id'];
            $row['is_expired'] = (bool) $row['is_expired'];
            $blocks[] = $row;
        }
        $stmt->close();
        respond(200, true, 'Availability blocks loaded.', ['blocks' => $blocks]);
    } catch (Throwable $error) {
        error_log('Availability block listing failed: ' . $error->getMessage());
        respond(500, false, 'Failed to load availability blocks.');
    }
}

if ($requestMethod === 'POST') {
    $body = readJsonBody();
    $action = $body['action'] ?? 'create';
} elseif ($requestMethod === 'PUT') {
    $body = readJsonBody();
    $action = 'update';
} else {
    $body = readJsonBody(true);
    $body['id'] = $body['id'] ?? ($_GET['id'] ?? null);
    $action = 'cancel';
}

if (!is_string($action) || !in_array($action, ['create', 'update', 'cancel'], true)) {
    respond(422, false, 'action must be create, update, or cancel.');
}

$adminId = (int) ($admin['sub'] ?? 0);
if ($adminId <= 0) {
    respond(401, false, 'Invalid administrator identity.');
}

if ($action === 'cancel') {
    if (!positiveId($body['id'] ?? null)) {
        respond(422, false, 'id must be a positive integer.');
    }
    $blockId = (int) $body['id'];

    try {
        $conn->begin_transaction();
        $stmt = $conn->prepare('SELECT room_id FROM room_availability_blocks WHERE id = ? LIMIT 1');
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare block lookup query.');
        }
        $stmt->bind_param('i', $blockId);
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to load availability block.');
        }
        $existing = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$existing) {
            throw new AvailabilityBlockException(404, 'Availability block not found.');
        }
        lockAndValidateRoom($conn, (int) $existing['room_id']);
        $stmt = $conn->prepare("SELECT status FROM room_availability_blocks WHERE id = ? AND room_id = ? LIMIT 1 FOR UPDATE");
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare block status query.');
        }
        $roomId = (int) $existing['room_id'];
        $stmt->bind_param('ii', $blockId, $roomId);
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to lock availability block.');
        }
        $block = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$block) {
            throw new AvailabilityBlockException(404, 'Availability block not found.');
        }
        if ($block['status'] !== 'active') {
            throw new AvailabilityBlockException(409, 'Only active availability blocks can be cancelled.');
        }
        $stmt = $conn->prepare("UPDATE room_availability_blocks SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?");
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare block cancellation query.');
        }
        $stmt->bind_param('i', $blockId);
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to cancel availability block.');
        }
        $stmt->close();
        $conn->commit();
        respond(200, true, 'Availability block cancelled.');
    } catch (AvailabilityBlockException $error) {
        $conn->rollback();
        respond($error->httpStatus, false, $error->getMessage());
    } catch (Throwable $error) {
        $conn->rollback();
        error_log('Availability block cancellation failed: ' . $error->getMessage());
        respond(500, false, 'Failed to cancel availability block.');
    }
}

$roomId = $body['room_id'] ?? null;
$startDate = $body['start_date'] ?? null;
$endDate = $body['end_date'] ?? null;
$source = $body['source'] ?? 'manual';

if (!positiveId($roomId)) {
    respond(422, false, 'room_id must be a positive integer.');
}
if (!validDate($startDate) || !validDate($endDate)) {
    respond(422, false, 'start_date and end_date must be valid dates in YYYY-MM-DD format.');
}
if ($endDate <= $startDate) {
    respond(422, false, 'end_date must be after start_date; checkout is exclusive.');
}
if ($startDate < date('Y-m-d')) {
    respond(422, false, 'start_date cannot be in the past.');
}
$validSources = ['agoda', 'booking_com', 'other', 'maintenance', 'manual'];
if (!is_string($source) || !in_array($source, $validSources, true)) {
    respond(422, false, 'source is invalid.');
}
$externalReference = requireTextOrNull($body['external_reference'] ?? null, 'external_reference', 150);
$notes = requireTextOrNull($body['notes'] ?? null, 'notes', 60000);
$blockId = null;
if ($action === 'update') {
    if (!positiveId($body['id'] ?? null)) {
        respond(422, false, 'id must be a positive integer for updates.');
    }
    $blockId = (int) $body['id'];
}

try {
    $conn->begin_transaction();

    if ($blockId !== null) {
        $stmt = $conn->prepare('SELECT room_id FROM room_availability_blocks WHERE id = ? LIMIT 1');
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare block lookup query.');
        }
        $stmt->bind_param('i', $blockId);
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to load availability block.');
        }
        $existing = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$existing) {
            throw new AvailabilityBlockException(404, 'Availability block not found.');
        }
        if ((int) $existing['room_id'] !== (int) $roomId) {
            throw new AvailabilityBlockException(422, 'room_id cannot be changed when updating a block.');
        }
    }

    $room = lockAndValidateRoom($conn, (int) $roomId);

    if ($blockId !== null) {
        $stmt = $conn->prepare("SELECT status FROM room_availability_blocks WHERE id = ? AND room_id = ? LIMIT 1 FOR UPDATE");
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare block status query.');
        }
        $roomId = (int) $roomId;
        $stmt->bind_param('ii', $blockId, $roomId);
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to lock availability block.');
        }
        $existingBlock = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$existingBlock) {
            throw new AvailabilityBlockException(404, 'Availability block not found.');
        }
        if ($existingBlock['status'] !== 'active') {
            throw new AvailabilityBlockException(409, 'Only active availability blocks can be edited.');
        }
    }

    $excludeBlockSql = $blockId === null ? '' : 'AND id <> ?';
    $stmt = $conn->prepare("
        SELECT id
        FROM room_availability_blocks
        WHERE room_id = ?
          AND status = 'active'
          AND start_date < ?
          AND end_date > ?
          $excludeBlockSql
        LIMIT 1
    ");
    if (!$stmt) {
        throw new RuntimeException('Failed to prepare availability block overlap query.');
    }
    if ($blockId === null) {
        $stmt->bind_param('iss', $roomId, $endDate, $startDate);
    } else {
        $stmt->bind_param('issi', $roomId, $endDate, $startDate, $blockId);
    }
    if (!$stmt->execute()) {
        $stmt->close();
        throw new RuntimeException('Failed to check overlapping availability blocks.');
    }
    $overlap = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if ($overlap) {
        throw new AvailabilityBlockException(409, 'These dates overlap another active availability block.');
    }

    rejectBookingConflict($conn, (int) $roomId, $startDate, $endDate);

    if ($action === 'create') {
        $stmt = $conn->prepare("
            INSERT INTO room_availability_blocks
                (room_id, start_date, end_date, source, external_reference, notes, status, created_by_admin_id)
            VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
        ");
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare availability block creation query.');
        }
        $stmt->bind_param('isssssi', $roomId, $startDate, $endDate, $source, $externalReference, $notes, $adminId);
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to create availability block.');
        }
        $blockId = (int) $stmt->insert_id;
        $stmt->close();
    } else {
        $stmt = $conn->prepare("
            UPDATE room_availability_blocks
            SET start_date = ?, end_date = ?, source = ?, external_reference = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND room_id = ? AND status = 'active'
        ");
        if (!$stmt) {
            throw new RuntimeException('Failed to prepare availability block update query.');
        }
        $roomId = (int) $roomId;
        $stmt->bind_param('sssssii', $startDate, $endDate, $source, $externalReference, $notes, $blockId, $roomId);
        if (!$stmt->execute()) {
            $stmt->close();
            throw new RuntimeException('Failed to update availability block.');
        }
        $stmt->close();
    }

    $conn->commit();
    respond($action === 'create' ? 201 : 200, true, $action === 'create' ? 'Availability block created.' : 'Availability block updated.', [
        'id' => $blockId,
        'room_id' => (int) $roomId
    ]);
} catch (AvailabilityBlockException $error) {
    $conn->rollback();
    respond($error->httpStatus, false, $error->getMessage());
} catch (Throwable $error) {
    $conn->rollback();
    error_log('Availability block ' . $action . ' failed: ' . $error->getMessage());
    respond(500, false, 'Failed to save availability block.');
}
