CREATE TABLE IF NOT EXISTS bed_types (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
    PRIMARY KEY (id),
    UNIQUE KEY uq_bed_types_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS room_beds (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id BIGINT UNSIGNED NOT NULL,
    bed_type_id BIGINT UNSIGNED NOT NULL,
    bed_number INT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_room_bed_number (room_id, bed_number),
    KEY idx_room_beds_bed_type (bed_type_id),
    CONSTRAINT fk_room_beds_room
        FOREIGN KEY (room_id) REFERENCES rooms (id) ON DELETE CASCADE,
    CONSTRAINT fk_room_beds_type
        FOREIGN KEY (bed_type_id) REFERENCES bed_types (id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT INTO bed_types (name, status)
VALUES
    ('King Bed', 'active'),
    ('Queen Bed', 'active'),
    ('Double Bed', 'active'),
    ('Twin Beds', 'active'),
    ('Single Bed', 'active'),
    ('Bunk Beds', 'active')
ON DUPLICATE KEY UPDATE status = 'active';

INSERT IGNORE INTO room_beds (room_id, bed_type_id, bed_number)
SELECT r.id, bt.id, seq.bed_number
FROM rooms r
INNER JOIN bed_types bt ON bt.name = 'King Bed' AND bt.status = 'active'
INNER JOIN (
    SELECT 1 AS bed_number UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
    UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8
    UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12
    UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15 UNION ALL SELECT 16
    UNION ALL SELECT 17 UNION ALL SELECT 18 UNION ALL SELECT 19 UNION ALL SELECT 20
) seq ON seq.bed_number <= LEAST(r.bed_count, 20);

ALTER TABLE rooms
    MODIFY COLUMN discount_type ENUM('none', 'percentage', 'fixed', 'fixed_amount') NOT NULL DEFAULT 'none';

UPDATE rooms SET discount_type = 'fixed_amount' WHERE discount_type = 'fixed';

ALTER TABLE rooms
    MODIFY COLUMN discount_type ENUM('none', 'percentage', 'fixed_amount') NOT NULL DEFAULT 'none';

ALTER TABLE room_bookings
    MODIFY COLUMN discount_type ENUM('', 'none', 'percentage', 'fixed', 'fixed_amount', 'mixed') NOT NULL DEFAULT 'none';

UPDATE room_bookings SET discount_type = 'fixed_amount' WHERE discount_type = 'fixed';
UPDATE room_bookings
SET discount_type = CASE WHEN discount_value > 0 THEN 'fixed_amount' ELSE 'none' END
WHERE discount_type = '';

ALTER TABLE room_bookings
    MODIFY COLUMN discount_type ENUM('none', 'percentage', 'fixed_amount', 'mixed') NOT NULL DEFAULT 'none';

ALTER TABLE booking_email_logs
    ADD COLUMN email_type ENUM('customer_invoice', 'admin_notification') NULL AFTER booking_id,
    ADD COLUMN status ENUM('pending', 'sending', 'sent', 'failed') NOT NULL DEFAULT 'pending',
    ADD COLUMN attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
    ADD COLUMN last_error TEXT DEFAULT NULL,
    ADD COLUMN last_attempt_at DATETIME DEFAULT NULL,
    ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

UPDATE booking_email_logs
SET email_type = CASE recipient_type
        WHEN 'customer' THEN 'customer_invoice'
        WHEN 'admin' THEN 'admin_notification'
    END,
    status = CASE email_status
        WHEN 'sent' THEN 'sent'
        WHEN 'failed' THEN 'failed'
        ELSE 'pending'
    END,
    attempt_count = CASE WHEN email_status = 'pending' THEN 0 ELSE 1 END,
    last_error = error_message,
    last_attempt_at = CASE WHEN email_status = 'pending' THEN NULL ELSE created_at END;

UPDATE booking_email_logs AS logs
JOIN (
    SELECT
        booking_id,
        email_type,
        MAX(CASE WHEN email_status = 'sent' THEN 1 ELSE 0 END) AS has_sent,
        MAX(sent_at) AS latest_sent_at
    FROM booking_email_logs
    GROUP BY booking_id, email_type
) AS history
    ON history.booking_id = logs.booking_id
    AND history.email_type = logs.email_type
SET logs.status = CASE WHEN history.has_sent = 1 THEN 'sent' ELSE logs.status END,
    logs.sent_at = CASE
        WHEN history.has_sent = 1 THEN COALESCE(history.latest_sent_at, logs.sent_at)
        ELSE logs.sent_at
    END;

DELETE older
FROM booking_email_logs AS older
JOIN booking_email_logs AS newer
    ON newer.booking_id = older.booking_id
    AND newer.email_type = older.email_type
    AND newer.id > older.id;

ALTER TABLE booking_email_logs
    MODIFY COLUMN email_type ENUM('customer_invoice', 'admin_notification') NOT NULL,
    ADD UNIQUE KEY uq_booking_email_type (booking_id, email_type),
    ADD KEY idx_booking_email_retry (status, last_attempt_at);
