import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Select from 'react-select';
import { dashboardApi } from '../services/dashboardApi';
import { normalizeLead, getAuthSession } from '../services/Utils';

/**
 * Custom React Select styling matching SM Lodge & SM Mahal Admin theme
 */
const reactSelectStyles = {
    control: (base, state) => ({
        ...base,
        backgroundColor: '#ffffff',
        borderColor: state.isFocused ? '#d4a017' : 'rgba(40, 30, 20, 0.16)',
        borderRadius: '8px',
        minHeight: '34px',
        height: '34px',
        fontSize: '0.82rem',
        boxShadow: state.isFocused ? '0 0 0 2px rgba(212, 160, 23, 0.2)' : 'none',
        '&:hover': {
            borderColor: '#d4a017',
        },
        cursor: 'pointer',
    }),
    valueContainer: (base) => ({
        ...base,
        padding: '0 8px',
        height: '34px',
    }),
    indicatorsContainer: (base) => ({
        ...base,
        height: '34px',
    }),
    dropdownIndicator: (base) => ({
        ...base,
        padding: '4px',
        color: '#78716c',
        '&:hover': {
            color: '#d4a017',
        },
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
        fontSize: '0.82rem',
        cursor: 'pointer',
        '&:active': {
            backgroundColor: '#f5edd8',
        },
    }),
    placeholder: (base) => ({
        ...base,
        color: '#a8a29e',
        fontSize: '0.82rem',
    }),
    singleValue: (base) => ({
        ...base,
        color: 'var(--text-primary)',
        fontWeight: '600',
        fontSize: '0.82rem',
    }),
    input: (base) => ({
        ...base,
        margin: 0,
        padding: 0,
        color: 'var(--text-primary)',
        fontSize: '0.82rem',
    }),
    menu: (base) => ({
        ...base,
        borderRadius: '10px',
        border: '1px solid rgba(201, 148, 20, 0.25)',
        boxShadow: '0 10px 25px rgba(0, 0, 0, 0.1)',
        zIndex: 99999,
        maxWidth: '100%',
        overflow: 'hidden',
    }),
    menuPortal: (base) => ({
        ...base,
        zIndex: 99999,
    }),
};

// Date Presets for quick filtering
const DATE_PRESET_OPTIONS = [
    { value: 'all_time', label: 'All Time' },
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'last_7_days', label: 'Last 7 Days' },
    { value: 'last_30_days', label: 'Last 30 Days' },
    { value: 'this_month', label: 'This Month' },
    { value: 'last_month', label: 'Last Month' },
    { value: 'this_year', label: 'This Year' },
    { value: 'custom', label: 'Custom Range' },
];

/**
 * Format local Date to YYYY-MM-DD avoiding UTC offset drift
 */
const toLocalDateString = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/**
 * Calculate preset start and end dates
 */
const getPresetDates = (presetValue) => {
    const now = new Date();
    const todayStr = toLocalDateString(now);

    if (presetValue === 'today') {
        return { from: todayStr, to: todayStr };
    }
    if (presetValue === 'yesterday') {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        const yStr = toLocalDateString(y);
        return { from: yStr, to: yStr };
    }
    if (presetValue === 'last_7_days') {
        const d = new Date(now);
        d.setDate(d.getDate() - 6);
        return { from: toLocalDateString(d), to: todayStr };
    }
    if (presetValue === 'last_30_days') {
        const d = new Date(now);
        d.setDate(d.getDate() - 29);
        return { from: toLocalDateString(d), to: todayStr };
    }
    if (presetValue === 'this_month') {
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        return { from: toLocalDateString(firstDay), to: todayStr };
    }
    if (presetValue === 'last_month') {
        const firstDay = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const lastDay = new Date(now.getFullYear(), now.getMonth(), 0);
        return { from: toLocalDateString(firstDay), to: toLocalDateString(lastDay) };
    }
    if (presetValue === 'this_year') {
        const firstDay = new Date(now.getFullYear(), 0, 1);
        return { from: toLocalDateString(firstDay), to: todayStr };
    }
    if (presetValue === 'all_time') {
        return { from: '', to: '' };
    }
    return null;
};

/**
 * Clean Empty State Component
 * Follows the Room Type / Room Admin design pattern.
 */
const EmptyState = ({ title, description, icon }) => {
    return (
        <div className="dashboard-empty-state" style={{ padding: '40px 20px' }}>
            <div className="dashboard-empty-state__icon-wrap">
                {icon || (
                    <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                )}
            </div>
            <h4 className="dashboard-empty-state__title">{title}</h4>
            <p className="dashboard-empty-state__desc">{description}</p>
        </div>
    );
};

