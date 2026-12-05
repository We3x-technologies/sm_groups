<?php
declare(strict_types=1);

const ROOM_BED_TYPES = [
    'King Bed',
    'Queen Bed',
    'Double Bed',
    'Twin Beds',
    'Single Bed',
    'Bunk Beds'
];

function normalizeRoomBedTypes(
    int $bedCount,
    $submittedBedTypes = null,
    $legacyBedType = null,
    ?array $existingBedTypes = null
): array {
    if ($bedCount < 1 || $bedCount > 20) {
        throw new InvalidArgumentException('Bed count must be between 1 and 20.');
    }

    if ($submittedBedTypes !== null) {
        if (!is_array($submittedBedTypes) || count($submittedBedTypes) !== $bedCount) {
            throw new InvalidArgumentException('bed_types must contain one valid type for each bed.');
        }
        $bedTypes = array_values($submittedBedTypes);
    } elseif ($legacyBedType !== null) {
        if (!is_string($legacyBedType)) {
            throw new InvalidArgumentException('bed_type must be a valid bed type.');
        }
        $bedTypes = array_fill(0, $bedCount, $legacyBedType);
    } elseif ($existingBedTypes !== null && $existingBedTypes !== []) {
        $fallbackType = (string) end($existingBedTypes);
        $bedTypes = [];
        for ($index = 0; $index < $bedCount; $index++) {
            $bedTypes[] = $existingBedTypes[$index] ?? $fallbackType;
        }
    } else {
        $bedTypes = array_fill(0, $bedCount, 'King Bed');
    }

    foreach ($bedTypes as $bedType) {
        if (!is_string($bedType) || !in_array($bedType, ROOM_BED_TYPES, true)) {
            throw new InvalidArgumentException('Each bed type must be selected from the supported bed types.');
        }
    }
    return $bedTypes;
}

function loadRoomBedTypesByRoomIds(mysqli $conn, array $roomIds): array
{
    $roomIds = array_values(array_unique(array_map('intval', $roomIds)));
    if ($roomIds === []) {
        return [];
    }
    foreach ($roomIds as $roomId) {
        if ($roomId <= 0) {
            throw new InvalidArgumentException('Room IDs must be positive integers.');
        }
    }

    $placeholders = implode(',', array_fill(0, count($roomIds), '?'));
    $stmt = $conn->prepare("
        SELECT rb.room_id, rb.bed_number, bt.name
        FROM room_beds rb
        INNER JOIN bed_types bt ON bt.id = rb.bed_type_id
        WHERE rb.room_id IN ($placeholders)
        ORDER BY rb.room_id ASC, rb.bed_number ASC
    ");
    if (!$stmt) {
        throw new RuntimeException('Unable to prepare room bed configuration lookup.');
    }

    $types = str_repeat('i', count($roomIds));
    $bindParams = [$types];
    foreach ($roomIds as $index => &$roomId) {
        $bindParams[] = &$roomIds[$index];
    }
    unset($roomId);
    call_user_func_array([$stmt, 'bind_param'], $bindParams);

    if (!$stmt->execute()) {
        $error = $stmt->error;
        $stmt->close();
        throw new RuntimeException('Unable to load room bed configuration: ' . $error);
    }
    $result = $stmt->get_result();
    $byRoom = [];
    while ($row = $result->fetch_assoc()) {
        $byRoom[(int) $row['room_id']][(int) $row['bed_number']] = (string) $row['name'];
    }
    $stmt->close();
    foreach ($byRoom as $roomId => $beds) {
        ksort($beds, SORT_NUMERIC);
        $byRoom[$roomId] = array_values($beds);
    }
    return $byRoom;
}

function saveRoomBedTypes(mysqli $conn, int $roomId, array $bedTypes): void
{
    if ($roomId <= 0) {
        throw new InvalidArgumentException('Room IDs must be positive integers.');
    }

    $ensureType = $conn->prepare("
        INSERT INTO bed_types (name)
        VALUES (?)
        ON DUPLICATE KEY UPDATE status = 'active'
    ");
    if (!$ensureType) {
        throw new RuntimeException('Unable to prepare supported bed type initialization.');
    }
    $bedTypeName = '';
    $ensureType->bind_param('s', $bedTypeName);
    foreach (array_unique($bedTypes) as $bedTypeName) {
        if (!in_array($bedTypeName, ROOM_BED_TYPES, true) || !$ensureType->execute()) {
            $error = $ensureType->error;
            $ensureType->close();
            throw new RuntimeException('Unable to initialize bed type catalog: ' . $error);
        }
    }
    $ensureType->close();

    $typeResult = $conn->query("SELECT id, name FROM bed_types WHERE status = 'active'");
    if (!$typeResult) {
        throw new RuntimeException('Unable to load supported bed types.');
    }
    $typeIds = [];
    while ($row = $typeResult->fetch_assoc()) {
        $typeIds[(string) $row['name']] = (int) $row['id'];
    }
    $typeResult->free();

    $delete = $conn->prepare('DELETE FROM room_beds WHERE room_id = ?');
    if (!$delete) {
        throw new RuntimeException('Unable to prepare room bed configuration update.');
    }
    $delete->bind_param('i', $roomId);
    if (!$delete->execute()) {
        $error = $delete->error;
        $delete->close();
        throw new RuntimeException('Unable to replace room bed configuration: ' . $error);
    }
    $delete->close();

    $insert = $conn->prepare('INSERT INTO room_beds (room_id, bed_type_id, bed_number) VALUES (?, ?, ?)');
    if (!$insert) {
        throw new RuntimeException('Unable to prepare room bed configuration insert.');
    }
    $bedTypeId = 0;
    $bedNumber = 0;
    $insert->bind_param('iii', $roomId, $bedTypeId, $bedNumber);
    foreach ($bedTypes as $index => $bedType) {
        if (!isset($typeIds[$bedType])) {
            $insert->close();
            throw new RuntimeException('Bed type is missing from the active bed type catalog: ' . $bedType);
        }
        $bedTypeId = $typeIds[$bedType];
        $bedNumber = $index + 1;
        if (!$insert->execute()) {
            $error = $insert->error;
            $insert->close();
            throw new RuntimeException('Unable to save room bed configuration: ' . $error);
        }
    }
    $insert->close();
}
