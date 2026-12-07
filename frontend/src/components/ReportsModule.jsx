import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Select from 'react-select';
import Pagination from './Pagination';
import { reportsApi } from '../services/reportsApi';
import { normalizeLead, normalizePayment } from '../services/Utils';

/**
 * Custom React Select styling matching SM Lodge & SM Mahal Admin theme
 */
const reactSelectStyles = {
    control: (base, state) => ({
        ...base,
        backgroundColor: '#ffffff',
        borderColor: state.isFocused ? '#d4a017' : 'rgba(40, 30, 20, 0.16)',
        borderRadius: '10px',
        minHeight: '40px',
        fontSize: '0.86rem',
        boxShadow: state.isFocused ? '0 0 0 3px rgba(212, 160, 23, 0.15)' : 'none',
        '&:hover': {
            borderColor: '#d4a017',
        },
        cursor: 'pointer',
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
        fontSize: '0.84rem',
        cursor: 'pointer',
        '&:active': {
            backgroundColor: '#f5edd8',
        },
    }),
    placeholder: (base) => ({
        ...base,
        color: '#a8a29e',
        fontSize: '0.84rem',
    }),
    singleValue: (base) => ({
        ...base,
        color: 'var(--text-primary)',
        fontWeight: '600',
        fontSize: '0.86rem',
    }),
    input: (base) => ({
        ...base,
        color: 'var(--text-primary)',
        fontSize: '0.86rem',
    }),
    menu: (base) => ({
        ...base,
        borderRadius: '12px',
        border: '1px solid rgba(201, 148, 20, 0.25)',
        boxShadow: '0 10px 25px rgba(0, 0, 0, 0.1)',
        zIndex: 50,
        overflow: 'hidden',
    }),
};

/**
 * Global Room Booking Normalizer
 * Bridges backend nested structures from reports/room_reports.php
 */
export const normalizeRoomBooking = (item) => {
    if (!item || typeof item !== 'object') return {};
    const c = item.customer || {};
    const s = item.stay || {};
    const p = item.pricing || {};
    const st = item.status || {};
    const t = item.timestamps || {};

    const id = item.id || item.booking_id;
    const bookingReference = item.booking_reference || (id ? `REF-${id}` : '—');
    const bookingSource = item.booking_source || 'online';

    const customerId = c.id ?? item.customer_id ?? null;
    const customerName = c.name || item.customer_name || 'Guest';
    const customerPhone = c.phone || item.customer_phone || '';
    const customerEmail = c.email || item.customer_email || '';

    const checkInDate = s.check_in_date || item.check_in_date || null;
    const checkOutDate = s.check_out_date || item.check_out_date || null;
    const totalGuests = s.total_guests ?? item.total_guests ?? 1;
    const roomCount = s.room_count ?? item.room_count ?? (Array.isArray(item.rooms) ? item.rooms.length : 1);
    const nights = s.nights ?? item.nights ?? null;

    const roomSubtotal = p.room_subtotal !== undefined ? Number(p.room_subtotal) : (item.room_subtotal !== undefined ? Number(item.room_subtotal) : 0);
    const gstRate = p.gst_rate !== undefined ? Number(p.gst_rate) : (item.gst_rate !== undefined ? Number(item.gst_rate) : 0);
    const gstAmount = p.gst_amount !== undefined ? Number(p.gst_amount) : (item.gst_amount !== undefined ? Number(item.gst_amount) : 0);
    const totalAmount = p.total_amount !== undefined ? Number(p.total_amount) : (item.total_amount !== undefined ? Number(item.total_amount) : 0);
    const amountReceived = item.amount_received !== undefined ? Number(item.amount_received) : (p.amount_received !== undefined ? Number(p.amount_received) : 0);
    const balanceAmount = p.balance_amount !== undefined ? Number(p.balance_amount) : (item.balance_amount !== undefined ? Number(item.balance_amount) : 0);

    const bookingStatus = st.booking_status || item.booking_status || 'pending';
    const paymentStatus = st.payment_status || item.payment_status || 'pending';
    const rooms = Array.isArray(item.rooms) ? item.rooms : [];
    const createdAt = t.created_at || item.created_at || null;
    const specialRequest = item.special_request || null;

    return {
        id,
        booking_id: id,
        bookingReference,
        booking_reference: bookingReference,
        bookingSource,
        booking_source: bookingSource,
        customerId,
        customer_id: customerId,
        customerName,
        customer_name: customerName,
        customerPhone,
        customer_phone: customerPhone,
        customerEmail,
        customer_email: customerEmail,
        checkInDate,
        check_in_date: checkInDate,
        checkOutDate,
        check_out_date: checkOutDate,
        totalGuests,
        total_guests: totalGuests,
        roomCount,
        room_count: roomCount,
        nights,
        roomSubtotal,
        room_subtotal: roomSubtotal,
        gstRate,
        gst_rate: gstRate,
        gstAmount,
        gst_amount: gstAmount,
        totalAmount,
        total_amount: totalAmount,
        amountReceived,
        amount_received: amountReceived,
        balanceAmount,
        balance_amount: balanceAmount,
        bookingStatus,
        booking_status: bookingStatus,
        paymentStatus,
        payment_status: paymentStatus,
        rooms,
        createdAt,
        created_at: createdAt,
        specialRequest,
        special_request: specialRequest,
        raw: item,
    };
};

const REPORT_TABS = [
    { id: 'room', label: 'Room Bookings' },
    { id: 'revenue', label: 'Revenue & Finance' },
    { id: 'hall', label: 'Event Halls' },
    { id: 'lead', label: 'Global Leads' },
    { id: 'payment', label: 'Payments Audit' },
    { id: 'dining', label: 'Dining Reports' },
    { id: 'catering', label: 'Catering Reports' },
];

const BOOKING_STATUS_OPTIONS = [
    { value: 'all', label: 'All Booking Statuses' },
    { value: 'pending', label: 'Pending' },
    { value: 'confirmed', label: 'Confirmed' },
    { value: 'checked_in', label: 'Checked In' },
    { value: 'checked_out', label: 'Checked Out' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: 'no_show', label: 'No Show' },
];

const ROOM_PAYMENT_STATUS_OPTIONS = [
    { value: 'all', label: 'All Payment Statuses' },
    { value: 'pending', label: 'Pending (Unpaid)' },
    { value: 'partial', label: 'Partial Paid' },
    { value: 'paid', label: 'Paid in Full' },
    { value: 'failed', label: 'Failed' },
    { value: 'refunded', label: 'Refunded' },
];

const GATEWAY_PAYMENT_STATUS_OPTIONS = [
    { value: 'all', label: 'All Payment Statuses' },
    { value: 'captured', label: 'Captured (Paid)' },
    { value: 'authorized', label: 'Authorized' },
    { value: 'created', label: 'Created' },
    { value: 'failed', label: 'Failed' },
    { value: 'refunded', label: 'Refunded' },
];

const LEAD_STATUS_OPTIONS = [
    { value: 'all', label: 'All Lead Statuses' },
    { value: 'new', label: 'New Inquiry' },
    { value: 'contacted', label: 'Contacted' },
    { value: 'follow_up', label: 'Follow Up' },
    { value: 'converted', label: 'Converted' },
    { value: 'lost', label: 'Lost' },
    { value: 'cancelled', label: 'Cancelled' },
];

const PAYMENT_METHOD_OPTIONS = [
    { value: 'all', label: 'All Payment Methods' },
    { value: 'upi', label: 'UPI / QR' },
    { value: 'card', label: 'Credit / Debit Card' },
    { value: 'netbanking', label: 'Net Banking' },
    { value: 'wallet', label: 'Digital Wallet' },
    { value: 'cash', label: 'Cash (Walk-in)' },
    { value: 'bank_transfer', label: 'Bank Transfer' },
    { value: 'cheque', label: 'Cheque' },
    { value: 'other', label: 'Other' },
];

const DOMAIN_OPTIONS = [
    { value: 'all', label: 'All Domains' },
    { value: 'room', label: 'Room' },
    { value: 'hall', label: 'Hall' },
    { value: 'dining', label: 'Dining' },
    { value: 'catering', label: 'Catering' },
];

const MEAL_TYPE_OPTIONS = [
    { value: 'all', label: 'All Meal Types' },
    { value: 'lunch', label: 'Lunch' },
    { value: 'dinner', label: 'Dinner' },
    { value: 'breakfast', label: 'Breakfast' },
    { value: 'other', label: 'Other' },
];

const LEAD_SOURCE_OPTIONS = [
    { value: 'all', label: 'All Sources' },
    { value: 'website', label: 'Website' },
    { value: 'whatsapp', label: 'WhatsApp' },
    { value: 'phone', label: 'Phone' },
    { value: 'admin', label: 'Admin Created' },
    { value: 'other', label: 'Other' },
];

const CATERING_EVENT_TYPE_OPTIONS = [
    { value: 'all', label: 'All Event Types' },
    { value: 'wedding', label: 'Wedding' },
    { value: 'reception', label: 'Reception' },
    { value: 'birthday', label: 'Birthday' },
    { value: 'corporate', label: 'Corporate' },
    { value: 'engagement', label: 'Engagement' },
    { value: 'anniversary', label: 'Anniversary' },
    { value: 'other', label: 'Other' },
];

