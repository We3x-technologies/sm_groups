import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Select from 'react-select';
import Pagination from './Pagination';
import api, { bookingApi, roomApi, roomAvailabilityBlockApi, roomFoodPackageApi, foodItemApi } from '../services/api';

/**
 * Custom React Select styling matching SM Lodge & SM Mahal Admin theme
 */
const reactSelectStyles = {
    control: (base, state) => ({
        ...base,
        backgroundColor: '#ffffff',
        borderColor: state.isFocused ? '#d4a017' : 'rgba(40, 30, 20, 0.16)',
        borderRadius: '10px',
        minHeight: '42px',
        boxShadow: state.isFocused ? '0 0 0 3px rgba(212, 160, 23, 0.15)' : 'none',
        '&:hover': {
            borderColor: '#d4a017',
        },
        cursor: 'text',
    }),
    option: (base, state) => ({
        ...base,
        backgroundColor: state.isSelected
            ? '#d4a017'
            : state.isFocused
                ? '#faf7f2'
                : '#ffffff',
        color: state.isSelected ? '#1a1612' : 'var(--text-primary)',
        fontWeight: state.isSelected ? '700' : '500',
        fontSize: '0.86rem',
        cursor: 'pointer',
        '&:active': {
            backgroundColor: '#f5edd8',
        },
    }),
    placeholder: (base) => ({
        ...base,
        color: '#a8a29e',
        fontSize: '0.86rem',
    }),
    singleValue: (base) => ({
        ...base,
        color: 'var(--text-primary)',
        fontWeight: '600',
        fontSize: '0.88rem',
    }),
    input: (base) => ({
        ...base,
        color: 'var(--text-primary)',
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
    menuPortal: (base) => ({
        ...base,
        zIndex: 99999,
    }),
    clearIndicator: (base) => ({
        ...base,
        color: '#94a3b8',
        cursor: 'pointer',
        '&:hover': {
            color: '#dc2626',
        },
    }),
    dropdownIndicator: (base) => ({
        ...base,
        color: '#94a3b8',
        cursor: 'pointer',
        '&:hover': {
            color: '#d4a017',
        },
    }),
    indicatorSeparator: (base) => ({
        ...base,
        backgroundColor: 'rgba(40, 30, 20, 0.1)',
    }),
};

/**
 * Booking Status Options supported by backend (/booking/list.php)
 */
export const BOOKING_STATUS_OPTIONS = [
    { value: 'all', label: 'All Booking Statuses' },
    { value: 'confirmed', label: 'Confirmed (Upcoming)' },
    { value: 'checked_in', label: 'Checked In (Active Stay)' },
    { value: 'checked_out', label: 'Checked Out (Completed)' },
    { value: 'pending', label: 'Pending Approval' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: 'no_show', label: 'No Show' },
];

/**
 * Payment Status Options supported by backend
 */
export const PAYMENT_STATUS_OPTIONS = [
    { value: 'all', label: 'All Payment Statuses' },
    { value: 'paid', label: 'Fully Paid' },
    { value: 'partial', label: 'Partially Paid' },
    { value: 'pending', label: 'Payment Pending' },
    { value: 'failed', label: 'Payment Failed' },
    { value: 'refunded', label: 'Refunded' },
];

/**
 * Sort By Options supported by backend (/booking/list.php)
 */
export const BOOKING_SORT_BY_OPTIONS = [
    { value: 'created_at', label: 'Sort: Created Date' },
    { value: 'check_in_date', label: 'Sort: Check-in Date' },
    { value: 'check_out_date', label: 'Sort: Check-out Date' },
    { value: 'total_amount', label: 'Sort: Total Amount' },
    { value: 'id', label: 'Sort: Booking ID' },
    { value: 'booking_status', label: 'Sort: Booking Status' },
    { value: 'payment_status', label: 'Sort: Payment Status' },
];

/**
 * Sort Order Options supported by backend
 */
export const SORT_ORDER_OPTIONS = [
    { value: 'desc', label: 'Descending (Newest / High)' },
    { value: 'asc', label: 'Ascending (Oldest / Low)' },
];

const BOOKING_TYPE_OPTIONS = [
    { value: 'all', label: 'All Record Types' },
    { value: 'bookings', label: 'Customer Bookings' },
    { value: 'blocks', label: 'Availability Blocks' },
];

const BOOKING_SOURCE_FILTER_OPTIONS = [
    { value: 'all', label: 'All Sources' },
    { value: 'online', label: 'Online Booking' },
    { value: 'admin_manual', label: 'Walk-in Booking' },
];

const BLOCK_SOURCE_FILTER_OPTIONS = [
    { value: 'agoda', label: 'Agoda Block' },
    { value: 'booking_com', label: 'Booking.com Block' },
    { value: 'other', label: 'Other Block' },
    { value: 'manual', label: 'Manual Block' },
    { value: 'maintenance', label: 'Maintenance' },
];

const BLOCK_SOURCE_LABELS = {
    agoda: 'Agoda Block',
    booking_com: 'Booking.com Block',
    other: 'Other Block',
    manual: 'Manual Block',
    maintenance: 'Maintenance',
};

/**
 * Supported Manual / Walk-in Payment Methods (backend admin_create.php & manual_collect.php)
 */
export const MANUAL_PAYMENT_METHODS = [
    { value: 'cash', label: 'Cash (Counter)' },
    { value: 'upi', label: 'UPI / QR Code' },
    { value: 'card', label: 'Credit / Debit Card' },
    { value: 'bank_transfer', label: 'Bank Transfer (NEFT/RTGS/IMPS)' },
    { value: 'cheque', label: 'Cheque' },
    { value: 'other', label: 'Other Manual Method' },
];

/**
 * Supported Refund Methods (backend /booking/refund.php)
 */
export const REFUND_METHOD_OPTIONS = [
    { value: 'cash', label: 'Cash (Handed over at counter)' },
    { value: 'razorpay', label: 'Razorpay Gateway Refund' },
];

/**
 * Check if a booking can be cancelled:
 * - 'cancelled', 'checked_in', 'checked_out', 'no_show' are strictly disallowed.
 * - Status must be 'pending' or 'confirmed'.
 * - check_in_date must be strictly in the future (tomorrow or later in YYYY-MM-DD).
 */
export const isBookingCancellable = (booking) => {
    if (!booking) return false;

    // Strictly hide for clearly non-cancellable statuses
    const nonCancellableStatuses = ['cancelled', 'checked_in', 'checked_out', 'no_show'];
    if (nonCancellableStatuses.includes(booking.booking_status)) {
        return false;
    }

    // Only pending and confirmed bookings can be cancelled
    const cancellableStatuses = ['pending', 'confirmed'];
    if (!cancellableStatuses.includes(booking.booking_status)) {
        return false;
    }

    if (!booking.check_in_date) return false;
    const todayStr = new Date().toLocaleDateString('en-CA'); // 'YYYY-MM-DD'
    return booking.check_in_date > todayStr;
};

/**
 * Booking data helper accessors for seamless handling of nested API response shapes
 */
export const getBookingCustomerName = (b) => b?.customer?.name || b?.customer_name || 'Guest';
export const getBookingCustomerPhone = (b) => b?.customer?.phone || b?.customer_phone || '';
export const getBookingCustomerEmail = (b) => b?.customer?.email || b?.customer_email || '';
export const getBookingCustomerId = (b) => b?.customer?.id || b?.customer_id || b?.user_id || '';
export const getBookingRoomNumber = (b) => {
    if (b?.rooms && Array.isArray(b.rooms) && b.rooms.length > 0) {
        const nums = b.rooms.map((r) => r.room_number || r.name || r.room_name).filter(Boolean);
        if (nums.length > 0) return nums.join(', ');
        return String(b.rooms[0].room_id || '—');
    }
    return b?.room_number || (b?.room_id ? String(b.room_id) : '—');
};
export const getBookingRoomType = (b) => {
    if (b?.rooms && Array.isArray(b.rooms) && b.rooms.length > 0) {
        const types = b.rooms.map((r) => r.room_type?.name || r.room_type_name).filter(Boolean);
        if (types.length > 0) return types.join(', ');
    }
    return b?.room_type_name || 'Standard Room';
};
export const getBookingTotalAmount = (b) => {
    if (!b) return 0;
    const pricingTotal = b?.pricing?.total_amount;
    if (pricingTotal !== undefined && pricingTotal !== null && pricingTotal !== '') {
        const num = Number(pricingTotal);
        if (!isNaN(num) && num >= 0) return num;
    }
    const rootTotal = b?.total_amount;
    if (rootTotal !== undefined && rootTotal !== null && rootTotal !== '') {
        const num = Number(rootTotal);
        if (!isNaN(num) && num >= 0) return num;
    }
    return 0;
};

export const getBookingPaidAmount = (b) => {
    if (!b) return 0;
    const paymentStatus = String(b?.payment_status || '').toLowerCase();
    const total = getBookingTotalAmount(b);

    // Sum captured payments from payments array if present
    let capturedSum = 0;
    if (Array.isArray(b?.payments) && b.payments.length > 0) {
        capturedSum = b.payments.reduce((acc, p) => {
            const pStatus = String(p?.payment_status || '').toLowerCase();
            if (pStatus === 'captured' || pStatus === 'paid' || pStatus === 'success') {
                const val = Number(p?.amount ?? 0);
                return acc + (val > 0 ? val : 0);
            }
            return acc;
        }, 0);
    }

    const recordedReceived = Number(
        b?.pricing?.amount_received ??
        b?.amount_received ??
        b?.paid_amount ??
        b?.pricing?.paid_amount ??
        0
    );

    let paid = Math.max(capturedSum, recordedReceived > 0 ? recordedReceived : 0);

    if (paymentStatus === 'paid' && total > 0 && paid < total) {
        paid = total;
    }

    return Math.round(paid * 100) / 100;
};

export const getBookingBalanceAmount = (b) => {
    if (!b) return 0;

    const paymentStatus = String(b?.payment_status || '').toLowerCase();
    const bookingStatus = String(b?.booking_status || '').toLowerCase();

    // Fully paid bookings always display ₹0.00
    if (paymentStatus === 'paid') {
        return 0;
    }

    // Refunded bookings display ₹0.00
    if (paymentStatus === 'refunded') {
        return 0;
    }

    // Cancelled bookings display ₹0.00 as outstanding obligation ceases
    if (bookingStatus === 'cancelled') {
        return 0;
    }

    // 1. Prefer backend's explicitly supplied pricing.balance_amount
    const pricingBalance = b?.pricing?.balance_amount;
    if (pricingBalance !== undefined && pricingBalance !== null && pricingBalance !== '') {
        const num = Number(pricingBalance);
        if (!isNaN(num) && num >= 0) {
            return Math.round(num * 100) / 100;
        }
    }

    // 2. Fallback to root-level balance_amount
    const rootBalance = b?.balance_amount;
    if (rootBalance !== undefined && rootBalance !== null && rootBalance !== '') {
        const num = Number(rootBalance);
        if (!isNaN(num) && num >= 0) {
            return Math.round(num * 100) / 100;
        }
    }

    // 3. Fallback to derived (total - paid) only when backend balance is genuinely absent
    const total = getBookingTotalAmount(b);
    if (total > 0) {
        const paid = getBookingPaidAmount(b);
        return Math.max(0, Math.round((total - paid) * 100) / 100);
    }

    return 0;
};
export const getBookingNights = (b) => b?.number_of_nights || b?.total_nights || 1;
export const getBookingGuests = (b) => {
    if (b?.total_guests) return `${b.total_guests} Guest(s)`;
    const adults = b?.adults || 1;
    const children = b?.children || 0;
    return `${adults} Adult${Number(adults) > 1 ? 's' : ''}${Number(children) > 0 ? `, ${children} Child` : ''}`;
};
export const getBookingSpecialRequests = (b) => b?.special_request || b?.special_requests || '';

/**
 * Main Booking & Reservation Module for Dashboard (Admin & Staff)
 */
const BookingsModule = () => {
    // ─────────────────────────────────────────────────────────────
    // STATE: BOOKINGS DATA & FILTERS
    // ─────────────────────────────────────────────────────────────
    const [bookings, setBookings] = useState([]);
    const [availabilityBlocks, setAvailabilityBlocks] = useState([]);
    const [availabilityBlocksLoading, setAvailabilityBlocksLoading] = useState(true);
    const [availabilityBlocksError, setAvailabilityBlocksError] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [searchInputValue, setSearchInputValue] = useState('');
    const [recordTypeFilter, setRecordTypeFilter] = useState('all');
    const [sourceFilter, setSourceFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');
    const [checkInDateFilter, setCheckInDateFilter] = useState('');
    const [checkOutDateFilter, setCheckOutDateFilter] = useState('');
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [sortBy, setSortBy] = useState('created_at');
    const [sortOrder, setSortOrder] = useState('desc');

    // Pagination State (Synced with Backend /booking/list.php)
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [totalRecords, setTotalRecords] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const bookingSourceFilter = sourceFilter === 'online' || sourceFilter === 'admin_manual' ? sourceFilter : 'all';
    const sourceFilterOptions = useMemo(() => {
        if (recordTypeFilter === 'bookings') return BOOKING_SOURCE_FILTER_OPTIONS;
        if (recordTypeFilter === 'blocks') {
            return [{ value: 'all', label: 'All Block Sources' }, ...BLOCK_SOURCE_FILTER_OPTIONS];
        }
        return [
            ...BOOKING_SOURCE_FILTER_OPTIONS,
            ...BLOCK_SOURCE_FILTER_OPTIONS,
        ];
    }, [recordTypeFilter]);

    // Modals State
    const [viewModalOpen, setViewModalOpen] = useState(false);
    const [viewingBooking, setViewingBooking] = useState(null);
    const [isLoadingDetails, setIsLoadingDetails] = useState(false);

    const [checkInModalOpen, setCheckInModalOpen] = useState(false);
    const [checkInBooking, setCheckInBooking] = useState(null);

    const [checkOutModalOpen, setCheckOutModalOpen] = useState(false);
    const [checkOutBooking, setCheckOutBooking] = useState(null);

    const [cancelModalOpen, setCancelModalOpen] = useState(false);
    const [cancellingBooking, setCancellingBooking] = useState(null);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState('');
    const [isSubmittingAction, setIsSubmittingAction] = useState(false);

    // Walk-in booking modal state (/booking/admin_create.php)
    const [walkInModalOpen, setWalkInModalOpen] = useState(false);
    const [availableRooms, setAvailableRooms] = useState([]);
    const [isLoadingRooms, setIsLoadingRooms] = useState(false);
    const [availablePackages, setAvailablePackages] = useState([]);
    const [availableFoodItems, setAvailableFoodItems] = useState([]);
    const [isLoadingFood, setIsLoadingFood] = useState(false);
    const [foodLoadingError, setFoodLoadingError] = useState('');
    const [walkInForm, setWalkInForm] = useState({
        customer_name: '',
        customer_phone: '',
        customer_email: '',
        check_in_date: new Date().toLocaleDateString('en-CA'),
        check_out_date: new Date(Date.now() + 86400000).toLocaleDateString('en-CA'),
        total_guests: 1,
        selected_room_ids: [],
        selected_packages: [],
        selected_food_items: [],
        manual_room_amount: '',
        discount_amount: '',
        discount_reason: '',
        amount_received: '',
        payment_method: 'cash',
        special_request: '',
    });
    const [walkInError, setWalkInError] = useState('');
    const [isSubmittingWalkIn, setIsSubmittingWalkIn] = useState(false);

    // Manual balance collection modal state (/booking/manual_collect.php)
    const [collectModalOpen, setCollectModalOpen] = useState(false);
    const [collectBooking, setCollectBooking] = useState(null);
    const [collectForm, setCollectForm] = useState({
        amount: '',
        payment_method: 'cash',
        payment_reference: '',
        notes: '',
    });
    const [collectError, setCollectError] = useState('');
    const [isSubmittingCollect, setIsSubmittingCollect] = useState(false);

    // Refund modal state (/booking/refund.php)
    const [refundModalOpen, setRefundModalOpen] = useState(false);
    const [refundBooking, setRefundBooking] = useState(null);
    const [refundForm, setRefundForm] = useState({
        refund_method: 'cash',
        confirm_cash_refund: false,
        notes: '',
    });
    const [refundError, setRefundError] = useState('');
    const [isSubmittingRefund, setIsSubmittingRefund] = useState(false);

    // Toast notification
    const [toastMessage, setToastMessage] = useState(null);
    const toastTimerRef = useRef(null);
    const showToast = useCallback((msg, type = 'success') => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        setToastMessage({ text: msg, type });
        toastTimerRef.current = setTimeout(() => {
            setToastMessage(null);
            toastTimerRef.current = null;
        }, 3500);
    }, []);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    // ─────────────────────────────────────────────────────────────
    // FETCH BOOKINGS FROM BACKEND API (/booking/list.php)
    // ─────────────────────────────────────────────────────────────
    const fetchBookings = useCallback(
        async (
            page = currentPage,
            limit = pageSize,
            search = searchQuery,
            status = statusFilter,
            paymentStatus = paymentStatusFilter,
            checkIn = checkInDateFilter,
            checkOut = checkOutDateFilter,
            minAmt = minAmount,
            maxAmt = maxAmount,
            sBy = sortBy,
            sOrder = sortOrder,
            bookingSource = bookingSourceFilter
        ) => {
            setIsLoading(true);
            try {
                const params = new URLSearchParams();
                params.append('page', String(page));
                params.append('limit', String(limit));
                if (search && search.trim()) params.append('search', search.trim().slice(0, 150));
                if (status && status !== 'all') params.append('booking_status', status);
                if (paymentStatus && paymentStatus !== 'all') params.append('payment_status', paymentStatus);
                if (bookingSource && bookingSource !== 'all') params.append('booking_source', bookingSource);
                if (checkIn) params.append('check_in_date', checkIn);
                if (checkOut) {
                    if (!checkIn || checkOut >= checkIn) {
                        params.append('check_out_date', checkOut);
                    }
                }
                if (minAmt && Number(minAmt) >= 0) params.append('min_amount', String(minAmt));
                if (maxAmt && Number(maxAmt) > 0) params.append('max_amount', String(maxAmt));
                if (sBy) params.append('sort_by', sBy);
                if (sOrder) params.append('sort_order', sOrder);

                const res = await bookingApi.list(params.toString(), { authRole: 'admin' });
                if (res.success && res.data?.status && Array.isArray(res.data.data)) {
                    setBookings(res.data.data);
                    if (res.data.pagination) {
                        setTotalRecords(res.data.pagination.total_records ?? res.data.data.length);
                    }
                } else if (res.data?.data && Array.isArray(res.data.data)) {
                    setBookings(res.data.data);
                    if (res.data.pagination) {
                        setTotalRecords(res.data.pagination.total_records ?? res.data.data.length);
                    }
                } else {
                    setBookings([]);
                    setTotalRecords(0);
                }
            } catch (err) {
                console.warn('Backend bookings fetch note:', err.message);
                setBookings([]);
                setTotalRecords(0);
            } finally {
                setIsLoading(false);
            }
        },
        [currentPage, pageSize, searchQuery, statusFilter, paymentStatusFilter, checkInDateFilter, checkOutDateFilter, minAmount, maxAmount, sortBy, sortOrder, bookingSourceFilter]
    );

    const fetchAvailabilityBlocks = useCallback(async () => {
        setAvailabilityBlocksLoading(true);
        setAvailabilityBlocksError('');
        try {
            const res = await roomAvailabilityBlockApi.list();
            const blocks = res.data?.data?.blocks || res.data?.blocks;
            if (!res.success || !Array.isArray(blocks)) {
                throw new Error(res.error || res.data?.message || 'Failed to load availability blocks.');
            }
            setAvailabilityBlocks(blocks);
        } catch (err) {
            setAvailabilityBlocks([]);
            setAvailabilityBlocksError(err.message || 'Failed to load availability blocks.');
        } finally {
            setAvailabilityBlocksLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchBookings(
            currentPage,
            pageSize,
            searchQuery,
            statusFilter,
            paymentStatusFilter,
            checkInDateFilter,
            checkOutDateFilter,
            minAmount,
            maxAmount,
            sortBy,
            sortOrder,
            bookingSourceFilter
        );
    }, [
        fetchBookings,
        currentPage,
        pageSize,
        searchQuery,
        statusFilter,
        paymentStatusFilter,
        checkInDateFilter,
        checkOutDateFilter,
        minAmount,
        maxAmount,
        sortBy,
        sortOrder,
        bookingSourceFilter
    ]);

    useEffect(() => {
        fetchAvailabilityBlocks();
    }, [fetchAvailabilityBlocks]);

    const filteredAvailabilityBlocks = useMemo(() => {
        const normalizedSearch = searchQuery.trim().toLowerCase();
        return availabilityBlocks.filter((block) => {
            if (sourceFilter !== 'all' && BLOCK_SOURCE_LABELS[sourceFilter] && block.source !== sourceFilter) {
                return false;
            }
            if (checkInDateFilter && block.end_date <= checkInDateFilter) return false;
            if (checkOutDateFilter && block.start_date >= checkOutDateFilter) return false;
            if (normalizedSearch) {
                const searchableText = [
                    block.room_number,
                    block.room_name,
                    block.room_id,
                    BLOCK_SOURCE_LABELS[block.source],
                    block.external_reference,
                    block.notes,
                    block.status,
                ].filter(Boolean).join(' ').toLowerCase();
                if (!searchableText.includes(normalizedSearch)) return false;
            }
            return true;
        });
    }, [availabilityBlocks, searchQuery, sourceFilter, checkInDateFilter, checkOutDateFilter]);

    const showBookings = recordTypeFilter !== 'blocks'
        && (sourceFilter === 'all' || sourceFilter === 'online' || sourceFilter === 'admin_manual');
    const showBlocks = recordTypeFilter !== 'bookings'
        && (sourceFilter === 'all' || Boolean(BLOCK_SOURCE_LABELS[sourceFilter]));

    // ─────────────────────────────────────────────────────────────
    // STATS METRICS CALCULATION
    // ─────────────────────────────────────────────────────────────
    const metrics = useMemo(() => {
        const total = totalRecords || bookings.length;
        const activeStays = bookings.filter((b) => b.booking_status === 'checked_in').length;
        const confirmed = bookings.filter((b) => b.booking_status === 'confirmed').length;
        const pending = bookings.filter((b) => b.booking_status === 'pending').length;
        const checkedOut = bookings.filter((b) => b.booking_status === 'checked_out').length;
        return { total, activeStays, confirmed, pending, checkedOut };
    }, [bookings, totalRecords]);

    // Search options for react-select
    const searchSelectOptions = useMemo(() => {
        return bookings.map((b) => {
            const guest = getBookingCustomerName(b);
            const roomNum = getBookingRoomNumber(b);
            const ref = b.booking_reference || `Booking #${b.id}`;
            return {
                value: b.booking_reference || String(b.id),
                label: `${ref} — ${guest} (Room ${roomNum})`,
            };
        });
    }, [bookings]);

    // ─────────────────────────────────────────────────────────────
    // VIEW BOOKING DETAILS (/booking/view.php)
    // ─────────────────────────────────────────────────────────────
    const formatDateTime = (dateString) => {
        if (!dateString) return '—';
        try {
            const d = new Date(dateString);
            if (isNaN(d.getTime())) return String(dateString);
            return d.toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
            });
        } catch {
            return String(dateString);
        }
    };

    const getActivityMeta = (action) => {
        const act = (action || '').toLowerCase().trim();
        if (act.includes('cancel')) {
            return {
                label: 'Booking Cancelled',
                badgeBg: '#fef2f2',
                badgeColor: '#b91c1c',
                bgColor: '#ef4444',
                borderColor: '#fca5a5',
                textColor: '#ffffff',
                icon: '✕',
            };
        }
        if (act.includes('check_in') || act.includes('checkin')) {
            return {
                label: 'Guest Checked In',
                badgeBg: '#ecfdf5',
                badgeColor: '#047857',
                bgColor: '#10b981',
                borderColor: '#6ee7b7',
                textColor: '#ffffff',
                icon: '✓',
            };
        }
        if (act.includes('check_out') || act.includes('checkout')) {
            return {
                label: 'Guest Checked Out',
                badgeBg: '#eff6ff',
                badgeColor: '#1d4ed8',
                bgColor: '#3b82f6',
                borderColor: '#93c5fd',
                textColor: '#ffffff',
                icon: '→',
            };
        }
        if (act.includes('refund')) {
            return {
                label: act.replace(/_/g, ' '),
                badgeBg: '#fffbeb',
                badgeColor: '#b45309',
                bgColor: '#f59e0b',
                borderColor: '#fcd34d',
                textColor: '#ffffff',
                icon: '₹',
            };
        }
        if (act.includes('pay') || act.includes('collect')) {
            return {
                label: act.replace(/_/g, ' '),
                badgeBg: '#f0fdf4',
                badgeColor: '#15803d',
                bgColor: '#22c55e',
                borderColor: '#86efac',
                textColor: '#ffffff',
                icon: '₹',
            };
        }
        if (act.includes('admin') || act.includes('create')) {
            return {
                label: act.replace(/_/g, ' '),
                badgeBg: 'rgba(212, 160, 23, 0.15)',
                badgeColor: '#855d08',
                bgColor: '#d4a017',
                borderColor: '#fde68a',
                textColor: '#ffffff',
                icon: '★',
            };
        }
        return {
            label: act ? act.replace(/_/g, ' ') : 'System Event',
            badgeBg: '#f5f5f4',
            badgeColor: '#57534e',
            bgColor: '#78716c',
            borderColor: '#d6d3d1',
            textColor: '#ffffff',
            icon: '•',
        };
    };

    const parseActivityDescription = (rawDesc) => {
        if (!rawDesc) return { text: '', details: null };
        if (typeof rawDesc === 'object') {
            return { text: rawDesc.message || rawDesc.description || '', details: rawDesc };
        }
        const trimmed = String(rawDesc).trim();
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
            try {
                const parsed = JSON.parse(trimmed);
                const text = parsed.message || parsed.reason || parsed.notes || parsed.description || '';
                const details = { ...parsed };
                delete details.message;
                delete details.description;
                return { text: text || 'Details recorded:', details };
            } catch {
                // Not JSON
            }
        }
        return { text: trimmed, details: null };
    };

    const sortedActivityLogs = useMemo(() => {
        if (!viewingBooking?.activity_logs || !Array.isArray(viewingBooking.activity_logs)) {
            return [];
        }
        return [...viewingBooking.activity_logs].sort((a, b) => {
            const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (dateA !== dateB) return dateB - dateA;
            return (Number(b.id) || 0) - (Number(a.id) || 0);
        });
    }, [viewingBooking?.activity_logs]);

    const handleOpenViewModal = async (booking) => {
        setViewingBooking(booking);
        setViewModalOpen(true);
        setIsLoadingDetails(true);
        try {
            const res = await bookingApi.view(booking.id, { authRole: 'admin' });
            if (res.success && res.data?.status && res.data.data) {
                setViewingBooking(res.data.data);
            }
        } catch (err) {
            console.warn('Could not fetch extra booking details:', err.message);
        } finally {
            setIsLoadingDetails(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // CHECK-IN ACTION (/booking/check_in.php)
    // ─────────────────────────────────────────────────────────────
    const handleOpenCheckIn = (booking) => {
        setCheckInBooking(booking);
        setCheckInModalOpen(true);
    };

    const handleConfirmCheckIn = async () => {
        if (!checkInBooking) return;
        setIsSubmittingAction(true);
        try {
            const res = await bookingApi.checkIn(checkInBooking.id, { authRole: 'admin' });
            if (res.success && res.data?.status) {
                showToast(res.data?.message || `Guest checked in successfully for ${checkInBooking.booking_reference || `Booking #${checkInBooking.id}`}.`, 'success');
                await fetchBookings();
                setCheckInModalOpen(false);
                setCheckInBooking(null);
                if (viewModalOpen) setViewModalOpen(false);
            } else {
                const errorMsg = res.error || res.data?.message || 'Unable to check in guest.';
                showToast(errorMsg, 'error');
            }
        } catch (err) {
            showToast(err.message || 'An unexpected error occurred during check-in.', 'error');
        } finally {
            setIsSubmittingAction(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // CHECK-OUT ACTION (/booking/check_out.php)
    // ─────────────────────────────────────────────────────────────
    const handleOpenCheckOut = (booking) => {
        setCheckOutBooking(booking);
        setCheckOutModalOpen(true);
    };

    const handleConfirmCheckOut = async () => {
        if (!checkOutBooking) return;
        setIsSubmittingAction(true);
        try {
            const res = await bookingApi.checkOut(checkOutBooking.id, { authRole: 'admin' });
            if (res.success && res.data?.status) {
                showToast(res.data?.message || `Check-out completed for ${checkOutBooking.booking_reference || `Booking #${checkOutBooking.id}`}.`, 'success');
                await fetchBookings();
                setCheckOutModalOpen(false);
                setCheckOutBooking(null);
                if (viewModalOpen) setViewModalOpen(false);
            } else {
                const errorMsg = res.error || res.data?.message || 'Unable to complete check-out.';
                showToast(errorMsg, 'error');
            }
        } catch (err) {
            showToast(err.message || 'An unexpected error occurred during check-out.', 'error');
        } finally {
            setIsSubmittingAction(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // CANCEL BOOKING ACTION (/booking/cancel.php)
    // ─────────────────────────────────────────────────────────────
    const handleOpenCancel = (booking) => {
        if (!isBookingCancellable(booking)) {
            showToast('This booking is not eligible for cancellation.', 'error');
            return;
        }
        setCancellingBooking(booking);
        setCancelReason('');
        setCancelError('');
        setCancelModalOpen(true);
    };

    const handleConfirmCancel = async (e) => {
        e.preventDefault();
        if (!cancellingBooking || isSubmittingAction) return;

        const trimmedReason = cancelReason.trim().replace(/\s+/g, ' ');
        if (!trimmedReason) {
            setCancelError('Please enter a cancellation reason.');
            return;
        }

        if (trimmedReason.length < 3) {
            setCancelError('Cancellation reason must contain at least 3 characters.');
            return;
        }

        if (trimmedReason.length > 1000) {
            setCancelError('Cancellation reason cannot exceed 1000 characters.');
            return;
        }

        setIsSubmittingAction(true);
        setCancelError('');
        try {
            const payload = {
                booking_id: cancellingBooking.id,
                reason: trimmedReason,
            };
            const res = await bookingApi.cancel(payload, { authRole: 'admin' });
            if (res.success && res.data?.status) {
                showToast('Booking cancelled successfully.', 'success');
                setCancelModalOpen(false);
                setCancellingBooking(null);

                // Refresh bookings list from backend
                await fetchBookings();

                // If viewing this booking in detail modal, update its status
                if (viewingBooking && (viewingBooking.id === cancellingBooking.id)) {
                    setViewingBooking((prev) => ({
                        ...prev,
                        booking_status: 'cancelled',
                        cancellation_reason: trimmedReason,
                        refund_status: res.data?.data?.refund_status || prev.refund_status,
                    }));
                }
            } else {
                const errMsg = res.error || res.data?.message || 'Unable to cancel booking. Please try again.';
                setCancelError(errMsg);
                showToast(errMsg, 'error');
            }
        } catch (err) {
            const errMsg = err.message || 'An unexpected error occurred during cancellation.';
            setCancelError(errMsg);
            showToast(errMsg, 'error');
        } finally {
            setIsSubmittingAction(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // WALK-IN BOOKING ACTION (/booking/admin_create.php)
    // ─────────────────────────────────────────────────────────────
    const packageSelectOptions = useMemo(() => {
        return availablePackages.map((pkg) => ({
            value: pkg.id,
            label: `${pkg.name} (${(pkg.meal_type || 'Meal').toUpperCase()})${pkg.price ? ` - ₹${Number(pkg.price)}` : ''}`,
            raw: pkg,
        }));
    }, [availablePackages]);

    const foodItemSelectOptions = useMemo(() => {
        return availableFoodItems.map((fi) => ({
            value: fi.id,
            label: `${fi.name} [${fi.food_type === 'non_veg' ? '🍗 Non-Veg' : '🌱 Veg'}]${fi.category_name ? ` • ${fi.category_name}` : ''}`,
            raw: fi,
        }));
    }, [availableFoodItems]);

    const handleOpenWalkInModal = async () => {
        setWalkInError('');
        setWalkInForm({
            customer_name: '',
            customer_phone: '',
            customer_email: '',
            check_in_date: new Date().toLocaleDateString('en-CA'),
            check_out_date: new Date(Date.now() + 86400000).toLocaleDateString('en-CA'),
            total_guests: 1,
            selected_room_ids: [],
            selected_packages: [],
            selected_food_items: [],
            manual_room_amount: '',
            discount_amount: '',
            discount_reason: '',
            amount_received: '',
            payment_method: 'cash',
            special_request: '',
        });
        setWalkInModalOpen(true);

        if (availableRooms.length === 0) {
            setIsLoadingRooms(true);
            try {
                const res = await roomApi.list('limit=100');
                if (res.success && res.data?.data) {
                    const roomList = res.data.data.rooms || (Array.isArray(res.data.data) ? res.data.data : []);
                    setAvailableRooms(roomList);
                }
            } catch (err) {
                console.warn('Could not load room list for walk-in booking:', err.message);
            } finally {
                setIsLoadingRooms(false);
            }
        }

        if (availablePackages.length === 0 || availableFoodItems.length === 0) {
            setIsLoadingFood(true);
            setFoodLoadingError('');
            try {
                const [pkgRes, itemRes] = await Promise.allSettled([
                    roomFoodPackageApi.list('limit=100&status=active'),
                    foodItemApi.list('limit=100&status=active'),
                ]);

                if (pkgRes.status === 'fulfilled' && pkgRes.value.success && pkgRes.value.data) {
                    const rawPkgs = Array.isArray(pkgRes.value.data.data)
                        ? pkgRes.value.data.data
                        : (Array.isArray(pkgRes.value.data) ? pkgRes.value.data : []);
                    setAvailablePackages(rawPkgs);
                }

                if (itemRes.status === 'fulfilled' && itemRes.value.success && itemRes.value.data) {
                    const rawItems = itemRes.value.data.data?.food_items
                        || (Array.isArray(itemRes.value.data.data) ? itemRes.value.data.data : []);
                    setAvailableFoodItems(rawItems);
                }

                if (pkgRes.status === 'rejected' && itemRes.status === 'rejected') {
                    setFoodLoadingError('Could not load food packages and items.');
                }
            } catch (err) {
                console.warn('Failed loading food catalog for walk-in booking:', err);
                setFoodLoadingError('Could not load food packages or dishes.');
            } finally {
                setIsLoadingFood(false);
            }
        }
    };

    const handleRoomSelectionToggle = (roomId) => {
        setWalkInForm((prev) => {
            const exists = prev.selected_room_ids.includes(roomId);
            const updated = exists
                ? prev.selected_room_ids.filter((id) => id !== roomId)
                : [...prev.selected_room_ids, roomId];
            return { ...prev, selected_room_ids: updated };
        });
    };

    const handleAddPackage = (pkg) => {
        if (!pkg) return;
        setWalkInForm((prev) => {
            const existingIdx = prev.selected_packages.findIndex((p) => p.package_id === pkg.id);
            if (existingIdx >= 0) {
                const updated = [...prev.selected_packages];
                updated[existingIdx] = {
                    ...updated[existingIdx],
                    quantity: Math.min(1000, Number(updated[existingIdx].quantity) + 1),
                };
                return { ...prev, selected_packages: updated };
            }
            return {
                ...prev,
                selected_packages: [
                    ...prev.selected_packages,
                    {
                        package_id: pkg.id,
                        name: pkg.name,
                        meal_type: pkg.meal_type || 'standard',
                        price: pkg.price || 0,
                        quantity: 1,
                        notes: '',
                    },
                ],
            };
        });
    };

    const handleUpdatePackageQuantity = (packageId, qty) => {
        const validQty = Math.max(1, Math.min(1000, parseInt(qty, 10) || 1));
        setWalkInForm((prev) => ({
            ...prev,
            selected_packages: prev.selected_packages.map((p) =>
                p.package_id === packageId ? { ...p, quantity: validQty } : p
            ),
        }));
    };

    const handleUpdatePackageNotes = (packageId, notes) => {
        setWalkInForm((prev) => ({
            ...prev,
            selected_packages: prev.selected_packages.map((p) =>
                p.package_id === packageId ? { ...p, notes: notes.slice(0, 2000) } : p
            ),
        }));
    };

    const handleRemovePackage = (packageId) => {
        setWalkInForm((prev) => ({
            ...prev,
            selected_packages: prev.selected_packages.filter((p) => p.package_id !== packageId),
        }));
    };

    const handleAddFoodItem = (item) => {
        if (!item) return;
        setWalkInForm((prev) => {
            const existingIdx = prev.selected_food_items.findIndex((fi) => fi.food_item_id === item.id);
            if (existingIdx >= 0) {
                const updated = [...prev.selected_food_items];
                updated[existingIdx] = {
                    ...updated[existingIdx],
                    quantity: Math.min(1000, Number(updated[existingIdx].quantity) + 1),
                };
                return { ...prev, selected_food_items: updated };
            }
            return {
                ...prev,
                selected_food_items: [
                    ...prev.selected_food_items,
                    {
                        food_item_id: item.id,
                        name: item.name,
                        food_type: item.food_type || 'veg',
                        category_name: item.category_name || '',
                        quantity: 1,
                        notes: '',
                    },
                ],
            };
        });
    };

    const handleUpdateFoodItemQuantity = (foodItemId, qty) => {
        const validQty = Math.max(1, Math.min(1000, parseInt(qty, 10) || 1));
        setWalkInForm((prev) => ({
            ...prev,
            selected_food_items: prev.selected_food_items.map((fi) =>
                fi.food_item_id === foodItemId ? { ...fi, quantity: validQty } : fi
            ),
        }));
    };

    const handleUpdateFoodItemNotes = (foodItemId, notes) => {
        setWalkInForm((prev) => ({
            ...prev,
            selected_food_items: prev.selected_food_items.map((fi) =>
                fi.food_item_id === foodItemId ? { ...fi, notes: notes.slice(0, 2000) } : fi
            ),
        }));
    };

    const handleRemoveFoodItem = (foodItemId) => {
        setWalkInForm((prev) => ({
            ...prev,
            selected_food_items: prev.selected_food_items.filter((fi) => fi.food_item_id !== foodItemId),
        }));
    };

    const openBookingInvoice = async (bookingId, download = false, reservedWindow = null) => {
        let invoiceWindow = reservedWindow;
        if (!download && !invoiceWindow) {
            invoiceWindow = window.open('about:blank', '_blank');
            if (invoiceWindow) invoiceWindow.opener = null;
        }

        try {
            const result = await bookingApi.invoice(bookingId, download, { authRole: 'admin' });
            if (!result.success || !(result.data instanceof Blob)) {
                throw new Error(result.error || 'Unable to open the booking invoice.');
            }
            const objectUrl = URL.createObjectURL(result.data);
            if (!download && invoiceWindow && !invoiceWindow.closed) {
                invoiceWindow.location.replace(objectUrl);
            } else {
                if (invoiceWindow && !invoiceWindow.closed) invoiceWindow.close();
                const anchor = document.createElement('a');
                anchor.href = objectUrl;
                anchor.download = `booking-invoice-${bookingId}.pdf`;
                anchor.target = '_self';
                document.body.appendChild(anchor);
                anchor.click();
                anchor.remove();
            }
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
            return true;
        } catch (error) {
            if (invoiceWindow && !invoiceWindow.closed) invoiceWindow.close();
            showToast(error.message || 'Unable to open the booking invoice.', 'error');
            return false;
        }
    };

    const handleSubmitWalkIn = async (e) => {
        e.preventDefault();
        setWalkInError('');

        if (!walkInForm.customer_name || walkInForm.customer_name.trim().length < 2) {
            setWalkInError('Guest name must be at least 2 characters.');
            return;
        }
        if (!/^[6-9][0-9]{9}$/.test(walkInForm.customer_phone.trim())) {
            setWalkInError('Please enter a valid 10-digit Indian mobile number.');
            return;
        }
        if (!walkInForm.check_in_date || !walkInForm.check_out_date) {
            setWalkInError('Please select check-in and check-out dates.');
            return;
        }
        if (walkInForm.check_out_date <= walkInForm.check_in_date) {
            setWalkInError('Check-out date must be later than check-in date.');
            return;
        }
        if (!walkInForm.selected_room_ids || walkInForm.selected_room_ids.length === 0) {
            setWalkInError('Please select at least one room.');
            return;
        }

        const payload = {
            customer_name: walkInForm.customer_name.trim(),
            customer_phone: walkInForm.customer_phone.trim(),
            check_in_date: walkInForm.check_in_date,
            check_out_date: walkInForm.check_out_date,
            total_guests: Math.min(1000, Math.max(1, parseInt(walkInForm.total_guests, 10) || 1)),
            room_ids: walkInForm.selected_room_ids.map(Number),
        };

        if (walkInForm.customer_email && walkInForm.customer_email.trim()) {
            payload.customer_email = walkInForm.customer_email.trim();
        }
        if (walkInForm.manual_room_amount && Number(walkInForm.manual_room_amount) > 0) {
            payload.manual_room_amount = Number(walkInForm.manual_room_amount);
        }
        if (walkInForm.discount_amount && Number(walkInForm.discount_amount) > 0) {
            payload.discount_amount = Number(walkInForm.discount_amount);
        }
        if (walkInForm.discount_reason && walkInForm.discount_reason.trim()) {
            payload.discount_reason = walkInForm.discount_reason.trim();
        }
        if (walkInForm.amount_received && Number(walkInForm.amount_received) > 0) {
            payload.amount_received = Number(walkInForm.amount_received);
            payload.payment_method = walkInForm.payment_method || 'cash';
        }
        if (walkInForm.special_request && walkInForm.special_request.trim()) {
            payload.special_request = walkInForm.special_request.trim();
        }

        // Attach optional food packages strictly conforming to backend contract
        if (walkInForm.selected_packages && walkInForm.selected_packages.length > 0) {
            payload.food_packages = walkInForm.selected_packages.map((pkg) => {
                const item = {
                    package_id: Number(pkg.package_id),
                    quantity: Math.max(1, Math.min(1000, parseInt(pkg.quantity, 10) || 1)),
                };
                if (pkg.notes && pkg.notes.trim()) {
                    item.notes = pkg.notes.trim().slice(0, 2000);
                }
                return item;
            });
        }

        // Attach optional food dishes strictly conforming to backend contract
        if (walkInForm.selected_food_items && walkInForm.selected_food_items.length > 0) {
            payload.food_items = walkInForm.selected_food_items.map((fi) => {
                const item = {
                    food_item_id: Number(fi.food_item_id),
                    quantity: Math.max(1, Math.min(1000, parseInt(fi.quantity, 10) || 1)),
                };
                if (fi.notes && fi.notes.trim()) {
                    item.notes = fi.notes.trim().slice(0, 2000);
                }
                return item;
            });
        }

        setIsSubmittingWalkIn(true);
        const invoiceWindow = window.open('about:blank', '_blank');
        if (invoiceWindow) {
            invoiceWindow.opener = null;
            invoiceWindow.document.title = 'Preparing booking invoice';
            invoiceWindow.document.body.textContent = 'Your walk-in booking is being confirmed. The invoice will open here.';
        }
        try {
            const res = await bookingApi.adminCreate(payload);
            if (res.success && res.data?.status) {
                const bookingId = Number(res.data?.data?.booking_id);
                if (bookingId > 0) {
                    await openBookingInvoice(bookingId, false, invoiceWindow);
                } else if (invoiceWindow && !invoiceWindow.closed) {
                    invoiceWindow.close();
                }
                showToast(res.data.message || 'Walk-in booking created successfully!', 'success');
                setWalkInModalOpen(false);
                fetchBookings();
            } else {
                if (invoiceWindow && !invoiceWindow.closed) invoiceWindow.close();
                setWalkInError(res.error || res.data?.message || 'Failed to create walk-in booking.');
            }
        } catch (err) {
            if (invoiceWindow && !invoiceWindow.closed) invoiceWindow.close();
            setWalkInError(err.message || 'Failed to create walk-in booking.');
        } finally {
            setIsSubmittingWalkIn(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // MANUAL BALANCE COLLECTION (/booking/manual_collect.php)
    // ─────────────────────────────────────────────────────────────
    const handleOpenCollectModal = (booking) => {
        setCollectBooking(booking);
        const bal = getBookingBalanceAmount(booking);
        setCollectForm({
            amount: bal > 0 ? String(bal) : '',
            payment_method: 'cash',
            payment_reference: '',
            notes: '',
        });
        setCollectError('');
        setCollectModalOpen(true);
    };

    const handleSubmitCollect = async (e) => {
        e.preventDefault();
        if (!collectBooking) return;
        setCollectError('');

        const amt = Number(collectForm.amount);
        if (isNaN(amt) || amt <= 0) {
            setCollectError('Please enter a valid positive collection amount.');
            return;
        }

        const maxBal = getBookingBalanceAmount(collectBooking);
        if (maxBal > 0 && amt > maxBal) {
            setCollectError(`Collection amount cannot exceed the outstanding balance of ₹${maxBal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}.`);
            return;
        }

        const payload = {
            booking_id: Number(collectBooking.id),
            amount: amt,
            payment_method: collectForm.payment_method || 'cash',
        };
        if (collectForm.payment_reference && collectForm.payment_reference.trim()) {
            payload.payment_reference = collectForm.payment_reference.trim();
        }
        if (collectForm.notes && collectForm.notes.trim()) {
            payload.notes = collectForm.notes.trim();
        }

        setIsSubmittingCollect(true);
        try {
            const res = await bookingApi.manualCollect(payload);
            if (res.success && res.data?.status) {
                showToast('Payment completed successfully.', 'success');
                setCollectModalOpen(false);
                fetchBookings();
                if (viewModalOpen && viewingBooking?.id === collectBooking.id) {
                    try {
                        const viewRes = await bookingApi.view(collectBooking.id, { authRole: 'admin' });
                        if (viewRes.success && viewRes.data?.status && viewRes.data.data) {
                            setViewingBooking(viewRes.data.data);
                        }
                    } catch (viewErr) {
                        console.warn('Could not refresh booking details after collection:', viewErr);
                    }
                }
            } else {
                const errMsg = res.error || res.data?.message || 'Failed to collect payment.';
                setCollectError(errMsg);
                showToast(errMsg, 'error');
            }
        } catch (err) {
            const errMsg = err.message || 'Failed to collect payment.';
            setCollectError(errMsg);
            showToast(errMsg, 'error');
        } finally {
            setIsSubmittingCollect(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // REFUND ACTION (/booking/refund.php)
    // ─────────────────────────────────────────────────────────────
    const handleOpenRefundModal = (booking) => {
        setRefundBooking(booking);
        setRefundForm({
            refund_method: 'cash',
            confirm_cash_refund: false,
            notes: '',
        });
        setRefundError('');
        setRefundModalOpen(true);
    };

    const handleSubmitRefund = async (e) => {
        e.preventDefault();
        if (!refundBooking) return;
        setRefundError('');

        if (refundForm.refund_method === 'cash' && !refundForm.confirm_cash_refund) {
            setRefundError('Please confirm that the cash refund has been handed over to the guest.');
            return;
        }

        const payload = {
            booking_id: Number(refundBooking.id),
            refund_method: refundForm.refund_method,
            confirm_cash_refund: refundForm.refund_method === 'cash' ? true : false,
        };
        if (refundForm.notes && refundForm.notes.trim()) {
            payload.notes = refundForm.notes.trim();
        }

        setIsSubmittingRefund(true);
        try {
            const res = await bookingApi.refund(payload);
            if (res.success && res.data?.status) {
                showToast(res.data.message || 'Refund processed successfully!', 'success');
                setRefundModalOpen(false);
                fetchBookings();
                if (viewModalOpen && viewingBooking?.id === refundBooking.id) {
                    try {
                        const viewRes = await bookingApi.view(refundBooking.id, { authRole: 'admin' });
                        if (viewRes.success && viewRes.data?.status && viewRes.data.data) {
                            setViewingBooking(viewRes.data.data);
                        }
                    } catch (viewErr) {
                        console.warn('Could not refresh booking details after refund:', viewErr);
                    }
                }
            } else {
                const errMsg = res.error || res.data?.message || 'Failed to process refund.';
                setRefundError(errMsg);
                showToast(errMsg, 'error');
            }
        } catch (err) {
            const errMsg = err.message || 'Failed to process refund.';
            setRefundError(errMsg);
            showToast(errMsg, 'error');
        } finally {
            setIsSubmittingRefund(false);
        }
    };

    // Eligibility checkers
    const canCollectPayment = (b) => {
        if (!b) return false;
        if (b.booking_status === 'cancelled') return false;
        const isWalkIn = b.booking_source === 'admin_manual';
        const hasBalance = getBookingBalanceAmount(b) > 0;
        return isWalkIn && hasBalance;
    };

    const canRefundBooking = (b) => {
        if (!b) return false;
        if (b.booking_status !== 'cancelled') return false;
        if (b.payment_status === 'refunded') return false;
        const paidAmt = getBookingPaidAmount(b);
        return paidAmt > 0 || b.payment_status === 'paid' || b.payment_status === 'partial';
    };

    // Reset filters
    const handleResetFilters = () => {
        setSearchQuery('');
        setRecordTypeFilter('all');
        setSourceFilter('all');
        setStatusFilter('all');
        setPaymentStatusFilter('all');
        setCheckInDateFilter('');
        setCheckOutDateFilter('');
        setMinAmount('');
        setMaxAmount('');
        setSortBy('created_at');
        setSortOrder('desc');
        setCurrentPage(1);
    };

    const renderSourceBadge = (source) => {
        const isWalkIn = source === 'admin_manual';
        return (
            <span
                className={`admin-status-badge ${isWalkIn ? 'admin-status-badge--checked_in' : 'admin-status-badge--confirmed'}`}
                style={{ fontSize: '0.74rem', padding: '2px 8px', fontWeight: 600 }}
            >
                {isWalkIn ? 'Walk-in' : 'Online'}
            </span>
        );
    };

    // ─────────────────────────────────────────────────────────────
    // UI BADGE HELPERS
    // ─────────────────────────────────────────────────────────────
    const renderBookingStatusBadge = (status) => {
        const found = BOOKING_STATUS_OPTIONS.find((s) => s.value === status);
        const statusLabel = found ? found.label.split(' (')[0] : (status || 'Unknown');
        const badgeClass = `admin-status-badge--${status || 'pending'}`;
        return (
            <span className={`admin-status-badge ${badgeClass}`}>
                <span className="admin-status-dot" />
                {statusLabel}
            </span>
        );
    };

    const renderPaymentStatusBadge = (status) => {
        const found = PAYMENT_STATUS_OPTIONS.find((s) => s.value === status);
        const label = found ? found.label : (status || 'Unknown');
        const badgeClass = `admin-payment-badge--${status || 'pending'}`;
        return (
            <span className={`admin-payment-badge ${badgeClass}`}>
                {label}
            </span>
        );
    };

    return (
        <div className="room-types-module bookings-module">
            {/* Toast Notification */}
            {toastMessage && (
                <div className={`admin-toast admin-toast--${toastMessage.type}`} role="alert">
                    {toastMessage.type === 'error' ? (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="12" y1="8" x2="12" y2="12" />
                            <line x1="12" y1="16" x2="12.01" y2="16" />
                        </svg>
                    ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                            <polyline points="22 4 12 14.01 9 11.01" />
                        </svg>
                    )}
                    <span>{toastMessage.text}</span>
                </div>
            )}

            {/* Top Page Header */}
            <div className="dashboard-page-header">
                <div className="dashboard-page-header__info">
                    <h2 className="dashboard-page-header__title">Room Bookings & Reservations</h2>
                    <p className="dashboard-page-header__desc">
                        Manage guest reservations, availability blocks, stay schedules, and payment transactions.
                    </p>
                </div>

                <div className="dashboard-page-header__actions">
                    <button
                        type="button"
                        className="admin-primary-btn"
                        onClick={handleOpenWalkInModal}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        <span>New Walk-in Booking</span>
                    </button>
                    <button
                        type="button"
                        className="admin-secondary-btn"
                        onClick={() => {
                            fetchBookings();
                            fetchAvailabilityBlocks();
                        }}
                        disabled={isLoading}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                    >
                        <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            style={{ animation: isLoading ? 'spin 1s linear infinite' : 'none' }}
                        >
                            <polyline points="23 4 23 10 17 10" />
                            <polyline points="1 20 1 14 7 14" />
                            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                        </svg>
                        <span>Refresh Bookings</span>
                    </button>
                </div>
            </div>

            {/* Stats Overview Bar */}
            <div className="room-types-stats-grid">
                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                            <line x1="16" y1="2" x2="16" y2="6" />
                            <line x1="8" y1="2" x2="8" y2="6" />
                            <line x1="3" y1="10" x2="21" y2="10" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Total Reservations</span>
                        <span className="room-type-stat-card__value">{metrics.total}</span>
                    </div>
                </div>

                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                            <polyline points="10 17 15 12 10 7" />
                            <line x1="15" y1="12" x2="3" y2="12" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Active Stays (This Page)</span>
                        <span className="room-type-stat-card__value">{metrics.activeStays}</span>
                    </div>
                </div>

                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--blue">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                            <polyline points="22 4 12 14.01 9 11.01" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Confirmed (This Page)</span>
                        <span className="room-type-stat-card__value">{metrics.confirmed}</span>
                    </div>
                </div>

                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" />
                            <polyline points="12 6 12 12 16 14" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Pending (This Page)</span>
                        <span className="room-type-stat-card__value">{metrics.pending}</span>
                    </div>
                </div>
            </div>

            {/* Filter and Search Bar with React Select */}
            <div className="bookings-toolbar">
                {/* Search with React Select */}
                <div className="booking-filter-item booking-filter-search">
                    <Select
                        value={
                            searchQuery
                                ? searchSelectOptions.find((opt) => opt.value.toLowerCase() === searchQuery.toLowerCase()) || {
                                      value: searchQuery,
                                      label: searchQuery,
                                  }
                                : null
                        }
                        inputValue={searchInputValue}
                        onChange={(option, { action }) => {
                            if (action === 'clear' || !option) {
                                setSearchQuery('');
                                setSearchInputValue('');
                            } else {
                                setSearchQuery(option.value || '');
                                setSearchInputValue('');
                            }
                            setCurrentPage(1);
                        }}
                        options={searchSelectOptions}
                        onInputChange={(inputValue, { action }) => {
                            if (action === 'input-change') {
                                setSearchInputValue(inputValue);
                                setSearchQuery(inputValue);
                                setCurrentPage(1);
                            } else if (action === 'clear') {
                                setSearchInputValue('');
                                setSearchQuery('');
                                setCurrentPage(1);
                            }
                        }}
                        placeholder="Search by Reference, Guest, or Room..."
                        isClearable
                        isSearchable
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                        noOptionsMessage={({ inputValue }) =>
                            inputValue ? `No bookings match "${inputValue}"` : 'Type to search bookings'
                        }
                    />
                </div>

                <div className="booking-filter-item booking-filter-select">
                    <Select
                        value={BOOKING_TYPE_OPTIONS.find((opt) => opt.value === recordTypeFilter) || BOOKING_TYPE_OPTIONS[0]}
                        onChange={(opt) => {
                            setRecordTypeFilter(opt ? opt.value : 'all');
                            setSourceFilter('all');
                            setCurrentPage(1);
                        }}
                        options={BOOKING_TYPE_OPTIONS}
                        isSearchable={false}
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                    />
                </div>

                <div className="booking-filter-item booking-filter-select">
                    <Select
                        value={sourceFilterOptions.find((opt) => opt.value === sourceFilter) || sourceFilterOptions[0]}
                        onChange={(opt) => {
                            setSourceFilter(opt ? opt.value : 'all');
                            setCurrentPage(1);
                        }}
                        options={sourceFilterOptions}
                        isSearchable={false}
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                    />
                </div>

                {/* Booking Status Filter with React Select */}
                {recordTypeFilter !== 'blocks' && <div className="booking-filter-item booking-filter-select">
                    <Select
                        value={
                            BOOKING_STATUS_OPTIONS.find((opt) => opt.value === statusFilter) || BOOKING_STATUS_OPTIONS[0]
                        }
                        onChange={(opt) => {
                            setStatusFilter(opt ? opt.value : 'all');
                            setCurrentPage(1);
                        }}
                        options={BOOKING_STATUS_OPTIONS}
                        placeholder="All Booking Statuses"
                        isSearchable={false}
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                    />
                </div>}

                {/* Payment Status Filter with React Select */}
                {recordTypeFilter !== 'blocks' && <div className="booking-filter-item booking-filter-select">
                    <Select
                        value={
                            PAYMENT_STATUS_OPTIONS.find((opt) => opt.value === paymentStatusFilter) || PAYMENT_STATUS_OPTIONS[0]
                        }
                        onChange={(opt) => {
                            setPaymentStatusFilter(opt ? opt.value : 'all');
                            setCurrentPage(1);
                        }}
                        options={PAYMENT_STATUS_OPTIONS}
                        placeholder="All Payment Statuses"
                        isSearchable={false}
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                    />
                </div>}

                {/* Date filters apply to bookings and overlapping availability blocks. */}
                <div className="booking-filter-item booking-filter-pair">
                    <div className="booking-filter-date-group">
                        <span className="booking-filter-date-label">From:</span>
                        <input
                            type="date"
                            className="booking-filter-date-input"
                            value={checkInDateFilter}
                            onChange={(e) => {
                                const newIn = e.target.value;
                                setCheckInDateFilter(newIn);
                                if (checkOutDateFilter && newIn && checkOutDateFilter < newIn) {
                                    setCheckOutDateFilter('');
                                }
                                setCurrentPage(1);
                            }}
                            title={recordTypeFilter === 'blocks' ? 'Filter blocks overlapping this date or later' : 'Filter by Check-in Date'}
                        />
                    </div>

                    <div className="booking-filter-date-group">
                        <span className="booking-filter-date-label">To:</span>
                        <input
                            type="date"
                            className="booking-filter-date-input"
                            value={checkOutDateFilter}
                            min={checkInDateFilter || undefined}
                            onChange={(e) => {
                                setCheckOutDateFilter(e.target.value);
                                setCurrentPage(1);
                            }}
                            title={recordTypeFilter === 'blocks' ? 'Exclusive end of block filter range' : 'Filter by Check-out Date'}
                        />
                    </div>
                </div>

                {/* Paired Min & Max Amount Filters */}
                {recordTypeFilter !== 'blocks' && <div className="booking-filter-item booking-filter-pair">
                    <div className="booking-filter-date-group booking-filter-date-group--amount">
                        <span className="booking-filter-date-label">Min ₹:</span>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0"
                            className="booking-filter-date-input"
                            value={minAmount}
                            onChange={(e) => {
                                setMinAmount(e.target.value);
                                setCurrentPage(1);
                            }}
                            title="Filter by Minimum Total Amount"
                        />
                    </div>

                    <div className="booking-filter-date-group booking-filter-date-group--amount">
                        <span className="booking-filter-date-label">Max ₹:</span>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Max"
                            className="booking-filter-date-input"
                            value={maxAmount}
                            onChange={(e) => {
                                setMaxAmount(e.target.value);
                                setCurrentPage(1);
                            }}
                            title="Filter by Maximum Total Amount"
                        />
                    </div>
                </div>}

                {/* Paired Sort By & Sort Order Selectors */}
                {recordTypeFilter !== 'blocks' && (
                    <div className="booking-filter-item booking-filter-pair booking-filter-pair--sort">
                        <div className="booking-filter-sort-select">
                            <Select
                                value={BOOKING_SORT_BY_OPTIONS.find((opt) => opt.value === sortBy) || BOOKING_SORT_BY_OPTIONS[0]}
                                onChange={(opt) => {
                                    setSortBy(opt ? opt.value : 'created_at');
                                    setCurrentPage(1);
                                }}
                                options={BOOKING_SORT_BY_OPTIONS}
                                isSearchable={false}
                                styles={reactSelectStyles}
                                className="react-select-container"
                                classNamePrefix="react-select"
                            />
                        </div>

                        <div className="booking-filter-sort-select">
                            <Select
                                value={SORT_ORDER_OPTIONS.find((opt) => opt.value === sortOrder) || SORT_ORDER_OPTIONS[0]}
                                onChange={(opt) => {
                                    setSortOrder(opt ? opt.value : 'desc');
                                    setCurrentPage(1);
                                }}
                                options={SORT_ORDER_OPTIONS}
                                isSearchable={false}
                                styles={reactSelectStyles}
                                className="react-select-container"
                                classNamePrefix="react-select"
                            />
                        </div>
                    </div>
                )}

                {/* Reset Filters button */}
                {(searchQuery || recordTypeFilter !== 'all' || sourceFilter !== 'all' || statusFilter !== 'all' || paymentStatusFilter !== 'all' || checkInDateFilter || checkOutDateFilter || minAmount || maxAmount || sortBy !== 'created_at' || sortOrder !== 'desc') && (
                    <button
                        type="button"
                        className="admin-secondary-btn booking-filter-btn-reset"
                        onClick={handleResetFilters}
                    >
                        Reset Filters
                    </button>
                )}
            </div>

            {/* Customer bookings remain separate from block records and booking metrics. */}
            {showBookings && <div className="admin-table-card">
                {isLoading ? (
                    <div className="dashboard-loading-state" style={{ padding: '48px 0', textAlign: 'center' }}>
                        <div className="admin-spinner" style={{ margin: '0 auto 12px' }} />
                        <p style={{ color: '#78716c', fontSize: '0.9rem' }}>Loading bookings from server...</p>
                    </div>
                ) : bookings.length === 0 ? (
                    <div className="dashboard-empty-state">
                        <div className="dashboard-empty-state__icon-wrap">
                            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                                <line x1="16" y1="2" x2="16" y2="6" />
                                <line x1="8" y1="2" x2="8" y2="6" />
                                <line x1="3" y1="10" x2="21" y2="10" />
                            </svg>
                        </div>
                        <h4 className="dashboard-empty-state__title">No Reservations Found</h4>
                        <p className="dashboard-empty-state__desc">
                            {searchQuery || statusFilter !== 'all' || paymentStatusFilter !== 'all' || checkInDateFilter || checkOutDateFilter
                                ? 'No bookings matched your active search and filter criteria.'
                                : 'There are currently no room reservations recorded in the system.'}
                        </p>
                        {(searchQuery || statusFilter !== 'all' || paymentStatusFilter !== 'all' || checkInDateFilter || checkOutDateFilter) && (
                            <button
                                type="button"
                                className="admin-secondary-btn"
                                onClick={handleResetFilters}
                                style={{ marginTop: '12px' }}
                            >
                                Clear Active Filters
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="admin-table-responsive">
                        <table className="admin-table bookings-table">
                            <thead>
                                <tr>
                                    <th>Booking Ref</th>
                                    <th>Source</th>
                                    <th>Guest Details</th>
                                    <th>Room & Lodge</th>
                                    <th>Stay Schedule</th>
                                    <th>Payment & Total</th>
                                    <th>Balance Amount</th>
                                    <th>Status</th>
                                    <th className="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {bookings.map((booking) => (
                                    <tr key={booking.id} className="admin-table-row">
                                        {/* Booking Reference & ID */}
                                        <td>
                                            <div className="admin-booking-cell-ref">
                                                <span className="admin-booking-ref">
                                                    {booking.booking_reference || `BK-${booking.id}`}
                                                </span>
                                                <span className="admin-booking-subtext">
                                                    ID #{booking.id}
                                                </span>
                                            </div>
                                        </td>

                                        {/* Booking Source */}
                                        <td>
                                            {renderSourceBadge(booking.booking_source)}
                                        </td>

                                        <td>
                                            <div className="admin-booking-cell-guest">
                                                <span className="admin-guest-name">
                                                    {getBookingCustomerName(booking)}
                                                </span>
                                                {getBookingCustomerPhone(booking) && (
                                                    <span className="admin-guest-phone">
                                                        📞 {getBookingCustomerPhone(booking)}
                                                    </span>
                                                )}
                                                {getBookingCustomerEmail(booking) && (
                                                    <span className="admin-guest-email">
                                                        {getBookingCustomerEmail(booking)}
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        {/* Room & Lodge */}
                                        <td>
                                            <div className="admin-booking-cell-room">
                                                <div className="admin-booking-room-pill-wrap">
                                                    <span className="room-number-badge" style={{ fontSize: '0.76rem', padding: '2px 6px' }}>
                                                        Room {getBookingRoomNumber(booking)}
                                                    </span>
                                                    <span style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                                                        {getBookingRoomType(booking)}
                                                    </span>
                                                </div>
                                                <span style={{ fontSize: '0.74rem', color: '#78716c' }}>
                                                    {booking.lodge_name || 'SM Grand Lodge'}
                                                </span>
                                            </div>
                                        </td>

                                        {/* Stay Schedule (Dates & Nights) */}
                                        <td>
                                            <div className="admin-stay-dates">
                                                <span className="admin-dates-range">
                                                    {booking.check_in_date} → {booking.check_out_date}
                                                </span>
                                                <div className="admin-stay-pills-row">
                                                    <span className="booking-schedule-pill">
                                                        {getBookingNights(booking)} Night(s)
                                                    </span>
                                                    <span className="booking-schedule-pill">
                                                        {getBookingGuests(booking)}
                                                    </span>
                                                </div>
                                            </div>
                                        </td>

                                        {/* Payment Status & Amount */}
                                        <td>
                                            <div className="admin-booking-cell-payment">
                                                <span className="admin-booking-amount">
                                                    ₹{getBookingTotalAmount(booking).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                </span>
                                                {booking.discount_amount !== undefined && Number(booking.discount_amount) > 0 && (
                                                    <span style={{ fontSize: '0.72rem', color: '#047857' }}>
                                                        Disc: ₹{Number(booking.discount_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                    </span>
                                                )}
                                                {renderPaymentStatusBadge(booking.payment_status)}
                                            </div>
                                        </td>

                                        {/* Balance Amount */}
                                        <td>
                                            {(() => {
                                                const bal = getBookingBalanceAmount(booking);
                                                const pStatus = String(booking?.payment_status || '').toLowerCase();
                                                const bStatus = String(booking?.booking_status || '').toLowerCase();
                                                const isPaid = pStatus === 'paid' || bal <= 0;
                                                const isCancelled = bStatus === 'cancelled';
                                                const isRefunded = pStatus === 'refunded';

                                                return (
                                                    <div className="admin-booking-cell-balance" style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                        <span
                                                            style={{
                                                                fontWeight: 700,
                                                                fontSize: '0.88rem',
                                                                color: isCancelled || isRefunded
                                                                    ? '#64748b'
                                                                    : isPaid
                                                                        ? '#059669'
                                                                        : '#b45309'
                                                            }}
                                                        >
                                                            ₹{bal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                        {isRefunded ? (
                                                            <span style={{ fontSize: '0.70rem', color: '#64748b' }}>Refunded</span>
                                                        ) : isCancelled ? (
                                                            <span style={{ fontSize: '0.70rem', color: '#64748b' }}>Cancelled</span>
                                                        ) : isPaid ? (
                                                            <span style={{ fontSize: '0.70rem', color: '#059669', fontWeight: 600 }}>✓ Settled</span>
                                                        ) : (
                                                            <span style={{ fontSize: '0.70rem', color: '#b45309', fontWeight: 600 }}>Due</span>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        </td>

                                        {/* Booking Status */}
                                        <td>
                                            {renderBookingStatusBadge(booking.booking_status)}
                                        </td>

                                        {/* Actions */}
                                        <td className="text-right">
                                            <div className="admin-table-actions" style={{ justifyContent: 'flex-end', gap: '6px' }}>
                                                {/* View Details button */}
                                                <button
                                                    type="button"
                                                    className="admin-action-btn admin-action-btn--view"
                                                    onClick={() => handleOpenViewModal(booking)}
                                                    title="View Full Booking Details"
                                                    aria-label="View Full Booking Details"
                                                >
                                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                        <circle cx="12" cy="12" r="3" />
                                                    </svg>
                                                </button>

                                                {/* Collect Balance Action (When Walk-in with balance due) */}
                                                {canCollectPayment(booking) && (
                                                    <button
                                                        type="button"
                                                        className="admin-action-btn admin-action-btn--checkin"
                                                        onClick={() => handleOpenCollectModal(booking)}
                                                        title="Collect Outstanding Balance"
                                                        aria-label="Collect Outstanding Balance"
                                                        style={{ color: '#059669', borderColor: '#a7f3d0' }}
                                                    >
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                            <line x1="12" y1="1" x2="12" y2="23" />
                                                            <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                                                        </svg>
                                                    </button>
                                                )}

                                                {/* Refund Action (When Cancelled with prior payment) */}
                                                {canRefundBooking(booking) && (
                                                    <button
                                                        type="button"
                                                        className="admin-action-btn admin-action-btn--delete"
                                                        onClick={() => handleOpenRefundModal(booking)}
                                                        title="Process Refund"
                                                        aria-label="Process Refund"
                                                        style={{ color: '#d97706', borderColor: '#fde68a' }}
                                                    >
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                            <polyline points="1 4 1 10 7 10" />
                                                            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                                                        </svg>
                                                    </button>
                                                )}

                                                {/* Check-In Action (When Confirmed) */}
                                                {booking.booking_status === 'confirmed' && (
                                                    <button
                                                        type="button"
                                                        className="admin-action-btn admin-action-btn--checkin"
                                                        onClick={() => handleOpenCheckIn(booking)}
                                                        title="Check In Guest"
                                                        aria-label="Check In Guest"
                                                    >
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                            <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                                                            <polyline points="10 17 15 12 10 7" />
                                                            <line x1="15" y1="12" x2="3" y2="12" />
                                                        </svg>
                                                    </button>
                                                )}

                                                {/* Check-Out Action (When Checked-In) */}
                                                {booking.booking_status === 'checked_in' && (
                                                    <button
                                                        type="button"
                                                        className="admin-action-btn admin-action-btn--checkout"
                                                        onClick={() => handleOpenCheckOut(booking)}
                                                        title="Check Out Guest"
                                                        aria-label="Check Out Guest"
                                                    >
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                                                            <polyline points="16 17 21 12 16 7" />
                                                            <line x1="21" y1="12" x2="9" y2="12" />
                                                        </svg>
                                                    </button>
                                                )}

                                                {/* Cancel Action (Contextual only when backend status allows) */}
                                                {isBookingCancellable(booking) && (
                                                    <button
                                                        type="button"
                                                        className="admin-action-btn admin-action-btn--delete"
                                                        onClick={() => handleOpenCancel(booking)}
                                                        title="Cancel Reservation"
                                                        aria-label="Cancel Reservation"
                                                    >
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                            <line x1="18" y1="6" x2="6" y2="18" />
                                                            <line x1="6" y1="6" x2="18" y2="18" />
                                                        </svg>
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Standard Unified Pagination */}
                <Pagination
                    currentPage={currentPage}
                    totalRecords={totalRecords}
                    pageSize={pageSize}
                    onPageChange={(p) => setCurrentPage(p)}
                    onPageSizeChange={(sz) => {
                        setPageSize(sz);
                        setCurrentPage(1);
                    }}
                    pageSizeOptions={[5, 10, 20, 50]}
                />
            </div>}

            {showBlocks && (
                <div className="admin-table-card">
                    <div style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                        <div>
                            <h3 style={{ margin: 0 }}>Room Availability Blocks</h3>
                            <p style={{ margin: '5px 0 0', color: '#78716c', fontSize: '0.84rem' }}>
                                External, manual, and maintenance blocks are listed separately from customer bookings and revenue.
                            </p>
                        </div>
                        <span className="admin-status-badge admin-status-badge--pending">
                            {filteredAvailabilityBlocks.length} block{filteredAvailabilityBlocks.length === 1 ? '' : 's'}
                        </span>
                    </div>
                    {availabilityBlocksError && (
                        <div className="admin-delete-warning-box" style={{ margin: '0 20px 16px' }} role="alert">
                            {availabilityBlocksError}
                        </div>
                    )}
                    {availabilityBlocksLoading ? (
                        <div className="dashboard-loading-state" style={{ padding: '36px 0', textAlign: 'center' }}>
                            <div className="admin-spinner" style={{ margin: '0 auto 12px' }} />
                            <p style={{ color: '#78716c', fontSize: '0.9rem' }}>Loading availability blocks...</p>
                        </div>
                    ) : filteredAvailabilityBlocks.length === 0 ? (
                        <div className="dashboard-empty-state" style={{ padding: '36px 20px' }}>
                            <h4 className="dashboard-empty-state__title">No Availability Blocks Found</h4>
                            <p className="dashboard-empty-state__desc">No blocks match the selected date, source, and search filters.</p>
                        </div>
                    ) : (
                        <div className="admin-table-responsive">
                            <table className="admin-table bookings-table">
                                <thead>
                                    <tr>
                                        <th>Room</th>
                                        <th>Block Dates</th>
                                        <th>Source / Type</th>
                                        <th>External Reference</th>
                                        <th>Notes</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredAvailabilityBlocks.map((block) => {
                                        const isExpired = block.status === 'active' && block.is_expired;
                                        const statusLabel = isExpired ? 'Expired · Available' : block.status;
                                        return (
                                            <tr key={`availability-block-${block.id}`} className="admin-table-row">
                                                <td>
                                                    <strong>Room {block.room_number || block.room_id}</strong>
                                                    {block.room_name && <div style={{ color: '#78716c', fontSize: '0.8rem', marginTop: '3px' }}>{block.room_name}</div>}
                                                </td>
                                                <td>
                                                    <strong>{block.start_date} → {block.end_date}</strong>
                                                    <div style={{ color: '#78716c', fontSize: '0.8rem', marginTop: '3px' }}>Checkout date is exclusive</div>
                                                </td>
                                                <td>
                                                    <span className="admin-status-badge admin-status-badge--confirmed">
                                                        {BLOCK_SOURCE_LABELS[block.source] || 'Other Block'}
                                                    </span>
                                                </td>
                                                <td style={{ overflowWrap: 'anywhere' }}>{block.external_reference || '—'}</td>
                                                <td style={{ overflowWrap: 'anywhere' }}>{block.notes || '—'}</td>
                                                <td>
                                                    <span className={`admin-status-badge ${isExpired ? 'admin-status-badge--checked_out' : block.status === 'cancelled' ? 'admin-status-badge--cancelled' : 'admin-status-badge--pending'}`}>
                                                        {statusLabel}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* ─── VIEW FULL BOOKING DETAILS MODAL ─── */}
            {viewModalOpen && viewingBooking && (
                <div className="admin-modal-overlay" onClick={() => setViewModalOpen(false)}>
                    <div
                        className="admin-modal admin-modal--view admin-modal--large"
                        onClick={(e) => e.stopPropagation()}
                        role="dialog"
                        aria-modal="true"
                        style={{ maxWidth: '850px' }}
                    >
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <div className="admin-modal__badge-row">
                                    <span className="room-number-badge">
                                        {viewingBooking.booking_reference || `Booking #${viewingBooking.id}`}
                                    </span>
                                    {renderBookingStatusBadge(viewingBooking.booking_status)}
                                    {renderPaymentStatusBadge(viewingBooking.payment_status)}
                                </div>
                                <h3 className="admin-modal__title">
                                    Reservation Details — {getBookingCustomerName(viewingBooking)}
                                </h3>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => setViewModalOpen(false)}
                                aria-label="Close dialog"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="admin-modal__body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                            {isLoadingDetails && (
                                <div style={{ textAlign: 'center', padding: '12px', color: '#d97706', fontSize: '0.85rem' }}>
                                    Refreshing latest backend details...
                                </div>
                            )}

                            {/* Guest & Room Grid */}
                            <div className="room-type-details-grid">
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Primary Guest</span>
                                    <span className="room-type-detail-val">{getBookingCustomerName(viewingBooking)}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Contact Phone</span>
                                    <span className="room-type-detail-val">{getBookingCustomerPhone(viewingBooking) || '—'}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Guest Email</span>
                                    <span className="room-type-detail-val">{getBookingCustomerEmail(viewingBooking) || '—'}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Customer ID</span>
                                    <span className="room-type-detail-val">#{getBookingCustomerId(viewingBooking) || '—'}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Booking Source</span>
                                    <span className="room-type-detail-val" style={{ fontWeight: 600 }}>
                                        {viewingBooking.booking_source === 'admin_manual' ? '🏢 Walk-In (Admin Manual)' : '🌐 Online (Customer Portal)'}
                                    </span>
                                </div>

                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Room Number</span>
                                    <span className="room-type-detail-val" style={{ fontWeight: 700, color: 'var(--gold-800)' }}>
                                        Room {getBookingRoomNumber(viewingBooking)}
                                    </span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Room Type</span>
                                    <span className="room-type-detail-val">{getBookingRoomType(viewingBooking)}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Lodge / Property</span>
                                    <span className="room-type-detail-val">{viewingBooking.lodge_name || 'SM Grand Lodge'}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Check-In Date</span>
                                    <span className="room-type-detail-val" style={{ color: '#047857', fontWeight: 700 }}>
                                        📅 {viewingBooking.check_in_date}
                                    </span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Check-Out Date</span>
                                    <span className="room-type-detail-val" style={{ color: '#b91c1c', fontWeight: 700 }}>
                                        📅 {viewingBooking.check_out_date}
                                    </span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Stay Duration</span>
                                    <span className="room-type-detail-val">{getBookingNights(viewingBooking)} Night(s)</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Guests Count</span>
                                    <span className="room-type-detail-val">
                                        {getBookingGuests(viewingBooking)}
                                    </span>
                                </div>

                                {/* Special Requests */}
                                {getBookingSpecialRequests(viewingBooking) && (
                                    <div className="room-type-detail-item full-width">
                                        <span className="room-type-detail-label">Guest Special Requests</span>
                                        <p className="room-type-detail-text">
                                            {getBookingSpecialRequests(viewingBooking)}
                                        </p>
                                    </div>
                                )}

                                {/* Cancellation Details (When Cancelled) */}
                                {viewingBooking.booking_status === 'cancelled' && (
                                    <div className="room-type-detail-item full-width" style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '12px 14px' }}>
                                        <span className="room-type-detail-label" style={{ color: '#991b1b', fontWeight: 700 }}>
                                            Cancellation Reason
                                        </span>
                                        <p className="room-type-detail-text" style={{ color: '#b91c1c', margin: '4px 0 0 0' }}>
                                            {viewingBooking.cancellation_reason || 'No cancellation reason provided.'}
                                        </p>
                                    </div>
                                )}

                                {/* Attached Food Packages & Meals */}
                                {viewingBooking.food_packages && viewingBooking.food_packages.length > 0 && (
                                    <div className="room-type-detail-item full-width">
                                        <span className="room-type-detail-label">Bundled Food Packages ({viewingBooking.food_packages.length})</span>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))', gap: '8px', marginTop: '6px' }}>
                                            {viewingBooking.food_packages.map((pkg, i) => (
                                                <div
                                                    key={i}
                                                    style={{
                                                        padding: '8px 12px',
                                                        backgroundColor: '#faf7f2',
                                                        border: '1px solid rgba(212, 160, 23, 0.25)',
                                                        borderRadius: '8px',
                                                        display: 'flex',
                                                        justifyContent: 'space-between',
                                                        alignItems: 'center',
                                                    }}
                                                >
                                                    <div>
                                                        <span style={{ fontWeight: 600, fontSize: '0.86rem', display: 'block' }}>
                                                            {pkg.package_name || pkg.name}
                                                        </span>
                                                        <span style={{ fontSize: '0.74rem', color: '#78716c', textTransform: 'capitalize' }}>
                                                            {pkg.meal_type}
                                                        </span>
                                                    </div>
                                                    <span style={{ fontWeight: 700, color: 'var(--gold-800)', fontSize: '0.84rem' }}>
                                                        ×{pkg.quantity || 1}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Attached Individual Food Items */}
                                {viewingBooking.food_items && viewingBooking.food_items.length > 0 && (
                                    <div className="room-type-detail-item full-width">
                                        <span className="room-type-detail-label">Ordered Menu Dishes ({viewingBooking.food_items.length})</span>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 180px), 1fr))', gap: '8px', marginTop: '6px' }}>
                                            {viewingBooking.food_items.map((fi, i) => (
                                                <div
                                                    key={i}
                                                    style={{
                                                        padding: '8px 12px',
                                                        backgroundColor: '#f8fafc',
                                                        border: '1px solid #cbd5e1',
                                                        borderRadius: '8px',
                                                        display: 'flex',
                                                        justifyContent: 'space-between',
                                                        alignItems: 'center',
                                                    }}
                                                >
                                                    <span style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                                                        {fi.name || fi.food_item_name}
                                                    </span>
                                                    <span style={{ fontWeight: 700, color: '#475569', fontSize: '0.84rem' }}>
                                                        ×{fi.quantity || 1}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Payment Breakdown & Transactions */}
                                <div className="room-type-detail-item full-width" style={{ borderTop: '1px solid rgba(40, 30, 20, 0.1)', paddingTop: '16px', marginTop: '8px' }}>
                                    {(() => {
                                        const totalAmt = Number(viewingBooking.pricing?.total_amount ?? viewingBooking.total_amount ?? getBookingTotalAmount(viewingBooking));
                                        const amtReceived = Number(viewingBooking.pricing?.amount_received ?? viewingBooking.amount_received ?? getBookingPaidAmount(viewingBooking));
                                        const balAmt = Number(viewingBooking.pricing?.balance_amount ?? viewingBooking.balance_amount ?? getBookingBalanceAmount(viewingBooking));
                                        const payMethod = viewingBooking.pricing?.manual_payment_method || viewingBooking.manual_payment_method;
                                        const discAmt = Number(viewingBooking.pricing?.discount_amount ?? viewingBooking.discount_amount ?? 0);
                                        const discReason = viewingBooking.pricing?.discount_reason || viewingBooking.discount_reason;
                                        const grossAmt = Number(viewingBooking.pricing?.gross_room_amount ?? viewingBooking.gross_room_amount ?? 0);
                                        const taxableAmt = Number(viewingBooking.pricing?.room_subtotal ?? viewingBooking.room_subtotal ?? 0);
                                        const gstAmt = Number(viewingBooking.pricing?.gst_amount ?? viewingBooking.gst_amount ?? 0);
                                        const gstRate = Number(viewingBooking.pricing?.gst_rate ?? viewingBooking.gst_rate ?? 0);
                                        const discountType = viewingBooking.pricing?.discount_type ?? viewingBooking.discount_type;

                                        return (
                                            <>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                                                    <span className="room-type-detail-label" style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0 }}>
                                                        💳 Payment & Commercial Breakdown
                                                    </span>
                                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                                        <span style={{ fontSize: '0.85rem', color: '#78716c' }}>Status:</span>
                                                        {renderPaymentStatusBadge(viewingBooking.payment_status)}
                                                    </div>
                                                </div>

                                                {/* Commercial Details Summary */}
                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 130px), 1fr))', gap: '10px', marginBottom: '14px', padding: '12px', backgroundColor: '#faf7f2', borderRadius: '8px', border: '1px solid rgba(212, 160, 23, 0.2)' }}>
                                                    <div>
                                                        <span style={{ fontSize: '0.74rem', color: '#78716c', display: 'block' }}>Total Amount</span>
                                                        <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--gold-800)' }}>
                                                            ₹{totalAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span style={{ fontSize: '0.74rem', color: '#78716c', display: 'block' }}>Amount Received</span>
                                                        <span style={{ fontWeight: 700, fontSize: '1rem', color: '#059669' }}>
                                                            ₹{amtReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span style={{ fontSize: '0.74rem', color: '#78716c', display: 'block' }}>Outstanding Balance</span>
                                                        <span style={{ fontWeight: 700, fontSize: '1rem', color: balAmt > 0 ? '#b45309' : '#059669' }}>
                                                            ₹{balAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span style={{ fontSize: '0.74rem', color: '#78716c', display: 'block' }}>Payment Method</span>
                                                        <span style={{ fontWeight: 600, fontSize: '0.88rem', textTransform: 'capitalize' }}>
                                                            {payMethod || (viewingBooking.payments?.length > 0 ? 'Online Gateway' : '—')}
                                                        </span>
                                                    </div>
                                                    {discAmt > 0 && (
                                                        <div>
                                                            <span style={{ fontSize: '0.74rem', color: '#78716c', display: 'block' }}>
                                                                Discount{discountType ? ` (${discountType})` : ''}
                                                            </span>
                                                            <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#047857' }}>
                                                                -₹{discAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                            </span>
                                                            {discReason && (
                                                                <span style={{ fontSize: '0.72rem', color: '#78716c', display: 'block' }}>({discReason})</span>
                                                            )}
                                                        </div>
                                                    )}
                                                    {viewingBooking.manual_room_amount && (
                                                        <div>
                                                            <span style={{ fontSize: '0.74rem', color: '#78716c', display: 'block' }}>Negotiated Tariff Override</span>
                                                            <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                                                                ₹{Number(viewingBooking.manual_room_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px', marginBottom: '14px', fontSize: '0.82rem' }}>
                                                    {grossAmt > 0 && <span>Original tariff: <strong>₹{grossAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>}
                                                    <span>Taxable subtotal: <strong>₹{taxableAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>
                                                    <span>GST ({gstRate}%): <strong>₹{gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>
                                                </div>

                                                {/* Gateway Transactions */}
                                                <div style={{ marginTop: '10px' }}>
                                                    <div style={{ marginBottom: '8px', fontSize: '0.8rem', fontWeight: 700, color: '#57534e', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                                                        Gateway Transactions
                                                    </div>
                                                    {viewingBooking.payments && viewingBooking.payments.length > 0 ? (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                            {viewingBooking.payments.map((pmt, idx) => (
                                                                <div key={idx} className="booking-ledger-item">
                                                                    <div>
                                                                        <span className="booking-ledger-title">
                                                                            {pmt.payment_gateway ? pmt.payment_gateway.toUpperCase() : 'PAYMENT'} {pmt.razorpay_payment_id ? `(${pmt.razorpay_payment_id})` : ''}
                                                                        </span>
                                                                        <div className="booking-ledger-sub">
                                                                            Method: {pmt.payment_method || 'Online'} • Paid at: {pmt.paid_at || pmt.created_at || '—'}
                                                                        </div>
                                                                    </div>
                                                                    <div style={{ textAlign: 'right' }}>
                                                                        <span className="booking-ledger-amount">
                                                                            ₹{Number(pmt.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                                        </span>
                                                                        <span className="booking-ledger-status">
                                                                            {pmt.payment_status}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div style={{ padding: '12px 14px', backgroundColor: '#faf7f2', borderRadius: '6px', border: '1px dashed rgba(40, 30, 20, 0.15)', color: '#78716c', fontSize: '0.84rem' }}>
                                                            No gateway payment transactions recorded.
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        );
                                    })()}
                                </div>

                                {/* Booking Activity Timeline Section */}
                                <div className="room-type-detail-item full-width" style={{ borderTop: '1px solid rgba(40, 30, 20, 0.1)', paddingTop: '16px', marginTop: '8px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span className="room-type-detail-label" style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <span>📋</span> Booking Activity Timeline
                                            </span>
                                            {sortedActivityLogs.length > 0 && (
                                                <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', backgroundColor: 'rgba(212, 160, 23, 0.15)', color: '#855d08' }}>
                                                    {sortedActivityLogs.length} Event{sortedActivityLogs.length !== 1 ? 's' : ''}
                                                </span>
                                            )}
                                        </div>
                                        <span style={{ fontSize: '0.74rem', color: '#78716c' }}>
                                            Chronological • Newest activity first
                                        </span>
                                    </div>

                                    {sortedActivityLogs.length > 0 ? (
                                        <div className="booking-timeline" style={{ position: 'relative', paddingLeft: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                            {/* Vertical timeline connector */}
                                            <div style={{ position: 'absolute', left: '7px', top: '10px', bottom: '10px', width: '2px', backgroundColor: 'rgba(212, 160, 23, 0.3)' }} />

                                            {sortedActivityLogs.map((log, index) => {
                                                const meta = getActivityMeta(log.action);
                                                const parsedDesc = parseActivityDescription(log.description);
                                                return (
                                                    <div key={log.id || index} style={{ position: 'relative' }}>
                                                        {/* Timeline Marker Dot */}
                                                        <div
                                                            style={{
                                                                position: 'absolute',
                                                                left: '-22px',
                                                                top: '3px',
                                                                width: '16px',
                                                                height: '16px',
                                                                borderRadius: '50%',
                                                                backgroundColor: meta.bgColor,
                                                                border: `2px solid ${meta.borderColor}`,
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'center',
                                                                fontSize: '0.62rem',
                                                                color: meta.textColor,
                                                                zIndex: 1,
                                                            }}
                                                        >
                                                            {meta.icon}
                                                        </div>

                                                        {/* Activity Entry Card */}
                                                        <div
                                                            style={{
                                                                backgroundColor: '#faf7f2',
                                                                border: '1px solid rgba(40, 30, 20, 0.08)',
                                                                borderRadius: '8px',
                                                                padding: '10px 14px',
                                                            }}
                                                        >
                                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '6px', marginBottom: '4px' }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                                                    <span
                                                                        style={{
                                                                            fontSize: '0.72rem',
                                                                            fontWeight: 700,
                                                                            padding: '2px 8px',
                                                                            borderRadius: '6px',
                                                                            backgroundColor: meta.badgeBg,
                                                                            color: meta.badgeColor,
                                                                            textTransform: 'uppercase',
                                                                            letterSpacing: '0.3px',
                                                                        }}
                                                                    >
                                                                        {meta.label}
                                                                    </span>
                                                                    {log.performed_by?.name && (
                                                                        <span style={{ fontSize: '0.78rem', color: '#57534e', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                                            <span style={{ color: '#a8a29e' }}>by</span>
                                                                            <strong>{log.performed_by.name}</strong>
                                                                            {log.performed_by.email && (
                                                                                <span style={{ fontSize: '0.72rem', color: '#78716c' }}>({log.performed_by.email})</span>
                                                                            )}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <span style={{ fontSize: '0.74rem', color: '#78716c', fontWeight: 500, whiteSpace: 'nowrap' }}>
                                                                    🕒 {formatDateTime(log.created_at)}
                                                                </span>
                                                            </div>

                                                            {/* Activity Description Text */}
                                                            {parsedDesc.text && (
                                                                <p style={{ margin: '4px 0 0 0', fontSize: '0.84rem', color: '#292524', lineHeight: 1.45 }}>
                                                                    {parsedDesc.text}
                                                                </p>
                                                            )}

                                                            {/* Additional structured metadata if present */}
                                                            {parsedDesc.details && Object.keys(parsedDesc.details).length > 0 && (
                                                                <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '8px', padding: '6px 10px', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid rgba(40, 30, 20, 0.06)', fontSize: '0.76rem' }}>
                                                                    {Object.entries(parsedDesc.details).map(([key, val]) => (
                                                                        <span key={key} style={{ color: '#44403c' }}>
                                                                            <strong style={{ textTransform: 'capitalize' }}>{key.replace(/_/g, ' ')}:</strong>{' '}
                                                                            {typeof val === 'number' && key.toLowerCase().includes('amount') ? `₹${val.toLocaleString('en-IN')}` : String(val)}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div style={{ padding: '14px', textAlign: 'center', backgroundColor: '#faf7f2', borderRadius: '8px', border: '1px dashed rgba(212, 160, 23, 0.3)', color: '#78716c', fontSize: '0.84rem' }}>
                                            <span>📜</span> No activity history recorded for this reservation.
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="admin-modal__footer" style={{ justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', flex: '1 1 auto' }}>
                                {viewingBooking.booking_source === 'admin_manual'
                                    && ['confirmed', 'checked_in', 'checked_out'].includes(viewingBooking.booking_status) && (
                                    <>
                                        <button
                                            type="button"
                                            className="admin-secondary-btn"
                                            onClick={() => openBookingInvoice(viewingBooking.id)}
                                        >
                                            Print / View Invoice
                                        </button>
                                        <button
                                            type="button"
                                            className="admin-secondary-btn"
                                            onClick={() => openBookingInvoice(viewingBooking.id, true)}
                                        >
                                            Download Invoice
                                        </button>
                                    </>
                                )}

                                {/* Collect Balance Action (When Walk-in with balance due) */}
                                {canCollectPayment(viewingBooking) && (
                                    <button
                                        type="button"
                                        className="admin-primary-btn"
                                        style={{ backgroundColor: '#059669', borderColor: '#059669' }}
                                        onClick={() => {
                                            setViewModalOpen(false);
                                            handleOpenCollectModal(viewingBooking);
                                        }}
                                    >
                                        Collect Balance
                                    </button>
                                )}

                                {/* Issue Refund Action (When Cancelled with prior payment) */}
                                {canRefundBooking(viewingBooking) && (
                                    <button
                                        type="button"
                                        className="admin-primary-btn"
                                        style={{ backgroundColor: '#d97706', borderColor: '#d97706' }}
                                        onClick={() => {
                                            setViewModalOpen(false);
                                            handleOpenRefundModal(viewingBooking);
                                        }}
                                    >
                                        Issue Refund
                                    </button>
                                )}

                                {/* Check In Action */}
                                {viewingBooking.booking_status === 'confirmed' && (
                                    <button
                                        type="button"
                                        className="admin-primary-btn"
                                        style={{ backgroundColor: '#10b981', borderColor: '#10b981' }}
                                        onClick={() => handleOpenCheckIn(viewingBooking)}
                                    >
                                        Check In Guest
                                    </button>
                                )}

                                {/* Check Out Action */}
                                {viewingBooking.booking_status === 'checked_in' && (
                                    <button
                                        type="button"
                                        className="admin-primary-btn"
                                        style={{ backgroundColor: '#2563eb', borderColor: '#2563eb' }}
                                        onClick={() => handleOpenCheckOut(viewingBooking)}
                                    >
                                        Check Out Guest
                                    </button>
                                )}

                                {/* Cancel Action (Contextual only when backend status allows) */}
                                {isBookingCancellable(viewingBooking) && (
                                    <button
                                        type="button"
                                        className="admin-danger-btn"
                                        onClick={() => handleOpenCancel(viewingBooking)}
                                    >
                                        Cancel Reservation
                                    </button>
                                )}
                            </div>

                            <button
                                type="button"
                                className="admin-secondary-btn"
                                onClick={() => setViewModalOpen(false)}
                            >
                                Close Details
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── CHECK-IN CONFIRMATION MODAL ─── */}
            {checkInModalOpen && checkInBooking && (
                <div className="admin-modal-overlay" onClick={() => setCheckInModalOpen(false)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">Confirm Guest Check-In</h3>
                                <p className="admin-modal__subtitle">
                                    Transition booking status to Active / Checked-In.
                                </p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => setCheckInModalOpen(false)}
                                aria-label="Close dialog"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="admin-modal__body">
                            <div style={{ padding: '16px', backgroundColor: '#ecfdf5', borderRadius: '8px', border: '1px solid #a7f3d0' }}>
                                <p style={{ margin: 0, color: '#065f46', fontSize: '0.9rem', lineHeight: '1.5' }}>
                                    Are you sure you want to mark guest <strong>"{getBookingCustomerName(checkInBooking)}"</strong> as <strong>Checked In</strong> for <strong>Room {getBookingRoomNumber(checkInBooking)}</strong> (Ref: {checkInBooking.booking_reference || `#${checkInBooking.id}`})?
                                </p>
                            </div>
                        </div>

                        <div className="admin-modal__footer">
                            <button
                                type="button"
                                className="admin-secondary-btn"
                                onClick={() => setCheckInModalOpen(false)}
                                disabled={isSubmittingAction}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="admin-primary-btn"
                                style={{ backgroundColor: '#10b981', borderColor: '#10b981' }}
                                onClick={handleConfirmCheckIn}
                                disabled={isSubmittingAction}
                            >
                                {isSubmittingAction ? 'Processing...' : 'Yes, Check In Guest'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── CHECK-OUT CONFIRMATION MODAL ─── */}
            {checkOutModalOpen && checkOutBooking && (
                <div className="admin-modal-overlay" onClick={() => setCheckOutModalOpen(false)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">Confirm Guest Check-Out</h3>
                                <p className="admin-modal__subtitle">
                                    Finalize stay and mark room ready for turnover.
                                </p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => setCheckOutModalOpen(false)}
                                aria-label="Close dialog"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="admin-modal__body">
                            <div style={{ padding: '16px', backgroundColor: '#eff6ff', borderRadius: '8px', border: '1px solid #bfdbfe' }}>
                                <p style={{ margin: 0, color: '#1e40af', fontSize: '0.9rem', lineHeight: '1.5' }}>
                                    Are you sure you want to complete check-out for <strong>"{getBookingCustomerName(checkOutBooking)}"</strong> from <strong>Room {getBookingRoomNumber(checkOutBooking)}</strong> (Ref: {checkOutBooking.booking_reference || `#${checkOutBooking.id}`})?
                                </p>
                            </div>
                        </div>

                        <div className="admin-modal__footer">
                            <button
                                type="button"
                                className="admin-secondary-btn"
                                onClick={() => setCheckOutModalOpen(false)}
                                disabled={isSubmittingAction}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="admin-primary-btn"
                                style={{ backgroundColor: '#2563eb', borderColor: '#2563eb' }}
                                onClick={handleConfirmCheckOut}
                                disabled={isSubmittingAction}
                            >
                                {isSubmittingAction ? 'Processing...' : 'Yes, Complete Check-Out'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── CANCEL RESERVATION MODAL ─── */}
            {cancelModalOpen && cancellingBooking && (
                <div className="admin-modal-overlay" onClick={() => !isSubmittingAction && setCancelModalOpen(false)}>
                    <div className="admin-modal admin-modal--danger" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <div className="admin-modal__danger-icon">
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="10" />
                                        <line x1="12" y1="8" x2="12" y2="12" />
                                        <line x1="12" y1="16" x2="12.01" y2="16" />
                                    </svg>
                                </div>
                                <h3 className="admin-modal__title">Cancel Reservation?</h3>
                                <p className="admin-modal__subtitle">
                                    This action will cancel the booking and mark it as cancelled.
                                </p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => !isSubmittingAction && setCancelModalOpen(false)}
                                aria-label="Close dialog"
                                disabled={isSubmittingAction}
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleConfirmCancel}>
                            <div className="admin-modal__body">
                                <div className="delete-warning-box">
                                    <p>
                                        Are you sure you want to cancel booking <strong>{cancellingBooking.booking_reference || `#${cancellingBooking.id}`}</strong> for guest <strong>"{getBookingCustomerName(cancellingBooking)}"</strong> (Check-in: {cancellingBooking.check_in_date})?
                                    </p>
                                </div>

                                {cancelError && (
                                    <div style={{ marginTop: '14px', padding: '10px 14px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#b91c1c', fontSize: '0.86rem' }}>
                                        <strong>Cancellation Failed:</strong> {cancelError}
                                    </div>
                                )}

                                <div className="admin-form-group" style={{ marginTop: '16px' }}>
                                    <label className="admin-form-label" htmlFor="cancel-reason-input">
                                        Reason for Cancellation <span style={{ color: '#dc2626' }}>*</span>
                                    </label>
                                    <textarea
                                        id="cancel-reason-input"
                                        className="admin-form-textarea"
                                        rows={3}
                                        placeholder="e.g. Guest requested cancellation, travel schedule changed..."
                                        value={cancelReason}
                                        onChange={(e) => {
                                            setCancelReason(e.target.value);
                                            if (cancelError) setCancelError('');
                                        }}
                                        maxLength={1000}
                                        disabled={isSubmittingAction}
                                        required
                                    />
                                    <span style={{ fontSize: '0.75rem', color: '#78716c', display: 'block', marginTop: '4px' }}>
                                        Provide at least 3 characters.
                                    </span>
                                </div>
                            </div>

                            <div className="admin-modal__footer">
                                <button
                                    type="button"
                                    className="admin-secondary-btn"
                                    onClick={() => setCancelModalOpen(false)}
                                    disabled={isSubmittingAction}
                                >
                                    Don't Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="admin-danger-btn"
                                    disabled={isSubmittingAction}
                                >
                                    {isSubmittingAction ? 'Cancelling...' : 'Yes, Cancel Reservation'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ─── WALK-IN BOOKING MODAL (/booking/admin_create.php) ─── */}
            {walkInModalOpen && (
                <div className="admin-modal-overlay" onClick={() => !isSubmittingWalkIn && setWalkInModalOpen(false)}>
                    <div
                        className="admin-modal admin-modal--large"
                        onClick={(e) => e.stopPropagation()}
                        role="dialog"
                        aria-modal="true"
                        style={{ maxWidth: '820px' }}
                    >
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">Create Walk-in Reservation</h3>
                                <p className="admin-modal__subtitle">
                                    Direct admin counter booking with custom tariff overrides and instant payment collection.
                                </p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => !isSubmittingWalkIn && setWalkInModalOpen(false)}
                                aria-label="Close dialog"
                                disabled={isSubmittingWalkIn}
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleSubmitWalkIn}>
                            <div className="admin-modal__body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                                {walkInError && (
                                    <div style={{ marginBottom: '16px', padding: '10px 14px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#b91c1c', fontSize: '0.86rem' }}>
                                        <strong>Booking Error:</strong> {walkInError}
                                    </div>
                                )}

                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '14px' }}>
                                    {/* Guest Name */}
                                    <div className="admin-form-group">
                                        <label className="admin-form-label">
                                            Guest Full Name <span style={{ color: '#dc2626' }}>*</span>
                                        </label>
                                        <input
                                            type="text"
                                            className="admin-form-input"
                                            placeholder="e.g. Ramesh Kumar"
                                            value={walkInForm.customer_name}
                                            onChange={(e) => setWalkInForm({ ...walkInForm, customer_name: e.target.value })}
                                            required
                                            minLength={2}
                                            maxLength={150}
                                        />
                                    </div>

                                    {/* Guest Phone */}
                                    <div className="admin-form-group">
                                        <label className="admin-form-label">
                                            10-Digit Mobile Phone <span style={{ color: '#dc2626' }}>*</span>
                                        </label>
                                        <input
                                            type="tel"
                                            className="admin-form-input"
                                            placeholder="e.g. 9876543210"
                                            value={walkInForm.customer_phone}
                                            onChange={(e) => setWalkInForm({ ...walkInForm, customer_phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                                            required
                                        />
                                    </div>

                                    {/* Guest Email */}
                                    <div className="admin-form-group">
                                        <label className="admin-form-label">
                                            Email Address <span style={{ fontSize: '0.75rem', color: '#78716c' }}>(Optional)</span>
                                        </label>
                                        <input
                                            type="email"
                                            className="admin-form-input"
                                            placeholder="e.g. guest@example.com"
                                            value={walkInForm.customer_email}
                                            onChange={(e) => setWalkInForm({ ...walkInForm, customer_email: e.target.value })}
                                            maxLength={150}
                                        />
                                    </div>

                                    {/* Total Guests */}
                                    <div className="admin-form-group">
                                        <label className="admin-form-label">
                                            Total Guests <span style={{ color: '#dc2626' }}>*</span>
                                        </label>
                                        <input
                                            type="number"
                                            min="1"
                                            max="1000"
                                            className="admin-form-input"
                                            value={walkInForm.total_guests ?? ''}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                if (val === '') {
                                                    setWalkInForm((prev) => ({ ...prev, total_guests: '' }));
                                                } else {
                                                    const parsed = parseInt(val, 10);
                                                    if (!isNaN(parsed)) {
                                                        setWalkInForm((prev) => ({ ...prev, total_guests: Math.min(1000, Math.max(0, parsed)) }));
                                                    }
                                                }
                                            }}
                                            onBlur={(e) => {
                                                const parsed = parseInt(e.target.value, 10);
                                                setWalkInForm((prev) => ({
                                                    ...prev,
                                                    total_guests: (!isNaN(parsed) && parsed >= 1) ? Math.min(1000, parsed) : 1
                                                }));
                                            }}
                                            required
                                        />
                                    </div>

                                    {/* Check-in Date */}
                                    <div className="admin-form-group">
                                        <label className="admin-form-label">
                                            Check-in Date <span style={{ color: '#dc2626' }}>*</span>
                                        </label>
                                        <input
                                            type="date"
                                            className="admin-form-input"
                                            value={walkInForm.check_in_date}
                                            min={new Date().toLocaleDateString('en-CA')}
                                            onChange={(e) => {
                                                const newIn = e.target.value;
                                                setWalkInForm((prev) => ({
                                                    ...prev,
                                                    check_in_date: newIn,
                                                    check_out_date: prev.check_out_date && prev.check_out_date <= newIn
                                                        ? new Date(new Date(newIn).getTime() + 86400000).toLocaleDateString('en-CA')
                                                        : prev.check_out_date,
                                                }));
                                            }}
                                            required
                                        />
                                    </div>

                                    {/* Check-out Date */}
                                    <div className="admin-form-group">
                                        <label className="admin-form-label">
                                            Check-out Date <span style={{ color: '#dc2626' }}>*</span>
                                        </label>
                                        <input
                                            type="date"
                                            className="admin-form-input"
                                            value={walkInForm.check_out_date}
                                            min={walkInForm.check_in_date || new Date().toLocaleDateString('en-CA')}
                                            onChange={(e) => setWalkInForm({ ...walkInForm, check_out_date: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>

                                {/* Room Selection */}
                                <div className="admin-form-group" style={{ marginTop: '16px' }}>
                                    <label className="admin-form-label">
                                        Select Rooms <span style={{ color: '#dc2626' }}>*</span> (Selected: {walkInForm.selected_room_ids.length})
                                    </label>
                                    {isLoadingRooms ? (
                                        <div style={{ padding: '16px', textAlign: 'center', color: '#78716c', fontSize: '0.86rem' }}>
                                            Loading rooms list...
                                        </div>
                                    ) : availableRooms.length === 0 ? (
                                        <div style={{ padding: '12px', backgroundColor: '#fef3c7', borderRadius: '8px', color: '#92400e', fontSize: '0.86rem' }}>
                                            No rooms found in the property catalog.
                                        </div>
                                    ) : (
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 140px), 1fr))', gap: '8px', maxHeight: '180px', overflowY: 'auto', padding: '8px', border: '1px solid rgba(40, 30, 20, 0.15)', borderRadius: '8px' }}>
                                            {availableRooms.map((rm) => {
                                                const isSelected = walkInForm.selected_room_ids.includes(rm.id);
                                                return (
                                                    <label
                                                        key={rm.id}
                                                        style={{
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            gap: '8px',
                                                            padding: '6px 10px',
                                                            borderRadius: '6px',
                                                            backgroundColor: isSelected ? 'rgba(212, 160, 23, 0.12)' : '#ffffff',
                                                            border: isSelected ? '1px solid #d4a017' : '1px solid rgba(40, 30, 20, 0.1)',
                                                            cursor: 'pointer',
                                                            fontSize: '0.82rem',
                                                        }}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={isSelected}
                                                            onChange={() => handleRoomSelectionToggle(rm.id)}
                                                        />
                                                        <div>
                                                            <strong style={{ display: 'block' }}>Room {rm.room_number || rm.name}</strong>
                                                            <span style={{ fontSize: '0.72rem', color: '#78716c' }}>
                                                                ₹{Number(rm.price_per_night || 0)} / night
                                                            </span>
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                {/* Optional Food Packages & Dining Dishes Section */}
                                <div style={{ marginTop: '18px', padding: '16px', backgroundColor: '#faf7f2', borderRadius: '10px', border: '1px solid rgba(212, 160, 23, 0.25)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                                        <div>
                                            <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#1a1612', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <span>🍽️</span> Food Packages & Dining Dishes <span style={{ fontSize: '0.75rem', fontWeight: 500, color: '#78716c' }}>(Optional)</span>
                                            </h4>
                                            <p style={{ margin: '3px 0 0 0', fontSize: '0.78rem', color: '#78716c' }}>
                                                Add room food packages or individual kitchen dishes to accompany this walk-in booking.
                                            </p>
                                        </div>
                                        {(walkInForm.selected_packages?.length > 0 || walkInForm.selected_food_items?.length > 0) && (
                                            <span style={{ fontSize: '0.76rem', fontWeight: 600, padding: '3px 9px', borderRadius: '12px', backgroundColor: 'rgba(212, 160, 23, 0.2)', color: '#855d08' }}>
                                                {walkInForm.selected_packages.length} Package{walkInForm.selected_packages.length !== 1 ? 's' : ''} • {walkInForm.selected_food_items.length} Dish{walkInForm.selected_food_items.length !== 1 ? 'es' : ''}
                                            </span>
                                        )}
                                    </div>

                                    {isLoadingFood && (
                                        <div style={{ padding: '12px', textAlign: 'center', fontSize: '0.82rem', color: '#78716c' }}>
                                            Loading food menu and package options...
                                        </div>
                                    )}

                                    {foodLoadingError && (
                                        <div style={{ padding: '8px 12px', marginBottom: '10px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#b91c1c', fontSize: '0.8rem' }}>
                                            {foodLoadingError}
                                        </div>
                                    )}

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: '14px', marginTop: '10px' }}>
                                        {/* Sub-section A: Room Food Packages */}
                                        <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid rgba(40, 30, 20, 0.1)', padding: '12px' }}>
                                            <label className="admin-form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                                <span>🍱 Room Food Packages</span>
                                                <span style={{ fontSize: '0.72rem', color: '#78716c' }}>({walkInForm.selected_packages.length} added)</span>
                                            </label>
                                            <Select
                                                styles={reactSelectStyles}
                                                options={packageSelectOptions}
                                                placeholder="Select or search package..."
                                                isClearable
                                                value={null}
                                                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                                                menuPosition="fixed"
                                                onChange={(opt) => {
                                                    if (opt && opt.raw) {
                                                        handleAddPackage(opt.raw);
                                                    }
                                                }}
                                                noOptionsMessage={() => isLoadingFood ? 'Loading packages...' : 'No active food packages found'}
                                            />

                                            {/* Selected Packages List */}
                                            {walkInForm.selected_packages.length > 0 ? (
                                                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
                                                    {walkInForm.selected_packages.map((pkg) => (
                                                        <div
                                                            key={pkg.package_id}
                                                            style={{
                                                                padding: '8px 10px',
                                                                backgroundColor: '#faf7f2',
                                                                border: '1px solid rgba(212, 160, 23, 0.25)',
                                                                borderRadius: '6px',
                                                                fontSize: '0.82rem',
                                                            }}
                                                        >
                                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                                                <div>
                                                                    <strong style={{ color: '#1a1612' }}>{pkg.name}</strong>
                                                                    <span style={{ marginLeft: '6px', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', backgroundColor: 'rgba(212, 160, 23, 0.15)', color: '#855d08', textTransform: 'capitalize' }}>
                                                                        {pkg.meal_type}
                                                                    </span>
                                                                    {Number(pkg.price) > 0 && (
                                                                        <span style={{ marginLeft: '6px', fontSize: '0.72rem', color: '#78716c' }}>
                                                                            ₹{Number(pkg.price)}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRemovePackage(pkg.package_id)}
                                                                    style={{
                                                                        background: 'none',
                                                                        border: 'none',
                                                                        color: '#dc2626',
                                                                        cursor: 'pointer',
                                                                        fontSize: '0.9rem',
                                                                        padding: '0 4px',
                                                                        lineHeight: 1,
                                                                    }}
                                                                    title="Remove package"
                                                                >
                                                                    ✕
                                                                </button>
                                                            </div>

                                                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                                    <span style={{ fontSize: '0.75rem', color: '#78716c' }}>Qty:</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleUpdatePackageQuantity(pkg.package_id, Number(pkg.quantity) - 1)}
                                                                        disabled={Number(pkg.quantity) <= 1}
                                                                        style={{ width: '22px', height: '22px', border: '1px solid #d1d5db', borderRadius: '4px', background: '#fff', cursor: 'pointer', fontSize: '0.8rem', lineHeight: 1 }}
                                                                    >
                                                                        -
                                                                    </button>
                                                                    <input
                                                                        type="number"
                                                                        min="1"
                                                                        max="1000"
                                                                        value={pkg.quantity}
                                                                        onChange={(e) => handleUpdatePackageQuantity(pkg.package_id, e.target.value)}
                                                                        style={{ width: '42px', textAlign: 'center', padding: '2px', border: '1px solid #d1d5db', borderRadius: '4px', fontSize: '0.8rem' }}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleUpdatePackageQuantity(pkg.package_id, Number(pkg.quantity) + 1)}
                                                                        disabled={Number(pkg.quantity) >= 1000}
                                                                        style={{ width: '22px', height: '22px', border: '1px solid #d1d5db', borderRadius: '4px', background: '#fff', cursor: 'pointer', fontSize: '0.8rem', lineHeight: 1 }}
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                                <input
                                                                    type="text"
                                                                    placeholder="Package notes / preferences..."
                                                                    value={pkg.notes || ''}
                                                                    onChange={(e) => handleUpdatePackageNotes(pkg.package_id, e.target.value)}
                                                                    maxLength={2000}
                                                                    style={{ flex: 1, minWidth: '120px', padding: '3px 8px', border: '1px solid #d1d5db', borderRadius: '4px', fontSize: '0.78rem' }}
                                                                />
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div style={{ marginTop: '8px', padding: '8px', textAlign: 'center', fontSize: '0.76rem', color: '#a8a29e', backgroundColor: '#fcfbf9', borderRadius: '6px' }}>
                                                    No food packages selected.
                                                </div>
                                            )}
                                        </div>

                                        {/* Sub-section B: Individual Menu Dishes */}
                                        <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid rgba(40, 30, 20, 0.1)', padding: '12px' }}>
                                            <label className="admin-form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                                <span>🍲 Individual Menu Dishes</span>
                                                <span style={{ fontSize: '0.72rem', color: '#78716c' }}>({walkInForm.selected_food_items.length} added)</span>
                                            </label>
                                            <Select
                                                styles={reactSelectStyles}
                                                options={foodItemSelectOptions}
                                                placeholder="Select or search dish..."
                                                isClearable
                                                value={null}
                                                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                                                menuPosition="fixed"
                                                onChange={(opt) => {
                                                    if (opt && opt.raw) {
                                                        handleAddFoodItem(opt.raw);
                                                    }
                                                }}
                                                noOptionsMessage={() => isLoadingFood ? 'Loading dishes...' : 'No active dishes found'}
                                            />

                                            {/* Selected Items List */}
                                            {walkInForm.selected_food_items.length > 0 ? (
                                                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
                                                    {walkInForm.selected_food_items.map((fi) => (
                                                        <div
                                                            key={fi.food_item_id}
                                                            style={{
                                                                padding: '8px 10px',
                                                                backgroundColor: '#f8fafc',
                                                                border: '1px solid #e2e8f0',
                                                                borderRadius: '6px',
                                                                fontSize: '0.82rem',
                                                            }}
                                                        >
                                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                                                <div>
                                                                    <strong style={{ color: '#1a1612' }}>{fi.name}</strong>
                                                                    <span style={{ marginLeft: '6px', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', backgroundColor: fi.food_type === 'non_veg' ? '#fef2f2' : '#f0fdf4', color: fi.food_type === 'non_veg' ? '#dc2626' : '#16a34a' }}>
                                                                        {fi.food_type === 'non_veg' ? '🍗 Non-Veg' : '🌱 Veg'}
                                                                    </span>
                                                                    {fi.category_name && (
                                                                        <span style={{ marginLeft: '6px', fontSize: '0.72rem', color: '#78716c' }}>
                                                                            • {fi.category_name}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRemoveFoodItem(fi.food_item_id)}
                                                                    style={{
                                                                        background: 'none',
                                                                        border: 'none',
                                                                        color: '#dc2626',
                                                                        cursor: 'pointer',
                                                                        fontSize: '0.9rem',
                                                                        padding: '0 4px',
                                                                        lineHeight: 1,
                                                                    }}
                                                                    title="Remove dish"
                                                                >
                                                                    ✕
                                                                </button>
                                                            </div>

                                                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                                    <span style={{ fontSize: '0.75rem', color: '#78716c' }}>Qty:</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleUpdateFoodItemQuantity(fi.food_item_id, Number(fi.quantity) - 1)}
                                                                        disabled={Number(fi.quantity) <= 1}
                                                                        style={{ width: '22px', height: '22px', border: '1px solid #d1d5db', borderRadius: '4px', background: '#fff', cursor: 'pointer', fontSize: '0.8rem', lineHeight: 1 }}
                                                                    >
                                                                        -
                                                                    </button>
                                                                    <input
                                                                        type="number"
                                                                        min="1"
                                                                        max="1000"
                                                                        value={fi.quantity}
                                                                        onChange={(e) => handleUpdateFoodItemQuantity(fi.food_item_id, e.target.value)}
                                                                        style={{ width: '42px', textAlign: 'center', padding: '2px', border: '1px solid #d1d5db', borderRadius: '4px', fontSize: '0.8rem' }}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleUpdateFoodItemQuantity(fi.food_item_id, Number(fi.quantity) + 1)}
                                                                        disabled={Number(fi.quantity) >= 1000}
                                                                        style={{ width: '22px', height: '22px', border: '1px solid #d1d5db', borderRadius: '4px', background: '#fff', cursor: 'pointer', fontSize: '0.8rem', lineHeight: 1 }}
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                                <input
                                                                    type="text"
                                                                    placeholder="Preparation notes / instructions..."
                                                                    value={fi.notes || ''}
                                                                    onChange={(e) => handleUpdateFoodItemNotes(fi.food_item_id, e.target.value)}
                                                                    maxLength={2000}
                                                                    style={{ flex: 1, minWidth: '120px', padding: '3px 8px', border: '1px solid #d1d5db', borderRadius: '4px', fontSize: '0.78rem' }}
                                                                />
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div style={{ marginTop: '8px', padding: '8px', textAlign: 'center', fontSize: '0.76rem', color: '#a8a29e', backgroundColor: '#fcfbf9', borderRadius: '6px' }}>
                                                    No individual dishes selected.
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Commercials & Negotiated Tariff Section */}
                                <div style={{ marginTop: '18px', padding: '14px', backgroundColor: '#faf7f2', borderRadius: '8px', border: '1px solid rgba(212, 160, 23, 0.25)' }}>
                                    <h4 style={{ margin: '0 0 10px 0', fontSize: '0.92rem', color: '#1a1612', fontWeight: 700 }}>
                                        Negotiated Commercials & Tariff Override
                                    </h4>

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px' }}>
                                        {/* Negotiated Tariff Override */}
                                        <div className="admin-form-group">
                                            <label className="admin-form-label" title="Overrides total calculated room tariff for walk-in counter bargaining">
                                                Negotiated Room Tariff (₹ Override)
                                            </label>
                                            <input
                                                type="number"
                                                min="0.01"
                                                step="0.01"
                                                className="admin-form-input"
                                                placeholder="Leave empty for standard rate"
                                                value={walkInForm.manual_room_amount}
                                                onChange={(e) => setWalkInForm({ ...walkInForm, manual_room_amount: e.target.value })}
                                            />
                                            <span style={{ fontSize: '0.72rem', color: '#78716c' }}>
                                                Overrides standard night/room pricing calculation.
                                            </span>
                                        </div>

                                        {/* Discount Amount */}
                                        <div className="admin-form-group">
                                            <label className="admin-form-label">
                                                Counter Discount Amount (₹)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                className="admin-form-input"
                                                placeholder="0.00"
                                                value={walkInForm.discount_amount}
                                                onChange={(e) => setWalkInForm({ ...walkInForm, discount_amount: e.target.value })}
                                            />
                                        </div>

                                        {/* Discount Reason */}
                                        <div className="admin-form-group">
                                            <label className="admin-form-label">
                                                Discount Reason
                                            </label>
                                            <input
                                                type="text"
                                                className="admin-form-input"
                                                placeholder="e.g. VIP guest, corporate negotiation"
                                                value={walkInForm.discount_reason}
                                                onChange={(e) => setWalkInForm({ ...walkInForm, discount_reason: e.target.value })}
                                                maxLength={500}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Upfront Collection Section */}
                                <div style={{ marginTop: '14px', padding: '14px', backgroundColor: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                                    <h4 style={{ margin: '0 0 10px 0', fontSize: '0.92rem', color: '#166534', fontWeight: 700 }}>
                                        Upfront Payment Collection
                                    </h4>

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px' }}>
                                        {/* Amount Received */}
                                        <div className="admin-form-group">
                                            <label className="admin-form-label">
                                                Amount Received Now (₹)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                className="admin-form-input"
                                                placeholder="0.00 (or leave 0 for pay on checkout)"
                                                value={walkInForm.amount_received}
                                                onChange={(e) => setWalkInForm({ ...walkInForm, amount_received: e.target.value })}
                                            />
                                        </div>

                                        {/* Payment Method */}
                                        <div className="admin-form-group">
                                            <label className="admin-form-label">
                                                Payment Method {Number(walkInForm.amount_received) > 0 && <span style={{ color: '#dc2626' }}>*</span>}
                                            </label>
                                            <Select
                                                styles={reactSelectStyles}
                                                options={MANUAL_PAYMENT_METHODS}
                                                value={MANUAL_PAYMENT_METHODS.find((pm) => pm.value === walkInForm.payment_method) || MANUAL_PAYMENT_METHODS[0]}
                                                onChange={(selected) => setWalkInForm({ ...walkInForm, payment_method: selected ? selected.value : 'cash' })}
                                                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                                                menuPosition="fixed"
                                                isSearchable={false}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Special Request */}
                                <div className="admin-form-group" style={{ marginTop: '14px' }}>
                                    <label className="admin-form-label">Special Requests / Notes</label>
                                    <textarea
                                        className="admin-form-textarea"
                                        rows={2}
                                        placeholder="Any guest preferences, bedding preferences, late check-in notes..."
                                        value={walkInForm.special_request}
                                        onChange={(e) => setWalkInForm({ ...walkInForm, special_request: e.target.value })}
                                        maxLength={2000}
                                    />
                                </div>
                            </div>

                            <div className="admin-modal__footer">
                                <button
                                    type="button"
                                    className="admin-secondary-btn"
                                    onClick={() => setWalkInModalOpen(false)}
                                    disabled={isSubmittingWalkIn}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="admin-primary-btn"
                                    disabled={isSubmittingWalkIn}
                                >
                                    {isSubmittingWalkIn ? 'Creating Reservation...' : 'Confirm Walk-in Booking'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ─── MANUAL BALANCE COLLECTION MODAL (/booking/manual_collect.php) ─── */}
            {collectModalOpen && collectBooking && (
                <div className="admin-modal-overlay" onClick={() => !isSubmittingCollect && setCollectModalOpen(false)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ maxWidth: '520px' }}>
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">Collect Balance Payment</h3>
                                <p className="admin-modal__subtitle">
                                    Record manual payment for {collectBooking.booking_reference || `Booking #${collectBooking.id}`}.
                                </p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => !isSubmittingCollect && setCollectModalOpen(false)}
                                aria-label="Close dialog"
                                disabled={isSubmittingCollect}
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleSubmitCollect}>
                            <div className="admin-modal__body">
                                {collectError && (
                                    <div style={{ marginBottom: '14px', padding: '10px 14px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#b91c1c', fontSize: '0.86rem' }}>
                                        <strong>Collection Error:</strong> {collectError}
                                    </div>
                                )}

                                <div style={{ padding: '12px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                    <div>
                                        <span style={{ fontSize: '0.78rem', color: '#78716c', display: 'block' }}>Guest: {getBookingCustomerName(collectBooking)}</span>
                                        <span style={{ fontSize: '0.78rem', color: '#78716c' }}>Total Bill: ₹{getBookingTotalAmount(collectBooking).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <span style={{ fontSize: '0.74rem', color: '#b45309', fontWeight: 600, display: 'block' }}>Balance Due</span>
                                        <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#b45309' }}>
                                            ₹{getBookingBalanceAmount(collectBooking).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                        </span>
                                    </div>
                                </div>

                                <div className="admin-form-group">
                                    <label className="admin-form-label">
                                        Amount to Collect (₹) <span style={{ color: '#dc2626' }}>*</span>
                                    </label>
                                    <input
                                        type="number"
                                        min="0.01"
                                        max={getBookingBalanceAmount(collectBooking) > 0 ? getBookingBalanceAmount(collectBooking) : undefined}
                                        step="0.01"
                                        className="admin-form-input"
                                        value={collectForm.amount}
                                        onChange={(e) => setCollectForm({ ...collectForm, amount: e.target.value })}
                                        required
                                    />
                                    {getBookingBalanceAmount(collectBooking) > 0 && (
                                        <span style={{ fontSize: '0.74rem', color: '#78716c', marginTop: '4px', display: 'block' }}>
                                            Max collectable balance: ₹{getBookingBalanceAmount(collectBooking).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                        </span>
                                    )}
                                </div>

                                <div className="admin-form-group">
                                    <label className="admin-form-label">
                                        Payment Method <span style={{ color: '#dc2626' }}>*</span>
                                    </label>
                                    <Select
                                        styles={reactSelectStyles}
                                        options={MANUAL_PAYMENT_METHODS}
                                        value={MANUAL_PAYMENT_METHODS.find((pm) => pm.value === collectForm.payment_method) || MANUAL_PAYMENT_METHODS[0]}
                                        onChange={(selected) => setCollectForm({ ...collectForm, payment_method: selected ? selected.value : 'cash' })}
                                        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                                        menuPosition="fixed"
                                        isSearchable={false}
                                    />
                                </div>

                                <div className="admin-form-group">
                                    <label className="admin-form-label">Transaction / Reference Number</label>
                                    <input
                                        type="text"
                                        className="admin-form-input"
                                        placeholder="e.g. UPI Ref / Cheque No / Cash Receipt No"
                                        value={collectForm.payment_reference}
                                        onChange={(e) => setCollectForm({ ...collectForm, payment_reference: e.target.value })}
                                        maxLength={150}
                                    />
                                </div>

                                <div className="admin-form-group">
                                    <label className="admin-form-label">Notes</label>
                                    <textarea
                                        className="admin-form-textarea"
                                        rows={2}
                                        placeholder="Any notes about the payment collection..."
                                        value={collectForm.notes}
                                        onChange={(e) => setCollectForm({ ...collectForm, notes: e.target.value })}
                                        maxLength={2000}
                                    />
                                </div>
                            </div>

                            <div className="admin-modal__footer">
                                <button
                                    type="button"
                                    className="admin-secondary-btn"
                                    onClick={() => setCollectModalOpen(false)}
                                    disabled={isSubmittingCollect}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="admin-primary-btn"
                                    style={{ backgroundColor: '#059669', borderColor: '#059669' }}
                                    disabled={isSubmittingCollect}
                                >
                                    {isSubmittingCollect ? 'Recording Payment...' : 'Record Payment Collection'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ─── REFUND MODAL (/booking/refund.php) ─── */}
            {refundModalOpen && refundBooking && (
                <div className="admin-modal-overlay" onClick={() => !isSubmittingRefund && setRefundModalOpen(false)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ maxWidth: '520px' }}>
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">Process Booking Refund</h3>
                                <p className="admin-modal__subtitle">
                                    Refund captured payments for cancelled reservation {refundBooking.booking_reference || `Booking #${refundBooking.id}`}.
                                </p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => !isSubmittingRefund && setRefundModalOpen(false)}
                                aria-label="Close dialog"
                                disabled={isSubmittingRefund}
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleSubmitRefund}>
                            <div className="admin-modal__body">
                                {refundError && (
                                    <div style={{ marginBottom: '14px', padding: '10px 14px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#b91c1c', fontSize: '0.86rem' }}>
                                        <strong>Refund Error:</strong> {refundError}
                                    </div>
                                )}

                                <div style={{ padding: '12px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                    <div>
                                        <span style={{ fontSize: '0.78rem', color: '#1e40af', display: 'block' }}>Guest: {getBookingCustomerName(refundBooking)}</span>
                                        <span style={{ fontSize: '0.78rem', color: '#1e40af' }}>Booking Status: Cancelled</span>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <span style={{ fontSize: '0.74rem', color: '#1e40af', fontWeight: 600, display: 'block' }}>Paid Amount</span>
                                        <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#1d4ed8' }}>
                                            ₹{getBookingPaidAmount(refundBooking).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                        </span>
                                    </div>
                                </div>

                                <div className="admin-form-group">
                                    <label className="admin-form-label">
                                        Refund Method <span style={{ color: '#dc2626' }}>*</span>
                                    </label>
                                    <Select
                                        styles={reactSelectStyles}
                                        options={REFUND_METHOD_OPTIONS}
                                        value={REFUND_METHOD_OPTIONS.find((rm) => rm.value === refundForm.refund_method) || REFUND_METHOD_OPTIONS[0]}
                                        onChange={(selected) => setRefundForm({ ...refundForm, refund_method: selected ? selected.value : 'cash' })}
                                        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                                        menuPosition="fixed"
                                        isSearchable={false}
                                    />
                                </div>

                                {refundForm.refund_method === 'cash' && (
                                    <div style={{ padding: '12px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', margin: '14px 0' }}>
                                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', color: '#92400e', margin: 0 }}>
                                            <input
                                                type="checkbox"
                                                checked={refundForm.confirm_cash_refund}
                                                onChange={(e) => setRefundForm({ ...refundForm, confirm_cash_refund: e.target.checked })}
                                                style={{ marginTop: '3px' }}
                                                required
                                            />
                                            <span>
                                                I confirm that the cash refund amount has been physically handed over to the guest / client.
                                            </span>
                                        </label>
                                    </div>
                                )}

                                <div className="admin-form-group">
                                    <label className="admin-form-label">Refund Notes</label>
                                    <textarea
                                        className="admin-form-textarea"
                                        rows={2}
                                        placeholder="Reason for refund or transaction notes..."
                                        value={refundForm.notes}
                                        onChange={(e) => setRefundForm({ ...refundForm, notes: e.target.value })}
                                        maxLength={1000}
                                    />
                                </div>
                            </div>

                            <div className="admin-modal__footer">
                                <button
                                    type="button"
                                    className="admin-secondary-btn"
                                    onClick={() => setRefundModalOpen(false)}
                                    disabled={isSubmittingRefund}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="admin-primary-btn"
                                    style={{ backgroundColor: '#d97706', borderColor: '#d97706' }}
                                    disabled={isSubmittingRefund}
                                >
                                    {isSubmittingRefund ? 'Processing Refund...' : 'Confirm & Issue Refund'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default BookingsModule;
