<?php
declare(strict_types=1);

require_once __DIR__ . '/../vendor/autoload.php';
require_once __DIR__ . '/room_beds.php';

function getBookingInvoiceData(mysqli $conn, int $bookingId): array
{
    $stmt = $conn->prepare("
        SELECT
            rb.*,
            c.name AS customer_name,
            c.email AS customer_email,
            c.phone AS customer_phone,
            p.razorpay_payment_id,
            p.payment_method AS gateway_payment_method
        FROM room_bookings rb
        INNER JOIN customers c ON c.id = rb.customer_id
        LEFT JOIN payments p
            ON p.id = (
                SELECT p2.id
                FROM payments p2
                WHERE p2.booking_id = rb.id
                  AND p2.payment_status = 'captured'
                ORDER BY p2.paid_at DESC, p2.id DESC
                LIMIT 1
            )
        WHERE rb.id = ?
        LIMIT 1
    ");
    if (!$stmt) {
        throw new RuntimeException('Unable to prepare booking invoice lookup.');
    }
    $stmt->bind_param('i', $bookingId);
    if (!$stmt->execute()) {
        $error = $stmt->error;
        $stmt->close();
        throw new RuntimeException('Unable to load booking invoice data: ' . $error);
    }
    $booking = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$booking) {
        throw new RuntimeException('Booking invoice was not found.');
    }

    $stmt = $conn->prepare("
        SELECT
            br.room_id,
            br.room_price_per_night,
            br.number_of_nights,
            br.room_total,
            r.room_number,
            r.name AS room_name,
            rt.name AS room_type_name
        FROM booking_rooms br
        INNER JOIN rooms r ON r.id = br.room_id
        INNER JOIN room_types rt ON rt.id = r.room_type_id
        WHERE br.booking_id = ?
        ORDER BY br.id ASC
    ");
    if (!$stmt) {
        throw new RuntimeException('Unable to prepare invoice room lookup.');
    }
    $stmt->bind_param('i', $bookingId);
    if (!$stmt->execute()) {
        $error = $stmt->error;
        $stmt->close();
        throw new RuntimeException('Unable to load invoice room details: ' . $error);
    }
    $result = $stmt->get_result();
    $rooms = $result->fetch_all(MYSQLI_ASSOC);
    $stmt->close();

    $bedsByRoom = loadRoomBedTypesByRoomIds(
        $conn,
        array_map(static function (array $room): int {
            return (int) $room['room_id'];
        }, $rooms)
    );
    foreach ($rooms as &$room) {
        $room['bed_types'] = $bedsByRoom[(int) $room['room_id']] ?? [];
    }
    unset($room);

    $booking['rooms'] = $rooms;
    return $booking;
}

function escapeBookingInvoiceHtml($value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function renderBookingInvoiceHtml(array $booking): string
{
    $companyName = escapeBookingInvoiceHtml(
        $_ENV['COMPANY_NAME'] ?? 'SM Lodge & SM Mahal'
    );
    $logoPath = __DIR__ . '/../assets/sm-lodge-mahal-logo.jpeg';
    $logoBytes = file_get_contents($logoPath);
    if ($logoBytes === false) {
        throw new RuntimeException('Unable to load the booking invoice logo.');
    }
    $logo = 'data:image/jpeg;base64,' . base64_encode($logoBytes);
    $bookingReference = escapeBookingInvoiceHtml($booking['booking_reference'] ?? '');
    $customerName = escapeBookingInvoiceHtml($booking['customer_name'] ?? '');
    $customerEmail = escapeBookingInvoiceHtml($booking['customer_email'] ?? '');
    $customerPhone = escapeBookingInvoiceHtml($booking['customer_phone'] ?? '');
    $checkIn = escapeBookingInvoiceHtml($booking['check_in_date'] ?? '');
    $checkOut = escapeBookingInvoiceHtml($booking['check_out_date'] ?? '');
    $guests = (int) ($booking['total_guests'] ?? 0);
    $currencySymbol = escapeBookingInvoiceHtml($_ENV['CURRENCY_SYMBOL'] ?? '₹');
    $rows = '';

    foreach ($booking['rooms'] as $room) {
        $bedTypes = $room['bed_types'] ? implode(', ', $room['bed_types']) : 'Not specified';
        $roomLabel = trim(
            (string) $room['room_name'] . ' (Room ' . (string) $room['room_number'] . ')'
        );
        $rows .= '<tr>'
            . '<td><strong>' . escapeBookingInvoiceHtml($roomLabel) . '</strong><br><span class="muted">'
            . escapeBookingInvoiceHtml($room['room_type_name'] ?? '') . ' · '
            . escapeBookingInvoiceHtml($bedTypes) . '</span></td>'
            . '<td class="right">' . (int) $room['number_of_nights'] . ' night(s)</td>'
            . '<td class="right">' . $currencySymbol
            . number_format((float) $room['room_price_per_night'], 2) . ' / night</td>'
            . '<td class="right">' . $currencySymbol
            . number_format((float) $room['room_total'], 2) . '</td>'
            . '</tr>';
    }

    $paymentMethod = $booking['manual_payment_method']
        ?: ($booking['gateway_payment_method'] ?: 'Not recorded');
    $paymentId = $booking['razorpay_payment_id'] ?: '—';
    $amountReceived = (string) ($booking['booking_source'] ?? '') === 'online'
        && (string) ($booking['payment_status'] ?? '') === 'paid'
        ? (float) $booking['total_amount']
        : (float) ($booking['amount_received'] ?? 0);
    $discountType = (string) ($booking['discount_type'] ?? 'none');

    return '<!doctype html><html><head><meta charset="utf-8"><style>'
        . '@page{margin:28px 34px}body{font-family:"DejaVu Sans",sans-serif;color:#172033;font-size:11px}'
        . '.top{background:#102a43;color:#fff;padding:14px 18px;border-radius:8px;width:100%;border-collapse:collapse}'
        . '.logo-cell{width:76px;vertical-align:middle}.logo{width:68px;height:68px;border-radius:50%}'
        . '.brand-cell{vertical-align:middle}.brand{font-size:20px;font-weight:bold}'
        . '.company-details{color:#d9e2ec;font-size:8px;line-height:1.55;margin-top:4px}'
        . '.title-cell{vertical-align:top;text-align:right;width:34%}.title{font-size:17px;font-weight:bold}'
        . '.muted{color:#64748b;font-size:9px}'
        . '.meta{width:100%;margin-top:20px;border-collapse:collapse}.meta td{width:50%;vertical-align:top;padding:7px 0}'
        . 'h3{font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#334e68;margin:20px 0 8px}'
        . 'table.items{width:100%;border-collapse:collapse;margin-top:8px}.items th{background:#f1f5f9;text-align:left}'
        . '.items th,.items td{padding:9px 8px;border-bottom:1px solid #e2e8f0}.right{text-align:right}'
        . '.totals{width:52%;margin:16px 0 0 auto;border-collapse:collapse}.totals td{padding:6px 4px}'
        . '.grand{font-size:14px;font-weight:bold;border-top:2px solid #102a43}.note{margin-top:24px;padding-top:10px;border-top:1px solid #e2e8f0;color:#64748b}'
        . '</style></head><body>'
        . '<table class="top"><tr><td class="logo-cell"><img class="logo" src="' . $logo . '" alt="SM Lodge and Mahal"></td>'
        . '<td class="brand-cell"><div class="brand">' . $companyName . '</div>'
        . '<div class="company-details">Email: smmahalandlodge@gmail.com<br>'
        . 'Mobile: (+91 81481 65115, +91 81482 75115)<br>GSTIN: 33CAJPS9992L1ZN</div></td>'
        . '<td class="title-cell"><div class="title">BOOKING INVOICE</div>'
        . '<div class="muted" style="color:#d9e2ec;margin-top:7px">Booking reference: '
        . $bookingReference . '</div></td></tr></table>'
        . '<table class="meta"><tr><td><strong>Guest</strong><br>' . $customerName . '<br>'
        . $customerEmail . '<br>' . $customerPhone . '</td><td class="right">'
        . '<strong>Stay details</strong><br>Check-in: ' . $checkIn . '<br>Check-out: ' . $checkOut
        . '<br>Guests: ' . $guests . '<br>Payment: ' . escapeBookingInvoiceHtml($paymentMethod)
        . '<br>Payment reference: ' . escapeBookingInvoiceHtml($paymentId) . '</td></tr></table>'
        . '<h3>Room details</h3><table class="items"><thead><tr><th>Room</th><th class="right">Stay</th>'
        . '<th class="right">Rate</th><th class="right">Tariff</th></tr></thead><tbody>'
        . $rows . '</tbody></table>'
        . '<table class="totals">'
        . '<tr><td>Original room tariff</td><td class="right">' . $currencySymbol
        . number_format((float) ($booking['gross_room_amount'] ?? 0), 2) . '</td></tr>'
        . '<tr><td>Discount (' . escapeBookingInvoiceHtml($discountType) . ')</td><td class="right">− '
        . $currencySymbol . number_format((float) ($booking['discount_amount'] ?? 0), 2) . '</td></tr>'
        . '<tr><td>Taxable subtotal</td><td class="right">' . $currencySymbol
        . number_format((float) ($booking['room_subtotal'] ?? 0), 2) . '</td></tr>'
        . '<tr><td>GST (' . number_format((float) ($booking['gst_rate'] ?? 0), 2) . '%)</td><td class="right">'
        . $currencySymbol . number_format((float) ($booking['gst_amount'] ?? 0), 2) . '</td></tr>'
        . '<tr class="grand"><td>Final amount</td><td class="right">' . $currencySymbol
        . number_format((float) ($booking['total_amount'] ?? 0), 2) . '</td></tr>'
        . '<tr><td>Amount received</td><td class="right">' . $currencySymbol
        . number_format($amountReceived, 2) . '</td></tr>'
        . '<tr><td>Balance due</td><td class="right">' . $currencySymbol
        . number_format((float) ($booking['balance_amount'] ?? 0), 2) . '</td></tr>'
        . '</table><div class="note">Thank you for choosing ' . $companyName
        . '. This document confirms the booking and payment details recorded by SM Lodge & SM Mahal.</div>'
        . '</body></html>';
}

function generateBookingInvoicePdf(mysqli $conn, int $bookingId): array
{
    $booking = getBookingInvoiceData($conn, $bookingId);
    $dompdf = new \Dompdf\Dompdf([
        'isRemoteEnabled' => false,
        'defaultFont' => 'DejaVu Sans'
    ]);
    $dompdf->loadHtml(renderBookingInvoiceHtml($booking), 'UTF-8');
    $dompdf->setPaper('A4', 'portrait');
    $dompdf->render();
    return [$booking, $dompdf->output()];
}

function bookingEmailHtml(array $booking, string $recipientType): string
{
    $isAdmin = $recipientType === 'admin_notification';
    $heading = $isAdmin ? 'New paid booking received' : 'Your booking is confirmed';
    $reference = escapeBookingInvoiceHtml($booking['booking_reference'] ?? '');
    $customer = escapeBookingInvoiceHtml($booking['customer_name'] ?? '');
    $customerEmail = escapeBookingInvoiceHtml($booking['customer_email'] ?? '');
    $customerPhone = escapeBookingInvoiceHtml($booking['customer_phone'] ?? '');
    $currencySymbol = escapeBookingInvoiceHtml($_ENV['CURRENCY_SYMBOL'] ?? '₹');
    $discountType = (string) ($booking['discount_type'] ?? 'none');
    $discountLabel = $discountType === 'none'
        ? 'No discount'
        : ucfirst($discountType) . ' discount';
    $paymentMethod = escapeBookingInvoiceHtml(
        $booking['manual_payment_method']
            ?: ($booking['gateway_payment_method'] ?: 'Razorpay')
    );
    $paymentId = escapeBookingInvoiceHtml($booking['razorpay_payment_id'] ?: 'Not available');
    $rooms = '';
    foreach ($booking['rooms'] as $room) {
        $rooms .= '<tr><td style="padding:12px 10px;border-bottom:1px solid #e8eef4">'
            . '<strong>' . escapeBookingInvoiceHtml(
                (string) $room['room_name'] . ' (Room ' . (string) $room['room_number'] . ')'
            ) . '</strong><br><span style="font-size:12px;color:#64748b">'
            . escapeBookingInvoiceHtml($room['room_type_name'] ?? '')
            . '</span></td><td align="right" style="padding:12px 10px;border-bottom:1px solid #e8eef4">'
            . (int) $room['number_of_nights'] . ' night(s)</td></tr>';
    }

    return '<!doctype html><html><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<style>@keyframes bookingEmailEnter{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}'
        . '@media (prefers-reduced-motion:no-preference){.booking-email-card{animation:bookingEmailEnter .55s ease-out both}}'
        . '@media screen and (max-width:600px){.booking-email-card{width:100%!important}.email-pad{padding:18px!important}}</style>'
        . '</head><body style="margin:0;background:#f2f5f9;font-family:Arial,sans-serif;color:#172033">'
        . '<div style="max-width:640px;margin:24px auto;padding:0 12px">'
        . '<div class="booking-email-card" style="background:#fff;border:1px solid #e3eaf1;border-radius:16px;overflow:hidden;box-shadow:0 10px 28px rgba(16,42,67,.10)">'
        . '<div style="background:linear-gradient(120deg,#102a43,#176b70);color:#fff;padding:26px 28px">'
        . '<div style="font-size:19px;font-weight:bold;letter-spacing:.3px">'
        . escapeBookingInvoiceHtml($_ENV['COMPANY_NAME'] ?? 'SM Lodge & SM Mahal') . '</div>'
        . '<div style="display:inline-block;margin-top:16px;padding:7px 11px;border:1px solid rgba(255,255,255,.35);border-radius:20px;font-size:11px;letter-spacing:.6px">'
        . ($isAdmin ? 'PAID BOOKING' : '&#10003; BOOKING CONFIRMED') . '</div>'
        . '<div style="font-size:22px;font-weight:bold;margin-top:12px">' . $heading . '</div>'
        . '<div style="font-size:13px;color:#d9e8ef;margin-top:7px">Reference: <strong>'
        . $reference . '</strong></div></div><div class="email-pad" style="padding:26px 28px"><p style="margin:0 0 18px;line-height:1.6">'
        . ($isAdmin ? 'A customer booking has been paid and confirmed.' : 'Hello ' . $customer . ', your stay is confirmed.')
        . '</p><table role="presentation" style="width:100%;border-collapse:collapse;background:#f7f9fc;border-radius:10px">'
        . '<tr><td style="padding:14px 12px;line-height:1.7"><strong>Guest</strong><br>' . $customer
        . '<br>' . $customerEmail . '<br>' . $customerPhone . '</td><td style="padding:14px 12px;line-height:1.7">'
        . '<strong>Stay</strong><br>' . escapeBookingInvoiceHtml($booking['check_in_date'] ?? '') . ' to '
        . escapeBookingInvoiceHtml($booking['check_out_date'] ?? '') . '<br>'
        . (int) ($booking['total_guests'] ?? 0) . ' guest(s)<br>Payment: ' . $paymentMethod
        . '</td></tr></table><h3 style="margin:24px 0 8px;font-size:14px;color:#102a43">Room details</h3>'
        . '<table role="presentation" style="width:100%;border-collapse:collapse">' . $rooms
        . '</table><h3 style="margin:24px 0 8px;font-size:14px;color:#102a43">Payment summary</h3>'
        . '<table role="presentation" style="width:100%;border-collapse:collapse"><tr><td style="padding:7px 0">Original room tariff</td><td align="right">'
        . $currencySymbol . number_format((float) ($booking['gross_room_amount'] ?? 0), 2)
        . '</td></tr><tr><td style="padding:7px 0">Discount (' . escapeBookingInvoiceHtml($discountLabel) . ')</td><td align="right">− ' . $currencySymbol
        . number_format((float) ($booking['discount_amount'] ?? 0), 2) . '</td></tr><tr><td>Taxable subtotal</td>'
        . '<td align="right">' . $currencySymbol . number_format((float) ($booking['room_subtotal'] ?? 0), 2)
        . '</td></tr><tr><td>GST (' . number_format((float) ($booking['gst_rate'] ?? 0), 2) . '%)</td>'
        . '<td align="right">' . $currencySymbol . number_format((float) ($booking['gst_amount'] ?? 0), 2)
        . '</td></tr><tr style="font-weight:bold;border-top:2px solid #102a43"><td style="padding:11px 0">Amount paid</td><td align="right">'
        . $currencySymbol . number_format((float) ($booking['total_amount'] ?? 0), 2)
        . '</td></tr></table><p style="color:#64748b;font-size:12px;line-height:1.6;margin:18px 0 0">'
        . 'Payment reference: ' . $paymentId . '<br>'
        . ($isAdmin ? 'The customer confirmation invoice is sent separately.' : 'Your booking invoice PDF is attached for viewing and download.')
        . '</p><div style="margin-top:24px;padding-top:16px;border-top:1px solid #e8eef4;color:#64748b;font-size:12px">'
        . 'Thank you for choosing ' . escapeBookingInvoiceHtml($_ENV['COMPANY_NAME'] ?? 'SM Lodge & SM Mahal') . '.</div>'
        . '</div></div></div></body></html>';
}

function bookingMailConfig(): array
{
    $get = static function (string $key, ?string $default = null): ?string {
        $value = $_ENV[$key] ?? getenv($key);
        return $value === false || $value === null ? $default : trim((string) $value);
    };

    $host = $get('MAIL_HOST');
    $port = $get('MAIL_PORT');
    $username = $get('MAIL_USERNAME');
    $password = $get('MAIL_PASSWORD');
    $replyToEmail = $get('MAIL_FROM_EMAIL', $username);
    $fromName = $get('MAIL_FROM_NAME', 'SM Lodge & SM Mahal');
    $encryption = strtolower((string) $get('MAIL_ENCRYPTION', 'tls'));
    if (
        !$host
        || !$port
        || !ctype_digit($port)
        || (int) $port < 1
        || (int) $port > 65535
        || !$username
        || !$password
        || !$replyToEmail
        || !filter_var($replyToEmail, FILTER_VALIDATE_EMAIL)
        || !filter_var($username, FILTER_VALIDATE_EMAIL)
        || !in_array($encryption, ['tls', 'ssl', 'none'], true)
    ) {
        throw new RuntimeException('Booking email SMTP configuration is incomplete or invalid.');
    }

    if (strcasecmp($host, 'smtp.gmail.com') === 0) {
        // Google displays App Passwords with spaces, but SMTP expects the contiguous value.
        $password = str_replace(' ', '', $password);
    }

    if (strcasecmp($replyToEmail, $username) !== 0) {
        error_log('MAIL_FROM_EMAIL differs from SMTP username; using the authenticated account as the sender.');
    }

    $fromEmail = $username;
    return compact(
        'host',
        'port',
        'username',
        'password',
        'fromEmail',
        'replyToEmail',
        'fromName',
        'encryption'
    );
}

function updateBookingEmailLog(
    mysqli $conn,
    int $logId,
    string $status,
    ?string $error = null
): void {
    $legacyStatus = $status === 'sent' ? 'sent' : ($status === 'failed' ? 'failed' : 'pending');
    if (!bookingEmailLogSupportsRetries($conn)) {
        $sentAtUpdate = $status === 'sent' ? 'sent_at = NOW()' : 'sent_at = NULL';
        $stmt = $conn->prepare("
            UPDATE booking_email_logs
            SET email_status = ?,
                error_message = ?,
                {$sentAtUpdate}
            WHERE id = ?
        ");
        if (!$stmt) {
            throw new RuntimeException('Unable to prepare legacy booking email log update.');
        }
        $stmt->bind_param('ssi', $legacyStatus, $error, $logId);
        if (!$stmt->execute()) {
            $message = $stmt->error;
            $stmt->close();
            throw new RuntimeException('Unable to update legacy booking email log: ' . $message);
        }
        $stmt->close();
        return;
    }

    $stmt = $conn->prepare("
        UPDATE booking_email_logs
        SET status = ?,
            email_status = ?,
            last_error = ?,
            error_message = ?,
            sent_at = IF(? = 'sent', NOW(), sent_at)
        WHERE id = ?
    ");
    if (!$stmt) {
        throw new RuntimeException('Unable to prepare booking email log update.');
    }
    $stmt->bind_param('sssssi', $status, $legacyStatus, $error, $error, $status, $logId);
    if (!$stmt->execute()) {
        $message = $stmt->error;
        $stmt->close();
        throw new RuntimeException('Unable to update booking email log: ' . $message);
    }
    $stmt->close();
}

function bookingEmailLogSupportsRetries(mysqli $conn): bool
{
    static $supportsRetries = null;
    if ($supportsRetries !== null) {
        return $supportsRetries;
    }

    $result = $conn->query('SHOW COLUMNS FROM booking_email_logs');
    if (!$result) {
        throw new RuntimeException('Unable to inspect booking email log schema: ' . $conn->error);
    }
    $columns = [];
    while ($row = $result->fetch_assoc()) {
        $columns[(string) $row['Field']] = true;
    }
    $result->free();

    $supportsRetries = isset(
        $columns['email_type'],
        $columns['status'],
        $columns['attempt_count'],
        $columns['last_error'],
        $columns['last_attempt_at']
    );
    return $supportsRetries;
}

function deliverBookingEmail(
    mysqli $conn,
    int $bookingId,
    array $booking,
    string $recipientType,
    string $recipientEmail,
    string $pdfBytes
): void {
    $isCustomer = $recipientType === 'customer_invoice';
    $legacyRecipientType = $isCustomer ? 'customer' : 'admin';
    $modernLogSchema = bookingEmailLogSupportsRetries($conn);
    $logId = 0;
    $conn->begin_transaction();
    try {
        $bookingLock = $conn->prepare('SELECT id FROM room_bookings WHERE id = ? FOR UPDATE');
        if (!$bookingLock) {
            throw new RuntimeException('Unable to prepare booking notification lock.');
        }
        $bookingLock->bind_param('i', $bookingId);
        if (!$bookingLock->execute()) {
            $error = $bookingLock->error;
            $bookingLock->close();
            throw new RuntimeException('Unable to lock booking for notification delivery: ' . $error);
        }
        $lockedBooking = $bookingLock->get_result()->fetch_assoc();
        $bookingLock->close();
        if (!$lockedBooking) {
            throw new RuntimeException('Booking disappeared before notification delivery.');
        }

        if ($modernLogSchema) {
            $stmt = $conn->prepare("
                INSERT INTO booking_email_logs
                    (booking_id, recipient_email, recipient_type, email_status, email_type, status, attempt_count, last_attempt_at)
                VALUES (?, ?, ?, 'pending', ?, 'pending', 0, NULL)
                ON DUPLICATE KEY UPDATE recipient_email = VALUES(recipient_email)
            ");
            if (!$stmt) {
                throw new RuntimeException('Unable to prepare booking email log insert.');
            }
            $stmt->bind_param('isss', $bookingId, $recipientEmail, $legacyRecipientType, $recipientType);
            if (!$stmt->execute()) {
                $error = $stmt->error;
                $stmt->close();
                throw new RuntimeException('Unable to initialize booking email log: ' . $error);
            }
            $stmt->close();

            $stmt = $conn->prepare("
                SELECT id, status, attempt_count, last_attempt_at
                FROM booking_email_logs
                WHERE booking_id = ? AND email_type = ?
                LIMIT 1 FOR UPDATE
            ");
            if (!$stmt) {
                throw new RuntimeException('Unable to prepare booking email log lock.');
            }
            $stmt->bind_param('is', $bookingId, $recipientType);
        } else {
            $stmt = $conn->prepare("
                SELECT id, email_status, created_at
                FROM booking_email_logs
                WHERE booking_id = ? AND recipient_type = ?
                ORDER BY (email_status = 'sent') DESC, id DESC
                LIMIT 1 FOR UPDATE
            ");
            if (!$stmt) {
                throw new RuntimeException('Unable to prepare legacy booking email log lookup.');
            }
            $stmt->bind_param('is', $bookingId, $legacyRecipientType);
        }

        if (!$stmt->execute()) {
            $error = $stmt->error;
            $stmt->close();
            throw new RuntimeException('Unable to read booking email log: ' . $error);
        }
        $log = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if ($modernLogSchema) {
            if (!$log) {
                throw new RuntimeException('Booking email log row was not created.');
            }
            $recentSending = $log['status'] === 'sending'
                && !empty($log['last_attempt_at'])
                && strtotime((string) $log['last_attempt_at']) > time() - 300;
            if ($log['status'] === 'sent' || $recentSending || (int) $log['attempt_count'] >= 5) {
                $conn->commit();
                return;
            }

            $logId = (int) $log['id'];
            $stmt = $conn->prepare("
                UPDATE booking_email_logs
                SET status = 'sending',
                    email_status = 'pending',
                    attempt_count = attempt_count + 1,
                    last_attempt_at = NOW(),
                    last_error = NULL,
                    error_message = NULL
                WHERE id = ?
            ");
            if (!$stmt) {
                throw new RuntimeException('Unable to prepare booking email attempt update.');
            }
            $stmt->bind_param('i', $logId);
        } else {
            $recentPending = $log
                && $log['email_status'] === 'pending'
                && !empty($log['created_at'])
                && strtotime((string) $log['created_at']) > time() - 300;
            if (($log['email_status'] ?? null) === 'sent' || $recentPending) {
                $conn->commit();
                return;
            }

            if ($log) {
                $logId = (int) $log['id'];
                $stmt = $conn->prepare("
                    UPDATE booking_email_logs
                    SET recipient_email = ?,
                        email_status = 'pending',
                        error_message = NULL,
                        sent_at = NULL,
                        created_at = NOW()
                    WHERE id = ?
                ");
                if (!$stmt) {
                    throw new RuntimeException('Unable to prepare legacy booking email retry.');
                }
                $stmt->bind_param('si', $recipientEmail, $logId);
            } else {
                $stmt = $conn->prepare("
                    INSERT INTO booking_email_logs
                        (booking_id, recipient_email, recipient_type, email_status)
                    VALUES (?, ?, ?, 'pending')
                ");
                if (!$stmt) {
                    throw new RuntimeException('Unable to prepare legacy booking email log insert.');
                }
                $stmt->bind_param('iss', $bookingId, $recipientEmail, $legacyRecipientType);
            }
        }

        if (!$stmt->execute()) {
            $error = $stmt->error;
            $stmt->close();
            throw new RuntimeException('Unable to mark booking email as sending: ' . $error);
        }
        if (!$modernLogSchema && $logId === 0) {
            $logId = (int) $stmt->insert_id;
        }
        $stmt->close();
        $conn->commit();
    } catch (Throwable $e) {
        $conn->rollback();
        throw $e;
    }

    $mail = null;
    try {
        $config = bookingMailConfig();
        $mail = new \PHPMailer\PHPMailer\PHPMailer(true);
        $mail->isSMTP();
        $mail->Host = $config['host'];
        $mail->Port = (int) $config['port'];
        $mail->SMTPAuth = true;
        $mail->Username = $config['username'];
        $mail->Password = $config['password'];
        $mail->Timeout = 6;
        $mail->Timelimit = 8;
        if ($config['encryption'] === 'tls') {
            $mail->SMTPSecure = \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
        } elseif ($config['encryption'] === 'ssl') {
            $mail->SMTPSecure = \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS;
        }
        $mail->CharSet = 'UTF-8';
        $mail->setFrom($config['fromEmail'], $config['fromName']);
        if (strcasecmp($config['replyToEmail'], $config['fromEmail']) !== 0) {
            $mail->addReplyTo($config['replyToEmail']);
        }
        $mail->addAddress($recipientEmail, $isCustomer ? (string) $booking['customer_name'] : 'Booking Admin');
        $mail->isHTML(true);
        $mail->Subject = $isCustomer
            ? 'Booking confirmed — ' . $booking['booking_reference']
            : 'Paid booking notification — ' . $booking['booking_reference'];
        $mail->Body = bookingEmailHtml($booking, $recipientType);
        $mail->AltBody = 'Booking ' . $booking['booking_reference'] . ' is confirmed. Total: '
            . number_format((float) $booking['total_amount'], 2);
        if ($isCustomer) {
            $mail->addStringAttachment(
                $pdfBytes,
                'booking-invoice-' . preg_replace('/[^A-Za-z0-9._-]/', '-', (string) $booking['booking_reference']) . '.pdf',
                'base64',
                'application/pdf'
            );
        }
        $mail->send();
        updateBookingEmailLog($conn, $logId, 'sent');
    } catch (Throwable $e) {
        $errorDetails = [$e->getMessage()];
        if ($mail instanceof \PHPMailer\PHPMailer\PHPMailer) {
            $smtp = $mail->getSMTPInstance();
            $smtpError = $smtp->getError();
            $smtpCode = trim((string) ($smtpError['smtp_code'] ?? ''));
            $smtpCodeEx = trim((string) ($smtpError['smtp_code_ex'] ?? ''));
            $smtpDetail = trim((string) ($smtpError['detail'] ?? ''));
            if ($smtpCode !== '' || $smtpCodeEx !== '') {
                $errorDetails[] = 'SMTP status: ' . trim($smtpCode . ' ' . $smtpCodeEx);
            }
            if ($smtpDetail !== '') {
                $errorDetails[] = 'SMTP detail: ' . preg_replace('/\s+/', ' ', $smtpDetail);
            }
            $smtpReply = trim(preg_replace('/\s+/', ' ', $smtp->getLastReply()));
            if ($smtpReply !== '') {
                $errorDetails[] = 'SMTP server reply: ' . $smtpReply;
            }
        }
        $error = mb_substr(implode(' | ', array_unique($errorDetails)), 0, 4000);
        try {
            updateBookingEmailLog($conn, $logId, 'failed', $error);
        } catch (Throwable $logError) {
            error_log('Unable to record booking email failure: ' . $logError->getMessage());
        }
        error_log('Booking notification email failed for booking ' . $bookingId . ': ' . $error);
    }
}

function sendConfirmedBookingNotifications(mysqli $conn, int $bookingId): void
{
    try {
        $booking = getBookingInvoiceData($conn, $bookingId);
        if (
            $booking['booking_source'] !== 'online'
            || $booking['payment_status'] !== 'paid'
            || $booking['booking_status'] !== 'confirmed'
        ) {
            return;
        }

        [, $pdfBytes] = generateBookingInvoicePdf($conn, $bookingId);
        $customerEmail = trim((string) ($booking['customer_email'] ?? ''));
        deliverBookingEmail($conn, $bookingId, $booking, 'customer_invoice', $customerEmail, $pdfBytes);

        $adminStmt = $conn->prepare("
            SELECT email
            FROM admin_users
            WHERE status = 'active'
              AND role IN ('super_admin', 'admin')
              AND TRIM(email) <> ''
            ORDER BY CASE role WHEN 'super_admin' THEN 0 ELSE 1 END, id ASC
            LIMIT 1
        ");
        if (!$adminStmt) {
            throw new RuntimeException('Unable to prepare active admin email lookup.');
        }
        if (!$adminStmt->execute()) {
            $error = $adminStmt->error;
            $adminStmt->close();
            throw new RuntimeException('Unable to load active admin email: ' . $error);
        }
        $adminRow = $adminStmt->get_result()->fetch_assoc();
        $adminStmt->close();
        $adminEmail = trim((string) ($adminRow['email'] ?? ''));

        if (!filter_var($adminEmail, FILTER_VALIDATE_EMAIL)) {
            $adminEmail = trim((string) ($_ENV['ADMIN_EMAIL'] ?? getenv('ADMIN_EMAIL') ?: ''));
        }
        if (!filter_var($adminEmail, FILTER_VALIDATE_EMAIL)) {
            $stmt = $conn->prepare("
                SELECT setting_value
                FROM settings
                WHERE setting_key IN ('admin_email', 'business_email', 'contact_email')
                ORDER BY FIELD(setting_key, 'admin_email', 'business_email', 'contact_email')
                LIMIT 1
            ");
            if ($stmt && $stmt->execute()) {
                $row = $stmt->get_result()->fetch_assoc();
                $adminEmail = trim((string) ($row['setting_value'] ?? ''));
            }
            if ($stmt) {
                $stmt->close();
            }
        }
        deliverBookingEmail($conn, $bookingId, $booking, 'admin_notification', $adminEmail, $pdfBytes);
    } catch (Throwable $e) {
        error_log('Booking notification processing failed for booking ' . $bookingId . ': ' . $e->getMessage());
    }
}
