<?php
declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('log_errors', '1');

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/middleware.php';
require_once __DIR__ . '/../config/booking_invoice.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    echo json_encode(['status' => false, 'message' => 'Only GET method is allowed.']);
    exit;
}

$bookingId = filter_var(
    $_GET['booking_id'] ?? null,
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1]]
);
if ($bookingId === false || $bookingId === null) {
    http_response_code(422);
    echo json_encode(['status' => false, 'message' => 'A valid booking_id is required.']);
    exit;
}

$user = requireAuth();
$role = (string) ($user['role'] ?? '');
if (!in_array($role, ['customer', 'admin', 'staff'], true)) {
    http_response_code(403);
    echo json_encode(['status' => false, 'message' => 'You are not authorized to access this invoice.']);
    exit;
}

try {
    $booking = getBookingInvoiceData($conn, (int) $bookingId);
    if ($role === 'customer' && (int) $booking['customer_id'] !== (int) $user['sub']) {
        http_response_code(404);
        echo json_encode(['status' => false, 'message' => 'Booking invoice was not found.']);
        exit;
    }

    if ($booking['booking_source'] === 'online') {
        if (
            $booking['payment_status'] !== 'paid'
            || !in_array($booking['booking_status'], ['confirmed', 'checked_in', 'checked_out'], true)
        ) {
            http_response_code(409);
            echo json_encode(['status' => false, 'message' => 'The invoice is available after successful payment confirmation.']);
            exit;
        }
    } elseif (
        $role === 'customer'
        || $booking['booking_source'] !== 'admin_manual'
        || !in_array($booking['booking_status'], ['confirmed', 'checked_in', 'checked_out'], true)
    ) {
        http_response_code(409);
        echo json_encode(['status' => false, 'message' => 'This booking does not have a confirmed invoice.']);
        exit;
    }

    [, $pdfBytes] = generateBookingInvoicePdf($conn, (int) $bookingId);
    $safeReference = preg_replace('/[^A-Za-z0-9._-]/', '-', (string) $booking['booking_reference']);
    $download = isset($_GET['download']) && $_GET['download'] === '1';
    header('Content-Type: application/pdf');
    header('Content-Disposition: ' . ($download ? 'attachment' : 'inline') . '; filename="booking-invoice-' . $safeReference . '.pdf"');
    header('Content-Length: ' . strlen($pdfBytes));
    header('Cache-Control: private, no-store, max-age=0');
    header('X-Content-Type-Options: nosniff');
    echo $pdfBytes;
} catch (Throwable $e) {
    error_log('Booking invoice generation failed for booking ' . (int) $bookingId . ': ' . $e->getMessage());
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['status' => false, 'message' => 'Unable to generate booking invoice.']);
}