const DATE_TYPE_OPTIONS_BY_TAB = {
    room: [
        { value: 'created', label: 'Booked Date' },
        { value: 'check_in', label: 'Check-in Date' },
        { value: 'check_out', label: 'Check-out Date' },
    ],
    payment: [
        { value: 'created', label: 'Recorded Date' },
        { value: 'paid', label: 'Payment Date' },
    ],
    lead: [
        { value: 'created', label: 'Created Date' },
        { value: 'event', label: 'Event Date' },
    ],
    dining: [
        { value: 'created', label: 'Created Date' },
        { value: 'dining', label: 'Dining Date' },
    ],
    catering: [
        { value: 'created', label: 'Created Date' },
        { value: 'event', label: 'Event Date' },
    ],
    hall: [
        { value: 'event', label: 'Event Date' },
    ],
    revenue: [
        { value: 'revenue', label: 'Revenue Date' },
    ],
};

const SORT_OPTIONS_BY_TAB = {
    room: [
        { value: 'created_at', label: 'Booked Date' },
        { value: 'check_in_date', label: 'Check-in Date' },
        { value: 'check_out_date', label: 'Check-out Date' },
        { value: 'total_amount', label: 'Total Amount' },
        { value: 'booking_reference', label: 'Booking Ref' },
        { value: 'total_guests', label: 'Guests' },
    ],
    revenue: [
        { value: 'revenue_date', label: 'Revenue Date' },
        { value: 'amount', label: 'Amount' },
        { value: 'domain', label: 'Domain' },
        { value: 'reference_no', label: 'Reference No' },
        { value: 'created_at', label: 'Created At' },
    ],
    hall: [
        { value: 'created_at', label: 'Inquiry Date' },
        { value: 'event_date', label: 'Event Date' },
        { value: 'guest_count', label: 'Guest Count' },
        { value: 'converted_amount', label: 'Amount' },
        { value: 'customer_name', label: 'Customer Name' },
        { value: 'lead_reference', label: 'Lead Ref' },
    ],
    lead: [
        { value: 'created_at', label: 'Created At' },
        { value: 'event_date', label: 'Event Date' },
        { value: 'budget', label: 'Budget' },
        { value: 'guest_count', label: 'Guest Count' },
        { value: 'customer_name', label: 'Customer Name' },
        { value: 'status', label: 'Status' },
    ],
    payment: [
        { value: 'created_at', label: 'Payment Date' },
        { value: 'amount', label: 'Amount' },
        { value: 'payment_status', label: 'Payment Status' },
        { value: 'id', label: 'Payment ID' },
    ],
    dining: [
        { value: 'created_at', label: 'Created At' },
        { value: 'dining_date', label: 'Dining Date' },
        { value: 'guest_count', label: 'Guest Count' },
        { value: 'converted_amount', label: 'Amount' },
        { value: 'customer_name', label: 'Customer Name' },
        { value: 'lead_reference', label: 'Lead Ref' },
        { value: 'status', label: 'Status' },
    ],
    catering: [
        { value: 'created_at', label: 'Created At' },
        { value: 'event_date', label: 'Event Date' },
        { value: 'guest_count', label: 'Guest Count' },
        { value: 'converted_amount', label: 'Amount' },
        { value: 'customer_name', label: 'Customer Name' },
        { value: 'lead_reference', label: 'Lead Ref' },
        { value: 'status', label: 'Status' },
    ],
};

const SORT_ORDER_OPTIONS = [
    { value: 'desc', label: 'Desc' },
    { value: 'asc', label: 'Asc' },
];

