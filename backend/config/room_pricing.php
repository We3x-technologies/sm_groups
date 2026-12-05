<?php
declare(strict_types=1);

function getRoomPricingDefaults(mysqli $conn): array
{
    $result = $conn->query("
        SELECT setting_key, setting_value
        FROM settings
        WHERE setting_key IN ('default_gst_rate', 'room_price_includes_gst')
    ");
    if (!$result) {
        throw new RuntimeException('Unable to load room pricing defaults.');
    }

    $settings = [];
    while ($row = $result->fetch_assoc()) {
        $settings[$row['setting_key']] = $row['setting_value'];
    }
    $result->free();

    $gstFallback = $_ENV['ROOM_GST_RATE'] ?? getenv('ROOM_GST_RATE');
    $defaultGstFallback = $_ENV['DEFAULT_GST_RATE'] ?? getenv('DEFAULT_GST_RATE');
    $configuredGstRate = $settings['default_gst_rate']
        ?? ($gstFallback !== false ? $gstFallback : $defaultGstFallback);
    if ($configuredGstRate === null || $configuredGstRate === false || $configuredGstRate === '') {
        throw new RuntimeException('Default room GST rate is not configured in settings or environment.');
    }
    $gstRate = (float) $configuredGstRate;
    if (!is_finite($gstRate) || $gstRate < 0 || $gstRate > 100) {
        throw new RuntimeException('Configured default GST rate is invalid.');
    }

    $includesFallback = $_ENV['ROOM_PRICE_INCLUDES_GST'] ?? getenv('ROOM_PRICE_INCLUDES_GST');
    $includesValue = $settings['room_price_includes_gst']
        ?? ($includesFallback !== false ? $includesFallback : '1');

    return [
        'gst_rate' => $gstRate,
        'price_includes_gst' => in_array(
            strtolower((string) $includesValue),
            ['1', 'true', 'yes'],
            true
        )
    ];
}

function normalizeRoomDiscountType(string $discountType): string
{
    return $discountType === 'fixed' ? 'fixed_amount' : $discountType;
}

function roomDiscountTypeForDatabase(mysqli $conn, string $discountType): string
{
    if ($discountType !== 'fixed_amount') {
        return $discountType;
    }
    $result = $conn->query("SHOW COLUMNS FROM rooms LIKE 'discount_type'");
    if (!$result) {
        throw new RuntimeException('Unable to verify the room discount schema.');
    }
    $column = $result->fetch_assoc();
    $result->free();
    if (!$column) {
        throw new RuntimeException('The rooms.discount_type column is missing.');
    }

    $columnType = strtolower((string) ($column['Type'] ?? ''));
    if (strpos($columnType, "'fixed_amount'") !== false) {
        return 'fixed_amount';
    }
    if (strpos($columnType, "'fixed'") !== false) {
        return 'fixed';
    }

    throw new RuntimeException(
        'The room discount enum does not support fixed discounts. Apply the room GST and discount migration.'
    );
}

function roomBookingDiscountTypeForDatabase(mysqli $conn, string $discountType): string
{
    if ($discountType === 'fixed_amount' || $discountType === 'mixed') {
        $result = $conn->query("SHOW COLUMNS FROM room_bookings LIKE 'discount_type'");
        if (!$result) {
            throw new RuntimeException('Unable to verify the booking discount schema.');
        }
        $column = $result->fetch_assoc();
        $result->free();
        $columnType = strtolower((string) ($column['Type'] ?? ''));
        if (strpos($columnType, "'" . $discountType . "'") !== false) {
            return $discountType;
        }
        if ($discountType === 'fixed_amount' && strpos($columnType, "'fixed'") !== false) {
            return 'fixed';
        }
        throw new RuntimeException(
            'The booking discount enum is outdated. Apply the room GST and discount migration.'
        );
    }

    return $discountType;
}

function calculateRoomPricing(
    float $pricePerNight,
    float $gstRate,
    bool $priceIncludesGst,
    string $discountType,
    float $discountValue,
    int $nights = 1
): array {
    $discountType = normalizeRoomDiscountType($discountType);
    if (
        !is_finite($pricePerNight)
        || $pricePerNight <= 0
        || !is_finite($gstRate)
        || $gstRate < 0
        || $gstRate > 100
        || !is_finite($discountValue)
        || $discountValue < 0
        || $nights < 1
    ) {
        throw new InvalidArgumentException('Invalid room pricing configuration.');
    }
    if (!in_array($discountType, ['none', 'percentage', 'fixed_amount'], true)) {
        throw new InvalidArgumentException('Invalid room discount type.');
    }
    if (
        ($discountType === 'none' && $discountValue !== 0.0)
        || ($discountType === 'percentage' && $discountValue > 100)
    ) {
        throw new InvalidArgumentException('Discount value does not match the selected discount type.');
    }

    $grossPerNight = $priceIncludesGst
        ? round($pricePerNight, 2)
        : round($pricePerNight * (1 + ($gstRate / 100)), 2);
    $taxablePricePerNight = round(
        $priceIncludesGst ? $pricePerNight / (1 + ($gstRate / 100)) : $pricePerNight,
        2
    );
    $discountBasePerNight = $priceIncludesGst ? $grossPerNight : $taxablePricePerNight;
    if ($discountType === 'fixed_amount' && $discountValue > $discountBasePerNight) {
        throw new InvalidArgumentException('Fixed discount cannot exceed the room price per night.');
    }

    $discountPerNight = 0.00;
    if ($discountType === 'percentage') {
        $discountPerNight = round($discountBasePerNight * ($discountValue / 100), 2);
    } elseif ($discountType === 'fixed_amount') {
        $discountPerNight = round($discountValue, 2);
    }

    $discountedPricePerNight = round($discountBasePerNight - $discountPerNight, 2);
    $grossRoomAmount = round($grossPerNight * $nights, 2);
    $discountAmount = round($discountPerNight * $nights, 2);
    if ($priceIncludesGst) {
        $totalAmount = round($grossRoomAmount - $discountAmount, 2);
        $subtotal = round($totalAmount / (1 + ($gstRate / 100)), 2);
        $gstAmount = round($totalAmount - $subtotal, 2);
        $gstAmountPerNight = round(
            $discountedPricePerNight - ($discountedPricePerNight / (1 + ($gstRate / 100))),
            2
        );
        $finalPricePerNight = $discountedPricePerNight;
    } else {
        $subtotal = round($discountedPricePerNight * $nights, 2);
        $gstAmount = round($subtotal * ($gstRate / 100), 2);
        $totalAmount = round($subtotal + $gstAmount, 2);
        $gstAmountPerNight = round($discountedPricePerNight * ($gstRate / 100), 2);
        $finalPricePerNight = round($discountedPricePerNight * (1 + ($gstRate / 100)), 2);
    }

    return [
        'price_per_night' => round($pricePerNight, 2),
        'gst_rate' => round($gstRate, 2),
        'price_includes_gst' => $priceIncludesGst,
        'discount_type' => $discountType,
        'discount_value' => round($discountValue, 2),
        'gross_room_amount' => $grossRoomAmount,
        'discount_amount' => $discountAmount,
        'room_subtotal' => $subtotal,
        'gst_amount' => $gstAmount,
        'total_amount' => $totalAmount,
        'taxable_price_per_night' => $taxablePricePerNight,
        'discount_amount_per_night' => $discountPerNight,
        'gst_amount_per_night' => $gstAmountPerNight,
        'final_price_per_night' => $finalPricePerNight
    ];
}