const AdminDashboard = () => {
    const [overviewData, setOverviewData] = useState(null);
    const [bookingStatsData, setBookingStatsData] = useState(null);
    const [leadStatsData, setLeadStatsData] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeTab, setActiveTab] = useState('bookings'); // 'bookings' | 'leads' | 'payments' | 'notifications'
    const [lastSyncTime, setLastSyncTime] = useState(null);

    // Date range filters supported by backend (from_date, to_date in YYYY-MM-DD)
    const [selectedPreset, setSelectedPreset] = useState('all_time');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [dateError, setDateError] = useState('');

    // Fetch dashboard overview, booking, and lead data with synchronized date filters
    const fetchDashboardData = useCallback(async (customFromDate, customToDate) => {
        const from = customFromDate !== undefined ? customFromDate : fromDate;
        const to = customToDate !== undefined ? customToDate : toDate;

        if (from && to && from > to) {
            setDateError('From date cannot be after To date.');
            return;
        }
        setDateError('');
        setIsLoading(true);
        setError(null);
        try {
            const overviewParams = {};
            if (from) overviewParams.from_date = from;
            if (to) overviewParams.to_date = to;

            const bookingParams = {};
            if (from) bookingParams.created_from = from;
            if (to) bookingParams.created_to = to;

            const leadParams = {};
            if (from) leadParams.from_date = from;
            if (to) leadParams.to_date = to;

            // Fetch primary overview, booking, and lead statistics in parallel
            const [overviewResp, bookingResp, leadResp] = await Promise.allSettled([
                dashboardApi.getOverview(overviewParams),
                dashboardApi.getBookingStats(bookingParams),
                dashboardApi.getLeadStats(leadParams)
            ]);

            if (overviewResp.status === 'fulfilled') {
                const response = overviewResp.value;
                if (response && response.success && response.data) {
                    const payload = (response.data.data && typeof response.data.data === 'object')
                        ? response.data.data
                        : response.data;
                    setOverviewData(payload);
                    setLastSyncTime(new Date());
                } else if (response && response.data && typeof response.data === 'object') {
                    const payload = (response.data.data && typeof response.data.data === 'object')
                        ? response.data.data
                        : response.data;
                    setOverviewData(payload);
                    setLastSyncTime(new Date());
                } else {
                    setOverviewData(null);
                    if (response && response.error) {
                        setError(response.error);
                    }
                }
            } else {
                console.error('Error fetching dashboard overview:', overviewResp.reason);
                setError(overviewResp.reason?.message || 'Unable to connect to dashboard API.');
            }

            if (bookingResp.status === 'fulfilled') {
                const bResponse = bookingResp.value;
                if (bResponse && (bResponse.success || bResponse.data)) {
                    const bPayload = (bResponse.data?.data && typeof bResponse.data.data === 'object')
                        ? bResponse.data.data
                        : bResponse.data;
                    setBookingStatsData(bPayload);
                }
            }

            if (leadResp.status === 'fulfilled') {
                const lResponse = leadResp.value;
                if (lResponse && (lResponse.success || lResponse.data)) {
                    const lPayload = (lResponse.data?.data && typeof lResponse.data.data === 'object')
                        ? lResponse.data.data
                        : lResponse.data;
                    setLeadStatsData(lPayload);
                }
            }
        } catch (err) {
            console.error('Error fetching dashboard overview:', err);
            setError(err?.message || 'Unable to connect to dashboard API.');
        } finally {
            setIsLoading(false);
        }
    }, [fromDate, toDate]);

    useEffect(() => {
        fetchDashboardData();
    }, [fetchDashboardData]);

    // Handle Preset selection change
    const handlePresetChange = (selectedOption) => {
        if (!selectedOption) return;
        const val = selectedOption.value;
        setSelectedPreset(val);
        if (val === 'custom') {
            return;
        }
        const dates = getPresetDates(val);
        if (dates) {
            setFromDate(dates.from);
            setToDate(dates.to);
            setDateError('');
            fetchDashboardData(dates.from, dates.to);
        }
    };

    // Build source map from bookingStatsData to map booking_source by booking ID
    const bookingSourceMap = useMemo(() => {
        const map = {};
        if (bookingStatsData?.recent_bookings) {
            bookingStatsData.recent_bookings.forEach((b) => {
                const src = b.amount?.booking_source || b.booking_source;
                if (src && b.id) {
                    map[b.id] = src;
                }
            });
        }
        if (bookingStatsData?.bookings) {
            bookingStatsData.bookings.forEach((b) => {
                const src = b.amount?.booking_source || b.booking_source;
                if (src && b.id) {
                    map[b.id] = src;
                }
            });
        }
        return map;
    }, [bookingStatsData]);

    // Currency Formatter
    const currencySymbol = overviewData?.meta?.currency_symbol || '₹';
    const formatCurrency = (val) => {
        if (val === null || val === undefined || isNaN(Number(val))) {
            return `${currencySymbol}0.00`;
        }
        return `${currencySymbol}${Number(val).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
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
                year: 'numeric'
            });
        } catch {
            return dateString;
        }
    };

    // DateTime Formatter
    const formatDateTime = (dateString) => {
        if (!dateString) return '—';
        try {
            const d = new Date(dateString);
            if (isNaN(d.getTime())) return dateString;
            return d.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return dateString;
        }
    };

    // Format Status String
    const formatStatusLabel = (status) => {
        if (!status) return 'Pending';
        return status
            .split('_')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ');
    };

    // Helper for Status Badge Class
    const getStatusBadgeClass = (status) => {
        const s = (status || '').toLowerCase();
        if (['confirmed', 'active', 'completed', 'paid', 'captured', 'sent'].includes(s)) {
            return 'admin-status-badge--confirmed';
        }
        if (['checked_in', 'contacted'].includes(s)) {
            return 'admin-status-badge--checked_in';
        }
        if (['checked_out', 'converted', 'follow_up'].includes(s)) {
            return 'admin-status-badge--checked_out';
        }
        if (['cancelled', 'lost', 'failed', 'inactive', 'revoked', 'blocked'].includes(s)) {
            return 'admin-status-badge--cancelled';
        }
        return 'admin-status-badge--pending';
    };

    // Extracting backend data safely
    const kpis = overviewData?.kpis;
    const masterData = overviewData?.master_data;
    const recent = overviewData?.recent;
    const recentBookings = recent?.bookings || [];
    const recentLeads = recent?.leads || [];
    const recentPayments = recent?.payments || [];
    const recentNotifications = recent?.notifications || [];
    const monthlyTrends = overviewData?.trends?.monthly || [];

    // Role detection (Admin vs Staff)
    const adminSession = getAuthSession('admin');
    const userRole = overviewData?.user_scope?.role || adminSession?.user?.role || 'admin';
    const isStaff = userRole === 'staff';

    // Calculate room availability percentages
    const totalRooms = masterData?.rooms?.total || 0;
    const availableRooms = masterData?.rooms?.available || 0;
    const maintenanceRooms = masterData?.rooms?.maintenance || 0;
    const inactiveRooms = masterData?.rooms?.inactive || 0;
    const roomAvailPct = totalRooms > 0 ? Math.round((availableRooms / totalRooms) * 100) : 0;
    const roomMaintPct = totalRooms > 0 ? Math.round((maintenanceRooms / totalRooms) * 100) : 0;
    const roomInactPct = totalRooms > 0 ? Math.round((inactiveRooms / totalRooms) * 100) : 0;

    // Calculate hall availability percentages
    const totalHalls = masterData?.halls?.total || 0;
    const availableHalls = masterData?.halls?.available || 0;
    const maintenanceHalls = masterData?.halls?.maintenance || 0;
    const inactiveHalls = masterData?.halls?.inactive || 0;
    const hallAvailPct = totalHalls > 0 ? Math.round((availableHalls / totalHalls) * 100) : 0;
    const hallMaintPct = totalHalls > 0 ? Math.round((maintenanceHalls / totalHalls) * 100) : 0;
    const hallInactPct = totalHalls > 0 ? Math.round((inactiveHalls / totalHalls) * 100) : 0;

    // Trend activity check
    const hasTrendActivity = monthlyTrends.length > 0 && monthlyTrends.some(
        m => (Number(m.bookings || m.room_bookings || 0) > 0 || Number(m.total_revenue || 0) > 0)
    );

    // Hall domain metrics from lead.php and overview.php
    const hallStats = useMemo(() => {
        const fromLead = leadStatsData?.by_domain?.hall;
        const fromOverview = Array.isArray(overviewData?.leads?.by_domain)
            ? overviewData.leads.by_domain.find(d => d.domain === 'hall')
            : null;
        return {
            total: fromLead?.count ?? fromOverview?.total_leads ?? 0,
            converted: fromLead?.converted_count ?? fromOverview?.converted_leads ?? 0,
            estimatedAmount: fromLead?.estimated_amount ?? fromOverview?.estimated_amount ?? 0,
            convertedAmount: fromLead?.converted_amount ?? fromOverview?.converted_amount ?? 0,
        };
    }, [leadStatsData, overviewData]);

    // Catering domain metrics from lead.php and overview.php
    const cateringStats = useMemo(() => {
        const fromLead = leadStatsData?.by_domain?.catering;
        const fromOverview = Array.isArray(overviewData?.leads?.by_domain)
            ? overviewData.leads.by_domain.find(d => d.domain === 'catering')
            : null;
        return {
            total: fromLead?.count ?? fromOverview?.total_leads ?? 0,
            converted: fromLead?.converted_count ?? fromOverview?.converted_leads ?? 0,
            estimatedAmount: fromLead?.estimated_amount ?? fromOverview?.estimated_amount ?? 0,
            convertedAmount: fromLead?.converted_amount ?? fromOverview?.converted_amount ?? 0,
        };
    }, [leadStatsData, overviewData]);

    // Lead source distribution (Online Website vs Walk-in / Direct In-person / Phone)
    const leadSourceStats = useMemo(() => {
        const sources = leadStatsData?.by_source || [];
        const websiteRow = sources.find(s => s.source === 'website');
        const onlineCount = Number(websiteRow?.lead_count || 0);
        const onlineConverted = Number(websiteRow?.converted_count || 0);
        const onlineRevenue = Number(websiteRow?.converted_amount || 0);

        const directRows = sources.filter(s => s.source !== 'website');
        const directCount = directRows.reduce((sum, r) => sum + Number(r.lead_count || 0), 0);
        const directConverted = directRows.reduce((sum, r) => sum + Number(r.converted_count || 0), 0);
        const directRevenue = directRows.reduce((sum, r) => sum + Number(r.converted_amount || 0), 0);

        return {
            online: { count: onlineCount, converted: onlineConverted, revenue: onlineRevenue },
            walkin: { count: directCount, converted: directConverted, revenue: directRevenue },
        };
    }, [leadStatsData]);

    // Tab options for standardized react-select
    const tabOptions = useMemo(() => [
        { value: 'bookings', label: `Recent Bookings (${recentBookings.length})` },
        { value: 'leads', label: `Global Leads (${recentLeads.length})` },
        { value: 'payments', label: `Payments (${recentPayments.length})` },
        { value: 'notifications', label: `Notifications (${recentNotifications.length})` },
    ], [recentBookings.length, recentLeads.length, recentPayments.length, recentNotifications.length]);

    return (
        <div className="admin-dashboard-container">
            {/* ─── Dashboard Header ─── */}
            <div className="dashboard-page-header">
                <div className="dashboard-page-header__info">
                    <h2 className="dashboard-page-header__title">
                        {isStaff ? 'Staff Dashboard' : 'Admin Dashboard'}
                    </h2>
                    <p className="dashboard-page-header__desc">
                        {isStaff
                            ? 'Real-time operations console for your assigned leads, reservations, and venue activity.'
                            : 'Real-time management console for SM Lodge & SM Mahal wedding halls, guest suites, catering, and reservations.'}
                    </p>
                </div>
                <div className="dashboard-header-actions">
                    <div className="venue-status-chip">
                        <span className="venue-status-chip__dot" />
                        <span className="venue-status-chip__text">
                            {isLoading ? 'Syncing...' : 'System Live'}
                        </span>
                    </div>
                    {lastSyncTime && (
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            Updated {lastSyncTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                    )}
                    <button
                        type="button"
                        className="dashboard-refresh-btn"
                        onClick={fetchDashboardData}
                        disabled={isLoading}
                        title="Refresh dashboard data"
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
                            style={{ animation: isLoading ? 'spin 0.8s linear infinite' : 'none' }}
                        >
                            <polyline points="23 4 23 10 17 10" />
                            <polyline points="1 20 1 14 7 14" />
                            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                        </svg>
                    </button>
                </div>
            </div>

            {/* ─── Supported Date Range Controls (from_date & to_date) ─── */}
            <div className="dashboard-date-filter-bar">
                <div className="dashboard-date-filter-group">
                    <div className="dashboard-date-filter-title">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--gold-700)', flexShrink: 0 }}>
                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                            <line x1="16" y1="2" x2="16" y2="6" />
                            <line x1="8" y1="2" x2="8" y2="6" />
                            <line x1="3" y1="10" x2="21" y2="10" />
                        </svg>
                        <span className="dashboard-date-filter-title-text">
                            Filter Period:
                        </span>
                    </div>

                    {/* Standardized Preset Dropdown using react-select */}
                    <div style={{ minWidth: '150px', flex: '0 0 auto' }}>
                        <Select
                            options={DATE_PRESET_OPTIONS}
                            value={DATE_PRESET_OPTIONS.find(opt => opt.value === selectedPreset) || DATE_PRESET_OPTIONS[0]}
                            onChange={handlePresetChange}
                            styles={reactSelectStyles}
                            isSearchable={false}
                            menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                            aria-label="Select Date Range Preset"
                        />
                    </div>

                    <div className="dashboard-date-filter-inputs-row">
                        <div className="dashboard-date-filter-field">
                            <label htmlFor="dashboard-from-date" className="dashboard-date-filter-label">From:</label>
                            <input
                                id="dashboard-from-date"
                                type="date"
                                className="dashboard-date-filter-input"
                                value={fromDate}
                                max={toDate || undefined}
                                onChange={(e) => {
                                    setFromDate(e.target.value);
                                    setSelectedPreset('custom');
                                    if (dateError) setDateError('');
                                }}
                            />
                        </div>

                        <div className="dashboard-date-filter-field">
                            <label htmlFor="dashboard-to-date" className="dashboard-date-filter-label">To:</label>
                            <input
                                id="dashboard-to-date"
                                type="date"
                                className="dashboard-date-filter-input"
                                value={toDate}
                                min={fromDate || undefined}
                                onChange={(e) => {
                                    setToDate(e.target.value);
                                    setSelectedPreset('custom');
                                    if (dateError) setDateError('');
                                }}
                            />
                        </div>
                    </div>

                    <div className="dashboard-date-filter-actions">
                        <button
                            type="button"
                            className="admin-primary-btn dashboard-date-filter-btn"
                            onClick={() => fetchDashboardData(fromDate, toDate)}
                            disabled={isLoading}
                        >
                            Apply Filter
                        </button>

                        {(fromDate || toDate || selectedPreset !== 'all_time') && (
                            <button
                                type="button"
                                className="admin-secondary-btn dashboard-date-filter-btn dashboard-date-filter-btn--reset"
                                onClick={() => {
                                    setSelectedPreset('all_time');
                                    setFromDate('');
                                    setToDate('');
                                    setDateError('');
                                    fetchDashboardData('', '');
                                }}
                                disabled={isLoading}
                            >
                                Reset
                            </button>
                        )}
                    </div>
                </div>

                <div className="dashboard-date-filter-status">
                    {dateError && (
                        <span className="dashboard-date-filter-error">
                            {dateError}
                        </span>
                    )}
                    {overviewData?.filters && (overviewData.filters.from_date || overviewData.filters.to_date) && (
                        <span className="dashboard-date-filter-active-tag">
                            Active Filter: {overviewData.filters.from_date || 'Start'} → {overviewData.filters.to_date || 'End'}
                        </span>
                    )}
                </div>
            </div>

            {/* ─── Error State Banner ─── */}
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
                        fontSize: '0.86rem'
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="12" y1="8" x2="12" y2="12" />
                            <line x1="12" y1="16" x2="12.01" y2="16" />
                        </svg>
                        <span><strong>Dashboard Sync Error:</strong> {error}</span>
                    </div>
                    <button
                        onClick={fetchDashboardData}
                        className="admin-secondary-btn"
                        style={{ padding: '4px 12px', fontSize: '0.78rem' }}
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* ─── 6-Card KPI Metrics Grid ─── */}
            <section className="dashboard-kpi-grid" aria-label="Key Performance Indicators">
                {/* 1. Total Bookings */}
                <div className="dashboard-kpi-card">
                    <div className="dashboard-kpi-card__top">
                        <div className="dashboard-kpi-card__icon dashboard-kpi-card__icon--gold">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                                <line x1="16" y1="2" x2="16" y2="6" />
                                <line x1="8" y1="2" x2="8" y2="6" />
                                <line x1="3" y1="10" x2="21" y2="10" />
                            </svg>
                        </div>
                        <span className="dashboard-kpi-card__badge">Bookings</span>
                    </div>
                    <div className="dashboard-kpi-card__body">
                        <span className="dashboard-kpi-card__label">Total Bookings</span>
                        <span className="dashboard-kpi-card__value">
                            {isLoading ? '...' : (kpis?.room_booking?.total_bookings !== undefined ? kpis.room_booking.total_bookings.toLocaleString() : '0')}
                        </span>
                    </div>
                    <div className="dashboard-kpi-card__footer">
                        {kpis?.room_booking?.total_guests ? `${kpis.room_booking.total_guests} total guests` : 'Room & venue reservations'}
                    </div>
                </div>

                {/* 2. Total Revenue */}
                <div className="dashboard-kpi-card">
                    <div className="dashboard-kpi-card__top">
                        <div className="dashboard-kpi-card__icon dashboard-kpi-card__icon--green">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="12" y1="1" x2="12" y2="23" />
                                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                            </svg>
                        </div>
                        <span className="dashboard-kpi-card__badge">Finance</span>
                    </div>
                    <div className="dashboard-kpi-card__body">
                        <span className="dashboard-kpi-card__label">Total Revenue</span>
                        <span className="dashboard-kpi-card__value" style={{ fontSize: '1.25rem' }}>
                            {isLoading ? '...' : formatCurrency(kpis?.revenue?.total_revenue)}
                        </span>
                    </div>
                    <div className="dashboard-kpi-card__footer">
                        Captured: {formatCurrency(kpis?.payments?.captured_amount || 0)}
                    </div>
                </div>

                {/* 3. Lodge Rooms */}
                <div className="dashboard-kpi-card">
                    <div className="dashboard-kpi-card__top">
                        <div className="dashboard-kpi-card__icon dashboard-kpi-card__icon--blue">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                                <polyline points="9 22 9 12 15 12 15 22" />
                            </svg>
                        </div>
                        <span className="dashboard-kpi-card__badge">Lodging</span>
                    </div>
                    <div className="dashboard-kpi-card__body">
                        <span className="dashboard-kpi-card__label">Lodge Rooms</span>
                        <span className="dashboard-kpi-card__value">
                            {isLoading ? '...' : totalRooms}
                        </span>
                    </div>
                    <div className="dashboard-kpi-card__footer">
                        {availableRooms} Available · {maintenanceRooms} Maint.
                    </div>
                </div>

                {/* 4. Event Halls */}
                <div className="dashboard-kpi-card">
                    <div className="dashboard-kpi-card__top">
                        <div className="dashboard-kpi-card__icon dashboard-kpi-card__icon--purple">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M3 21h18" />
                                <path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
                                <path d="M9 9h1" />
                                <path d="M14 9h1" />
                                <path d="M9 13h1" />
                                <path d="M14 13h1" />
                            </svg>
                        </div>
                        <span className="dashboard-kpi-card__badge">Venues</span>
                    </div>
                    <div className="dashboard-kpi-card__body">
                        <span className="dashboard-kpi-card__label">Event Halls</span>
                        <span className="dashboard-kpi-card__value">
                            {isLoading ? '...' : totalHalls}
                        </span>
                    </div>
                    <div className="dashboard-kpi-card__footer">
                        {availableHalls} Available · {masterData?.halls?.total_capacity || 0} Capacity
                    </div>
                </div>

                {/* 5. Global Leads */}
                <div className="dashboard-kpi-card">
                    <div className="dashboard-kpi-card__top">
                        <div className="dashboard-kpi-card__icon dashboard-kpi-card__icon--orange">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                            </svg>
                        </div>
                        <span className="dashboard-kpi-card__badge">Leads</span>
                    </div>
                    <div className="dashboard-kpi-card__body">
                        <span className="dashboard-kpi-card__label">
                            {isStaff ? 'Assigned Leads' : 'Global Leads'}
                        </span>
                        <span className="dashboard-kpi-card__value">
                            {isLoading ? '...' : (kpis?.leads?.total !== undefined ? kpis.leads.total : '0')}
                        </span>
                    </div>
                    <div className="dashboard-kpi-card__footer">
                        {kpis?.leads?.converted || 0} Converted ({kpis?.leads?.conversion_rate || 0}%)
                    </div>
                </div>

                {/* 6. Customers */}
                <div className="dashboard-kpi-card">
                    <div className="dashboard-kpi-card__top">
                        <div className="dashboard-kpi-card__icon dashboard-kpi-card__icon--slate">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                                <circle cx="9" cy="7" r="4" />
                                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                            </svg>
                        </div>
                        <span className="dashboard-kpi-card__badge">Clients</span>
                    </div>
                    <div className="dashboard-kpi-card__body">
                        <span className="dashboard-kpi-card__label">Clients</span>
                        <span className="dashboard-kpi-card__value">
                            {isLoading ? '...' : (masterData?.customers?.total !== undefined ? masterData.customers.total : '0')}
                        </span>
                    </div>
                    <div className="dashboard-kpi-card__footer">
                        {masterData?.customers?.active || 0} Active registered accounts
                    </div>
                </div>
            </section>

            {/* ─── Booking Channel Breakdown: Online vs Walk-In ─── */}
            <div className="dashboard-panel-card" style={{ marginBottom: '24px' }}>
                <div className="dashboard-panel-card__header">
                    <div className="dashboard-panel-card__title-group">
                        <h3 className="dashboard-panel-card__title">Channel Attribution & Breakdown</h3>
                        <p className="dashboard-panel-card__subtitle">
                            Online customer portal vs Direct / Walk-in counter distribution across rooms, halls, and catering
                        </p>
                    </div>
                    <span className="dashboard-panel-card__badge">Live Source Tracking</span>
                </div>

                <div className="dashboard-panel-card__body">
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '16px' }}>
                        {/* Service 1: Lodge Rooms */}
                        <div style={{ padding: '16px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#dbeafe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        🛏️
                                    </div>
                                    <div>
                                        <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#1e293b' }}>Lodge Room Stays</h4>
                                        <span style={{ fontSize: '0.74rem', color: '#64748b' }}>Online Portal vs Counter Walk-in</span>
                                    </div>
                                </div>
                                <span className="admin-status-badge admin-status-badge--confirmed" style={{ fontSize: '0.74rem' }}>
                                    Rooms
                                </span>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                <div style={{ padding: '10px', background: '#ffffff', borderRadius: '8px', border: '1px solid #edf2f7' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#2563eb' }}>🌐 Online</span>
                                        <span className="admin-status-badge admin-status-badge--confirmed" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>Portal</span>
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#1e293b' }}>
                                        {bookingStatsData?.kpis?.online_booking_count ?? 0}
                                        <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#64748b', marginLeft: '4px' }}>bookings</span>
                                    </div>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#059669', marginTop: '2px' }}>
                                        {formatCurrency(bookingStatsData?.kpis?.online_booking_value ?? 0)}
                                    </div>
                                </div>

                                <div style={{ padding: '10px', background: '#ffffff', borderRadius: '8px', border: '1px solid #fef08a' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#b45309' }}>🏢 Walk-in</span>
                                        <span className="admin-status-badge admin-status-badge--checked_in" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>Counter</span>
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#713f12' }}>
                                        {bookingStatsData?.kpis?.admin_manual_booking_count ?? overviewData?.kpis?.manual_booking?.total_manual_bookings ?? 0}
                                        <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#854d0e', marginLeft: '4px' }}>bookings</span>
                                    </div>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#15803d', marginTop: '2px' }}>
                                        Recv: {formatCurrency(bookingStatsData?.kpis?.admin_manual_amount_received ?? overviewData?.kpis?.manual_booking?.amount_received ?? 0)}
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: '#64748b', background: '#ffffff', padding: '6px 10px', borderRadius: '6px', border: '1px solid #edf2f7' }}>
                                <span>Walk-in Balance Due:</span>
                                <span style={{ fontWeight: 700, color: Number(bookingStatsData?.kpis?.admin_manual_balance_amount ?? overviewData?.kpis?.manual_booking?.balance_amount ?? 0) > 0 ? '#b45309' : '#15803d' }}>
                                    {formatCurrency(bookingStatsData?.kpis?.admin_manual_balance_amount ?? overviewData?.kpis?.manual_booking?.balance_amount ?? 0)}
                                </span>
                            </div>
                        </div>

                        {/* Service 2: Wedding & Event Halls */}
                        <div style={{ padding: '16px', borderRadius: '10px', background: '#faf5ff', border: '1px solid #f3e8ff', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#f3e8ff', color: '#7e22ce', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        🏛️
                                    </div>
                                    <div>
                                        <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#581c87' }}>Event Halls & Venues</h4>
                                        <span style={{ fontSize: '0.74rem', color: '#7e22ce' }}>Online Inquiries vs Walk-in Counter</span>
                                    </div>
                                </div>
                                <span className="admin-status-badge" style={{ background: '#f3e8ff', color: '#6b21a8', fontSize: '0.74rem' }}>
                                    Halls
                                </span>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                <div style={{ padding: '10px', background: '#ffffff', borderRadius: '8px', border: '1px solid #ede9fe' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#2563eb' }}>🌐 Online</span>
                                        <span className="admin-status-badge admin-status-badge--confirmed" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>Web</span>
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#1e293b' }}>
                                        {leadSourceStats.online.count}
                                        <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#64748b', marginLeft: '4px' }}>leads</span>
                                    </div>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#059669', marginTop: '2px' }}>
                                        Conv: {leadSourceStats.online.converted}
                                    </div>
                                </div>

                                <div style={{ padding: '10px', background: '#ffffff', borderRadius: '8px', border: '1px solid #ede9fe' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#b45309' }}>🏢 Walk-in/Direct</span>
                                        <span className="admin-status-badge admin-status-badge--checked_in" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>Counter/Phone</span>
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#713f12' }}>
                                        {leadSourceStats.walkin.count}
                                        <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#854d0e', marginLeft: '4px' }}>leads</span>
                                    </div>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#15803d', marginTop: '2px' }}>
                                        Conv: {leadSourceStats.walkin.converted}
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: '#581c87', background: '#ffffff', padding: '6px 10px', borderRadius: '6px', border: '1px solid #ede9fe' }}>
                                <span>Hall Pipeline / Converted:</span>
                                <span style={{ fontWeight: 700 }}>
                                    {hallStats.converted} Confirmed ({formatCurrency(hallStats.convertedAmount)})
                                </span>
                            </div>
                        </div>

                        {/* Service 3: Catering & Dining */}
                        <div style={{ padding: '16px', borderRadius: '10px', background: '#fffbeb', border: '1px solid #fef3c7', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#fef3c7', color: '#b45309', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        🍲
                                    </div>
                                    <div>
                                        <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#78350f' }}>Catering & Dining</h4>
                                        <span style={{ fontSize: '0.74rem', color: '#92400e' }}>Online Inquiries vs Walk-in Counter</span>
                                    </div>
                                </div>
                                <span className="admin-status-badge admin-status-badge--checked_in" style={{ fontSize: '0.74rem' }}>
                                    Catering
                                </span>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                <div style={{ padding: '10px', background: '#ffffff', borderRadius: '8px', border: '1px solid #fef3c7' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#2563eb' }}>Total Inquiries</span>
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#78350f' }}>
                                        {cateringStats.total}
                                        <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#92400e', marginLeft: '4px' }}>events</span>
                                    </div>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', marginTop: '2px' }}>
                                        Pipeline: {formatCurrency(cateringStats.estimatedAmount)}
                                    </div>
                                </div>

                                <div style={{ padding: '10px', background: '#ffffff', borderRadius: '8px', border: '1px solid #fef3c7' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#15803d' }}>Confirmed</span>
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#15803d' }}>
                                        {cateringStats.converted}
                                        <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#166534', marginLeft: '4px' }}>orders</span>
                                    </div>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#15803d', marginTop: '2px' }}>
                                        Rev: {formatCurrency(cateringStats.convertedAmount)}
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: '#78350f', background: '#ffffff', padding: '6px 10px', borderRadius: '6px', border: '1px solid #fef3c7' }}>
                                <span>Conversion Rate:</span>
                                <span style={{ fontWeight: 700, color: '#15803d' }}>
                                    {cateringStats.total > 0 ? `${Math.round((cateringStats.converted / cateringStats.total) * 100)}%` : '0%'}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ─── 2-Column Analytics & Operational Section ─── */}
            <div className="dashboard-analytics-grid">
                {/* Panel 1: Performance & Monthly Trends */}
                <div className="dashboard-panel-card">
                    <div className="dashboard-panel-card__header">
                        <div className="dashboard-panel-card__title-group">
                            <h3 className="dashboard-panel-card__title">Monthly Performance Trends</h3>
                            <p className="dashboard-panel-card__subtitle">Revenue trajectory and reservation velocity</p>
                        </div>
                        <span className="dashboard-panel-card__badge">Financial Velocity</span>
                    </div>

                    <div className="dashboard-panel-card__body">
                        {/* Mini Metrics Row */}
                        <div className="dashboard-mini-metrics-row">
                            <div className="dashboard-mini-metric-item">
                                <span className="dashboard-mini-metric-item__label">Room Revenue</span>
                                <span className="dashboard-mini-metric-item__value">
                                    {isLoading ? '...' : formatCurrency(kpis?.revenue?.room_revenue)}
                                </span>
                            </div>
                            <div className="dashboard-mini-metric-item">
                                <span className="dashboard-mini-metric-item__label">Open Pipeline</span>
                                <span className="dashboard-mini-metric-item__value">
                                    {isLoading ? '...' : formatCurrency(kpis?.leads?.open_pipeline)}
                                </span>
                            </div>
                            <div className="dashboard-mini-metric-item">
                                <span className="dashboard-mini-metric-item__label">Avg Booking Value</span>
                                <span className="dashboard-mini-metric-item__value">
                                    {isLoading ? '...' : formatCurrency(kpis?.room_booking?.average_booking_value)}
                                </span>
                            </div>
                        </div>

                        {/* Bar Chart Visualization / Clean Empty State */}
                        <div className="dashboard-bar-chart-container">
                            {hasTrendActivity ? (
                                <div className="dashboard-bar-chart-bars">
                                    {monthlyTrends.map((trend, idx) => {
                                        const maxRev = Math.max(...monthlyTrends.map(m => Number(m.total_revenue || 0)), 1000);
                                        const heightPct = Math.max(Math.min((Number(trend.total_revenue || 0) / maxRev) * 100, 100), 10);
                                        const bookingsCount = trend.bookings ?? trend.room_bookings ?? 0;
                                        return (
                                            <div key={idx} className="dashboard-bar-col">
                                                <span className="dashboard-bar-col__num">
                                                    {bookingsCount}
                                                </span>
                                                <div className="dashboard-bar-col__track">
                                                    <div
                                                        className="dashboard-bar-col__fill"
                                                        style={{ height: `${heightPct}%` }}
                                                        title={`${trend.label || trend.month}: ${formatCurrency(trend.total_revenue)} (${bookingsCount} bookings)`}
                                                    />
                                                </div>
                                                <span className="dashboard-bar-col__label">
                                                    {trend.label ? trend.label.split(' ')[0] : (trend.month || '').slice(-2)}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <EmptyState
                                    title="No Trend Data Yet"
                                    description="Monthly revenue and booking metrics will automatically populate when customer stays and transactions are recorded."
                                    icon={
                                        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                            <line x1="18" y1="20" x2="18" y2="10" />
                                            <line x1="12" y1="20" x2="12" y2="4" />
                                            <line x1="6" y1="20" x2="6" y2="14" />
                                            <line x1="2" y1="20" x2="22" y2="20" />
                                        </svg>
                                    }
                                />
                            )}
                        </div>
                    </div>
                </div>

                {/* Panel 2: Operational Capacity & Resource Distribution */}
                <div className="dashboard-panel-card">
                    <div className="dashboard-panel-card__header">
                        <div className="dashboard-panel-card__title-group">
                            <h3 className="dashboard-panel-card__title">Operational Capacity & Pipelines</h3>
                            <p className="dashboard-panel-card__subtitle">Venue readiness and lead conversion status</p>
                        </div>
                        <span className="dashboard-panel-card__badge">Live Inventory</span>
                    </div>

                    <div className="dashboard-panel-card__body">
                        {/* Progress Meter 1: Rooms Status */}
                        <div className="dashboard-progress-list">
                            <div className="dashboard-progress-item">
                                <div className="dashboard-progress-item__header">
                                    <span className="dashboard-progress-item__title">Lodge Rooms Availability</span>
                                    <span className="dashboard-progress-item__count">
                                        {availableRooms} of {totalRooms} Ready ({roomAvailPct}%)
                                    </span>
                                </div>
                                <div className="dashboard-progress-track">
                                    <div className="dashboard-progress-segment dashboard-progress-segment--available" style={{ width: `${roomAvailPct}%` }} title={`Available: ${availableRooms}`} />
                                    <div className="dashboard-progress-segment dashboard-progress-segment--maintenance" style={{ width: `${roomMaintPct}%` }} title={`Maintenance: ${maintenanceRooms}`} />
                                    <div className="dashboard-progress-segment dashboard-progress-segment--inactive" style={{ width: `${roomInactPct}%` }} title={`Inactive: ${inactiveRooms}`} />
                                </div>
                            </div>

                            {/* Progress Meter 2: Halls Status */}
                            <div className="dashboard-progress-item">
                                <div className="dashboard-progress-item__header">
                                    <span className="dashboard-progress-item__title">Event Halls Readiness</span>
                                    <span className="dashboard-progress-item__count">
                                        {availableHalls} of {totalHalls} Ready ({hallAvailPct}%)
                                    </span>
                                </div>
                                <div className="dashboard-progress-track">
                                    <div className="dashboard-progress-segment dashboard-progress-segment--available" style={{ width: `${hallAvailPct}%` }} title={`Available: ${availableHalls}`} />
                                    <div className="dashboard-progress-segment dashboard-progress-segment--maintenance" style={{ width: `${hallMaintPct}%` }} title={`Maintenance: ${maintenanceHalls}`} />
                                    <div className="dashboard-progress-segment dashboard-progress-segment--inactive" style={{ width: `${hallInactPct}%` }} title={`Inactive: ${inactiveHalls}`} />
                                </div>
                            </div>
                        </div>

                        {/* Quick Catalog Stats Grid */}
                        <div className="dashboard-catalog-grid">
                            {/* Temporarily hidden Dining Concept
                            <div className="dashboard-catalog-item">
                                <span className="dashboard-catalog-item__label">Dining Pkgs</span>
                                <span className="dashboard-catalog-item__val">{masterData?.dining_packages?.total || 0}</span>
                            </div>
                            */}
                            <div className="dashboard-catalog-item">
                                <span className="dashboard-catalog-item__label">Catering Pkgs</span>
                                <span className="dashboard-catalog-item__val">{masterData?.catering_packages?.total || 0}</span>
                            </div>
                            <div className="dashboard-catalog-item">
                                <span className="dashboard-catalog-item__label">Menu Items</span>
                                <span className="dashboard-catalog-item__val">{masterData?.food_items?.total || 0}</span>
                            </div>
                            <div className="dashboard-catalog-item">
                                <span className="dashboard-catalog-item__label">Staff / Admins</span>
                                <span className="dashboard-catalog-item__val">{masterData?.admins?.total || 0}</span>
                            </div>
                        </div>

                        {/* Lead Pipeline Breakdown Pills */}
                        <div className="dashboard-pipeline-pills">
                            <div className="dashboard-pipeline-pill">
                                <span className="admin-status-dot" style={{ background: '#3b82f6' }} />
                                <span>New Leads:</span>
                                <span className="dashboard-pipeline-pill__count">{kpis?.leads?.new || 0}</span>
                            </div>
                            <div className="dashboard-pipeline-pill">
                                <span className="admin-status-dot" style={{ background: '#f59e0b' }} />
                                <span>Contacted:</span>
                                <span className="dashboard-pipeline-pill__count">{kpis?.leads?.contacted || 0}</span>
                            </div>
                            <div className="dashboard-pipeline-pill">
                                <span className="admin-status-dot" style={{ background: '#10b981' }} />
                                <span>Converted:</span>
                                <span className="dashboard-pipeline-pill__count">{kpis?.leads?.converted || 0}</span>
                            </div>
                            <div className="dashboard-pipeline-pill">
                                <span className="admin-status-dot" style={{ background: '#ef4444' }} />
                                <span>Lost / Closed:</span>
                                <span className="dashboard-pipeline-pill__count">{kpis?.leads?.lost || 0}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ─── Live Activity Queue & Table Section ─── */}
            <div className="admin-table-card">
                <div className="dashboard-table-header-tabs" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                    <h3 className="dashboard-table-title" style={{ margin: 0 }}>Live System Activity & Queue</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                        {/* Standardized Dropdown for switching table view */}
                        <div style={{ minWidth: '190px' }}>
                            <Select
                                options={tabOptions}
                                value={tabOptions.find(opt => opt.value === activeTab)}
                                onChange={(opt) => opt && setActiveTab(opt.value)}
                                styles={reactSelectStyles}
                                isSearchable={false}
                                menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                                aria-label="Select Activity View"
                            />
                        </div>
                        <div className="dashboard-tabs-group">
                            <button
                                type="button"
                                className={`dashboard-tab-pill ${activeTab === 'bookings' ? 'active' : ''}`}
                                onClick={() => setActiveTab('bookings')}
                            >
                                Recent Bookings
                                <span className="dashboard-tab-count">{recentBookings.length}</span>
                            </button>
                            <button
                                type="button"
                                className={`dashboard-tab-pill ${activeTab === 'leads' ? 'active' : ''}`}
                                onClick={() => setActiveTab('leads')}
                            >
                                Global Leads
                                <span className="dashboard-tab-count">{recentLeads.length}</span>
                            </button>
                            <button
                                type="button"
                                className={`dashboard-tab-pill ${activeTab === 'payments' ? 'active' : ''}`}
                                onClick={() => setActiveTab('payments')}
                            >
                                Payments
                                <span className="dashboard-tab-count">{recentPayments.length}</span>
                            </button>
                            <button
                                type="button"
                                className={`dashboard-tab-pill ${activeTab === 'notifications' ? 'active' : ''}`}
                                onClick={() => setActiveTab('notifications')}
                            >
                                Notifications
                                <span className="dashboard-tab-count">{recentNotifications.length}</span>
                            </button>
                        </div>
                    </div>
                </div>

                {isLoading ? (
                    <div className="dashboard-loading-state" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                        <div className="admin-spinner" style={{ width: '32px', height: '32px', border: '3px solid rgba(212, 160, 23, 0.2)', borderTopColor: '#d4a017', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 12px' }} />
                        <p style={{ fontSize: '0.9rem', fontWeight: 500 }}>Loading dashboard records from server...</p>
                    </div>
                ) : (
                    <div className="admin-table-responsive">
                        {/* Tab 1: Bookings */}
                        {activeTab === 'bookings' && (
                            recentBookings.length > 0 ? (
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '110px' }}>Booking Ref</th>
                                            <th style={{ width: '100px' }}>Source</th>
                                            <th>Customer Details</th>
                                            <th>Stay Dates</th>
                                            <th>Rooms & Guests</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Total Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentBookings.map((b) => (
                                            <tr key={b.id} className="admin-table-row">
                                                <td className="admin-table-cell--id">
                                                    <span style={{ color: 'var(--gold-700)', fontWeight: 700 }}>
                                                        {b.booking_reference ? `#${b.booking_reference}` : `#${b.id}`}
                                                    </span>
                                                </td>
                                                <td>
                                                    {(() => {
                                                        const src = b.booking_source || b.amount?.booking_source || bookingSourceMap[b.id];
                                                        if (src === 'admin_manual') {
                                                            return (
                                                                <span className="admin-status-badge admin-status-badge--checked_in" style={{ fontSize: '0.74rem' }}>
                                                                    Walk-in
                                                                </span>
                                                            );
                                                        }
                                                        if (src === 'online') {
                                                            return (
                                                                <span className="admin-status-badge admin-status-badge--confirmed" style={{ fontSize: '0.74rem' }}>
                                                                    Online
                                                                </span>
                                                            );
                                                        }
                                                        return <span style={{ color: '#a8a29e', fontSize: '0.78rem' }}>—</span>;
                                                    })()}
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                                            {b.customer_name || 'Guest'}
                                                        </span>
                                                        {b.customer_phone && (
                                                            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                                {b.customer_phone}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    <span style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                                                        {formatDate(b.check_in_date)}
                                                        {b.check_out_date && b.check_out_date !== b.check_in_date && (
                                                            <> → {formatDate(b.check_out_date)}</>
                                                        )}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                        <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                                                            {b.room_count ? `${b.room_count} Room${b.room_count > 1 ? 's' : ''}` : 'Room Stay'}
                                                        </span>
                                                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                                            👤 {b.total_guests || 1} Guest{b.total_guests > 1 ? 's' : ''}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className={`admin-status-badge ${getStatusBadgeClass(b.booking_status)}`}>
                                                        <span className="admin-status-dot" />
                                                        {formatStatusLabel(b.booking_status)}
                                                    </span>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                                                        {formatCurrency(b.total_amount)}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <EmptyState
                                    title="No Recent Bookings"
                                    description="No guest reservations or hall bookings have been recorded yet in the database."
                                    icon={
                                        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                                            <line x1="16" y1="2" x2="16" y2="6" />
                                            <line x1="8" y1="2" x2="8" y2="6" />
                                            <line x1="3" y1="10" x2="21" y2="10" />
                                        </svg>
                                    }
                                />
                            )
                        )}

                        {/* Tab 2: Leads */}
                        {activeTab === 'leads' && (
                            recentLeads.length > 0 ? (
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '80px' }}>Lead #</th>
                                            <th>Customer Name</th>
                                            <th>Domain / Event</th>
                                            <th>Guest Count</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Est. Budget</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentLeads.map((lead) => {
                                            const norm = normalizeLead(lead);
                                            return (
                                                <tr key={norm.id || lead.id} className="admin-table-row">
                                                    <td className="admin-table-cell--id">#{norm.id || lead.id}</td>
                                                    <td>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                                                {norm.customerName || 'Inquiry'}
                                                            </span>
                                                            {norm.customerPhone && (
                                                                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                                    {norm.customerPhone}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span className="room-type-assigned-pill" style={{ textTransform: 'capitalize' }}>
                                                            {norm.domain || lead.domain || 'General Inquiry'}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span style={{ fontSize: '0.82rem' }}>
                                                            {norm.guestCount ? `👥 ${norm.guestCount} Guests` : '—'}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span className={`admin-status-badge ${getStatusBadgeClass(norm.status)}`}>
                                                            <span className="admin-status-dot" />
                                                            {formatStatusLabel(norm.status)}
                                                        </span>
                                                    </td>
                                                    <td style={{ textAlign: 'right' }}>
                                                        <span style={{ fontWeight: norm.estimatedAmount ? 800 : 500, color: norm.estimatedAmount ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                                                            {norm.estimatedAmount ? formatCurrency(norm.estimatedAmount) : 'N/A'}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            ) : (
                                <EmptyState
                                    title="No Recent Leads"
                                    description="No global inquiries or lead requests found in the recent activity queue."
                                    icon={
                                        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                                        </svg>
                                    }
                                />
                            )
                        )}

                        {/* Tab 3: Payments */}
                        {activeTab === 'payments' && (
                            recentPayments.length > 0 ? (
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '90px' }}>Payment #</th>
                                            <th>Transaction Ref</th>
                                            <th>Customer Details</th>
                                            <th>Status</th>
                                            <th>Date</th>
                                            <th style={{ textAlign: 'right' }}>Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentPayments.map((p) => {
                                            const paymentStatus = p.payment_status || p.status;
                                            return (
                                                <tr key={p.id} className="admin-table-row">
                                                    <td className="admin-table-cell--id">#{p.id}</td>
                                                    <td>
                                                        <span style={{ fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 600 }}>
                                                            {p.razorpay_payment_id || p.transaction_id || '—'}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                                                {p.customer_name || `Customer #${p.customer_id || p.booking_id}`}
                                                            </span>
                                                            {p.booking_reference && (
                                                                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                                                    Ref: #{p.booking_reference}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span className={`admin-status-badge ${getStatusBadgeClass(paymentStatus)}`}>
                                                            <span className="admin-status-dot" />
                                                            {formatStatusLabel(paymentStatus)}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span style={{ fontSize: '0.8rem' }}>
                                                            {formatDate(p.paid_at || p.created_at)}
                                                        </span>
                                                    </td>
                                                    <td style={{ textAlign: 'right' }}>
                                                        <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                                                            {formatCurrency(p.amount)}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            ) : (
                                <EmptyState
                                    title="No Recent Payments"
                                    description="No captured or processed payment transactions currently in the queue."
                                    icon={
                                        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                            <line x1="12" y1="1" x2="12" y2="23" />
                                            <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                                        </svg>
                                    }
                                />
                            )
                        )}

                        {/* Tab 4: Notifications */}
                        {activeTab === 'notifications' && (
                            recentNotifications.length > 0 ? (
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '80px' }}>Log #</th>
                                            <th>Recipient Details</th>
                                            <th>Channel & Type</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Dispatched At</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentNotifications.map((notif) => (
                                            <tr key={notif.id} className="admin-table-row">
                                                <td className="admin-table-cell--id">#{notif.id}</td>
                                                <td>
                                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                                            {notif.customer_name || notif.recipient || notif.email || notif.phone || 'Subscriber'}
                                                        </span>
                                                        {notif.lead_reference && (
                                                            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                                                Lead: #{notif.lead_reference}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="room-type-slug-badge" style={{ textTransform: 'uppercase' }}>
                                                        {notif.channel || notif.type || 'Email'}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className={`admin-status-badge ${getStatusBadgeClass(notif.status)}`}>
                                                        <span className="admin-status-dot" />
                                                        {formatStatusLabel(notif.status)}
                                                    </span>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                        {formatDateTime(notif.sent_at || notif.created_at)}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <EmptyState
                                    title="No Recent Notifications"
                                    description="No notification audit records or dispatch logs found in the recent queue."
                                    icon={
                                        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                                            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                                        </svg>
                                    }
                                />
                            )
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminDashboard;
