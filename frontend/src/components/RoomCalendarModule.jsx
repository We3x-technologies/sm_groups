import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Select from 'react-select';
import { roomApi, bookingApi, roomAvailabilityBlockApi } from '../services/api';
import { reportsApi } from '../services/reportsApi';
import { getAuthSession } from '../services/Utils';

const reactSelectStyles = {
    control: (base, state) => ({
        ...base,
        backgroundColor: '#ffffff',
        borderColor: state.isFocused ? '#d4a017' : 'rgba(40, 30, 20, 0.16)',
        borderRadius: '10px',
        minHeight: '42px',
        boxShadow: state.isFocused ? '0 0 0 3px rgba(212, 160, 23, 0.15)' : 'none',
        '&:hover': { borderColor: '#d4a017' },
        cursor: 'pointer',
    }),
    option: (base, state) => ({
        ...base,
        backgroundColor: state.isSelected ? '#d4a017' : state.isFocused ? '#faf7f2' : '#ffffff',
        color: state.isSelected ? '#1a1612' : 'var(--text-primary)',
        fontWeight: state.isSelected ? '700' : '500',
        fontSize: '0.86rem',
        cursor: 'pointer',
    }),
    singleValue: (base) => ({
        ...base,
        color: 'var(--text-primary)',
        fontWeight: '600',
        fontSize: '0.88rem',
    }),
    menu: (base) => ({
        ...base,
        borderRadius: '12px',
        border: '1px solid rgba(201, 148, 20, 0.25)',
        boxShadow: '0 10px 25px rgba(0, 0, 0, 0.1)',
        zIndex: 9999,
        overflow: 'hidden',
    }),
    menuPortal: (base) => ({ ...base, zIndex: 99999 }),
};

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ACTIVE_BOOKING_STATUSES = new Set(['confirmed', 'checked_in', 'pending']);
const BLOCK_SOURCE_LABELS = {
    agoda: 'Agoda',
    booking_com: 'Booking.com',
    other: 'Other',
    maintenance: 'Maintenance',
    manual: 'Manual',
};

const toYMD = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const parseYMD = (str) => {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
};

const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const formatDisplayDate = (ymd) => {
    if (!ymd) return '';
    return parseYMD(ymd).toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
};