const ReportsModule = ({ onNavigate }) => {
    const [activeReportTab, setActiveReportTab] = useState('room');
    const [reportData, setReportData] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showBreakdown, setShowBreakdown] = useState(false);

    // Auxiliaries data for dynamic filters
    const [roomTypesList, setRoomTypesList] = useState([]);
    const [hallsList, setHallsList] = useState([]);
    const [diningPackagesList, setDiningPackagesList] = useState([]);
    const [cateringPackagesList, setCateringPackagesList] = useState([]);

    // Common Filter State
    const [searchQuery, setSearchQuery] = useState('');
    const [searchInputValue, setSearchInputValue] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [dateFilterType, setDateFilterType] = useState('created');

    // Tab-Specific Filter State
    const [selectedRoomType, setSelectedRoomType] = useState('all');
    const [selectedHall, setSelectedHall] = useState('all');
    const [selectedDiningPackage, setSelectedDiningPackage] = useState('all');
    const [selectedCateringPackage, setSelectedCateringPackage] = useState('all');
    const [selectedLeadSource, setSelectedLeadSource] = useState('all');
    const [selectedEventType, setSelectedEventType] = useState('all');

    const [bookingStatusFilter, setBookingStatusFilter] = useState('all');
    const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');
    const [leadStatusFilter, setLeadStatusFilter] = useState('all');
    const [domainFilter, setDomainFilter] = useState('all');
    const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
    const [mealTypeFilter, setMealTypeFilter] = useState('all');
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [minGuests, setMinGuests] = useState('');
    const [maxGuests, setMaxGuests] = useState('');
    const [sortBy, setSortBy] = useState('created_at');
    const [sortOrder, setSortOrder] = useState('desc');

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [totalRecords, setTotalRecords] = useState(0);

    // Selected record detail modal
    const [viewingRecord, setViewingRecord] = useState(null);

    // Load Auxiliary data once
    useEffect(() => {
        let isMounted = true;
        const loadAux = async () => {
            try {
                const [rTypes, halls, dPkgs, cPkgs] = await Promise.allSettled([
                    reportsApi.listRoomTypes(),
                    reportsApi.listHalls(),
                    reportsApi.listDiningPackages(),
                    reportsApi.listCateringPackages(),
                ]);

                if (isMounted) {
                    if (rTypes.status === 'fulfilled' && (rTypes.value?.data?.data || Array.isArray(rTypes.value?.data))) {
                        setRoomTypesList(rTypes.value?.data?.data || rTypes.value?.data || []);
                    }
                    if (halls.status === 'fulfilled' && (halls.value?.data?.data || Array.isArray(halls.value?.data))) {
                        setHallsList(halls.value?.data?.data || halls.value?.data || []);
                    }
                    if (dPkgs.status === 'fulfilled' && (dPkgs.value?.data?.data || Array.isArray(dPkgs.value?.data))) {
                        setDiningPackagesList(dPkgs.value?.data?.data || dPkgs.value?.data || []);
                    }
                    if (cPkgs.status === 'fulfilled' && (cPkgs.value?.data?.data || Array.isArray(cPkgs.value?.data))) {
                        setCateringPackagesList(cPkgs.value?.data?.data || cPkgs.value?.data || []);
                    }
                }
            } catch (err) {
                console.warn('Could not preload all auxiliary options:', err);
            }
        };
        loadAux();
        return () => {
            isMounted = false;
        };
    }, []);

    // Currency Formatter
    const formatCurrency = (val) => {
        if (val === null || val === undefined || isNaN(Number(val))) return '₹0.00';
        return `₹${Number(val).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`;
    };

    // Date Formatter
    const formatDate = (dateString) => {
        if (!dateString) return '—';
        try {
            const d = new Date(dateString);
            if (isNaN(d.getTime())) return dateString;
            return d.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
            });
        } catch {
            return dateString;
        }
    };

    // Format Status String
    const formatStatusLabel = (status) => {
        if (!status) return 'Pending';
        return String(status)
            .split('_')
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ');
    };

    // Helper for Status Badge Class
    const getStatusBadgeClass = (status) => {
        const s = (status || '').toLowerCase();
        if (['confirmed', 'active', 'completed', 'paid', 'captured', 'sent', 'received'].includes(s)) {
            return 'admin-status-badge--confirmed';
        }
        if (['checked_in', 'contacted', 'authorized'].includes(s)) {
            return 'admin-status-badge--checked_in';
        }
        if (['checked_out', 'converted', 'follow_up'].includes(s)) {
            return 'admin-status-badge--checked_out';
        }
        if (['cancelled', 'lost', 'failed', 'inactive', 'refunded', 'blocked'].includes(s)) {
            return 'admin-status-badge--cancelled';
        }
        return 'admin-status-badge--pending';
    };

    // Fetch report data based on active tab and filters
    const fetchReport = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const params = {
                page: currentPage,
                limit: pageSize,
            };

            if (searchQuery.trim()) params.search = searchQuery.trim();
            if (minAmount !== '' && !isNaN(Number(minAmount))) params.min_amount = minAmount;
            if (maxAmount !== '' && !isNaN(Number(maxAmount))) params.max_amount = maxAmount;
            if (minGuests !== '' && !isNaN(Number(minGuests))) params.min_guests = minGuests;
            if (maxGuests !== '' && !isNaN(Number(maxGuests))) params.max_guests = maxGuests;
            if (sortBy) params.sort_by = sortBy;
            if (sortOrder) params.sort_order = sortOrder;

            let res;
            if (activeReportTab === 'room') {
                if (dateFilterType === 'check_in') {
                    if (fromDate) params.check_in_from = fromDate;
                    if (toDate) params.check_in_to = toDate;
                } else if (dateFilterType === 'check_out') {
                    if (fromDate) params.check_out_from = fromDate;
                    if (toDate) params.check_out_to = toDate;
                } else {
                    if (fromDate) params.from_date = fromDate;
                    if (toDate) params.to_date = toDate;
                }

                if (selectedRoomType !== 'all') params.room_type_id = selectedRoomType;
                if (bookingStatusFilter !== 'all') params.booking_status = bookingStatusFilter;
                if (paymentStatusFilter !== 'all') params.payment_status = paymentStatusFilter;
                res = await reportsApi.getRoomReport(params);
            } else if (activeReportTab === 'revenue') {
                if (fromDate) params.from_date = fromDate;
                if (toDate) params.to_date = toDate;
                if (domainFilter !== 'all') params.domain = domainFilter;
                if (paymentStatusFilter !== 'all') params.payment_status = paymentStatusFilter;
                if (bookingStatusFilter !== 'all') params.booking_status = bookingStatusFilter;
                res = await reportsApi.getRevenueReport(params);
            } else if (activeReportTab === 'hall') {
                if (fromDate) params.from_date = fromDate;
                if (toDate) params.to_date = toDate;
                if (selectedHall !== 'all') params.hall_id = selectedHall;
                if (leadStatusFilter !== 'all') params.lead_status = leadStatusFilter;
                res = await reportsApi.getHallReport(params);
            } else if (activeReportTab === 'lead') {
                if (dateFilterType === 'event') {
                    if (fromDate) params.event_date_from = fromDate;
                    if (toDate) params.event_date_to = toDate;
                } else {
                    if (fromDate) params.from_date = fromDate;
                    if (toDate) params.to_date = toDate;
                }
                if (domainFilter !== 'all') params.domain = domainFilter;
                if (leadStatusFilter !== 'all') params.status = leadStatusFilter;
                if (selectedLeadSource !== 'all') params.source = selectedLeadSource;
                res = await reportsApi.getLeadReport(params);
            } else if (activeReportTab === 'payment') {
                if (dateFilterType === 'paid') {
                    if (fromDate) params.paid_from_date = fromDate;
                    if (toDate) params.paid_to_date = toDate;
                } else {
                    if (fromDate) params.from_date = fromDate;
                    if (toDate) params.to_date = toDate;
                }
                if (paymentStatusFilter !== 'all') params.payment_status = paymentStatusFilter;
                if (bookingStatusFilter !== 'all') params.booking_status = bookingStatusFilter;
                if (paymentMethodFilter !== 'all') params.payment_method = paymentMethodFilter;
                res = await reportsApi.getPaymentReport(params);
            } else if (activeReportTab === 'dining') {
                if (dateFilterType === 'dining') {
                    if (fromDate) params.dining_date_from = fromDate;
                    if (toDate) params.dining_date_to = toDate;
                } else {
                    if (fromDate) params.from_date = fromDate;
                    if (toDate) params.to_date = toDate;
                }
                if (selectedDiningPackage !== 'all') params.dining_package_id = selectedDiningPackage;
                if (leadStatusFilter !== 'all') params.lead_status = leadStatusFilter;
                if (mealTypeFilter !== 'all') params.meal_type = mealTypeFilter;
                res = await reportsApi.getDiningReport(params);
            } else if (activeReportTab === 'catering') {
                if (dateFilterType === 'event') {
                    if (fromDate) params.event_date_from = fromDate;
                    if (toDate) params.event_date_to = toDate;
                } else {
                    if (fromDate) params.from_date = fromDate;
                    if (toDate) params.to_date = toDate;
                }
                if (selectedCateringPackage !== 'all') params.catering_package_id = selectedCateringPackage;
                if (selectedEventType !== 'all') params.event_type = selectedEventType;
                if (leadStatusFilter !== 'all') params.lead_status = leadStatusFilter;
                res = await reportsApi.getCateringReport(params);
            }

            const isSuccess = res && (res.success === true || (res.success !== false && res.data?.status !== false));
            const hasDataPayload = res?.data && res.data.status !== false;

            if (isSuccess && hasDataPayload) {
                const payload = (res.data.data && typeof res.data.data === 'object')
                    ? res.data.data
                    : res.data;
                setReportData(payload);
                setError(null);
                const pagination = payload.pagination || payload.meta?.pagination;
                if (pagination) {
                    const total = pagination.total_records !== undefined
                        ? pagination.total_records
                        : (pagination.total !== undefined ? pagination.total : 0);
                    setTotalRecords(Number(total) || 0);
                } else {
                    const list = payload.records || payload.bookings || payload.leads || payload.payments || [];
                    setTotalRecords(Array.isArray(list) ? list.length : 0);
                }
            } else {
                setReportData(null);
                setTotalRecords(0);
                const rawErr = res?.error || res?.data?.message || res?.message || 'Failed to load report from server.';
                setError(rawErr);
            }
        } catch (err) {
            console.error('Error fetching report:', err);
            const rawErr = err?.response?.data?.message || err?.message || 'Failed to load report from server.';
            setError(rawErr);
            setReportData(null);
        } finally {
            setIsLoading(false);
        }
    }, [
        activeReportTab,
        currentPage,
        pageSize,
        searchQuery,
        fromDate,
        toDate,
        dateFilterType,
        selectedRoomType,
        selectedHall,
        selectedDiningPackage,
        selectedCateringPackage,
        selectedLeadSource,
        selectedEventType,
        bookingStatusFilter,
        paymentStatusFilter,
        leadStatusFilter,
        domainFilter,
        paymentMethodFilter,
        mealTypeFilter,
        minAmount,
        maxAmount,
        minGuests,
        maxGuests,
        sortBy,
        sortOrder,
    ]);

    useEffect(() => {
        fetchReport();
    }, [fetchReport]);

    // Handle tab change
    const handleTabChange = (tabId) => {
        setActiveReportTab(tabId);
        setCurrentPage(1);
        setBookingStatusFilter('all');
        setPaymentStatusFilter('all');
        setLeadStatusFilter('all');
        setDomainFilter('all');
        setPaymentMethodFilter('all');
        setMealTypeFilter('all');
        setSelectedRoomType('all');
        setSelectedHall('all');
        setSelectedDiningPackage('all');
        setSelectedCateringPackage('all');
        setSelectedLeadSource('all');
        setSelectedEventType('all');
        setDateFilterType(DATE_TYPE_OPTIONS_BY_TAB[tabId]?.[0]?.value || 'created');
        setSearchQuery('');
        setSearchInputValue('');
        setFromDate('');
        setToDate('');
        setMinAmount('');
        setMaxAmount('');
        setMinGuests('');
        setMaxGuests('');
        setSortBy(SORT_OPTIONS_BY_TAB[tabId]?.[0]?.value || 'created_at');
        setSortOrder('desc');
        setShowBreakdown(false);
    };

    // Reset filters
    const handleResetFilters = () => {
        setSearchQuery('');
        setSearchInputValue('');
        setFromDate('');
        setToDate('');
        setDateFilterType(DATE_TYPE_OPTIONS_BY_TAB[activeReportTab]?.[0]?.value || 'created');
        setBookingStatusFilter('all');
        setPaymentStatusFilter('all');
        setLeadStatusFilter('all');
        setDomainFilter('all');
        setPaymentMethodFilter('all');
        setMealTypeFilter('all');
        setSelectedRoomType('all');
        setSelectedHall('all');
        setSelectedDiningPackage('all');
        setSelectedCateringPackage('all');
        setSelectedLeadSource('all');
        setSelectedEventType('all');
        setMinAmount('');
        setMaxAmount('');
        setMinGuests('');
        setMaxGuests('');
        setSortBy(SORT_OPTIONS_BY_TAB[activeReportTab]?.[0]?.value || 'created_at');
        setSortOrder('desc');
        setCurrentPage(1);
    };

    // Extract report datasets
    const kpis = reportData?.kpis || {};
    const revenue = reportData?.revenue || {};
    const summary = reportData?.summary || kpis || revenue || {};

    const rawRecords =
        reportData?.bookings ||
        reportData?.records ||
        reportData?.leads ||
        reportData?.payments ||
        [];

    const records = useMemo(() => {
        return Array.isArray(rawRecords) ? rawRecords : [];
    }, [rawRecords]);

    // Pre-calculate normalized records for tables and search options
    const normalizedRecords = useMemo(() => {
        if (!records || records.length === 0) return [];
        return records.map((item) => {
            if (activeReportTab === 'room') return normalizeRoomBooking(item);
            if (activeReportTab === 'payment') return normalizePayment(item);
            if (['hall', 'lead', 'dining', 'catering'].includes(activeReportTab)) return normalizeLead(item);
            return item;
        });
    }, [records, activeReportTab]);

    // Search options for React Select
    const searchSelectOptions = useMemo(() => {
        if (!normalizedRecords || normalizedRecords.length === 0) return [];
        const opts = [];

        normalizedRecords.forEach((norm) => {
            if (norm.bookingReference && norm.bookingReference !== '—') {
                opts.push({ value: norm.bookingReference, label: `Ref: #${norm.bookingReference}` });
            }
            if (norm.leadReference && norm.leadReference !== '—') {
                opts.push({ value: norm.leadReference, label: `Lead: #${norm.leadReference}` });
            }
            if (norm.reference_no) {
                opts.push({ value: norm.reference_no, label: `Ref: #${norm.reference_no}` });
            }
            if (norm.razorpayPaymentId && norm.razorpayPaymentId !== '—') {
                opts.push({ value: norm.razorpayPaymentId, label: `Rzp: ${norm.razorpayPaymentId}` });
            }
            if (norm.customerName && norm.customerName !== '—' && norm.customerName !== 'Guest') {
                opts.push({ value: norm.customerName, label: norm.customerName });
            }
            if (norm.customerPhone) {
                opts.push({ value: norm.customerPhone, label: norm.customerPhone });
            }
            if (norm.customerEmail) {
                opts.push({ value: norm.customerEmail, label: norm.customerEmail });
            }
            if (norm.packageName) {
                opts.push({ value: norm.packageName, label: norm.packageName });
            }
        });

        const unique = [];
        const seen = new Set();
        for (const opt of opts) {
            const key = opt.value.toLowerCase().trim();
            if (!seen.has(key)) {
                seen.add(key);
                unique.push(opt);
            }
        }
        return unique;
    }, [normalizedRecords]);

    const currentSearchSelectValue = useMemo(() => {
        if (!searchQuery) return null;
        return searchSelectOptions.find((opt) => opt.value.toLowerCase() === searchQuery.toLowerCase()) || {
            value: searchQuery,
            label: searchQuery,
        };
    }, [searchQuery, searchSelectOptions]);

    // CSV Export Handler
    const handleExportCSV = () => {
        if (!normalizedRecords || normalizedRecords.length === 0) return;
        try {
            let headers = [];
            let rows = [];

            if (activeReportTab === 'room') {
                headers = ['Booking Ref', 'Customer Name', 'Phone', 'Email', 'Check-In', 'Check-Out', 'Rooms', 'Guests', 'Booking Status', 'Payment Status', 'Subtotal', 'GST', 'Total Amount', 'Amount Received', 'Balance'];
                rows = normalizedRecords.map((r) => [
                    r.bookingReference,
                    r.customerName,
                    r.customerPhone,
                    r.customerEmail,
                    r.checkInDate,
                    r.checkOutDate,
                    r.roomCount,
                    r.totalGuests,
                    r.bookingStatus,
                    r.paymentStatus,
                    r.roomSubtotal,
                    r.gstAmount,
                    r.totalAmount,
                    r.amountReceived,
                    r.balanceAmount,
                ]);
            } else if (activeReportTab === 'revenue') {
                headers = ['Reference No', 'Domain', 'Customer Name', 'Date', 'Payment Status', 'Booking Status', 'Amount', 'Razorpay Payment ID'];
                rows = records.map((r) => [
                    r.reference_no || r.revenue_id,
                    r.domain,
                    r.customer_name || 'Client',
                    r.revenue_date || r.created_at,
                    r.payment_status || 'captured',
                    r.booking_status || 'confirmed',
                    r.amount,
                    r.razorpay_payment_id || '',
                ]);
            } else if (activeReportTab === 'payment') {
                headers = ['Payment ID', 'Razorpay ID', 'Customer Name', 'Phone', 'Payment Date', 'Method', 'Status', 'Amount', 'Booking Reference'];
                rows = normalizedRecords.map((r) => [
                    r.id || r.payment_id,
                    r.razorpayPaymentId || '',
                    r.customerName,
                    r.customerPhone,
                    r.createdAt,
                    r.method,
                    r.status,
                    r.amount,
                    r.bookingReference,
                ]);
            } else {
                headers = ['Lead ID', 'Lead Ref', 'Customer Name', 'Phone', 'Domain', 'Package / Venue', 'Event Date', 'Guests', 'Status', 'Estimated Amount', 'Converted Amount'];
                rows = normalizedRecords.map((r) => [
                    r.id,
                    r.leadReference,
                    r.customerName,
                    r.customerPhone,
                    r.domain,
                    r.packageName,
                    r.eventDate,
                    r.guestCount,
                    r.status,
                    r.estimatedAmount,
                    r.convertedAmount,
                ]);
            }

            const csvContent = [
                headers.join(','),
                ...rows.map((row) =>
                    row
                        .map((cell) => {
                            const str = String(cell ?? '').replace(/"/g, '""');
                            return `"${str}"`;
                        })
                        .join(',')
                ),
            ].join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', `${activeReportTab}_report_${new Date().toISOString().split('T')[0]}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        } catch (err) {
            console.error('Failed to export CSV:', err);
        }
    };

    return (
        <div className="room-types-module" style={{ gap: '22px' }}>
            {/* ─── Page Header ─── */}
            <div className="dashboard-page-header">
                <div className="dashboard-page-header__info">
                    <h2 className="dashboard-page-header__title">Reports & Analytics</h2>
                    <p className="dashboard-page-header__desc">
                        Comprehensive backend-powered business reports for Room Bookings, Venues, Revenue, Leads, and Catering.
                    </p>
                </div>
                <div className="dashboard-header-actions" style={{ display: 'flex', gap: '8px' }}>
                    <button
                        type="button"
                        className="admin-secondary-btn"
                        onClick={handleExportCSV}
                        disabled={isLoading || records.length === 0}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                        title="Export current table to CSV"
                    >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                            <polyline points="7 10 12 15 17 10" />
                            <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                        Export CSV
                    </button>
                    <button
                        type="button"
                        className="admin-secondary-btn"
                        onClick={fetchReport}
                        disabled={isLoading}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                    >
                        <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            style={{ animation: isLoading ? 'spin 0.8s linear infinite' : 'none' }}
                        >
                            <polyline points="23 4 23 10 17 10" />
                            <polyline points="1 20 1 14 7 14" />
                            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                        </svg>
                        Refresh
                    </button>
                </div>
            </div>

            {/* ─── Report Category Tabs ─── */}
            <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
                {REPORT_TABS.map((tab) => {
                    const isActive = activeReportTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => handleTabChange(tab.id)}
                            className={`room-types-filter-pill ${isActive ? 'active' : ''}`}
                            style={{ padding: '8px 16px', fontSize: '0.84rem', fontWeight: isActive ? '700' : '600' }}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* ─── Error Notice ─── */}
            {error && (
                <div
                    style={{
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        borderRadius: '12px',
                        padding: '12px 18px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        color: '#991b1b',
                        fontSize: '0.86rem',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="12" y1="8" x2="12" y2="12" />
                            <line x1="12" y1="16" x2="12.01" y2="16" />
                        </svg>
                        <span><strong>Report Generation Note:</strong> {error}</span>
                    </div>
                    <button onClick={fetchReport} className="admin-secondary-btn" style={{ padding: '4px 12px', fontSize: '0.78rem' }}>
                        Retry
                    </button>
                </div>
            )}

            {/* ─── Summary Metric Cards Grid (Report-Specific Backend KPIs) ─── */}
            <div className="room-types-stats-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                {activeReportTab === 'room' && (
                    <>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Total Bookings</span>
                                <span className="room-type-stat-card__value">{kpis.total_bookings ?? totalRecords}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Net Revenue Collected</span>
                                <span className="room-type-stat-card__value">
                                    {formatCurrency(kpis.net_collected ?? kpis.captured_payment ?? kpis.total_booking_value ?? 0)}
                                </span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--blue">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Total Booking Value</span>
                                <span className="room-type-stat-card__value">{formatCurrency(kpis.total_booking_value ?? 0)}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Rooms & Guests</span>
                                <span className="room-type-stat-card__value">
                                    {kpis.total_rooms_booked || 0} R · {kpis.total_guests || 0} G
                                </span>
                            </div>
                        </div>
                    </>
                )}

                {activeReportTab === 'revenue' && (
                    <>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Gross Total Revenue</span>
                                <span className="room-type-stat-card__value">{formatCurrency(revenue.total_revenue ?? summary.total_revenue)}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--blue">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Room Revenue</span>
                                <span className="room-type-stat-card__value">{formatCurrency(revenue.room_revenue ?? summary.room_revenue)}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 21h18" /><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Hall Revenue</span>
                                <span className="room-type-stat-card__value">{formatCurrency(revenue.hall_revenue ?? summary.hall_revenue)}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1" /><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Dining & Catering</span>
                                <span className="room-type-stat-card__value">
                                    {formatCurrency(Number(revenue.dining_revenue || summary.dining_revenue || 0) + Number(revenue.catering_revenue || summary.catering_revenue || 0))}
                                </span>
                            </div>
                        </div>
                    </>
                )}

                {activeReportTab === 'hall' && (
                    <>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 21h18" /><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Total Hall Leads</span>
                                <span className="room-type-stat-card__value">{kpis.total_leads ?? totalRecords}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Converted Hall Revenue</span>
                                <span className="room-type-stat-card__value">
                                    {formatCurrency(kpis.hall_revenue ?? kpis.converted_revenue ?? reportData?.revenue?.hall_revenue)}
                                </span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--blue">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Converted Leads</span>
                                <span className="room-type-stat-card__value">{kpis.converted_leads || 0}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Conversion Rate</span>
                                <span className="room-type-stat-card__value">{kpis.conversion_rate !== undefined ? `${kpis.conversion_rate}%` : '0%'}</span>
                            </div>
                        </div>
                    </>
                )}

                {activeReportTab === 'lead' && (
                    <>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--orange">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Total Inquiries</span>
                                <span className="room-type-stat-card__value">{kpis.total_leads ?? totalRecords}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Converted Revenue</span>
                                <span className="room-type-stat-card__value">{formatCurrency(kpis.converted_revenue)}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--blue">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Converted Leads</span>
                                <span className="room-type-stat-card__value">{kpis.converted_leads || 0}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Open Pipeline</span>
                                <span className="room-type-stat-card__value">
                                    {formatCurrency(kpis.pending_estimated_revenue ?? kpis.total_estimated_value ?? 0)}
                                </span>
                            </div>
                        </div>
                    </>
                )}

                {activeReportTab === 'payment' && (
                    <>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Total Transactions</span>
                                <span className="room-type-stat-card__value">{kpis.total_transactions ?? totalRecords}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Net Collected Amount</span>
                                <span className="room-type-stat-card__value">{formatCurrency(kpis.net_collected ?? kpis.captured_amount ?? 0)}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--blue">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Successful Payments</span>
                                <span className="room-type-stat-card__value">{kpis.captured_transactions ?? 0}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Failed / Refunded</span>
                                <span className="room-type-stat-card__value">
                                    {(kpis.failed_transactions || 0) + (kpis.refunded_transactions || 0)}
                                </span>
                            </div>
                        </div>
                    </>
                )}

                {(activeReportTab === 'dining' || activeReportTab === 'catering') && (
                    <>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1" /><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Total Inquiries</span>
                                <span className="room-type-stat-card__value">{kpis.total_leads ?? totalRecords}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Converted Revenue</span>
                                <span className="room-type-stat-card__value">{formatCurrency(kpis.converted_revenue)}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--blue">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Converted Bookings</span>
                                <span className="room-type-stat-card__value">{kpis.converted_leads || 0}</span>
                            </div>
                        </div>
                        <div className="room-type-stat-card">
                            <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>
                            </div>
                            <div className="room-type-stat-card__info">
                                <span className="room-type-stat-card__label">Open Pipeline</span>
                                <span className="room-type-stat-card__value">{formatCurrency(kpis.pending_estimated_revenue)}</span>
                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* ─── Secondary Metrics Pill Bar ─── */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                {activeReportTab === 'room' && (
                    <>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            🏨 Total Nights: <strong>{kpis.total_nights || 0}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            🛏️ Rooms Booked: <strong>{kpis.total_rooms_booked || 0}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            👥 Total Guests: <strong>{kpis.total_guests || 0}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            ⚖️ Outstanding: <strong>{formatCurrency(kpis.outstanding_amount)}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            📊 Avg Value: <strong>{formatCurrency(kpis.average_booking_value)}</strong>
                        </span>
                    </>
                )}

                {activeReportTab === 'revenue' && (
                    <>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            🏦 Net Room Collection: <strong>{formatCurrency(revenue.net_room_collection)}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            📊 Avg Revenue / Record: <strong>{formatCurrency(revenue.average_revenue_per_record)}</strong>
                        </span>
                    </>
                )}

                {activeReportTab === 'hall' && (
                    <>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            🏛️ Hall Inventory: <strong>{kpis.total_halls || 0} Venues</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            👥 Total Guest Capacity: <strong>{kpis.total_capacity || 0}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            ⏳ Pending Potential: <strong>{formatCurrency(kpis.pending_potential_revenue)}</strong>
                        </span>
                    </>
                )}

                {activeReportTab === 'lead' && (
                    <>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            📈 Conversion Rate: <strong>{kpis.conversion_rate !== undefined ? `${kpis.conversion_rate}%` : '0%'}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            👥 Total Inquired Guests: <strong>{kpis.total_guests || 0}</strong>
                        </span>
                    </>
                )}

                {activeReportTab === 'payment' && (
                    <>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            💳 Success Rate: <strong>{kpis.success_rate !== undefined ? `${kpis.success_rate}%` : '100%'}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            💰 Total Incl. Manual: <strong>{formatCurrency(kpis.total_collected_including_manual || kpis.net_collected)}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            💵 Manual Cash / Cheque: <strong>{formatCurrency(kpis.manual_amount_received || 0)}</strong>
                        </span>
                    </>
                )}

                {(activeReportTab === 'dining' || activeReportTab === 'catering') && (
                    <>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            📈 Conversion Rate: <strong>{kpis.conversion_rate !== undefined ? `${kpis.conversion_rate}%` : '0%'}</strong>
                        </span>
                        <span className="room-type-assigned-pill" style={{ padding: '6px 12px' }}>
                            👥 Total Expected Guests: <strong>{kpis.total_guests || 0}</strong>
                        </span>
                    </>
                )}

                {/* Toggle Insights Section Button */}
                <button
                    type="button"
                    onClick={() => setShowBreakdown((prev) => !prev)}
                    className="admin-secondary-btn"
                    style={{ marginLeft: 'auto', padding: '5px 12px', fontSize: '0.78rem' }}
                >
                    {showBreakdown ? 'Hide Breakdown Insights ▲' : 'Show Analytical Insights ▼'}
                </button>
            </div>

            {/* ─── Analytical Distribution & Insights Panel (Collapsible) ─── */}
            {showBreakdown && (
                <div
                    style={{
                        background: '#ffffff',
                        border: '1px solid rgba(201, 148, 20, 0.25)',
                        borderRadius: '12px',
                        padding: '16px',
                        boxShadow: '0 4px 14px rgba(0,0,0,0.03)',
                    }}
                >
                    <h4 style={{ margin: '0 0 12px', fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        📊 Business Insights & Breakdown Data
                    </h4>

                    {/* Room Type Performance */}
                    {activeReportTab === 'room' && Array.isArray(reportData?.room_type_performance) && reportData.room_type_performance.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                            {reportData.room_type_performance.map((rt, idx) => (
                                <div key={rt.room_type_id || idx} style={{ padding: '12px', border: '1px solid #f1ece4', borderRadius: '10px', background: '#faf8f5' }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>{rt.room_type_name || `Type #${rt.room_type_id}`}</div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                                        Bookings: <strong>{rt.total_bookings || 0}</strong> · Rooms: <strong>{rt.total_rooms_booked || 0}</strong>
                                    </div>
                                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--gold-700)', marginTop: '4px' }}>
                                        Revenue: {formatCurrency(rt.total_revenue || rt.room_subtotal)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Revenue Domain Breakdown */}
                    {activeReportTab === 'revenue' && reportData?.breakdown && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                            <div style={{ padding: '12px', borderRadius: '10px', background: '#faf8f5', border: '1px solid #f1ece4' }}>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Room Stay</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{reportData.breakdown.room_percentage || 0}%</div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--gold-700)', fontWeight: 600 }}>{formatCurrency(revenue.room_revenue)}</div>
                            </div>
                            <div style={{ padding: '12px', borderRadius: '10px', background: '#faf8f5', border: '1px solid #f1ece4' }}>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Hall Venues</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{reportData.breakdown.hall_percentage || 0}%</div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--gold-700)', fontWeight: 600 }}>{formatCurrency(revenue.hall_revenue)}</div>
                            </div>
                            <div style={{ padding: '12px', borderRadius: '10px', background: '#faf8f5', border: '1px solid #f1ece4' }}>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Dining Platter</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{reportData.breakdown.dining_percentage || 0}%</div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--gold-700)', fontWeight: 600 }}>{formatCurrency(revenue.dining_revenue)}</div>
                            </div>
                            <div style={{ padding: '12px', borderRadius: '10px', background: '#faf8f5', border: '1px solid #f1ece4' }}>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Catering Events</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{reportData.breakdown.catering_percentage || 0}%</div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--gold-700)', fontWeight: 600 }}>{formatCurrency(revenue.catering_revenue)}</div>
                            </div>
                        </div>
                    )}

                    {/* Hall Performance */}
                    {activeReportTab === 'hall' && Array.isArray(reportData?.hall_performance) && reportData.hall_performance.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                            {reportData.hall_performance.map((hp, idx) => (
                                <div key={hp.hall_id || idx} style={{ padding: '12px', border: '1px solid #f1ece4', borderRadius: '10px', background: '#faf8f5' }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>{hp.hall_name || `Hall #${hp.hall_id}`}</div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                                        Inquiries: <strong>{hp.total_leads || 0}</strong> · Converted: <strong>{hp.converted_leads || 0}</strong>
                                    </div>
                                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--gold-700)', marginTop: '4px' }}>
                                        Revenue: {formatCurrency(hp.converted_revenue)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Lead Domain Summary */}
                    {activeReportTab === 'lead' && Array.isArray(reportData?.domain_summary) && reportData.domain_summary.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                            {reportData.domain_summary.map((ds, idx) => (
                                <div key={ds.domain || idx} style={{ padding: '12px', border: '1px solid #f1ece4', borderRadius: '10px', background: '#faf8f5' }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)', textTransform: 'capitalize' }}>{ds.domain}</div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                                        Total: <strong>{ds.total_leads || 0}</strong> · Converted: <strong>{ds.converted_leads || 0}</strong>
                                    </div>
                                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--gold-700)', marginTop: '4px' }}>
                                        Revenue: {formatCurrency(ds.converted_revenue)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Payment Method Breakdown */}
                    {activeReportTab === 'payment' && Array.isArray(reportData?.payment_method_summary) && reportData.payment_method_summary.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                            {reportData.payment_method_summary.map((pm, idx) => (
                                <div key={pm.payment_method || idx} style={{ padding: '12px', border: '1px solid #f1ece4', borderRadius: '10px', background: '#faf8f5' }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)', textTransform: 'uppercase' }}>
                                        {formatStatusLabel(pm.payment_method)}
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                                        Txns: <strong>{pm.total_transactions || 0}</strong>
                                    </div>
                                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--gold-700)', marginTop: '4px' }}>
                                        Captured: {formatCurrency(pm.captured_amount)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Dining / Catering Package Performance */}
                    {(activeReportTab === 'dining' || activeReportTab === 'catering') && Array.isArray(reportData?.package_performance) && reportData.package_performance.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                            {reportData.package_performance.map((pp, idx) => (
                                <div key={pp.package_id || idx} style={{ padding: '12px', border: '1px solid #f1ece4', borderRadius: '10px', background: '#faf8f5' }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>{pp.package_name || `Package #${pp.package_id}`}</div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                                        Inquiries: <strong>{pp.total_leads || 0}</strong> · Converted: <strong>{pp.converted_leads || 0}</strong>
                                    </div>
                                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--gold-700)', marginTop: '4px' }}>
                                        Revenue: {formatCurrency(pp.converted_revenue)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ─── Filter Toolbar ─── */}
            <div className="room-types-toolbar" style={{ flexWrap: 'wrap', gap: '10px', justifyContent: 'flex-start' }}>
                {/* Search Box with React Select */}
                <div className="room-types-search-select-wrap" style={{ minWidth: '240px', maxWidth: '340px', flex: '1 1 240px' }}>
                    <Select
                        options={searchSelectOptions}
                        value={currentSearchSelectValue}
                        inputValue={searchInputValue}
                        onChange={(selected, { action }) => {
                            if (action === 'clear' || !selected) {
                                setSearchQuery('');
                                setSearchInputValue('');
                            } else {
                                setSearchQuery(selected.value || '');
                                setSearchInputValue('');
                            }
                            setCurrentPage(1);
                        }}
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
                        placeholder="Search ref, customer, phone, package..."
                        isClearable
                        isSearchable
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                        noOptionsMessage={({ inputValue }) =>
                            inputValue ? `Filter for "${inputValue}"` : 'Type to search records...'
                        }
                    />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {/* Date Type Selector (tab-specific) */}
                    {(DATE_TYPE_OPTIONS_BY_TAB[activeReportTab] || []).length > 1 && (
                        <div style={{ minWidth: '135px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={
                                    (DATE_TYPE_OPTIONS_BY_TAB[activeReportTab] || []).find((opt) => opt.value === dateFilterType) ||
                                    (DATE_TYPE_OPTIONS_BY_TAB[activeReportTab] || [])[0]
                                }
                                onChange={(opt) => {
                                    setDateFilterType(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={DATE_TYPE_OPTIONS_BY_TAB[activeReportTab] || []}
                                title="Select Date Field to Filter"
                            />
                        </div>
                    )}

                    {/* Date Inputs */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <input
                            type="date"
                            value={fromDate}
                            onChange={(e) => {
                                setFromDate(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="admin-form-input"
                            style={{ height: '40px', padding: '6px 10px', fontSize: '0.82rem', borderRadius: '10px' }}
                            title="From Date"
                        />
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>to</span>
                        <input
                            type="date"
                            value={toDate}
                            onChange={(e) => {
                                setToDate(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="admin-form-input"
                            style={{ height: '40px', padding: '6px 10px', fontSize: '0.82rem', borderRadius: '10px' }}
                            title="To Date"
                        />
                    </div>

                    {/* Room Type Dropdown (room tab) */}
                    {activeReportTab === 'room' && (
                        <div style={{ minWidth: '160px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable
                                value={
                                    selectedRoomType === 'all'
                                        ? { value: 'all', label: 'All Room Types' }
                                        : {
                                            value: selectedRoomType,
                                            label: roomTypesList.find((rt) => String(rt.id) === String(selectedRoomType))?.name || `Type #${selectedRoomType}`,
                                        }
                                }
                                onChange={(opt) => {
                                    setSelectedRoomType(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={[
                                    { value: 'all', label: 'All Room Types' },
                                    ...roomTypesList.map((rt) => ({ value: String(rt.id), label: rt.name })),
                                ]}
                                title="Filter by Room Type"
                            />
                        </div>
                    )}

                    {/* Hall Venue Dropdown (hall tab) */}
                    {activeReportTab === 'hall' && (
                        <div style={{ minWidth: '160px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable
                                value={
                                    selectedHall === 'all'
                                        ? { value: 'all', label: 'All Hall Venues' }
                                        : {
                                            value: selectedHall,
                                            label: hallsList.find((h) => String(h.id) === String(selectedHall))?.name || `Hall #${selectedHall}`,
                                        }
                                }
                                onChange={(opt) => {
                                    setSelectedHall(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={[
                                    { value: 'all', label: 'All Hall Venues' },
                                    ...hallsList.map((h) => ({ value: String(h.id), label: h.name })),
                                ]}
                                title="Filter by Hall Venue"
                            />
                        </div>
                    )}

                    {/* Dining Package Dropdown (dining tab) */}
                    {activeReportTab === 'dining' && (
                        <div style={{ minWidth: '160px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable
                                value={
                                    selectedDiningPackage === 'all'
                                        ? { value: 'all', label: 'All Dining Packages' }
                                        : {
                                            value: selectedDiningPackage,
                                            label: diningPackagesList.find((p) => String(p.id) === String(selectedDiningPackage))?.name || `Package #${selectedDiningPackage}`,
                                        }
                                }
                                onChange={(opt) => {
                                    setSelectedDiningPackage(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={[
                                    { value: 'all', label: 'All Dining Packages' },
                                    ...diningPackagesList.map((p) => ({ value: String(p.id), label: p.name })),
                                ]}
                                title="Filter by Dining Package"
                            />
                        </div>
                    )}

                    {/* Catering Package Dropdown (catering tab) */}
                    {activeReportTab === 'catering' && (
                        <div style={{ minWidth: '160px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable
                                value={
                                    selectedCateringPackage === 'all'
                                        ? { value: 'all', label: 'All Catering Packages' }
                                        : {
                                            value: selectedCateringPackage,
                                            label: cateringPackagesList.find((p) => String(p.id) === String(selectedCateringPackage))?.name || `Package #${selectedCateringPackage}`,
                                        }
                                }
                                onChange={(opt) => {
                                    setSelectedCateringPackage(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={[
                                    { value: 'all', label: 'All Catering Packages' },
                                    ...cateringPackagesList.map((p) => ({ value: String(p.id), label: p.name })),
                                ]}
                                title="Filter by Catering Package"
                            />
                        </div>
                    )}

                    {/* Catering Event Type Dropdown (catering tab) */}
                    {activeReportTab === 'catering' && (
                        <div style={{ minWidth: '150px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={CATERING_EVENT_TYPE_OPTIONS.find((opt) => opt.value === selectedEventType) || CATERING_EVENT_TYPE_OPTIONS[0]}
                                onChange={(opt) => {
                                    setSelectedEventType(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={CATERING_EVENT_TYPE_OPTIONS}
                                title="Filter by Catering Event Type"
                            />
                        </div>
                    )}

                    {/* Lead Source Dropdown (lead tab) */}
                    {activeReportTab === 'lead' && (
                        <div style={{ minWidth: '140px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={LEAD_SOURCE_OPTIONS.find((opt) => opt.value === selectedLeadSource) || LEAD_SOURCE_OPTIONS[0]}
                                onChange={(opt) => {
                                    setSelectedLeadSource(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={LEAD_SOURCE_OPTIONS}
                                title="Filter by Lead Source"
                            />
                        </div>
                    )}

                    {/* Booking Status Dropdown (room, revenue, payment) */}
                    {(activeReportTab === 'room' || activeReportTab === 'revenue' || activeReportTab === 'payment') && (
                        <div style={{ minWidth: '160px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={BOOKING_STATUS_OPTIONS.find((opt) => opt.value === bookingStatusFilter) || BOOKING_STATUS_OPTIONS[0]}
                                onChange={(opt) => {
                                    setBookingStatusFilter(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={BOOKING_STATUS_OPTIONS}
                                title="Filter by Booking Status"
                            />
                        </div>
                    )}

                    {/* Payment Status Dropdown */}
                    {(activeReportTab === 'room' || activeReportTab === 'revenue' || activeReportTab === 'payment') && (
                        <div style={{ minWidth: '160px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={(activeReportTab === 'room' ? ROOM_PAYMENT_STATUS_OPTIONS : GATEWAY_PAYMENT_STATUS_OPTIONS).find(
                                    (opt) => opt.value === paymentStatusFilter
                                ) || (activeReportTab === 'room' ? ROOM_PAYMENT_STATUS_OPTIONS[0] : GATEWAY_PAYMENT_STATUS_OPTIONS[0])}
                                onChange={(opt) => {
                                    setPaymentStatusFilter(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={activeReportTab === 'room' ? ROOM_PAYMENT_STATUS_OPTIONS : GATEWAY_PAYMENT_STATUS_OPTIONS}
                                title="Filter by Payment Status"
                            />
                        </div>
                    )}

                    {/* Lead Status Dropdown (hall, lead, dining, catering) */}
                    {(activeReportTab === 'hall' || activeReportTab === 'lead' || activeReportTab === 'dining' || activeReportTab === 'catering') && (
                        <div style={{ minWidth: '150px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={LEAD_STATUS_OPTIONS.find((opt) => opt.value === leadStatusFilter) || LEAD_STATUS_OPTIONS[0]}
                                onChange={(opt) => {
                                    setLeadStatusFilter(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={LEAD_STATUS_OPTIONS}
                                title="Filter by Lead Status"
                            />
                        </div>
                    )}

                    {/* Payment Method filter (payment tab) */}
                    {activeReportTab === 'payment' && (
                        <div style={{ minWidth: '160px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={PAYMENT_METHOD_OPTIONS.find((opt) => opt.value === paymentMethodFilter) || PAYMENT_METHOD_OPTIONS[0]}
                                onChange={(opt) => {
                                    setPaymentMethodFilter(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={PAYMENT_METHOD_OPTIONS}
                                title="Filter by Payment Method"
                            />
                        </div>
                    )}

                    {/* Meal Type filter (dining tab) */}
                    {activeReportTab === 'dining' && (
                        <div style={{ minWidth: '140px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={MEAL_TYPE_OPTIONS.find((opt) => opt.value === mealTypeFilter) || MEAL_TYPE_OPTIONS[0]}
                                onChange={(opt) => {
                                    setMealTypeFilter(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={MEAL_TYPE_OPTIONS}
                                title="Filter by Meal Type"
                            />
                        </div>
                    )}

                    {/* Domain filter if on revenue or lead report */}
                    {(activeReportTab === 'revenue' || activeReportTab === 'lead') && (
                        <div style={{ minWidth: '140px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={DOMAIN_OPTIONS.find((opt) => opt.value === domainFilter) || DOMAIN_OPTIONS[0]}
                                onChange={(opt) => {
                                    setDomainFilter(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={DOMAIN_OPTIONS}
                                title="Filter by Domain"
                            />
                        </div>
                    )}

                    {/* Guest Count Range Filter (room, hall, lead, dining, catering) */}
                    {activeReportTab !== 'revenue' && activeReportTab !== 'payment' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <input
                                type="number"
                                placeholder="Min Guests"
                                value={minGuests}
                                onChange={(e) => {
                                    setMinGuests(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className="admin-form-input"
                                style={{ width: '85px', height: '40px', padding: '6px 8px', fontSize: '0.82rem', borderRadius: '10px' }}
                                min="0"
                                title="Minimum Guests"
                            />
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>-</span>
                            <input
                                type="number"
                                placeholder="Max Guests"
                                value={maxGuests}
                                onChange={(e) => {
                                    setMaxGuests(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className="admin-form-input"
                                style={{ width: '85px', height: '40px', padding: '6px 8px', fontSize: '0.82rem', borderRadius: '10px' }}
                                min="0"
                                title="Maximum Guests"
                            />
                        </div>
                    )}

                    {/* Amount Range Filter */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <input
                            type="number"
                            placeholder="Min ₹"
                            value={minAmount}
                            onChange={(e) => {
                                setMinAmount(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="admin-form-input"
                            style={{ width: '80px', height: '40px', padding: '6px 8px', fontSize: '0.82rem', borderRadius: '10px' }}
                            min="0"
                            step="0.01"
                            title="Minimum Amount"
                        />
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>-</span>
                        <input
                            type="number"
                            placeholder="Max ₹"
                            value={maxAmount}
                            onChange={(e) => {
                                setMaxAmount(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="admin-form-input"
                            style={{ width: '80px', height: '40px', padding: '6px 8px', fontSize: '0.82rem', borderRadius: '10px' }}
                            min="0"
                            step="0.01"
                            title="Maximum Amount"
                        />
                    </div>

                    {/* Sorting Filter */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <div style={{ minWidth: '135px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={(SORT_OPTIONS_BY_TAB[activeReportTab] || []).find((opt) => opt.value === sortBy) || (SORT_OPTIONS_BY_TAB[activeReportTab] || [])[0]}
                                onChange={(opt) => {
                                    setSortBy(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={SORT_OPTIONS_BY_TAB[activeReportTab] || []}
                                title="Sort Column"
                            />
                        </div>
                        <div style={{ minWidth: '85px' }}>
                            <Select
                                styles={reactSelectStyles}
                                isSearchable={false}
                                value={SORT_ORDER_OPTIONS.find((opt) => opt.value === sortOrder) || SORT_ORDER_OPTIONS[0]}
                                onChange={(opt) => {
                                    setSortOrder(opt.value);
                                    setCurrentPage(1);
                                }}
                                options={SORT_ORDER_OPTIONS}
                                title="Sort Direction"
                            />
                        </div>
                    </div>

                    {/* Reset Filters */}
                    {(searchQuery || fromDate || toDate || minAmount || maxAmount || minGuests || maxGuests ||
                        selectedRoomType !== 'all' || selectedHall !== 'all' || selectedDiningPackage !== 'all' ||
                        selectedCateringPackage !== 'all' || selectedLeadSource !== 'all' || selectedEventType !== 'all' ||
                        bookingStatusFilter !== 'all' || paymentStatusFilter !== 'all' || leadStatusFilter !== 'all' ||
                        domainFilter !== 'all' || paymentMethodFilter !== 'all' || mealTypeFilter !== 'all') && (
                            <button type="button" onClick={handleResetFilters} className="admin-secondary-btn" style={{ height: '40px', padding: '0 14px', fontSize: '0.8rem' }}>
                                Reset
                            </button>
                        )}
                </div>
            </div>

            {/* ─── Data Table Panel ─── */}
            <div className="admin-table-card">
                {isLoading ? (
                    <div className="dashboard-loading-state" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                        <div className="admin-spinner" style={{ width: '32px', height: '32px', border: '3px solid rgba(212, 160, 23, 0.2)', borderTopColor: '#d4a017', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 12px' }} />
                        <p style={{ fontSize: '0.9rem', fontWeight: 500 }}>Loading report data from server...</p>
                    </div>
                ) : error ? (
                    <div className="dashboard-empty-state" style={{ borderColor: '#fecaca', background: '#fffafa' }}>
                        <div className="dashboard-empty-state__icon-wrap" style={{ background: '#fee2e2', color: '#dc2626' }}>
                            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10" />
                                <line x1="12" y1="8" x2="12" y2="12" />
                                <line x1="12" y1="16" x2="12.01" y2="16" />
                            </svg>
                        </div>
                        <h4 className="dashboard-empty-state__title" style={{ color: '#991b1b' }}>Report Unavailable</h4>
                        <p className="dashboard-empty-state__desc" style={{ maxWidth: '540px', color: '#7f1d1d' }}>
                            {error}
                        </p>
                        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                            <button type="button" className="admin-primary-btn" onClick={fetchReport}>
                                Retry Report
                            </button>
                            <button type="button" className="admin-secondary-btn" onClick={handleResetFilters}>
                                Reset Filters
                            </button>
                        </div>
                    </div>
                ) : records.length === 0 ? (
                    <div className="dashboard-empty-state">
                        <div className="dashboard-empty-state__icon-wrap">
                            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10" />
                                <line x1="12" y1="8" x2="12" y2="12" />
                                <line x1="12" y1="16" x2="12.01" y2="16" />
                            </svg>
                        </div>
                        <h4 className="dashboard-empty-state__title">No Records Found</h4>
                        <p className="dashboard-empty-state__desc">
                            No report rows matched your active filter parameters or date range.
                        </p>
                        <button type="button" className="admin-secondary-btn" onClick={handleResetFilters}>
                            Clear Filters
                        </button>
                    </div>
                ) : (
                    <>
                        <div className="admin-table-responsive">
                            <table className="admin-table">
                                <thead>
                                    {activeReportTab === 'room' && (
                                        <tr>
                                            <th style={{ width: '110px' }}>Booking Ref</th>
                                            <th>Customer Details</th>
                                            <th>Stay Dates & Nights</th>
                                            <th>Rooms & Guests</th>
                                            <th>Booking Status</th>
                                            <th>Payment Status</th>
                                            <th style={{ textAlign: 'right' }}>Total Amount</th>
                                            <th style={{ textAlign: 'right', width: '80px' }}>Action</th>
                                        </tr>
                                    )}

                                    {activeReportTab === 'revenue' && (
                                        <tr>
                                            <th style={{ width: '110px' }}>Ref / ID</th>
                                            <th>Domain</th>
                                            <th>Customer / Client</th>
                                            <th>Revenue Date</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Amount</th>
                                            <th style={{ textAlign: 'right', width: '80px' }}>Action</th>
                                        </tr>
                                    )}

                                    {(activeReportTab === 'hall' || activeReportTab === 'lead' || activeReportTab === 'dining' || activeReportTab === 'catering') && (
                                        <tr>
                                            <th style={{ width: '90px' }}>Lead #</th>
                                            <th>Customer / Client</th>
                                            <th>Domain / Category</th>
                                            <th>Event Date & Time</th>
                                            <th>Guests</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Budget / Amount</th>
                                            <th style={{ textAlign: 'right', width: '80px' }}>Action</th>
                                        </tr>
                                    )}

                                    {activeReportTab === 'payment' && (
                                        <tr>
                                            <th style={{ width: '90px' }}>Payment #</th>
                                            <th>Razorpay Payment ID</th>
                                            <th>Customer Details</th>
                                            <th>Payment Date</th>
                                            <th>Method</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Amount</th>
                                            <th style={{ textAlign: 'right', width: '80px' }}>Action</th>
                                        </tr>
                                    )}
                                </thead>
                                <tbody>
                                    {normalizedRecords.map((item, idx) => {
                                        return (
                                            <tr key={item.id || item.payment_id || item.revenue_id || idx} className="admin-table-row">
                                                {/* Room Bookings Table Row */}
                                                {activeReportTab === 'room' && (
                                                    <>
                                                        <td className="admin-table-cell--id">
                                                            <span style={{ color: 'var(--gold-700)', fontWeight: 700 }}>
                                                                #{item.bookingReference}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                                                    {item.customerName || 'Guest'}
                                                                </span>
                                                                {item.customerPhone && (
                                                                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                                        {item.customerPhone}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                <span style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                                                                    {formatDate(item.checkInDate)} → {formatDate(item.checkOutDate)}
                                                                </span>
                                                                {item.nights !== null && item.nights !== undefined && (
                                                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                                                        {item.nights} Night{Number(item.nights) === 1 ? '' : 's'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                <span style={{ fontSize: '0.82rem' }}>
                                                                    {item.roomCount ? `${item.roomCount} Room(s)` : 'Room Stay'} · {item.totalGuests || 1} Guests
                                                                </span>
                                                                {Array.isArray(item.rooms) && item.rooms.length > 0 && (
                                                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                                                                        Room(s): {item.rooms.map((r) => r.room_number || r.room_id).filter(Boolean).join(', ')}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span className={`admin-status-badge ${getStatusBadgeClass(item.bookingStatus)}`}>
                                                                <span className="admin-status-dot" />
                                                                {formatStatusLabel(item.bookingStatus)}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span className={`admin-status-badge ${getStatusBadgeClass(item.paymentStatus)}`}>
                                                                <span className="admin-status-dot" />
                                                                {formatStatusLabel(item.paymentStatus)}
                                                            </span>
                                                        </td>
                                                        <td style={{ textAlign: 'right' }}>
                                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                                                <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                                                                    {formatCurrency(item.totalAmount)}
                                                                </span>
                                                                {item.amountReceived > 0 && item.amountReceived < item.totalAmount && (
                                                                    <span style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 600 }}>
                                                                        Recv: {formatCurrency(item.amountReceived)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </>
                                                )}

                                                {/* Revenue Report Table Row */}
                                                {activeReportTab === 'revenue' && (
                                                    <>
                                                        <td className="admin-table-cell--id">
                                                            <span style={{ color: 'var(--gold-700)', fontWeight: 700 }}>
                                                                #{item.reference_no || item.reference_number || item.revenue_id || item.id}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span className="room-type-slug-badge" style={{ textTransform: 'uppercase' }}>
                                                                {item.domain || 'Room'}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                                                {item.customer_name || item.name || 'Client'}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span style={{ fontSize: '0.82rem' }}>
                                                                {formatDate(item.revenue_date || item.created_at)}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span className={`admin-status-badge ${getStatusBadgeClass(item.payment_status || item.booking_status || 'captured')}`}>
                                                                <span className="admin-status-dot" />
                                                                {formatStatusLabel(item.payment_status || item.booking_status || 'Paid')}
                                                            </span>
                                                        </td>
                                                        <td style={{ textAlign: 'right' }}>
                                                            <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                                                                {formatCurrency(item.amount || item.total_amount)}
                                                            </span>
                                                        </td>
                                                    </>
                                                )}

                                                {/* Leads / Halls / Dining / Catering Table Row */}
                                                {(activeReportTab === 'hall' || activeReportTab === 'lead' || activeReportTab === 'dining' || activeReportTab === 'catering') && (
                                                    <>
                                                        <td className="admin-table-cell--id">#{item.leadReference || item.id}</td>
                                                        <td>
                                                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                                                    {item.customerName || 'Client'}
                                                                </span>
                                                                {item.customerPhone && (
                                                                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                                        {item.customerPhone}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span className="room-type-assigned-pill" style={{ textTransform: 'capitalize' }}>
                                                                {item.packageName || item.domain || activeReportTab}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                <span style={{ fontSize: '0.82rem' }}>
                                                                    {formatDate(item.eventDate || item.createdAt)}
                                                                </span>
                                                                {item.eventTime && (
                                                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                                                        🕒 {item.eventTime}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span style={{ fontSize: '0.82rem' }}>
                                                                {item.guestCount !== null ? `👥 ${item.guestCount}` : '—'}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span className={`admin-status-badge ${getStatusBadgeClass(item.status)}`}>
                                                                <span className="admin-status-dot" />
                                                                {formatStatusLabel(item.status)}
                                                            </span>
                                                        </td>
                                                        <td style={{ textAlign: 'right' }}>
                                                            <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                                                                {formatCurrency(item.convertedAmount ?? item.estimatedAmount ?? 0)}
                                                            </span>
                                                        </td>
                                                    </>
                                                )}

                                                {/* Payment Transactions Table Row */}
                                                {activeReportTab === 'payment' && (
                                                    <>
                                                        <td className="admin-table-cell--id">
                                                            #{item.payment_id || item.id || (item.bookingReference ? `Bk-${item.bookingReference}` : idx + 1)}
                                                        </td>
                                                        <td>
                                                            <span style={{ fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 600 }}>
                                                                {item.razorpayPaymentId && item.razorpayPaymentId !== '—'
                                                                    ? item.razorpayPaymentId
                                                                    : (item.raw?.record_type === 'admin_manual_booking_payment' ? 'Manual Collection' : '—')}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                                                    {item.customerName || 'Customer'}
                                                                </span>
                                                                {item.customerPhone && (
                                                                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                                        {item.customerPhone}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span style={{ fontSize: '0.82rem' }}>
                                                                {formatDate(item.paidAt || item.createdAt)}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span className="room-type-assigned-pill" style={{ textTransform: 'uppercase', fontSize: '0.75rem' }}>
                                                                {formatStatusLabel(item.method || 'Online')}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span className={`admin-status-badge ${getStatusBadgeClass(item.status)}`}>
                                                                <span className="admin-status-dot" />
                                                                {formatStatusLabel(item.status)}
                                                            </span>
                                                        </td>
                                                        <td style={{ textAlign: 'right' }}>
                                                            <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                                                                {formatCurrency(item.amount)}
                                                            </span>
                                                        </td>
                                                    </>
                                                )}

                                                {/* Action Column */}
                                                <td style={{ textAlign: 'right' }}>
                                                    <button
                                                        type="button"
                                                        className="admin-action-btn admin-action-btn--view"
                                                        onClick={() => setViewingRecord(item)}
                                                        title="View Record Details"
                                                    >
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                            <path d="M1 12 s4 -8 11 -8 11 8 11 8 -4 8 -11 8 -11 -8 -11 -8 z" />
                                                            <circle cx="12" cy="12" r="3" />
                                                        </svg>
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination */}
                        <Pagination
                            currentPage={currentPage}
                            totalItems={totalRecords}
                            pageSize={pageSize}
                            onPageChange={setCurrentPage}
                            onPageSizeChange={setPageSize}
                        />
                    </>
                )}
            </div>

            {/* ─── Detail Modal (Comprehensive Inspection) ─── */}
            {viewingRecord && (
                <div className="admin-modal-overlay" onClick={() => setViewingRecord(null)}>
                    <div className="admin-modal admin-modal--medium" onClick={(e) => e.stopPropagation()} role="dialog">
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">Report Item Details</h3>
                                <p className="admin-modal__subtitle">
                                    Reference: #{viewingRecord.bookingReference || viewingRecord.booking_reference || viewingRecord.leadReference || viewingRecord.reference_no || viewingRecord.id || viewingRecord.revenue_id}
                                </p>
                            </div>
                            <button type="button" className="admin-modal__close-btn" onClick={() => setViewingRecord(null)}>
                                ×
                            </button>
                        </div>

                        <div className="admin-modal__body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                                <div>
                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                        Customer / Recipient
                                    </span>
                                    <p style={{ margin: '4px 0 0', fontWeight: 700, fontSize: '0.94rem' }}>
                                        {viewingRecord.customerName || viewingRecord.customer_name || viewingRecord.name || (viewingRecord.customer_id ? `Customer #${viewingRecord.customer_id}` : 'Client')}
                                    </p>
                                </div>
                                <div>
                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                        Contact Phone / Email
                                    </span>
                                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                                        {viewingRecord.customerPhone || viewingRecord.customer_phone || viewingRecord.phone || viewingRecord.customerEmail || viewingRecord.customer_email || viewingRecord.email || '—'}
                                    </p>
                                </div>
                                <div>
                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                        Status
                                    </span>
                                    <div style={{ marginTop: '4px' }}>
                                        <span className={`admin-status-badge ${getStatusBadgeClass(viewingRecord.bookingStatus || viewingRecord.status || viewingRecord.paymentStatus || viewingRecord.payment_status)}`}>
                                            <span className="admin-status-dot" />
                                            {formatStatusLabel(viewingRecord.bookingStatus || viewingRecord.status || viewingRecord.paymentStatus || viewingRecord.payment_status)}
                                        </span>
                                    </div>
                                </div>
                                <div>
                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                        Total Amount / Budget
                                    </span>
                                    <p style={{ margin: '4px 0 0', fontWeight: 800, fontSize: '1.05rem', color: 'var(--gold-700)' }}>
                                        {formatCurrency(viewingRecord.totalAmount || viewingRecord.amount || viewingRecord.convertedAmount || viewingRecord.estimatedAmount || viewingRecord.budget)}
                                    </p>
                                </div>

                                {viewingRecord.checkInDate && (
                                    <div>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Stay Period
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                                            {formatDate(viewingRecord.checkInDate)} to {formatDate(viewingRecord.checkOutDate)}
                                            {viewingRecord.nights ? ` (${viewingRecord.nights} Nights)` : ''}
                                        </p>
                                    </div>
                                )}

                                {viewingRecord.eventDate && (
                                    <div>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Event Schedule
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                                            {formatDate(viewingRecord.eventDate)} {viewingRecord.eventTime ? `at ${viewingRecord.eventTime}` : ''}
                                        </p>
                                    </div>
                                )}

                                {viewingRecord.packageName && (
                                    <div>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Package / Venue
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.86rem', fontWeight: 600 }}>
                                            {viewingRecord.packageName}
                                        </p>
                                    </div>
                                )}

                                {viewingRecord.guestCount !== undefined && viewingRecord.guestCount !== null && (
                                    <div>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Guest Count
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                                            👥 {viewingRecord.guestCount} Guests
                                        </p>
                                    </div>
                                )}

                                {viewingRecord.roomCount !== undefined && (
                                    <div>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Room Details
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                                            {viewingRecord.roomCount} Room(s)
                                            {Array.isArray(viewingRecord.rooms) && viewingRecord.rooms.length > 0
                                                ? ` · Room Numbers: ${viewingRecord.rooms.map((r) => r.room_number).join(', ')}`
                                                : ''}
                                        </p>
                                    </div>
                                )}

                                {viewingRecord.razorpayPaymentId && viewingRecord.razorpayPaymentId !== '—' && (
                                    <div>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Razorpay Transaction
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontFamily: 'monospace', fontSize: '0.84rem' }}>
                                            ID: {viewingRecord.razorpayPaymentId}
                                        </p>
                                    </div>
                                )}

                                {viewingRecord.venueAddress && (
                                    <div style={{ gridColumn: 'span 2' }}>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Venue Address
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                                            {viewingRecord.venueAddress}
                                        </p>
                                    </div>
                                )}

                                {viewingRecord.specialRequest && (
                                    <div style={{ gridColumn: 'span 2' }}>
                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                            Special Request / Notes
                                        </span>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                                            {viewingRecord.specialRequest}
                                        </p>
                                    </div>
                                )}

                                <div>
                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                        Recorded Date
                                    </span>
                                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                                        {formatDate(viewingRecord.createdAt || viewingRecord.created_at || viewingRecord.revenue_date)}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="admin-modal__footer" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="admin-secondary-btn" onClick={() => setViewingRecord(null)}>
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ReportsModule;