const formatCurrency = (val) => {
    const num = Number(val || 0);
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

const RoomCalendarModule = ({ onNavigate }) => {
    const adminSession = getAuthSession('admin');
    const isStaff = adminSession?.user?.role === 'staff';

    const [rooms, setRooms] = useState([]);
    const [bookings, setBookings] = useState([]);
    const [availabilityBlocks, setAvailabilityBlocks] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [toastMessage, setToastMessage] = useState(null);

    // Primary view: single room monthly calendar ('single') or all rooms grid ('all')
    const [calendarMode, setCalendarMode] = useState('single');
    const [selectedRoomId, setSelectedRoomId] = useState('');
    const [anchorDate, setAnchorDate] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));

    // Selected date details & side panel state
    const [selectedDateStr, setSelectedDateStr] = useState('');
    const [dateApiCheck, setDateApiCheck] = useState({ loading: false, available: null, message: '' });
    const [isEditingStatus, setIsEditingStatus] = useState(false);
    const [draftTargetStatus, setDraftTargetStatus] = useState('available'); // 'available' | 'maintenance' | 'inactive'
    const [isSavingStatus, setIsSavingStatus] = useState(false);

    const todayYmd = toYMD(new Date());

    const showToast = useCallback((text, type = 'success') => {
        setToastMessage({ text, type });
        setTimeout(() => setToastMessage(null), 4500);
    }, []);

    // Fetch all rooms, active bookings, and availability blocks from existing backend APIs.
    const fetchCalendarData = useCallback(async () => {
        setIsLoading(true);
        setLoadError('');
        try {
            const [roomsRes, reportRes, bookingsPage1, blocksRes] = await Promise.allSettled([
                roomApi.list('limit=100'),
                reportsApi.getRoomReport(),
                bookingApi.list('limit=100&page=1'),
                roomAvailabilityBlockApi.list(),
            ]);

            const roomMap = new Map();
            if (roomsRes.status === 'fulfilled' && roomsRes.value?.success && roomsRes.value?.data?.data) {
                const list = roomsRes.value.data.data.rooms || (Array.isArray(roomsRes.value.data.data) ? roomsRes.value.data.data : []);
                list.forEach((r) => {
                    const id = Number(r.id || r.room_id);
                    if (id > 0) roomMap.set(id, r);
                });
            }

            if (reportRes.status === 'fulfilled' && reportRes.value?.success && reportRes.value?.data?.data?.room_performance) {
                const perfList = reportRes.value.data.data.room_performance;
                if (Array.isArray(perfList)) {
                    perfList.forEach((rp) => {
                        const id = Number(rp.room_id || rp.id);
                        if (id <= 0) return;
                        const status = rp.room_status || rp.status || 'available';
                        if (roomMap.has(id)) {
                            const existing = roomMap.get(id);
                            roomMap.set(id, { ...existing, status: existing.status || status });
                        } else {
                            roomMap.set(id, {
                                id,
                                room_id: id,
                                room_number: rp.room_number || String(id),
                                name: rp.room_name || rp.name || `Room ${rp.room_number || id}`,
                                status,
                                room_type_id: Number(rp.room_type_id || 0),
                                room_type_name: rp.room_type_name || '',
                                room_type: { id: Number(rp.room_type_id || 0), name: rp.room_type_name || '' },
                                guest_capacity: Number(rp.guest_capacity || 2),
                                price_per_night: Number(rp.price_per_night || 0),
                            });
                        }
                    });
                }
            }

            const sortedRooms = Array.from(roomMap.values()).sort((a, b) =>
                String(a.room_number || a.id).localeCompare(String(b.room_number || b.id), undefined, { numeric: true })
            );
            setRooms(sortedRooms);

            if (blocksRes.status !== 'fulfilled' || !blocksRes.value?.success) {
                throw new Error(
                    blocksRes.status === 'rejected'
                        ? blocksRes.reason?.message || 'Failed to load availability blocks.'
                        : blocksRes.value?.error || blocksRes.value?.data?.message || 'Failed to load availability blocks.'
                );
            }
            const blocks = blocksRes.value.data?.data?.blocks || blocksRes.value.data?.blocks;
            if (!Array.isArray(blocks)) {
                throw new Error('Availability blocks response was invalid.');
            }
            setAvailabilityBlocks(blocks);

            setSelectedRoomId((prev) => {
                if (prev && sortedRooms.some((r) => String(r.id || r.room_id) === String(prev))) {
                    return prev;
                }
                return sortedRooms.length > 0 ? String(sortedRooms[0].id || sortedRooms[0].room_id) : '';
            });

            let allBookings = [];
            if (bookingsPage1.status === 'fulfilled' && bookingsPage1.value?.success && bookingsPage1.value?.data?.data) {
                const bData = bookingsPage1.value.data.data;
                const page1List = Array.isArray(bData) ? bData : bData.bookings || [];
                allBookings = [...page1List];

                const totalPages = Math.min(Number(bData.pagination?.total_pages || 1), 5);
                if (totalPages > 1) {
                    const extraCalls = [];
                    for (let p = 2; p <= totalPages; p++) {
                        extraCalls.push(bookingApi.list(`limit=100&page=${p}`));
                    }
                    const extraResults = await Promise.allSettled(extraCalls);
                    extraResults.forEach((res) => {
                        if (res.status === 'fulfilled' && res.value?.success && res.value?.data?.data) {
                            const list = Array.isArray(res.value.data.data)
                                ? res.value.data.data
                                : res.value.data.data.bookings || [];
                            allBookings = allBookings.concat(list);
                        }
                    });
                }
            }
            setBookings(allBookings);
        } catch (err) {
            const msg = err.message || 'Failed to load room calendar data from backend.';
            setAvailabilityBlocks(null);
            setLoadError(msg);
            showToast(msg, 'error');
        } finally {
            setIsLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        if (!isStaff) {
            fetchCalendarData();
        }
    }, [isStaff, fetchCalendarData]);

    const selectedRoom = useMemo(() => {
        return rooms.find((r) => String(r.id || r.room_id) === String(selectedRoomId)) || null;
    }, [rooms, selectedRoomId]);

    const roomSelectOptions = useMemo(() => {
        return rooms.map((r) => {
            const id = r.id || r.room_id;
            const st = (r.status || 'available').toLowerCase();
            const typeName = r.room_type_name || r.room_type?.name || '';
            return {
                value: String(id),
                label: `Room ${r.room_number || id}${r.name ? ` — ${r.name}` : ''}${typeName ? ` (${typeName})` : ''}${st !== 'available' ? ` [${st.toUpperCase()}]` : ''}`,
            };
        });
    }, [rooms]);

    // Visible days of the currently selected month
    const monthDays = useMemo(() => {
        const year = anchorDate.getFullYear();
        const month = anchorDate.getMonth();
        const totalDays = new Date(year, month + 1, 0).getDate();
        const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0 (Sun) - 6 (Sat)
        const days = [];
        for (let d = 1; d <= totalDays; d++) {
            const dateObj = new Date(year, month, d);
            days.push({
                dayNum: d,
                ymd: toYMD(dateObj),
                dayShort: dateObj.toLocaleDateString('en-US', { weekday: 'short' }),
            });
        }
        return { year, month, totalDays, firstDayOfWeek, days };
    }, [anchorDate]);

    // Map active bookings by `${roomId}_${ymd}`
    const bookingIndex = useMemo(() => {
        const map = new Map();
        const visibleSet = new Set(monthDays.days.map((d) => d.ymd));
        visibleSet.add(todayYmd);

        bookings.forEach((b) => {
            if (!ACTIVE_BOOKING_STATUSES.has(b.booking_status)) return;
            const checkIn = b.check_in_date;
            const checkOut = b.check_out_date;
            if (!checkIn || !checkOut) return;

            const bookedRooms = Array.isArray(b.rooms) ? b.rooms : [];
            visibleSet.forEach((ymd) => {
                if (ymd >= checkIn && ymd < checkOut) {
                    bookedRooms.forEach((br) => {
                        const rId = Number(br.room_id || br.id);
                        if (rId <= 0) return;
                        const key = `${rId}_${ymd}`;
                        if (!map.has(key)) map.set(key, []);
                        map.get(key).push(b);
                    });
                }
            });
        });

        return map;
    }, [bookings, monthDays.days, todayYmd]);

    // Determine exact availability state for a (room, date) pair from backend data
    const getCellState = useCallback((room, ymd) => {
        if (!room) return { isAvailable: false, reason: 'unavailable', label: 'Unavailable', cellBookings: [] };
        const rId = Number(room.id || room.room_id);
        const cellBookings = bookingIndex.get(`${rId}_${ymd}`) || [];
        const roomStatus = (room.status || 'available').toLowerCase();

        if (cellBookings.length > 0) {
            return {
                isAvailable: false,
                reason: 'booked',
                label: 'Unavailable (Booked)',
                cellBookings,
            };
        }
        const cellBlocks = availabilityBlocks?.filter((block) =>
            Number(block.room_id) === rId
            && block.status === 'active'
            && !block.is_expired
            && block.start_date <= ymd
            && block.end_date > ymd
        ) || [];
        if (cellBlocks.length > 0) {
            const primaryBlock = cellBlocks[0];
            const isMaintenanceBlock = primaryBlock.source === 'maintenance';
            const sourceLabel = BLOCK_SOURCE_LABELS[primaryBlock.source] || 'Other';
            return {
                isAvailable: false,
                reason: isMaintenanceBlock ? 'block-maintenance' : 'blocked',
                label: isMaintenanceBlock ? 'Blocked (Maintenance)' : `Blocked (${sourceLabel})`,
                cellBookings: [],
                cellBlocks,
            };
        }
        if (roomStatus !== 'available') {
            return {
                isAvailable: false,
                reason: roomStatus,
                label: `Unavailable (${roomStatus === 'maintenance' ? 'Maintenance' : 'Inactive'})`,
                cellBookings: [],
                cellBlocks: [],
            };
        }
        if (availabilityBlocks === null) {
            return {
                isAvailable: false,
                reason: 'unknown',
                label: 'Availability Unverified',
                cellBookings: [],
                cellBlocks: [],
            };
        }
        return {
            isAvailable: true,
            reason: 'available',
            label: 'Available',
            cellBookings: [],
            cellBlocks: [],
        };
    }, [availabilityBlocks, bookingIndex]);

    // Live per-date backend check via GET /room/availablity.php when an admin inspects a date >= today
    const verifyDateWithAvailabilityApi = useCallback(async (room, ymd) => {
        if (!room || !ymd) return;
        const rId = Number(room.id || room.room_id);
        if (ymd < todayYmd) {
            setDateApiCheck({
                loading: false,
                available: null,
                message: 'Historical date — availability derived from backend booking & room records.',
            });
            return;
        }
        setDateApiCheck({ loading: true, available: null, message: '' });
        try {
            const nextDayYmd = toYMD(addDays(parseYMD(ymd), 1));
            const res = await roomApi.availability(
                `room_id=${rId}&check_in_date=${ymd}&check_out_date=${nextDayYmd}`
            );
            if (res?.success && res?.data?.status) {
                setDateApiCheck({
                    loading: false,
                    available: true,
                    message: res.data?.message || 'Room is available for the selected date.',
                });
            } else {
                setDateApiCheck({
                    loading: false,
                    available: false,
                    message: res?.error || res?.data?.message || 'Room is unavailable on this date.',
                });
            }
        } catch (err) {
            setDateApiCheck({
                loading: false,
                available: null,
                message: err.message || 'Could not reach availability endpoint.',
            });
        }
    }, [todayYmd]);

    const handleSelectDateCell = (room, ymd) => {
        if (!room) return;
        setSelectedRoomId(String(room.id || room.room_id));
        setSelectedDateStr(ymd);
        setIsEditingStatus(false);
        setDraftTargetStatus((room.status || 'available').toLowerCase());
        verifyDateWithAvailabilityApi(room, ymd);
    };

    const handlePrevMonth = () => {
        setAnchorDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    };

    const handleNextMonth = () => {
        setAnchorDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    };

    const handleToday = () => {
        setAnchorDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    };

    // Save room status change using existing POST /room/update.php endpoint and refresh from backend
    const handleSaveAvailability = async () => {
        if (!selectedRoom || isSavingStatus) return;
        const roomId = Number(selectedRoom.id || selectedRoom.room_id);
        if (!roomId) return;

        setIsSavingStatus(true);
        try {
            const res = await roomApi.update({ room_id: roomId, status: draftTargetStatus });
            if (res?.success && res?.data?.status !== false) {
                setIsEditingStatus(false);
                await fetchCalendarData();
                if (selectedDateStr) {
                    await verifyDateWithAvailabilityApi({ ...selectedRoom, status: draftTargetStatus }, selectedDateStr);
                }
                showToast(
                    `Room ${selectedRoom.room_number || roomId} updated to ${draftTargetStatus === 'available' ? 'Available' : draftTargetStatus} in backend.`,
                    'success'
                );
            } else {
                showToast(res?.error || res?.data?.message || 'Failed to update room status.', 'error');
            }
        } catch (err) {
            showToast(err.message || 'Failed to update room status.', 'error');
        } finally {
            setIsSavingStatus(false);
        }
    };

    const selectedCellState = useMemo(() => {
        if (!selectedRoom || !selectedDateStr) return null;
        return getCellState(selectedRoom, selectedDateStr);
    }, [selectedRoom, selectedDateStr, getCellState]);

    const monthTitle = anchorDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    // Month summary counts for selected room
    const selectedRoomMonthStats = useMemo(() => {
        if (!selectedRoom) return { available: 0, unavailable: 0 };
        let available = 0;
        let unavailable = 0;
        monthDays.days.forEach((d) => {
            if (getCellState(selectedRoom, d.ymd).isAvailable) available += 1;
            else unavailable += 1;
        });
        return { available, unavailable };
    }, [selectedRoom, monthDays.days, getCellState]);

    if (isStaff) {
        return (
            <div className="room-types-module">
                <div className="admin-empty-state">
                    <h3>Admin Access Only</h3>
                    <p>The Room Availability Calendar is restricted to Administrators.</p>
                    <button
                        type="button"
                        className="admin-primary-btn"
                        onClick={() => onNavigate && onNavigate('/dashboard/bookings?tab=list')}
                    >
                        Go to All Bookings
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="room-types-module room-calendar-module">
            {/* Toast Notification */}
            {toastMessage && (
                <div className={`admin-toast admin-toast--${toastMessage.type}`} role="alert">
                    <span>{toastMessage.text}</span>
                </div>
            )}

            {/* Page Header */}
            <div className="dashboard-page-header">
                <div className="dashboard-page-header__info">
                    <h2 className="dashboard-page-header__title">Room Availability Calendar</h2>
                    <p className="dashboard-page-header__desc">
                        Inspect live room availability, bookings, external blocks, and maintenance restrictions by date.
                    </p>
                </div>

                <div className="dashboard-page-header__actions">
                    <button
                        type="button"
                        className="admin-secondary-btn"
                        onClick={() => onNavigate && onNavigate('/dashboard/bookings?tab=list')}
                        style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                        <span>All Bookings</span>
                    </button>
                    <button
                        type="button"
                        className="admin-primary-btn"
                        onClick={fetchCalendarData}
                        disabled={isLoading}
                        style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                        <span>{isLoading ? 'Refreshing...' : 'Refresh'}</span>
                    </button>
                </div>
            </div>

            {/* Toolbar: View Switch, Room Selector, Month Navigation, Legend */}
            <div className="room-calendar-toolbar">
                <div className="room-calendar-nav-group">
                    <div className="room-calendar-view-toggle" role="group" aria-label="Calendar View Mode">
                        <button
                            type="button"
                            className={`room-calendar-toggle-btn ${calendarMode === 'single' ? 'active' : ''}`}
                            onClick={() => setCalendarMode('single')}
                        >
                            Monthly Calendar
                        </button>
                        <button
                            type="button"
                            className={`room-calendar-toggle-btn ${calendarMode === 'all' ? 'active' : ''}`}
                            onClick={() => setCalendarMode('all')}
                        >
                            All Rooms Grid
                        </button>
                    </div>

                    <div className="room-calendar-date-nav">
                        <button type="button" className="room-calendar-nav-btn" onClick={handlePrevMonth} aria-label="Previous Month" title="Previous Month">
                            ‹ Prev
                        </button>
                        <button type="button" className="room-calendar-today-btn" onClick={handleToday}>
                            Today
                        </button>
                        <button type="button" className="room-calendar-nav-btn" onClick={handleNextMonth} aria-label="Next Month" title="Next Month">
                            Next ›
                        </button>
                    </div>
                </div>

                <div className="room-calendar-filter-group">
                    <div className="room-calendar-select-wrap" style={{ minWidth: '250px', flex: '1 1 250px', maxWidth: '380px' }}>
                        <Select
                            styles={reactSelectStyles}
                            options={roomSelectOptions}
                            value={roomSelectOptions.find((o) => o.value === String(selectedRoomId)) || null}
                            onChange={(opt) => {
                                if (opt) {
                                    setSelectedRoomId(opt.value);
                                    setIsEditingStatus(false);
                                    const nextRoom = rooms.find((r) => String(r.id || r.room_id) === opt.value);
                                    if (nextRoom && selectedDateStr) {
                                        setDraftTargetStatus((nextRoom.status || 'available').toLowerCase());
                                        verifyDateWithAvailabilityApi(nextRoom, selectedDateStr);
                                    }
                                }
                            }}
                            placeholder="Select a room..."
                            isSearchable
                            menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                        />
                    </div>
                </div>
            </div>

            {/* Selected Room + Month Banner & Legend */}
            <div className="rc-header-meta-row">
                <div className="rc-selected-room-heading">
                    {selectedRoom ? (
                        <>
                            <h3>
                                {calendarMode === 'single'
                                    ? `Room ${selectedRoom.room_number || selectedRoom.id}${selectedRoom.name ? ` — ${selectedRoom.name}` : ''} • ${monthTitle}`
                                    : `All Rooms Overview • ${monthTitle}`}
                            </h3>
                            {calendarMode === 'single' && (
                                <span className="rc-selected-room-sub">
                                    {selectedRoom.room_type_name || selectedRoom.room_type?.name || 'Room'} • {formatCurrency(selectedRoom.price_per_night)}/night •{' '}
                                    <strong>{selectedRoomMonthStats.available}</strong> Available / <strong>{selectedRoomMonthStats.unavailable}</strong> Unavailable days
                                </span>
                            )}
                        </>
                    ) : (
                        <h3>{monthTitle}</h3>
                    )}
                </div>

                <div className="room-calendar-legend" aria-label="Availability Legend" style={{ marginBottom: 0 }}>
                    <div className="room-calendar-legend-item">
                        <span className="room-calendar-legend-dot dot--available" />
                        <span>Available</span>
                    </div>
                    <div className="room-calendar-legend-item">
                        <span className="room-calendar-legend-dot dot--booked" />
                        <span>Booked</span>
                    </div>
                    <div className="room-calendar-legend-item">
                        <span className="room-calendar-legend-dot dot--blocked" />
                        <span>Blocked / External Booking</span>
                    </div>
                    <div className="room-calendar-legend-item">
                        <span className="room-calendar-legend-dot dot--maintenance" />
                        <span>Maintenance</span>
                    </div>
                    <div className="room-calendar-legend-item">
                        <span className="room-calendar-legend-dot dot--inactive" />
                        <span>Inactive</span>
                    </div>
                </div>
            </div>

            {/* Error State */}
            {loadError && (
                <div className="admin-delete-warning-box" style={{ marginBottom: '16px', borderColor: '#fecaca', backgroundColor: '#fef2f2', color: '#991b1b' }}>
                    <span>{loadError}</span>
                </div>
            )}

            {/* Main Content: Calendar + Inline Side Details Panel */}
            <div className={`rc-workspace-layout ${selectedDateStr ? 'has-side-panel' : ''}`}>
                <div className="room-calendar-card rc-main-calendar-card">
                    {isLoading ? (
                        <div className="room-calendar-loading">
                            <div className="spinner-border" role="status" />
                            <p>Loading rooms and availability from backend...</p>
                        </div>
                    ) : rooms.length === 0 ? (
                        <div className="room-calendar-empty">
                            <h3>No Rooms Found</h3>
                            <p>Create rooms in the Rooms module to manage their availability calendar.</p>
                        </div>
                    ) : calendarMode === 'single' ? (
                        /* Single-Room Monthly Calendar Grid (Sun - Sat) */
                        <div className="rc-month-grid-wrap">
                            <div className="rc-month-weekdays">
                                {WEEKDAY_HEADERS.map((wd) => (
                                    <div key={wd} className="rc-month-weekday">
                                        {wd}
                                    </div>
                                ))}
                            </div>
                            <div className="rc-month-grid">
                                {Array.from({ length: monthDays.firstDayOfWeek }).map((_, idx) => (
                                    <div key={`pad-${idx}`} className="rc-month-cell rc-month-cell--empty" aria-hidden="true" />
                                ))}

                                {monthDays.days.map((d) => {
                                    const state = getCellState(selectedRoom, d.ymd);
                                    const isToday = d.ymd === todayYmd;
                                    const isSelected = d.ymd === selectedDateStr;
                                    const primaryBooking = state.cellBookings[0];
                                    const statusSlug =
                                        state.reason === 'available'
                                            ? 'available'
                                            : state.reason === 'booked'
                                                ? 'booked'
                                                : state.reason === 'maintenance'
                                                    ? 'maintenance'
                                                    : state.reason === 'blocked'
                                                        ? 'blocked'
                                                        : state.reason === 'block-maintenance'
                                                            ? 'block-maintenance'
                                                            : state.reason === 'unknown'
                                                                ? 'unknown'
                                                    : 'inactive';

                                    return (
                                        <button
                                            key={d.ymd}
                                            type="button"
                                            onClick={() => handleSelectDateCell(selectedRoom, d.ymd)}
                                            className={`rc-month-cell rc-month-cell--${statusSlug} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                                            aria-label={`${formatDisplayDate(d.ymd)}: ${state.label}`}
                                        >
                                            <div className="rc-month-cell-top">
                                                <span className="rc-month-date-num">{d.dayNum}</span>
                                                {isToday && <span className="rc-today-pill">Today</span>}
                                            </div>
                                            <div className="rc-month-cell-status">
                                                <span className={`rc-status-dot is-${statusSlug}`} />
                                                <span className="rc-status-text">
                                                    {state.isAvailable
                                                        ? 'Available'
                                                        : state.reason === 'booked'
                                                            ? (primaryBooking?.booking_reference ? 'Booked' : 'Booked')
                                                            : state.reason === 'blocked' || state.reason === 'block-maintenance'
                                                                ? 'Blocked'
                                                                : state.reason === 'unknown'
                                                                    ? 'Unverified'
                                                                    : state.reason === 'maintenance'
                                                                        ? 'Unavailable'
                                                                        : 'Inactive'}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        /* All Rooms Overview Table */
                        <div className="room-calendar-scroll">
                            <table className="room-calendar-table">
                                <thead>
                                    <tr>
                                        <th className="room-calendar-sticky-col room-calendar-corner">
                                            Rooms ({rooms.length})
                                        </th>
                                        {monthDays.days.map((d) => (
                                            <th key={d.ymd} className={`room-calendar-date-th ${d.ymd === todayYmd ? 'is-today' : ''}`}>
                                                <span className="rc-day-short">{d.dayShort}</span>
                                                <span className="rc-day-num">{d.dayNum}</span>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rooms.map((room) => {
                                        const rId = Number(room.id || room.room_id);
                                        const rStatus = (room.status || 'available').toLowerCase();
                                        return (
                                            <tr key={rId}>
                                                <td className="room-calendar-sticky-col room-calendar-room-cell">
                                                    <div className="rc-room-title">
                                                        <strong>Room {room.room_number || rId}</strong>
                                                        <span className={`rc-room-badge rc-room-badge--${rStatus}`}>{rStatus}</span>
                                                    </div>
                                                    <div className="rc-room-meta">
                                                        <span>{room.room_type_name || room.room_type?.name || room.name}</span>
                                                    </div>
                                                </td>
                                                {monthDays.days.map((d) => {
                                                    const state = getCellState(room, d.ymd);
                                                    const isSelected = String(selectedRoomId) === String(rId) && selectedDateStr === d.ymd;
                                                    const statusSlug =
                                                        state.reason === 'available'
                                                            ? 'available'
                                                            : state.reason === 'booked'
                                                                ? 'booked'
                                                                : state.reason === 'maintenance'
                                                                    ? 'maintenance'
                                                                    : state.reason === 'blocked'
                                                                        ? 'blocked'
                                                                        : state.reason === 'block-maintenance'
                                                                            ? 'block-maintenance'
                                                                            : state.reason === 'unknown'
                                                                                ? 'unknown'
                                                                    : 'inactive';
                                                    return (
                                                        <td
                                                            key={d.ymd}
                                                            onClick={() => handleSelectDateCell(room, d.ymd)}
                                                            className={`room-calendar-cell cell--${statusSlug} ${d.ymd === todayYmd ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                                                            title={`Room ${room.room_number || rId} • ${formatDisplayDate(d.ymd)} • ${state.label}`}
                                                        >
                                                            <span className="rc-cell-label">
                                                                {state.isAvailable
                                                                    ? '✓'
                                                                    : state.reason === 'booked'
                                                                        ? 'Bkd'
                                                                        : state.reason === 'blocked' || state.reason === 'block-maintenance'
                                                                            ? 'Block'
                                                                            : state.reason === 'unknown'
                                                                                ? '?'
                                                                                : state.reason === 'maintenance'
                                                                                    ? 'Maint'
                                                                                    : 'Off'}
                                                            </span>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Inline Side Panel for Selected Date & Room */}
                {selectedDateStr && selectedRoom && selectedCellState && (
                    <aside className="rc-side-panel" aria-label="Selected Date Availability Panel">
                        <div className="rc-side-panel__header">
                            <div>
                                <h3 className="rc-side-panel__title">
                                    Room {selectedRoom.room_number || selectedRoom.id}
                                </h3>
                                <p className="rc-side-panel__date">{formatDisplayDate(selectedDateStr)}</p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => {
                                    setSelectedDateStr('');
                                    setIsEditingStatus(false);
                                }}
                                aria-label="Close details panel"
                            >
                                ×
                            </button>
                        </div>

                        <div className="rc-side-panel__body">
                            {/* Current Status Indicator */}
                            <div
                                className={`rc-panel-status-box is-${
                                    selectedCellState.reason === 'available'
                                        ? 'available'
                                        : selectedCellState.reason === 'booked'
                                            ? 'booked'
                                            : selectedCellState.reason === 'maintenance'
                                                ? 'maintenance'
                                                : selectedCellState.reason === 'blocked'
                                                    ? 'blocked'
                                                    : selectedCellState.reason === 'block-maintenance'
                                                        ? 'block-maintenance'
                                                        : selectedCellState.reason === 'unknown'
                                                            ? 'unknown'
                                                : 'inactive'
                                }`}
                            >
                                <span className="rc-panel-status-label">Current Status</span>
                                <strong className="rc-panel-status-value">{selectedCellState.label}</strong>
                                {dateApiCheck.loading ? (
                                    <span className="rc-panel-api-note">Verifying with availability API...</span>
                                ) : dateApiCheck.message ? (
                                    <span className="rc-panel-api-note">{dateApiCheck.message}</span>
                                ) : null}
                            </div>

                            {selectedCellState.cellBlocks?.length > 0 && (
                                <div className="rc-modal-section">
                                    <h4 className="rc-modal-section-title">Availability Blocks</h4>
                                    {selectedCellState.cellBlocks.map((block) => (
                                        <div key={block.id} className="rc-modal-booking-card rc-modal-block-card">
                                            <div className="rc-modal-booking-top">
                                                <strong>{BLOCK_SOURCE_LABELS[block.source] || 'Other'} Block</strong>
                                                <span className="rc-modal-status-pill">{block.status}</span>
                                            </div>
                                            <div className="rc-modal-booking-info">
                                                <div>Date range: {formatDisplayDate(block.start_date)} → {formatDisplayDate(block.end_date)} (checkout exclusive)</div>
                                                {block.external_reference && <div>External reference: <strong>{block.external_reference}</strong></div>}
                                                {block.notes && <div>Notes: {block.notes}</div>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Active Bookings on Selected Date */}
                            {selectedCellState.cellBookings.length > 0 && (
                                <div className="rc-modal-section">
                                    <h4 className="rc-modal-section-title">Active Bookings on This Date</h4>
                                    {selectedCellState.cellBookings.map((b) => (
                                        <div key={b.booking_id || b.id} className="rc-modal-booking-card">
                                            <div className="rc-modal-booking-top">
                                                <strong>{b.booking_reference}</strong>
                                                <span className="rc-modal-status-pill">{b.booking_status}</span>
                                            </div>
                                            <div className="rc-modal-booking-info">
                                                <div>Guest: <strong>{b.customer?.name || b.customer_name || 'Guest'}</strong></div>
                                                <div>Stay: {b.check_in_date} → {b.check_out_date}</div>
                                                <div>Payment: {b.payment_status} ({formatCurrency(b.total_amount)})</div>
                                            </div>
                                        </div>
                                    ))}
                                    <button
                                        type="button"
                                        className="admin-secondary-btn"
                                        style={{ width: '100%' }}
                                        onClick={() => onNavigate && onNavigate('/dashboard/bookings?tab=list')}
                                    >
                                        Manage in All Bookings
                                    </button>
                                </div>
                            )}

                            {/* Edit / Save / Cancel Room Availability */}
                            <div className="rc-modal-section">
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                    <h4 className="rc-modal-section-title" style={{ margin: 0 }}>Edit Availability</h4>
                                    {!isEditingStatus && (
                                        <button
                                            type="button"
                                            className="admin-secondary-btn"
                                            style={{ padding: '4px 12px', fontSize: '0.78rem' }}
                                            onClick={() => {
                                                setDraftTargetStatus((selectedRoom.status || 'available').toLowerCase());
                                                setIsEditingStatus(true);
                                            }}
                                        >
                                            Edit
                                        </button>
                                    )}
                                </div>

                                {!isEditingStatus ? (
                                    <p style={{ fontSize: '0.82rem', color: '#64748b', margin: 0 }}>
                                        Room status in backend: <strong style={{ textTransform: 'capitalize' }}>{(selectedRoom.status || 'available').toLowerCase()}</strong>.
                                        Click <strong>Edit</strong> to update via <code>/room/update.php</code>.
                                    </p>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        <div className="rc-status-btn-group">
                                            <button
                                                type="button"
                                                disabled={isSavingStatus}
                                                className={`rc-status-action-btn rc-status-action-btn--available ${draftTargetStatus === 'available' ? 'is-selected' : ''}`}
                                                onClick={() => setDraftTargetStatus('available')}
                                            >
                                                Available
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isSavingStatus}
                                                className={`rc-status-action-btn rc-status-action-btn--maintenance ${draftTargetStatus === 'maintenance' ? 'is-selected' : ''}`}
                                                onClick={() => setDraftTargetStatus('maintenance')}
                                            >
                                                Unavailable (Maint.)
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isSavingStatus}
                                                className={`rc-status-action-btn rc-status-action-btn--inactive ${draftTargetStatus === 'inactive' ? 'is-selected' : ''}`}
                                                onClick={() => setDraftTargetStatus('inactive')}
                                            >
                                                Inactive
                                            </button>
                                        </div>

                                        <div className="rc-modal-limitation-note">
                                            <strong>Important:</strong> This changes Room {selectedRoom.room_number || selectedRoom.id}&apos;s global status across <strong>all dates</strong>. Use the room calendar in the Rooms module to manage date-specific blocks.
                                        </div>

                                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                                            <button
                                                type="button"
                                                className="admin-secondary-btn"
                                                disabled={isSavingStatus}
                                                onClick={() => {
                                                    setDraftTargetStatus((selectedRoom.status || 'available').toLowerCase());
                                                    setIsEditingStatus(false);
                                                }}
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                className="admin-primary-btn"
                                                disabled={isSavingStatus || draftTargetStatus === (selectedRoom.status || 'available').toLowerCase()}
                                                onClick={handleSaveAvailability}
                                            >
                                                {isSavingStatus ? 'Saving...' : 'Save'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </aside>
                )}
            </div>
        </div>
    );
};

export default RoomCalendarModule;
