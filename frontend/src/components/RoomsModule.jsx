import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import Select from 'react-select';
import Pagination from './Pagination';
import api, { roomApi, roomTypeApi, amenityApi } from '../services/api';
import { reportsApi } from '../services/reportsApi';
import { INITIAL_AMENITIES } from './AmenitiesModule';
import RoomAvailabilityCalendarModal from './RoomAvailabilityCalendarModal';
import { getAuthSession } from '../services/Utils';
import serviceLodge from '../assets/images/service-lodge.jpg';
import aboutVenue from '../assets/images/about-venue.jpg';
import aboutTeam from '../assets/images/about-team.jpg';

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
        cursor: state.selectProps.isSearchable ? 'text' : 'pointer',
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
        zIndex: 99999,
        maxWidth: '100%',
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
 * Common Bed Types
 */
const BED_TYPES = [
    'King Bed',
    'Queen Bed',
    'Double Bed',
    'Twin Beds',
    'Single Bed',
    'Bunk Beds',
];

const BED_TYPE_OPTIONS = BED_TYPES.map((type) => ({ value: type, label: type }));
const GST_INCLUSION_OPTIONS = [
    { value: '1', label: 'Yes, GST is included' },
    { value: '0', label: 'No, add GST' },
];
const DISCOUNT_TYPE_OPTIONS = [
    { value: 'none', label: 'None' },
    { value: 'percentage', label: 'Percentage' },
    { value: 'fixed_amount', label: 'Fixed amount per night' },
];

const normalizeBedTypesForCount = (bedTypes, bedCount) => {
    const count = Math.min(20, Math.max(1, Number(bedCount) || 1));
    const source = Array.isArray(bedTypes) && bedTypes.length > 0 ? bedTypes : ['King Bed'];
    const fallback = source[source.length - 1] || 'King Bed';
    return Array.from({ length: count }, (_, index) => source[index] || fallback);
};

const formatBedConfiguration = (bedTypes) =>
    (Array.isArray(bedTypes) ? bedTypes : []).map((type, index) => `Bed ${index + 1}: ${type}`).join(', ');

const STATUS_OVERRIDE_KEY = 'sm_admin_room_status_overrides';

const getStoredStatusOverrides = () => {
    try {
        const stored = sessionStorage.getItem(STATUS_OVERRIDE_KEY);
        return stored ? JSON.parse(stored) : {};
    } catch {
        return {};
    }
};

const saveStatusOverride = (roomId, status) => {
    try {
        const current = getStoredStatusOverrides();
        current[String(roomId)] = status;
        sessionStorage.setItem(STATUS_OVERRIDE_KEY, JSON.stringify(current));
    } catch {
        // ignore storage errors
    }
};

/**
 * Rooms Admin Module
 */
const RoomsModule = () => {
    const canManageAvailability = getAuthSession('admin')?.user?.role === 'admin';
    const [rooms, setRooms] = useState([]);
    const [roomTypes, setRoomTypes] = useState([]);
    const [availableAmenities, setAvailableAmenities] = useState(INITIAL_AMENITIES);

    // Filter states
    const [searchQuery, setSearchQuery] = useState('');
    const [searchInputValue, setSearchInputValue] = useState('');
    const [selectedTypeFilter, setSelectedTypeFilter] = useState('all');
    const [selectedStatusFilter, setSelectedStatusFilter] = useState('all');

    // Backend Pagination state
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);
    const [totalRecords, setTotalRecords] = useState(0);
    const [isLoading, setIsLoading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [statusUpdatingRoomId, setStatusUpdatingRoomId] = useState(null);
    const [modalError, setModalError] = useState(null);

    // Modal states
    const [isFormModalOpen, setIsFormModalOpen] = useState(false);
    const [formMode, setFormMode] = useState('create');
    const [editingRoom, setEditingRoom] = useState(null);

    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [viewingRoom, setViewingRoom] = useState(null);
    const [activeViewImageIndex, setActiveViewImageIndex] = useState(0);

    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [deletingRoom, setDeletingRoom] = useState(null);
    const [calendarRoom, setCalendarRoom] = useState(null);

    // Toast state
    const [toastMessage, setToastMessage] = useState(null);

    // Form inputs state
    const [formData, setFormData] = useState({
        room_number: '',
        name: '',
        room_type_id: '',
        guest_capacity: 2,
        bed_count: 1,
        bed_types: ['King Bed'],
        price_per_night: '',
        gst_rate: '',
        price_includes_gst: '1',
        discount_type: 'none',
        discount_value: '',
        status: 'available',
        description: '',
        amenity_ids: [],
        images: [],
    });
    const [formErrors, setFormErrors] = useState({});
    const [selectedRoomTypeKey, setSelectedRoomTypeKey] = useState('');

    // New Image Upload input state in Form
    const [newImageAlt, setNewImageAlt] = useState('');
    const [newImageIsPrimary, setNewImageIsPrimary] = useState(false);
    const fileInputRef = useRef(null);

    // Toast helper
    const showToast = (msg, type = 'success') => {
        setToastMessage({ text: msg, type });
        setTimeout(() => {
            setToastMessage(null);
        }, 3500);
    };

    // Helper to get room type name
    const getRoomTypeName = (typeId, roomObj = null) => {
        if (roomObj?.room_type?.name) return roomObj.room_type.name;
        if (roomObj?.room_type_name) return roomObj.room_type_name;
        const found = roomTypes.find((rt) => Number(rt.id) === Number(typeId));
        return found ? found.name : 'Unassigned';
    };

    // Helper to resolve an image URL
    // Robust image URL resolver
    const resolveImageUrl = (img) => {
        if (!img) return serviceLodge;
        if (typeof img === 'string') {
            if (img.startsWith('http') || img.startsWith('blob:') || img.startsWith('data:')) return img;
            const cleanBase = (import.meta.env?.VITE_ASSET_BASE_URL?.trim() || (import.meta.env?.DEV ? 'http://localhost/sm_groups/backend' : '/backend')).replace(/\/+$/, '');
            return `${cleanBase}/${img.replace(/^\/+/, '')}`;
        }
        if (img.url && (img.url.startsWith('http') || img.url.startsWith('blob:') || img.url.startsWith('data:'))) return img.url;
        if (img.image_path) {
            if (img.image_path.startsWith('http') || img.image_path.startsWith('blob:') || img.image_path.startsWith('data:')) return img.image_path;
            const cleanBase = (import.meta.env?.VITE_ASSET_BASE_URL?.trim() || (import.meta.env?.DEV ? 'http://localhost/sm_groups/backend' : '/backend')).replace(/\/+$/, '');
            return `${cleanBase}/${img.image_path.replace(/^\/+/, '')}`;
        }
        if (img.url) {
            const cleanBase = (import.meta.env?.VITE_ASSET_BASE_URL?.trim() || (import.meta.env?.DEV ? 'http://localhost/sm_groups/backend' : '/backend')).replace(/\/+$/, '');
            return `${cleanBase}/${img.url.replace(/^\/+/, '')}`;
        }
        return serviceLodge;
    };

    // Get primary image of a room
    const getPrimaryImage = (room) => {
        if (!room.images || room.images.length === 0) return serviceLodge;
        const primary = room.images.find((img) => img.is_primary === 1 || img.is_primary === true);
        const target = primary || room.images[0];
        return resolveImageUrl(target);
    };

    // Helper to get amenity names array
    const getAmenityNames = (room) => {
        if (!room.amenities || !Array.isArray(room.amenities)) return [];
        return room.amenities.map((a) => (typeof a === 'object' && a !== null ? a.name : a));
    };

    // Fetch Room Types from backend
    const fetchRoomTypesList = useCallback(async () => {
        try {
            const res = await roomTypeApi.list('limit=100');
            if (res.success && res.data?.status && res.data?.data) {
                const list = Array.isArray(res.data.data) ? res.data.data : res.data.data.room_types || [];
                setRoomTypes(list);
                return list;
            }
        } catch (err) {
            console.warn('Backend room types list note:', err.message);
        }
        return [];
    }, []);

    // Fetch Amenities from backend
    const fetchAmenitiesList = useCallback(async () => {
        try {
            const res = await roomApi.amenityList('limit=100');
            if (res.success && res.data?.status && res.data?.data) {
                const list = Array.isArray(res.data.data)
                    ? res.data.data
                    : res.data.data.amenities || [];
                if (list.length > 0) {
                    setAvailableAmenities(list);
                    return list;
                }
            }
            // Fallback to amenity master endpoint
            const fallbackRes = await amenityApi.list('limit=100');
            if (fallbackRes.success && fallbackRes.data?.status && fallbackRes.data?.data) {
                const list = Array.isArray(fallbackRes.data.data)
                    ? fallbackRes.data.data
                    : fallbackRes.data.data.amenities || [];
                if (list.length > 0) {
                    setAvailableAmenities(list);
                    return list;
                }
            }
        } catch (err) {
            console.warn('Backend amenities list note:', err.message);
        }
        setAvailableAmenities((prev) => (prev && prev.length > 0 ? prev : INITIAL_AMENITIES));
        return INITIAL_AMENITIES;
    }, []);

    // Load master lists on mount
    useEffect(() => {
        fetchRoomTypesList();
        fetchAmenitiesList();
    }, [fetchRoomTypesList, fetchAmenitiesList]);

    /**
     * Fetch Rooms using backend endpoint (/room/list.php) and /reports/room_reports.php
     * Ensuring all statuses (Available, Maintenance, Inactive) are loaded and presented.
     */
    const fetchRooms = useCallback(async () => {
        setIsLoading(true);
        try {
            // list.php fetches available rooms, reportsApi.getRoomReport() provides all rooms in DB across all statuses
            const [res, reportRes] = await Promise.allSettled([
                roomApi.list('limit=100'),
                reportsApi.getRoomReport(),
            ]);

            const roomMap = new Map();
            const overrides = getStoredStatusOverrides();

            // 1. Process public roomApi.list response (full room objects)
            if (res.status === 'fulfilled' && res.value?.success && res.value?.data?.status && res.value?.data?.data) {
                const roomList = res.value.data.data.rooms || (Array.isArray(res.value.data.data) ? res.value.data.data : []);
                roomList.forEach((sr) => {
                    const id = Number(sr.id || sr.room_id);
                    const overrideStatus = overrides[String(id)];
                    roomMap.set(id, { ...sr, status: overrideStatus || sr.status });
                });
            }

            // 2. Process roomReport to include rooms of all statuses (maintenance, inactive, etc.)
            if (reportRes.status === 'fulfilled' && reportRes.value?.success && reportRes.value?.data?.data?.room_performance) {
                const perfList = reportRes.value.data.data.room_performance;
                if (Array.isArray(perfList)) {
                    perfList.forEach((rp) => {
                        const id = Number(rp.room_id || rp.id);
                        const overrideStatus = overrides[String(id)];
                        const effectiveStatus = overrideStatus || rp.room_status || rp.status || 'available';
                        if (roomMap.has(id)) {
                            const existing = roomMap.get(id);
                            roomMap.set(id, { ...existing, status: effectiveStatus });
                        } else {
                            roomMap.set(id, {
                                id,
                                room_id: id,
                                room_number: rp.room_number || `Room ${id}`,
                                name: rp.room_name || rp.name || `Room ${rp.room_number || id}`,
                                status: effectiveStatus,
                                room_type_id: Number(rp.room_type_id || 0),
                                room_type_name: rp.room_type_name || '',
                                room_type: { id: Number(rp.room_type_id || 0), name: rp.room_type_name || '' },
                                guest_capacity: Number(rp.guest_capacity || 2),
                                bed_count: Number(rp.bed_count || 1),
                                bed_type: rp.bed_type || 'King Bed',
                                price_per_night: Number(rp.price_per_night || 0),
                                images: rp.images || [],
                                amenities: rp.amenities || [],
                            });
                        }
                    });
                }
            }

            setRooms((prevRooms) => {
                // 3. Preserve rooms in state that were locally created or updated
                prevRooms.forEach((r) => {
                    const id = Number(r.id || r.room_id);
                    const overrideStatus = overrides[String(id)];
                    if (roomMap.has(id)) {
                        const current = roomMap.get(id);
                        roomMap.set(id, { ...r, ...current, status: overrideStatus || current.status || r.status });
                    } else if (r._locallyCreated || overrideStatus) {
                        roomMap.set(id, { ...r, status: overrideStatus || r.status });
                    }
                });

                const merged = Array.from(roomMap.values());
                setTotalRecords(merged.length);
                return merged;
            });
        } catch (err) {
            console.warn('Backend room fetch note:', err.message);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchRooms();
    }, [fetchRooms]);

    // Filtered rooms based on selectedStatusFilter, selectedTypeFilter, and searchQuery
    const filteredRooms = useMemo(() => {
        return rooms.filter((r) => {
            // Status filter
            if (selectedStatusFilter !== 'all' && r.status !== selectedStatusFilter) {
                return false;
            }
            // Room Type filter
            if (selectedTypeFilter !== 'all' && String(r.room_type_id) !== String(selectedTypeFilter)) {
                return false;
            }
            // Search query filter
            if (searchQuery && searchQuery.trim()) {
                const q = searchQuery.trim().toLowerCase();
                const num = (r.room_number || '').toLowerCase();
                const nm = (r.name || '').toLowerCase();
                const typeNm = (getRoomTypeName(r.room_type_id, r) || '').toLowerCase();
                if (!num.includes(q) && !nm.includes(q) && !typeNm.includes(q)) {
                    return false;
                }
            }
            return true;
        });
    }, [rooms, selectedStatusFilter, selectedTypeFilter, searchQuery, roomTypes]);

    // Paginated slice for current page
    const paginatedRooms = useMemo(() => {
        const start = (currentPage - 1) * pageSize;
        return filteredRooms.slice(start, start + pageSize);
    }, [filteredRooms, currentPage, pageSize]);

    // Summary counts across all tracked rooms
    const stats = useMemo(() => {
        const total = rooms.length;
        const available = rooms.filter((r) => r.status === 'available').length;
        const maintenance = rooms.filter((r) => r.status === 'maintenance').length;
        const inactive = rooms.filter((r) => r.status === 'inactive').length;
        return { total, available, maintenance, inactive };
    }, [rooms]);

    // Inline room status change handler
    const handleStatusChange = async (room, newStatus) => {
        if (!room || !newStatus || room.status === newStatus) return;
        const rId = Number(room.id || room.room_id);
        setStatusUpdatingRoomId(rId);

        try {
            const res = await roomApi.update({
                room_id: rId,
                status: newStatus,
            });

            if (res.success && res.data?.status) {
                const returnedStatus = res.data?.data?.status || newStatus;

                // Synchronize state immediately from API response
                setRooms((prevRooms) =>
                    prevRooms.map((r) =>
                        Number(r.id || r.room_id) === rId
                            ? { ...r, status: returnedStatus, updated_at: new Date().toISOString() }
                            : r
                    )
                );

                saveStatusOverride(rId, returnedStatus);

                if (viewingRoom && Number(viewingRoom.id || viewingRoom.room_id) === rId) {
                    setViewingRoom((prev) => ({ ...prev, status: returnedStatus }));
                }

                showToast(`Room "${room.room_number}" status changed to ${returnedStatus}.`);
            } else {
                showToast(res.error || 'Failed to update room status.', 'error');
            }
        } catch (err) {
            showToast(err.message || 'Error updating room status.', 'error');
        } finally {
            setStatusUpdatingRoomId(null);
        }
    };

    // Validation matching backend rules
    const validateForm = () => {
        const errors = {};
        const roomNum = (formData.room_number || '').trim();
        const name = (formData.name || '').trim();

        // Room number validation
        if (!roomNum) {
            errors.room_number = 'Room number is required (e.g. 101, A-201).';
        } else if (roomNum.length > 50) {
            errors.room_number = 'Room number cannot exceed 50 characters.';
        } else if (!/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(roomNum)) {
            errors.room_number = 'Room number contains invalid characters (allowed: letters, numbers, and . _ / -).';
        } else {
            const duplicate = rooms.find(
                (r) =>
                    r.room_number &&
                    r.room_number.toLowerCase() === roomNum.toLowerCase() &&
                    (formMode === 'create' || Number(r.id) !== Number(editingRoom?.id))
            );
            if (duplicate) {
                errors.room_number = `Room number "${roomNum}" already exists.`;
            }
        }

        // Name validation
        if (!name) {
            errors.name = 'Room name is required.';
        } else if (name.length < 2 || name.length > 100) {
            errors.name = 'Room name must be between 2 and 100 characters.';
        } else if (!/^[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/.test(name)) {
            errors.name = 'Room name can contain only letters, numbers, and single spaces.';
        }

        // Room type validation
        if (formData.room_type_id === '' || formData.room_type_id === null || formData.room_type_id === undefined) {
            errors.room_type_id = 'Please select an assigned Room Type.';
        } else if (isNaN(Number(formData.room_type_id)) || Number(formData.room_type_id) <= 0) {
            errors.room_type_id = 'Selected Room Type has an invalid ID (0). Please ensure room_types.id has PRIMARY KEY & AUTO_INCREMENT enabled in the database.';
        } else {
            const selectedType = roomTypes.find((rt) => Number(rt.id) === Number(formData.room_type_id));
            if (selectedType && selectedType.status === 'inactive') {
                errors.room_type_id = 'Cannot assign an inactive room type. Please select an active type.';
            }
        }

        // Price validation
        const priceStr = String(formData.price_per_night || '').trim();
        const price = Number(priceStr);
        if (!priceStr || isNaN(price) || price <= 0) {
            errors.price_per_night = 'Price per night must be a valid positive amount.';
        } else if (price > 10000000) {
            errors.price_per_night = 'Price per night cannot exceed ₹10,000,000.';
        } else if (!/^\d+(?:\.\d{1,2})?$/.test(priceStr)) {
            errors.price_per_night = 'Price per night can have at most 2 decimal places.';
        }

        // Capacity & Beds validation
        const capacity = Number(formData.guest_capacity);
        if (!formData.guest_capacity || isNaN(capacity) || capacity < 1 || capacity > 50) {
            errors.guest_capacity = 'Guest capacity must be between 1 and 50.';
        }

        const beds = Number(formData.bed_count);
        if (!formData.bed_count || isNaN(beds) || beds < 1 || beds > 20) {
            errors.bed_count = 'Bed count must be between 1 and 20.';
        }
        if (
            !Array.isArray(formData.bed_types)
            || formData.bed_types.length !== beds
            || formData.bed_types.some((type) => !BED_TYPES.includes(type))
        ) {
            errors.bed_types = 'Select one supported bed type for each bed.';
        }

        const gstRate = String(formData.gst_rate ?? '').trim();
        if (gstRate !== '' && (!/^\d+(?:\.\d{1,2})?$/.test(gstRate) || Number(gstRate) < 0 || Number(gstRate) > 100)) {
            errors.gst_rate = 'GST rate must be between 0 and 100 with at most 2 decimal places.';
        }
        const discountValue = String(formData.discount_value ?? '').trim();
        if (formData.discount_type !== 'none') {
            if (!discountValue || !/^\d+(?:\.\d{1,2})?$/.test(discountValue) || Number(discountValue) < 0) {
                errors.discount_value = 'Enter a valid non-negative discount amount.';
            } else if (formData.discount_type === 'percentage' && Number(discountValue) > 100) {
                errors.discount_value = 'Percentage discount cannot exceed 100%.';
            }
        }

        // Description validation
        if (formData.description && formData.description.length > 2000) {
            errors.description = 'Description cannot exceed 2000 characters.';
        }

        setFormErrors(errors);
        return Object.keys(errors).length === 0;
    };

    // Open Add Modal
    const handleOpenAdd = async () => {
        setFormMode('create');
        setEditingRoom(null);
        setModalError(null);

        // Fetch latest room types and amenities dynamically
        const [latestTypes] = await Promise.all([fetchRoomTypesList(), fetchAmenitiesList()]);
        const typesList = latestTypes && latestTypes.length > 0 ? latestTypes : roomTypes;
        const activeTypes = typesList.filter((rt) => rt.status === 'active');
        const defaultType = activeTypes.find((rt) => Number(rt.id) > 0) || activeTypes[0] || typesList[0] || null;
        const defaultTypeId = defaultType && Number(defaultType.id) > 0 ? defaultType.id : (defaultType ? defaultType.id : '');
        const defaultTypeIdx = defaultType ? activeTypes.indexOf(defaultType) : -1;

        setSelectedRoomTypeKey(defaultType && defaultTypeIdx >= 0 ? `${defaultType.id ?? 'none'}__${defaultTypeIdx}` : '');
        setFormData({
            room_number: '',
            name: '',
            room_type_id: defaultTypeId,
            guest_capacity: 2,
            bed_count: 1,
            bed_types: ['King Bed'],
            price_per_night: '',
            gst_rate: '',
            price_includes_gst: '1',
            discount_type: 'none',
            discount_value: '',
            status: 'available',
            description: '',
            amenity_ids: [],
            images: [],
        });
        setFormErrors({});
        setIsFormModalOpen(true);
    };

    // Open Edit Modal
    const handleOpenEdit = async (room) => {
        setFormMode('edit');
        setEditingRoom(room);
        setModalError(null);

        const [, latestAmenities] = await Promise.all([fetchRoomTypesList(), fetchAmenitiesList()]);
        const pool = (latestAmenities && latestAmenities.length > 0) ? latestAmenities : availableAmenities;

        // Map existing room amenities to numeric IDs
        const existingAmenityIds = (room.amenities || []).map((a) => {
            if (typeof a === 'object' && a !== null) {
                return Number(a.id || a.amenity_id);
            }
            if (typeof a === 'number') {
                return a;
            }
            const match = pool.find((item) => item.name?.toLowerCase() === String(a).toLowerCase());
            return match ? Number(match.id) : null;
        }).filter((id) => id != null && !isNaN(id) && id > 0);

        const editTypeId = room.room_type_id || (room.room_type?.id || '');
        const editTypeIdx = roomTypes.findIndex((rt) => String(rt.id) === String(editTypeId));
        const roomGstIncluded = room.price_includes_gst ?? room.gst?.price_includes_gst ?? true;
        setSelectedRoomTypeKey(editTypeIdx >= 0 ? `${roomTypes[editTypeIdx].id ?? 'none'}__${editTypeIdx}` : '');
        setFormData({
            room_number: room.room_number || '',
            name: room.name || '',
            room_type_id: editTypeId,
            guest_capacity: room.guest_capacity ?? 2,
            bed_count: room.bed_count ?? 1,
            bed_types: normalizeBedTypesForCount(room.bed_types || [room.bed_type || 'King Bed'], room.bed_count ?? 1),
            price_per_night: room.price_per_night ?? '',
            gst_rate: room.gst_rate ?? room.gst?.rate ?? '',
            price_includes_gst: roomGstIncluded === true || roomGstIncluded === 1 || roomGstIncluded === '1' ? '1' : '0',
            discount_type: room.discount_type === 'fixed'
                ? 'fixed_amount'
                : (room.discount_type ?? room.pricing?.discount_type ?? 'none'),
            discount_value: room.discount_value ?? room.pricing?.discount_value ?? '',
            status: room.status || 'available',
            description: room.description || '',
            amenity_ids: existingAmenityIds,
            images: room.images ? room.images.map((img) => ({
                ...img,
                url: resolveImageUrl(img),
            })) : [],
        });
        setFormErrors({});
        setIsFormModalOpen(true);
    };

    // Open View Modal
    const handleOpenView = (room) => {
        setViewingRoom(room);
        setActiveViewImageIndex(0);
        setIsViewModalOpen(true);
    };

    // Open Delete Room Modal
    const handleOpenDelete = (room) => {
        setDeletingRoom(room);
        setIsDeleteModalOpen(true);
    };

    // Toggle amenity checkbox in form
    const toggleAmenity = (amenityId) => {
        const numericId = Number(amenityId);
        setFormData((prev) => {
            const exists = prev.amenity_ids.includes(numericId);
            return {
                ...prev,
                amenity_ids: exists
                    ? prev.amenity_ids.filter((id) => id !== numericId)
                    : [...prev.amenity_ids, numericId],
            };
        });
    };

    // Select all available amenities
    const handleSelectAllAmenities = () => {
        const allIds = availableAmenities.map((a) => Number(a.id)).filter((id) => !isNaN(id) && id > 0);
        setFormData((prev) => ({ ...prev, amenity_ids: allIds }));
    };

    // Clear all selected amenities
    const handleClearAllAmenities = () => {
        setFormData((prev) => ({ ...prev, amenity_ids: [] }));
    };

    /* =========================================================
       IMAGE UPLOAD & DELETE HANDLERS
       ========================================================= */

    // Handle Local File Selection / Upload
    const handleImageFileChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Check file size (max 5MB)
        if (file.size > 5 * 1024 * 1024) {
            showToast('Image size cannot exceed 5MB.', 'error');
            return;
        }

        // Check file type (jpg, png, webp)
        const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (!allowedTypes.includes(file.type)) {
            showToast('Only JPG, PNG and WebP images are supported.', 'error');
            return;
        }

        const objectUrl = URL.createObjectURL(file);
        const newImgObj = {
            id: Date.now(),
            url: objectUrl,
            file,
            alt_text: newImageAlt.trim() || file.name,
            is_primary: formData.images.length === 0 || newImageIsPrimary ? 1 : 0,
        };

        setFormData((prev) => {
            let updatedList = [...prev.images];
            if (newImgObj.is_primary === 1) {
                updatedList = updatedList.map((img) => ({ ...img, is_primary: 0 }));
            }
            return {
                ...prev,
                images: [...updatedList, newImgObj],
            };
        });

        // Also if we are actively viewing a room, update it
        if (viewingRoom && formMode === 'edit') {
            setViewingRoom((prev) => ({
                ...prev,
                images: [...prev.images, newImgObj]
            }));
        }

        // Reset upload inputs
        setNewImageAlt('');
        setNewImageIsPrimary(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
        showToast('Image selected and added to room images.');
    };

    // Set an image as primary cover
    const handleSetPrimaryImage = (imgId) => {
        setFormData((prev) => ({
            ...prev,
            images: prev.images.map((img) => ({
                ...img,
                is_primary: img.id === imgId ? 1 : 0,
            })),
        }));

        if (viewingRoom) {
            setViewingRoom((prev) => ({
                ...prev,
                images: prev.images.map((img) => ({
                    ...img,
                    is_primary: img.id === imgId ? 1 : 0,
                })),
            }));
        }

        showToast('Primary cover image updated.');
    };

    // Remove an image from form state and backend
    const handleRemoveImage = async (imgId) => {
        const rId = editingRoom?.id || viewingRoom?.id;
        // If the image has a numeric backend ID, delete it from the backend
        if (rId && typeof imgId === 'number' && imgId > 0 && String(imgId).length < 12) {
            try {
                await roomApi.deleteImage(Number(rId), Number(imgId));
            } catch (delErr) {
                console.warn('Backend image deletion note:', delErr);
            }
        }

        setFormData((prev) => {
            const filtered = prev.images.filter((img) => img.id !== imgId);
            if (filtered.length > 0 && !filtered.some((img) => img.is_primary === 1)) {
                filtered[0].is_primary = 1;
            }
            return {
                ...prev,
                images: filtered,
            };
        });

        if (viewingRoom) {
            setViewingRoom((prev) => {
                const filtered = (prev.images || []).filter((img) => img.id !== imgId);
                if (filtered.length > 0 && !filtered.some((img) => img.is_primary === 1)) {
                    filtered[0].is_primary = 1;
                }
                return {
                    ...prev,
                    images: filtered,
                };
            });
            setActiveViewImageIndex(0);
        }

        if (rId) {
            setRooms((prev) =>
                prev.map((r) => {
                    if (Number(r.id) === Number(rId)) {
                        const filtered = (r.images || []).filter((img) => img.id !== imgId);
                        return { ...r, images: filtered };
                    }
                    return r;
                })
            );
        }

        showToast('Image removed.');
    };

    // Submit Form (Create / Edit)
    const handleFormSubmit = async (e) => {
        e.preventDefault();
        if (!validateForm()) return;

        setIsSubmitting(true);
        setModalError(null);

        const trimmedNumber = formData.room_number.trim();
        const trimmedName = formData.name.trim();
        const desc = (formData.description || '').trim();

        try {
            let targetRoomId = null;

            if (formMode === 'create') {
                const payload = {
                    room_type_id: Number(formData.room_type_id),
                    room_number: trimmedNumber,
                    name: trimmedName,
                    bed_count: Number(formData.bed_count),
                    bed_types: normalizeBedTypesForCount(formData.bed_types, formData.bed_count),
                    guest_capacity: Number(formData.guest_capacity),
                    price_per_night: Number(Number(formData.price_per_night).toFixed(2)),
                    price_includes_gst: formData.price_includes_gst === '1',
                    discount_type: formData.discount_type,
                    discount_value: formData.discount_type === 'none' ? 0 : Number(Number(formData.discount_value).toFixed(2)),
                    status: formData.status || 'available',
                };
                const gstRateValue = String(formData.gst_rate ?? '').trim();
                if (gstRateValue !== '') payload.gst_rate = Number(Number(gstRateValue).toFixed(2));
                if (desc) {
                    payload.description = desc;
                }

                const res = await roomApi.create(payload);
                if (!res.success) {
                    setModalError(res.error || 'Failed to create room.');
                    setIsSubmitting(false);
                    return;
                }

                const createdData = res.data?.data || {};
                targetRoomId = Number(createdData.room_id || createdData.id || res.data?.room_id);

                // Update Amenities on backend if selected
                let finalAmenities = [];
                if (targetRoomId && formData.amenity_ids && formData.amenity_ids.length > 0) {
                    try {
                        const amRes = await roomApi.updateAmenities(targetRoomId, formData.amenity_ids);
                        if (amRes.success && amRes.data?.data?.amenities?.items) {
                            finalAmenities = amRes.data.data.amenities.items;
                        }
                    } catch (amenityErr) {
                        console.warn('Room amenities update note:', amenityErr);
                    }
                }
                if (finalAmenities.length === 0 && formData.amenity_ids.length > 0) {
                    finalAmenities = availableAmenities.filter((a) => formData.amenity_ids.includes(Number(a.id)));
                }

                // Handle image uploads for newly selected local files
                let uploadedImages = [];
                const newImageFiles = formData.images.filter((img) => img.file);
                for (const img of newImageFiles) {
                    if (targetRoomId) {
                        try {
                            const imgRes = await roomApi.uploadImage(
                                targetRoomId,
                                img.file,
                                img.alt_text,
                                img.is_primary === 1
                            );
                            if (imgRes.success && imgRes.data?.data) {
                                const d = imgRes.data.data;
                                uploadedImages.push({
                                    id: d.image_id,
                                    image_path: d.image?.image_path || d.image_path,
                                    url: d.image?.image_url || d.url,
                                    alt_text: d.image?.alt_text || img.alt_text,
                                    is_primary: d.image?.is_primary ? 1 : (img.is_primary ? 1 : 0),
                                });
                            } else {
                                uploadedImages.push(img);
                            }
                        } catch (imgErr) {
                            console.warn('Room image upload note:', imgErr);
                            uploadedImages.push(img);
                        }
                    }
                }

                const assignedType = roomTypes.find((rt) => Number(rt.id) === Number(payload.room_type_id));
                const newRoomObj = {
                    id: targetRoomId,
                    room_id: targetRoomId,
                    room_number: createdData.room_number || trimmedNumber,
                    name: createdData.name || trimmedName,
                    description: desc,
                    room_type_id: Number(payload.room_type_id),
                    room_type_name: createdData.room_type?.name || assignedType?.name || 'Deluxe',
                    room_type: createdData.room_type || { id: Number(payload.room_type_id), name: assignedType?.name || 'Deluxe' },
                    bed_count: Number(payload.bed_count),
                    bed_types: payload.bed_types,
                    bed_type: formatBedConfiguration(payload.bed_types),
                    guest_capacity: Number(payload.guest_capacity),
                    price_per_night: Number(payload.price_per_night),
                    gst_rate: Number(createdData.gst_rate ?? createdData.pricing?.gst_rate ?? 0),
                    price_includes_gst: createdData.price_includes_gst ?? payload.price_includes_gst,
                    discount_type: createdData.discount_type ?? payload.discount_type,
                    discount_value: Number(createdData.discount_value ?? payload.discount_value),
                    pricing: createdData.pricing,
                    status: createdData.status || payload.status,
                    amenities: finalAmenities,
                    images: uploadedImages.length > 0 ? uploadedImages : formData.images,
                    _locallyCreated: true,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                };

                // Save status override if status is not available
                if (newRoomObj.status !== 'available') {
                    saveStatusOverride(targetRoomId, newRoomObj.status);
                }

                // Immediately update rooms state so latest created room appears without manual refresh
                setRooms((prev) => [newRoomObj, ...prev.filter((r) => Number(r.id || r.room_id) !== targetRoomId)]);
                setTotalRecords((prev) => prev + 1);
                await fetchRooms();

                showToast(`Room "${trimmedNumber} - ${trimmedName}" created successfully.`);
                setIsFormModalOpen(false);
            } else {
                const updatePayload = {
                    room_id: Number(editingRoom.id),
                    room_type_id: Number(formData.room_type_id),
                    room_number: trimmedNumber,
                    name: trimmedName,
                    bed_count: Number(formData.bed_count),
                    bed_types: normalizeBedTypesForCount(formData.bed_types, formData.bed_count),
                    guest_capacity: Number(formData.guest_capacity),
                    price_per_night: Number(Number(formData.price_per_night).toFixed(2)),
                    gst_rate: Number(Number(String(formData.gst_rate || editingRoom.gst_rate || editingRoom.gst?.rate || 0)).toFixed(2)),
                    price_includes_gst: formData.price_includes_gst === '1',
                    discount_type: formData.discount_type,
                    discount_value: formData.discount_type === 'none' ? 0 : Number(Number(formData.discount_value).toFixed(2)),
                    status: formData.status,
                    description: desc,
                };

                const res = await roomApi.update(updatePayload);
                if (!res.success) {
                    setModalError(res.error || 'Failed to update room.');
                    setIsSubmitting(false);
                    return;
                }

                targetRoomId = Number(editingRoom.id);
                const updatedData = res.data?.data || {};

                // Update Amenities on backend
                let finalAmenities = editingRoom.amenities || [];
                if (targetRoomId && formData.amenity_ids) {
                    try {
                        const amRes = await roomApi.updateAmenities(targetRoomId, formData.amenity_ids);
                        if (amRes.success && amRes.data?.data?.amenities?.items) {
                            finalAmenities = amRes.data.data.amenities.items;
                        } else {
                            finalAmenities = availableAmenities.filter((a) => formData.amenity_ids.includes(Number(a.id)));
                        }
                    } catch (amenityErr) {
                        console.warn('Room amenities update note:', amenityErr);
                        finalAmenities = availableAmenities.filter((a) => formData.amenity_ids.includes(Number(a.id)));
                    }
                }

                // Upload any newly selected local images
                let currentImages = formData.images.filter((img) => !img.file);
                const newImageFiles = formData.images.filter((img) => img.file);
                for (const img of newImageFiles) {
                    if (targetRoomId) {
                        try {
                            const imgRes = await roomApi.uploadImage(
                                targetRoomId,
                                img.file,
                                img.alt_text,
                                img.is_primary === 1
                            );
                            if (imgRes.success && imgRes.data?.data) {
                                const d = imgRes.data.data;
                                currentImages.push({
                                    id: d.image_id,
                                    image_path: d.image?.image_path || d.image_path,
                                    url: d.image?.image_url || d.url,
                                    alt_text: d.image?.alt_text || img.alt_text,
                                    is_primary: d.image?.is_primary ? 1 : (img.is_primary ? 1 : 0),
                                });
                            } else {
                                currentImages.push(img);
                            }
                        } catch (imgErr) {
                            console.warn('Room image upload note:', imgErr);
                            currentImages.push(img);
                        }
                    }
                }

                const assignedType = roomTypes.find((rt) => Number(rt.id) === Number(formData.room_type_id));
                const updatedStatus = updatedData.status || formData.status;

                const updatedRoomObj = {
                    ...editingRoom,
                    id: targetRoomId,
                    room_id: targetRoomId,
                    room_number: updatedData.room_number || trimmedNumber,
                    name: updatedData.name || trimmedName,
                    description: desc,
                    room_type_id: Number(formData.room_type_id),
                    room_type_name: updatedData.room_type?.name || assignedType?.name || editingRoom.room_type_name,
                    room_type: updatedData.room_type || { id: Number(formData.room_type_id), name: assignedType?.name || 'Deluxe' },
                    bed_count: Number(formData.bed_count),
                    bed_types: updatePayload.bed_types,
                    bed_type: formatBedConfiguration(updatePayload.bed_types),
                    guest_capacity: Number(formData.guest_capacity),
                    price_per_night: Number(formData.price_per_night),
                    gst_rate: Number(updatedData.gst_rate ?? updatePayload.gst_rate),
                    price_includes_gst: updatedData.price_includes_gst ?? updatePayload.price_includes_gst,
                    discount_type: updatedData.discount_type ?? updatePayload.discount_type,
                    discount_value: Number(updatedData.discount_value ?? updatePayload.discount_value),
                    pricing: {
                        ...(editingRoom.pricing || {}),
                        ...(updatedData.pricing || {}),
                    },
                    status: updatedStatus,
                    amenities: finalAmenities,
                    images: currentImages,
                    updated_at: new Date().toISOString(),
                };

                saveStatusOverride(targetRoomId, updatedStatus);

                // Immediately update rooms state with latest API response data
                setRooms((prev) =>
                    prev.map((r) => (Number(r.id || r.room_id) === targetRoomId ? updatedRoomObj : r))
                );
                await fetchRooms();

                if (viewingRoom && Number(viewingRoom.id || viewingRoom.room_id) === targetRoomId) {
                    setViewingRoom(updatedRoomObj);
                }

                showToast(`Room "${trimmedNumber}" updated successfully.`);
                setIsFormModalOpen(false);
            }
        } catch (err) {
            setModalError(err.message || 'An unexpected error occurred.');
        } finally {
            setIsSubmitting(false);
        }
    };

    // Confirm Delete Room
    const handleConfirmDelete = async () => {
        if (!deletingRoom) return;
        setIsSubmitting(true);
        try {
            const delId = Number(deletingRoom.id || deletingRoom.room_id);
            const res = await roomApi.delete(delId);
            if (res.success) {
                showToast(`Room "${deletingRoom.room_number}" deleted successfully.`);
                setIsDeleteModalOpen(false);
                setDeletingRoom(null);
                // Immediately remove deleted room from state
                setRooms((prev) => prev.filter((r) => Number(r.id || r.room_id) !== delId));
                setTotalRecords((prev) => Math.max(0, prev - 1));

                // Clean up session override
                const overrides = getStoredStatusOverrides();
                delete overrides[String(delId)];
                sessionStorage.setItem(STATUS_OVERRIDE_KEY, JSON.stringify(overrides));
            } else {
                showToast(res.error || 'Failed to delete room.', 'error');
            }
        } catch (err) {
            showToast(err.message || 'Error deleting room.', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    // Search options for react-select
    const searchSelectOptions = useMemo(() => {
        return rooms.map((r) => ({
            value: r.room_number,
            label: `Room ${r.room_number} — ${r.name} (${getRoomTypeName(r.room_type_id, r)})`,
        }));
    }, [rooms, roomTypes]);

    const currentSelectValue = useMemo(() => {
        if (!searchQuery) return null;
        return (
            searchSelectOptions.find(
                (opt) => opt.value.toLowerCase() === searchQuery.toLowerCase()
            ) || {
                value: searchQuery,
                label: searchQuery,
            }
        );
    }, [searchQuery, searchSelectOptions]);

    // Assigned Room Type options for Add/Edit modal (memoized with unique keys for strict single-selection)
    const assignedRoomTypeOptions = useMemo(() => {
        return roomTypes
            .filter((rt) => formMode === 'edit' || rt.status === 'active')
            .map((rt, idx) => ({
                value: rt.id,
                label: `${rt.name}${rt.status === 'inactive' ? ' (Inactive)' : ''}`,
                optionKey: `${rt.id ?? 'none'}__${idx}`,
            }));
    }, [roomTypes, formMode]);

    const selectedAssignedRoomTypeOption = useMemo(() => {
        if (selectedRoomTypeKey) {
            const byKey = assignedRoomTypeOptions.find((opt) => opt.optionKey === selectedRoomTypeKey);
            if (byKey) return byKey;
        }
        if (formData.room_type_id === '' || formData.room_type_id === null || formData.room_type_id === undefined) {
            return null;
        }
        return assignedRoomTypeOptions.find((opt) => String(opt.value) === String(formData.room_type_id)) || null;
    }, [assignedRoomTypeOptions, selectedRoomTypeKey, formData.room_type_id]);

    // Room Type filter options for react-select
    const roomTypeFilterOptions = useMemo(() => {
        return [
            { value: 'all', label: 'All Room Types' },
            ...roomTypes.map((rt) => ({
                value: String(rt.id),
                label: rt.name,
            })),
        ];
    }, [roomTypes]);

    return (
        <div className="rooms-module">
            {/* Toast Notification */}
            {toastMessage && (
                <div className={`admin-toast admin-toast--${toastMessage.type}`}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                    </svg>
                    <span>{toastMessage.text}</span>
                </div>
            )}

            {/* Page Header */}
            <div className="dashboard-page-header">
                <div className="dashboard-page-header__info">
                    <h2 className="dashboard-page-header__title">Rooms Management</h2>
                    <p className="dashboard-page-header__desc">
                        Manage physical lodge rooms, room photos, assign categories, set pricing, and control occupancy status.
                    </p>
                </div>
                <div className="dashboard-page-header__actions">
                    <button
                        type="button"
                        className="admin-primary-btn"
                        onClick={handleOpenAdd}
                        id="add-room-btn"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        <span>Add New Room</span>
                    </button>
                </div>
            </div>

            {/* Stats Overview Grid */}
            <div className="room-types-stats-grid">
                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                            <polyline points="9 22 9 12 15 12 15 22" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Total Rooms</span>
                        <span className="room-type-stat-card__value">{stats.total}</span>
                    </div>
                </div>

                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--green">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                            <polyline points="22 4 12 14.01 9 11.01" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Available</span>
                        <span className="room-type-stat-card__value">{stats.available}</span>
                    </div>
                </div>

                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--gold">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Maintenance</span>
                        <span className="room-type-stat-card__value">{stats.maintenance}</span>
                    </div>
                </div>

                <div className="room-type-stat-card">
                    <div className="room-type-stat-card__icon room-type-stat-card__icon--slate">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                        </svg>
                    </div>
                    <div className="room-type-stat-card__info">
                        <span className="room-type-stat-card__label">Inactive</span>
                        <span className="room-type-stat-card__value">{stats.inactive}</span>
                    </div>
                </div>
            </div>

            {/* Filter & Search Toolbar with React Select */}
            <div className="room-types-toolbar rooms-toolbar">
                <div className="room-types-search-select-wrap">
                    <Select
                        options={searchSelectOptions}
                        value={currentSelectValue}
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
                        placeholder="Search or select room #, name, or type..."
                        isClearable
                        isSearchable
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                        noOptionsMessage={({ inputValue }) =>
                            inputValue ? `No rooms match "${inputValue}"` : 'No options'
                        }
                    />
                </div>

                <div className="room-types-search-select-wrap room-type-filter-select-wrap">
                    <Select
                        options={roomTypeFilterOptions}
                        value={
                            roomTypeFilterOptions.find((opt) => String(opt.value) === String(selectedTypeFilter)) ||
                            roomTypeFilterOptions[0]
                        }
                        onChange={(selected) => {
                            setSelectedTypeFilter(selected ? selected.value : 'all');
                            setCurrentPage(1);
                        }}
                        placeholder="Filter by Room Type"
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                        isSearchable={false}
                    />
                </div>

                <div className="room-types-filter-group">
                    <button
                        type="button"
                        className={`room-types-filter-pill ${selectedStatusFilter === 'all' ? 'active' : ''}`}
                        onClick={() => { setSelectedStatusFilter('all'); setCurrentPage(1); }}
                    >
                        All ({stats.total})
                    </button>
                    <button
                        type="button"
                        className={`room-types-filter-pill ${selectedStatusFilter === 'available' ? 'active' : ''}`}
                        onClick={() => { setSelectedStatusFilter('available'); setCurrentPage(1); }}
                    >
                        Available ({stats.available})
                    </button>
                    <button
                        type="button"
                        className={`room-types-filter-pill ${selectedStatusFilter === 'maintenance' ? 'active' : ''}`}
                        onClick={() => { setSelectedStatusFilter('maintenance'); setCurrentPage(1); }}
                    >
                        Maintenance ({stats.maintenance})
                    </button>
                    <button
                        type="button"
                        className={`room-types-filter-pill ${selectedStatusFilter === 'inactive' ? 'active' : ''}`}
                        onClick={() => { setSelectedStatusFilter('inactive'); setCurrentPage(1); }}
                    >
                        Inactive ({stats.inactive})
                    </button>
                </div>
            </div>

            {/* Rooms Data Table */}
            <div className="admin-table-card">
                {isLoading ? (
                    <div className="dashboard-loading-state" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                        <div className="admin-spinner" style={{ width: '32px', height: '32px', border: '3px solid rgba(212, 160, 23, 0.2)', borderTopColor: '#d4a017', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 12px' }} />
                        <p style={{ fontSize: '0.9rem', fontWeight: 500 }}>Loading rooms from server...</p>
                    </div>
                ) : filteredRooms.length === 0 ? (
                    <div className="dashboard-empty-state">
                        <div className="dashboard-empty-state__icon-wrap">
                            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                                <polyline points="9 22 9 12 15 12 15 22" />
                            </svg>
                        </div>
                        <h4 className="dashboard-empty-state__title">No rooms found</h4>
                        <p className="dashboard-empty-state__desc">
                            {searchQuery || selectedTypeFilter !== 'all' || selectedStatusFilter !== 'all'
                                ? 'No rooms matched your filter parameters. Try resetting your search.'
                                : 'No rooms created yet. Click below to add your first lodge room.'}
                        </p>
                        {searchQuery || selectedTypeFilter !== 'all' || selectedStatusFilter !== 'all' ? (
                            <button
                                type="button"
                                className="admin-secondary-btn"
                                onClick={() => {
                                    setSearchQuery('');
                                    setSelectedTypeFilter('all');
                                    setSelectedStatusFilter('all');
                                    setCurrentPage(1);
                                }}
                            >
                                Reset Filters
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="admin-primary-btn"
                                onClick={handleOpenAdd}
                            >
                                + Add First Room
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        <div className="admin-table-responsive">
                            <table className="admin-table rooms-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: '90px' }}>Room #</th>
                                        <th>Room Details</th>
                                        <th>Room Type</th>
                                        <th>Specs & Beds</th>
                                        <th>Price / Night</th>
                                        <th>Status</th>
                                        <th style={{ textAlign: 'right', width: '160px' }}>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginatedRooms.map((room) => {
                                        const typeName = getRoomTypeName(room.room_type_id, room);
                                        const coverImage = getPrimaryImage(room);
                                        const amenityNames = getAmenityNames(room);
                                        const rId = Number(room.id || room.room_id);
                                        const isStatusUpdating = statusUpdatingRoomId === rId;
                                        const listedPrice = Number(room.price_per_night || 0);
                                        const finalPrice = Number(room.pricing?.final_price_per_night ?? listedPrice);
                                        const nightlyDiscount = Number(room.pricing?.discount_amount_per_night ?? 0);
                                        const grossPrice = Number(room.pricing?.gross_price_per_night ?? listedPrice);
                                        return (
                                            <tr key={rId} className="admin-table-row">
                                                <td>
                                                    <span className="room-number-badge">{room.room_number}</span>
                                                </td>
                                                <td>
                                                    <div className="room-table-info-cell">
                                                        <div className="room-table-avatar">
                                                            <img src={coverImage} alt={room.name} />
                                                            {room.images && room.images.length > 1 && (
                                                                <span className="room-avatar-count">+{room.images.length}</span>
                                                            )}
                                                        </div>
                                                        <div className="room-table-text">
                                                            <span className="room-table-name">{room.name}</span>
                                                            <span className="room-table-amenities-snippet">
                                                                {amenityNames.slice(0, 2).join(' · ')}
                                                                {amenityNames.length > 2 && ` +${amenityNames.length - 2} more`}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="room-type-assigned-pill">{typeName}</span>
                                                </td>
                                                <td>
                                                    <div className="room-specs-cell">
                                                        <span className="room-spec-text">
                                                            👤 {room.guest_capacity} Guests
                                                        </span>
                                                        <span className="room-spec-subtext">
                                                            🛏️ {formatBedConfiguration(room.bed_types || [room.bed_type])}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="room-price-val">₹{finalPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                                                    {nightlyDiscount > 0 && (
                                                        <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                                                            <s>₹{grossPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</s> · save ₹{nightlyDiscount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                                        </span>
                                                    )}
                                                    <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                                                        {Number(room.gst_rate ?? room.gst?.rate ?? 0)}% GST · total
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="room-status-cell-wrap" style={{ position: 'relative', display: 'inline-block' }}>
                                                        <select
                                                            className={`admin-status-badge admin-status-badge--${room.status}`}
                                                            value={room.status}
                                                            onChange={(e) => handleStatusChange(room, e.target.value)}
                                                            disabled={isStatusUpdating}
                                                            style={{
                                                                cursor: isStatusUpdating ? 'wait' : 'pointer',
                                                                border: '1px solid currentColor',
                                                                outline: 'none',
                                                                fontFamily: 'inherit',
                                                                fontWeight: 700,
                                                                appearance: 'auto',
                                                                paddingRight: '6px'
                                                            }}
                                                            title="Click to change room status"
                                                            aria-label={`Status for room ${room.room_number}`}
                                                        >
                                                            <option value="available">Available</option>
                                                            <option value="maintenance">Maintenance</option>
                                                            <option value="inactive">Inactive</option>
                                                        </select>
                                                    </div>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <div className="admin-table-actions">
                                                        <button
                                                            type="button"
                                                            className="admin-action-btn admin-action-btn--view"
                                                            onClick={() => handleOpenView(room)}
                                                            title="View Room Details & Gallery"
                                                            aria-label={`View room ${room.room_number}`}
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                <path d="M1 12 s4 -8 11 -8 11 8 11 8 -4 8 -11 8 -11 -8 -11 -8 z" />
                                                                <circle cx="12" cy="12" r="3" />
                                                            </svg>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="admin-action-btn admin-action-btn--edit"
                                                            onClick={() => handleOpenEdit(room)}
                                                            title="Edit Room & Photos"
                                                            aria-label={`Edit room ${room.room_number}`}
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                <path d="M11 4 H4 a2 2 0 0 0 -2 2 v14 a2 2 0 0 0 2 2 h14 a2 2 0 0 0 2 -2 v-7" />
                                                                <path d="M18.5 2.5 a2.121 2.121 0 0 1 3 3 L12 15 l-4 1 1 -4 9.5 -9.5 z" />
                                                            </svg>
                                                        </button>
                                                        {canManageAvailability && (
                                                            <button
                                                                type="button"
                                                                className="admin-action-btn admin-action-btn--calendar"
                                                                onClick={() => setCalendarRoom(room)}
                                                                title="Manage Room Availability"
                                                                aria-label={`Manage availability for room ${room.room_number}`}
                                                            >
                                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                    <rect x="3" y="4" width="18" height="17" rx="2" />
                                                                    <path d="M16 2v4M8 2v4M3 10h18" />
                                                                    <path d="m9 16 2 2 4-4" />
                                                                </svg>
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            className="admin-action-btn admin-action-btn--delete"
                                                            onClick={() => handleOpenDelete(room)}
                                                            title="Delete Room"
                                                            aria-label={`Delete room ${room.room_number}`}
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                <polyline points="3 6 5 6 21 6" />
                                                                <path d="M19 6 v14 a2 2 0 0 1 -2 2 H7 a2 2 0 0 1 -2 -2 V6 m3 0 V4 a2 2 0 0 1 2 -2 h4 a2 2 0 0 1 2 2 v2" />
                                                            </svg>
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <Pagination
                            currentPage={currentPage}
                            totalItems={filteredRooms.length}
                            pageSize={pageSize}
                            onPageChange={setCurrentPage}
                            onPageSizeChange={setPageSize}
                        />
                    </>
                )}
            </div>

            {/* ─── ADD / EDIT ROOM MODAL ─── */}
            {isFormModalOpen && (
                <div className="admin-modal-overlay" onClick={() => setIsFormModalOpen(false)}>
                    <div className="admin-modal admin-modal--large" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">
                                    {formMode === 'create' ? 'Add New Room' : `Edit Room ${editingRoom?.room_number}`}
                                </h3>
                                <p className="admin-modal__subtitle">
                                    {formMode === 'create'
                                        ? 'Assign category, upload photos, specify bed setup, pricing, and amenities.'
                                        : `Update room specifications, photo gallery, and availability settings.`}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => setIsFormModalOpen(false)}
                                aria-label="Close dialog"
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleFormSubmit}>
                            <div className="admin-modal__body">
                                {modalError && (
                                    <div className="admin-error-banner" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 16px', background: 'rgba(220, 38, 38, 0.08)', border: '1px solid rgba(220, 38, 38, 0.3)', borderRadius: '8px', color: '#dc2626', marginBottom: '18px', fontSize: '0.9rem' }}>
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                                        <span>{modalError}</span>
                                    </div>
                                )}

                                {/* Row 1: Room Number & Room Name */}
                                <div className="admin-form-row-2">
                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="room-number-input">
                                            Room Number <span className="admin-form-required">*</span>
                                        </label>
                                        <input
                                            id="room-number-input"
                                            type="text"
                                            className={`admin-form-input ${formErrors.room_number ? 'admin-form-input--error' : ''}`}
                                            placeholder="e.g. 101, 204, A-301"
                                            value={formData.room_number}
                                            onChange={(e) => {
                                                setFormData((prev) => ({ ...prev, room_number: e.target.value }));
                                                if (formErrors.room_number) setFormErrors((prev) => ({ ...prev, room_number: null }));
                                            }}
                                            maxLength={50}
                                            autoFocus
                                        />
                                        {formErrors.room_number && (
                                            <span className="admin-form-error">{formErrors.room_number}</span>
                                        )}
                                    </div>

                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="room-name-input">
                                            Room Display Name <span className="admin-form-required">*</span>
                                        </label>
                                        <input
                                            id="room-name-input"
                                            type="text"
                                            className={`admin-form-input ${formErrors.name ? 'admin-form-input--error' : ''}`}
                                            placeholder="e.g. Deluxe King 101"
                                            value={formData.name}
                                            onChange={(e) => {
                                                setFormData((prev) => ({ ...prev, name: e.target.value }));
                                                if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: null }));
                                            }}
                                            maxLength={100}
                                        />
                                        {formErrors.name && (
                                            <span className="admin-form-error">{formErrors.name}</span>
                                        )}
                                    </div>
                                </div>

                                {/* Row 2: Room Type Assignment & Status */}
                                <div className="admin-form-row-2">
                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="room-type-select">
                                            Assigned Room Type <span className="admin-form-required">*</span>
                                        </label>
                                        <Select
                                            inputId="room-type-select"
                                            isMulti={false}
                                            options={assignedRoomTypeOptions}
                                            value={selectedAssignedRoomTypeOption}
                                            getOptionValue={(opt) => opt.optionKey}
                                            isOptionSelected={(opt, selectValue) =>
                                                Array.isArray(selectValue) &&
                                                selectValue.some((sel) => sel.optionKey === opt.optionKey)
                                            }
                                            onChange={(selected) => {
                                                setSelectedRoomTypeKey(selected ? selected.optionKey : '');
                                                setFormData((prev) => ({ ...prev, room_type_id: selected ? selected.value : '' }));
                                                if (formErrors.room_type_id) setFormErrors((prev) => ({ ...prev, room_type_id: null }));
                                            }}
                                            placeholder="Select an Active Room Type"
                                            styles={reactSelectStyles}
                                            className={`react-select-container ${formErrors.room_type_id ? 'admin-form-input--error' : ''}`}
                                            classNamePrefix="react-select"
                                            isSearchable={false}
                                            menuPosition="fixed"
                                            menuPlacement="auto"
                                        />
                                        {formErrors.room_type_id && (
                                            <span className="admin-form-error">{formErrors.room_type_id}</span>
                                        )}
                                    </div>

                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="room-status-select">
                                            Room Status <span className="admin-form-required">*</span>
                                        </label>
                                        <Select
                                            inputId="room-status-select"
                                            options={[
                                                { value: 'available', label: 'Available' },
                                                { value: 'maintenance', label: 'Maintenance' },
                                                { value: 'inactive', label: 'Inactive' },
                                            ]}
                                            value={
                                                [
                                                    { value: 'available', label: 'Available' },
                                                    { value: 'maintenance', label: 'Maintenance' },
                                                    { value: 'inactive', label: 'Inactive' },
                                                ].find((opt) => opt.value === formData.status) || { value: 'available', label: 'Available' }
                                            }
                                            onChange={(selected) => setFormData((prev) => ({ ...prev, status: selected.value }))}
                                            styles={reactSelectStyles}
                                            className="react-select-container"
                                            classNamePrefix="react-select"
                                            isSearchable={false}
                                            menuPosition="fixed"
                                            menuPlacement="auto"
                                        />
                                    </div>
                                </div>

                                {/* Row 3: Capacity, Bed Count & Bed Type */}
                                <div className="admin-form-row-3">
                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="guest-capacity-input">
                                            Guest Capacity <span className="admin-form-required">*</span>
                                        </label>
                                        <input
                                            id="guest-capacity-input"
                                            type="number"
                                            min={1}
                                            max={50}
                                            className="admin-form-input"
                                            value={formData.guest_capacity}
                                            onChange={(e) => setFormData((prev) => ({ ...prev, guest_capacity: e.target.value }))}
                                        />
                                        {formErrors.guest_capacity && (
                                            <span className="admin-form-error">{formErrors.guest_capacity}</span>
                                        )}
                                    </div>

                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="bed-count-input">
                                            Bed Count <span className="admin-form-required">*</span>
                                        </label>
                                        <input
                                            id="bed-count-input"
                                            type="number"
                                            min={1}
                                            max={20}
                                            className="admin-form-input"
                                            value={formData.bed_count}
                                            onChange={(e) => setFormData((prev) => ({
                                                ...prev,
                                                bed_count: e.target.value,
                                                bed_types: e.target.value === ''
                                                    ? prev.bed_types
                                                    : normalizeBedTypesForCount(prev.bed_types, e.target.value),
                                            }))}
                                        />
                                        {formErrors.bed_count && (
                                            <span className="admin-form-error">{formErrors.bed_count}</span>
                                        )}
                                    </div>

                                    <div className="admin-form-group">
                                        <label className="admin-form-label">Bed Types</label>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                                            {normalizeBedTypesForCount(formData.bed_types, formData.bed_count).map((bedType, index) => (
                                                <label key={`bed-type-${index}`} className="admin-form-label" style={{ fontSize: '0.76rem', margin: 0 }}>
                                                    Bed {index + 1}
                                                    <Select
                                                        inputId={`room-bed-type-${index}`}
                                                        aria-label={`Bed ${index + 1} type`}
                                                        options={BED_TYPE_OPTIONS}
                                                        value={BED_TYPE_OPTIONS.find((option) => option.value === bedType)}
                                                        onChange={(selected) => setFormData((prev) => ({
                                                            ...prev,
                                                            bed_types: normalizeBedTypesForCount(prev.bed_types, prev.bed_count).map(
                                                                (current, bedIndex) => bedIndex === index ? (selected?.value || 'King Bed') : current
                                                            ),
                                                        }))}
                                                        styles={reactSelectStyles}
                                                        className="react-select-container"
                                                        classNamePrefix="react-select"
                                                        isSearchable={false}
                                                        menuPosition="fixed"
                                                        menuPlacement="auto"
                                                    />
                                                </label>
                                            ))}
                                        </div>
                                        {formErrors.bed_types && <span className="admin-form-error">{formErrors.bed_types}</span>}
                                    </div>
                                </div>

                                {/* Price and room tax configuration */}
                                <div className="admin-form-group">
                                    <label className="admin-form-label" htmlFor="price-per-night-input">
                                        Price Per Night (₹ INR) <span className="admin-form-required">*</span>
                                    </label>
                                    <div className="admin-input-prefix-wrap">
                                        <span className="admin-input-prefix">₹</span>
                                        <input
                                            id="price-per-night-input"
                                            type="number"
                                            min="0.01"
                                            step="any"
                                            className={`admin-form-input admin-form-input--prefixed ${formErrors.price_per_night ? 'admin-form-input--error' : ''}`}
                                            placeholder="e.g. 1800"
                                            value={formData.price_per_night}
                                            onChange={(e) => {
                                                setFormData((prev) => ({ ...prev, price_per_night: e.target.value }));
                                                if (formErrors.price_per_night) setFormErrors((prev) => ({ ...prev, price_per_night: null }));
                                            }}
                                        />
                                    </div>
                                    {formErrors.price_per_night && (
                                        <span className="admin-form-error">{formErrors.price_per_night}</span>
                                    )}
                                </div>

                                <div className="admin-form-row-3">
                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="room-gst-rate">GST Rate (%)</label>
                                        <input
                                            id="room-gst-rate"
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.01"
                                            className="admin-form-input"
                                            placeholder="Use configured default"
                                            value={formData.gst_rate}
                                            onChange={(e) => setFormData((prev) => ({ ...prev, gst_rate: e.target.value }))}
                                        />
                                        {formErrors.gst_rate && <span className="admin-form-error">{formErrors.gst_rate}</span>}
                                    </div>
                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="room-gst-included">Price includes GST</label>
                                        <Select
                                            inputId="room-gst-included"
                                            options={GST_INCLUSION_OPTIONS}
                                            value={GST_INCLUSION_OPTIONS.find((option) => option.value === String(formData.price_includes_gst))}
                                            onChange={(selected) => setFormData((prev) => ({
                                                ...prev,
                                                price_includes_gst: selected?.value || '1',
                                            }))}
                                            styles={reactSelectStyles}
                                            className="react-select-container"
                                            classNamePrefix="react-select"
                                            isSearchable={false}
                                            menuPosition="fixed"
                                            menuPlacement="auto"
                                        />
                                    </div>
                                    <div className="admin-form-group">
                                        <label className="admin-form-label" htmlFor="room-discount-type">Discount Type</label>
                                        <Select
                                            inputId="room-discount-type"
                                            options={DISCOUNT_TYPE_OPTIONS}
                                            value={DISCOUNT_TYPE_OPTIONS.find((option) => option.value === formData.discount_type)}
                                            onChange={(selected) => setFormData((prev) => ({
                                                ...prev,
                                                discount_type: selected?.value || 'none',
                                                discount_value: selected?.value === 'none' ? '' : prev.discount_value,
                                            }))}
                                            styles={reactSelectStyles}
                                            className="react-select-container"
                                            classNamePrefix="react-select"
                                            isSearchable={false}
                                            menuPosition="fixed"
                                            menuPlacement="auto"
                                        />
                                    </div>
                                </div>
                                <div className="admin-form-group" style={{ maxWidth: '300px' }}>
                                    <label className="admin-form-label" htmlFor="room-discount-value">
                                        Discount Value {formData.discount_type === 'percentage' ? '(%)' : '(₹ per night)'}
                                    </label>
                                    <input
                                        id="room-discount-value"
                                        type="number"
                                        min="0"
                                        max={formData.discount_type === 'percentage' ? '100' : undefined}
                                        step="0.01"
                                        className="admin-form-input"
                                        placeholder={formData.discount_type === 'percentage' ? 'e.g. 10' : 'e.g. 300.00'}
                                        value={formData.discount_value}
                                        disabled={formData.discount_type === 'none'}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, discount_value: e.target.value }))}
                                    />
                                    {formErrors.discount_value && <span className="admin-form-error">{formErrors.discount_value}</span>}
                                </div>

                                {/* =========================================================
                                ROOM IMAGES MANAGEMENT (Upload & Delete)
                                ========================================================= */}
                                <div className="admin-form-group admin-room-images-section">
                                    <div className="admin-form-label-row">
                                        <label className="admin-form-label">
                                            Room Photos ({formData.images.length})
                                        </label>
                                        <span className="admin-char-count">JPG, PNG, WebP (Max 5MB)</span>
                                    </div>

                                    {/* Upload Controls */}
                                    <div className="admin-image-upload-box">
                                        <input
                                            type="file"
                                            accept="image/jpeg, image/jpg, image/png, image/webp"
                                            ref={fileInputRef}
                                            onChange={handleImageFileChange}
                                            style={{ display: 'none' }}
                                            id="room-photo-file-picker"
                                        />
                                        <div className="admin-image-upload-controls">
                                            <button
                                                type="button"
                                                className="admin-image-picker-btn"
                                                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                                            >
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <rect x="3" y="3" width="18" height="18" rx="2" />
                                                    <circle cx="8.5" cy="8.5" r="1.5" />
                                                    <polyline points="21 15 16 10 5 21" />
                                                </svg>
                                                <span>Select Photo from Device</span>
                                            </button>
                                            <input
                                                type="text"
                                                placeholder="Optional photo caption / alt text..."
                                                value={newImageAlt}
                                                onChange={(e) => setNewImageAlt(e.target.value)}
                                                className="admin-form-input admin-image-alt-input"
                                                maxLength={255}
                                            />
                                            <label className="admin-image-primary-checkbox">
                                                <input
                                                    type="checkbox"
                                                    checked={newImageIsPrimary}
                                                    onChange={(e) => setNewImageIsPrimary(e.target.checked)}
                                                />
                                                <span>Set as Cover</span>
                                            </label>
                                        </div>
                                    </div>

                                    {/* Thumbnails Gallery Grid */}
                                    {formData.images.length > 0 && (
                                        <div className="admin-room-images-grid">
                                            {formData.images.map((img) => (
                                                <div key={img.id} className={`admin-room-img-card ${img.is_primary === 1 ? 'is-primary' : ''}`}>
                                                    <img src={resolveImageUrl(img)} alt={img.alt_text || 'Room photo'} />
                                                    {img.is_primary === 1 && (
                                                        <span className="admin-primary-cover-badge">★ Cover Photo</span>
                                                    )}
                                                    <div className="admin-room-img-card-actions">
                                                        {img.is_primary !== 1 && (
                                                            <button
                                                                type="button"
                                                                className="admin-img-action-btn admin-img-action-btn--primary"
                                                                onClick={() => handleSetPrimaryImage(img.id)}
                                                                title="Set as Cover Photo"
                                                            >
                                                                Make Cover
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            className="admin-img-action-btn admin-img-action-btn--delete"
                                                            onClick={() => handleRemoveImage(img.id)}
                                                            title="Delete Photo"
                                                            aria-label="Delete photo"
                                                        >
                                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                                <polyline points="3 6 5 6 21 6" />
                                                                <path d="M19 6 v14 a2 2 0 0 1 -2 2 H7 a2 2 0 0 1 -2 -2 V6 m3 0 V4 a2 2 0 0 1 2 -2 h4 a2 2 0 0 1 2 2 v2" />
                                                            </svg>
                                                        </button>
                                                    </div>
                                                    {img.alt_text && (
                                                        <span className="admin-room-img-caption">{img.alt_text}</span>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* Amenities Checklist */}
                                <div className="admin-form-group">
                                    <div className="admin-form-label-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <label className="admin-form-label" style={{ margin: 0 }}>Room Amenities</label>
                                            <span className="admin-char-count" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                ({formData.amenity_ids.length} selected)
                                            </span>
                                        </div>
                                        {availableAmenities.length > 0 && (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <button
                                                    type="button"
                                                    onClick={handleSelectAllAmenities}
                                                    style={{
                                                        background: 'none',
                                                        border: 'none',
                                                        color: '#d4a017',
                                                        fontSize: '0.78rem',
                                                        fontWeight: 600,
                                                        cursor: 'pointer',
                                                        padding: 0,
                                                        textDecoration: 'underline'
                                                    }}
                                                >
                                                    Select All
                                                </button>
                                                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>|</span>
                                                <button
                                                    type="button"
                                                    onClick={handleClearAllAmenities}
                                                    style={{
                                                        background: 'none',
                                                        border: 'none',
                                                        color: 'var(--text-muted)',
                                                        fontSize: '0.78rem',
                                                        fontWeight: 500,
                                                        cursor: 'pointer',
                                                        padding: 0,
                                                        textDecoration: 'underline'
                                                    }}
                                                >
                                                    Clear All
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <div
                                        className="admin-amenities-selector-grid"
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                                            gap: '8px',
                                            maxHeight: '220px',
                                            overflowY: 'auto',
                                            padding: '8px',
                                            border: '1px solid rgba(40, 30, 20, 0.1)',
                                            borderRadius: '10px',
                                            backgroundColor: '#faf8f5'
                                        }}
                                    >
                                        {availableAmenities.map((amenity) => {
                                            const isChecked = formData.amenity_ids.includes(Number(amenity.id));
                                            return (
                                                <label
                                                    key={amenity.id}
                                                    className={`admin-amenity-checkbox-card ${isChecked ? 'selected' : ''}`}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: '10px',
                                                        padding: '9px 12px',
                                                        borderRadius: '8px',
                                                        border: isChecked ? '1.5px solid #d4a017' : '1px solid rgba(40, 30, 20, 0.12)',
                                                        background: isChecked ? 'rgba(212, 160, 23, 0.08)' : '#ffffff',
                                                        cursor: 'pointer',
                                                        userSelect: 'none',
                                                        transition: 'all 0.18s ease',
                                                    }}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={() => toggleAmenity(amenity.id)}
                                                        style={{
                                                            width: '16px',
                                                            height: '16px',
                                                            accentColor: '#d4a017',
                                                            cursor: 'pointer',
                                                            margin: 0,
                                                            flexShrink: 0
                                                        }}
                                                    />
                                                    <span
                                                        style={{
                                                            fontSize: '0.84rem',
                                                            fontWeight: isChecked ? '700' : '500',
                                                            color: isChecked ? '#1a1612' : 'var(--text-secondary)',
                                                            lineHeight: '1.25'
                                                        }}
                                                    >
                                                        {amenity.name}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Room Description */}
                                <div className="admin-form-group">
                                    <div className="admin-form-label-row">
                                        <label className="admin-form-label" htmlFor="room-description-input">
                                            Room Description & Notes
                                        </label>
                                        <span className="admin-char-count">
                                            {(formData.description || '').length} / 1000
                                        </span>
                                    </div>
                                    <textarea
                                        id="room-description-input"
                                        rows={3}
                                        className="admin-form-textarea"
                                        placeholder="Enter specific room view, bathroom features, or floor location..."
                                        value={formData.description}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                                        maxLength={1000}
                                    />
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="admin-modal__footer">
                                <button
                                    type="button"
                                    className="admin-secondary-btn"
                                    onClick={() => setIsFormModalOpen(false)}
                                    disabled={isSubmitting}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="admin-primary-btn"
                                    disabled={isSubmitting}
                                >
                                    {isSubmitting
                                        ? 'Saving...'
                                        : formMode === 'create'
                                            ? 'Create Room'
                                            : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ─── VIEW ROOM DETAILS & GALLERY MODAL ─── */}
            {isViewModalOpen && viewingRoom && (
                <div className="admin-modal-overlay" onClick={() => setIsViewModalOpen(false)}>
                    <div className="admin-modal admin-modal--view" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="admin-modal__header">
                            <div className="admin-modal__title-wrap">
                                <div className="admin-modal__badge-row">
                                    <span className="room-number-badge">Room {viewingRoom.room_number}</span>
                                    <span className="room-type-assigned-pill">{getRoomTypeName(viewingRoom.room_type_id, viewingRoom)}</span>
                                    <span className={`admin-status-badge admin-status-badge--${viewingRoom.status}`}>
                                        <span className="admin-status-dot" />
                                        {viewingRoom.status === 'available'
                                            ? 'Available'
                                            : viewingRoom.status === 'maintenance'
                                                ? 'Maintenance'
                                                : 'Inactive'}
                                    </span>
                                </div>
                                <h3 className="admin-modal__title">{viewingRoom.name}</h3>
                            </div>
                            <button
                                type="button"
                                className="admin-modal__close-btn"
                                onClick={() => setIsViewModalOpen(false)}
                                aria-label="Close dialog"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="admin-modal__body">
                            {/* Room Image Hero Viewer */}
                            {viewingRoom.images && viewingRoom.images.length > 0 ? (
                                <div className="room-view-gallery-wrap">
                                    <div className="room-view-modal-hero">
                                        <img
                                            src={resolveImageUrl(viewingRoom.images[activeViewImageIndex])}
                                            alt={viewingRoom.images[activeViewImageIndex]?.alt_text || viewingRoom.name}
                                        />
                                        <div className="room-view-modal-price-tag">
                                            ₹{Number(viewingRoom.pricing?.final_price_per_night ?? viewingRoom.price_per_night).toLocaleString('en-IN', { maximumFractionDigits: 2 })} <span className="text-muted">/ night incl. GST</span>
                                        </div>
                                        {(viewingRoom.images[activeViewImageIndex]?.is_primary === 1 || viewingRoom.images[activeViewImageIndex]?.is_primary === true) && (
                                            <span className="room-view-cover-badge">★ Primary Cover</span>
                                        )}
                                    </div>

                                    {/* Thumbnail Switcher & Delete Option */}
                                    <div className="room-view-thumbnails-row">
                                        {viewingRoom.images.map((img, idx) => (
                                            <div
                                                key={img.id || idx}
                                                className={`room-view-thumb-item ${activeViewImageIndex === idx ? 'active' : ''}`}
                                                onClick={() => setActiveViewImageIndex(idx)}
                                            >
                                                <img src={resolveImageUrl(img)} alt={img.alt_text || `Photo ${idx + 1}`} />
                                                <button
                                                    type="button"
                                                    className="room-view-thumb-delete-btn"
                                                    title="Delete this photo"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleRemoveImage(img.id);
                                                    }}
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div className="room-view-modal-hero">
                                    <img src={serviceLodge} alt={viewingRoom.name} />
                                    <div className="room-view-modal-price-tag">
                                        ₹{Number(viewingRoom.price_per_night).toLocaleString('en-IN')} <span className="text-muted">/ night</span>
                                    </div>
                                </div>
                            )}

                            {/* Details Grid */}
                            <div className="room-type-details-grid">
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Guest Capacity</span>
                                    <span className="room-type-detail-val">👤 {viewingRoom.guest_capacity} Guests</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Bed Setup</span>
                                    <span className="room-type-detail-val">🛏️ {formatBedConfiguration(viewingRoom.bed_types || [viewingRoom.bed_type])}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">GST</span>
                                    <span className="room-type-detail-val">{Number(viewingRoom.gst_rate ?? viewingRoom.gst?.rate ?? 0)}% {viewingRoom.price_includes_gst ? 'included in tariff' : 'added to taxable tariff'}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Discount</span>
                                    <span className="room-type-detail-val">
                                        {viewingRoom.discount_type === 'percentage'
                                            ? `${Number(viewingRoom.discount_value || 0)}%`
                                            : (['fixed', 'fixed_amount'].includes(viewingRoom.discount_type)
                                                ? `₹${Number(viewingRoom.discount_value || 0).toLocaleString('en-IN')} per night`
                                                : 'None')}
                                    </span>
                                </div>
                                <div className="room-type-detail-item full-width">
                                    <span className="room-type-detail-label">Room Amenities</span>
                                    <div className="room-view-amenities-tags">
                                        {getAmenityNames(viewingRoom).length > 0 ? (
                                            getAmenityNames(viewingRoom).map((amenity, idx) => (
                                                <span key={idx} className="room-amenity-tag">
                                                    ✓ {amenity}
                                                </span>
                                            ))
                                        ) : (
                                            <span className="text-muted-italic">No amenities specified</span>
                                        )}
                                    </div>
                                </div>
                                <div className="room-type-detail-item full-width">
                                    <span className="room-type-detail-label">Description</span>
                                    <p className="room-type-detail-text">
                                        {viewingRoom.description || 'No description entered for this room.'}
                                    </p>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Created At</span>
                                    <span className="room-type-detail-val text-muted">{viewingRoom.created_at || '—'}</span>
                                </div>
                                <div className="room-type-detail-item">
                                    <span className="room-type-detail-label">Last Updated</span>
                                    <span className="room-type-detail-val text-muted">{viewingRoom.updated_at || '—'}</span>
                                </div>
                            </div>
                        </div>

                        <div className="admin-modal__footer">
                            <button
                                type="button"
                                className="admin-secondary-btn"
                                onClick={() => setIsViewModalOpen(false)}
                            >
                                Close
                            </button>
                            <button
                                type="button"
                                className="admin-primary-btn"
                                onClick={() => {
                                    setIsViewModalOpen(false);
                                    handleOpenEdit(viewingRoom);
                                }}
                            >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4 H4 a2 2 0 0 0 -2 2 v14 a2 2 0 0 0 2 2 h14 a2 2 0 0 0 2 -2 v-7" /><path d="M18.5 2.5 a2.121 2.121 0 0 1 3 3 L12 15 l-4 1 1 -4 9.5 -9.5 z" /></svg>
                                Edit Room & Photos
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── DELETE ROOM CONFIRMATION MODAL ─── */}
            {isDeleteModalOpen && deletingRoom && (
                <div className="admin-modal-overlay" onClick={() => setIsDeleteModalOpen(false)}>
                    <div className="admin-modal admin-modal--danger" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="admin-modal__header">
                            <div className="admin-modal__danger-icon">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="12" cy="12" r="10" />
                                    <line x1="12" y1="8" x2="12" y2="12" />
                                    <line x1="12" y1="16" x2="12.01" y2="16" />
                                </svg>
                            </div>
                            <div className="admin-modal__title-wrap">
                                <h3 className="admin-modal__title">Delete Room {deletingRoom.room_number}</h3>
                                <p className="admin-modal__subtitle">Permanent deletion from system.</p>
                            </div>
                        </div>

                        <div className="admin-modal__body">
                            <p className="admin-delete-prompt">
                                Are you sure you want to permanently delete room <strong>"{deletingRoom.room_number} - {deletingRoom.name}"</strong>?
                            </p>
                            <p className="admin-delete-warning-text">
                                This will remove room specs, pricing, and all associated photo records.
                            </p>
                        </div>

                        <div className="admin-modal__footer">
                            <button
                                type="button"
                                className="admin-secondary-btn"
                                onClick={() => setIsDeleteModalOpen(false)}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="admin-danger-btn"
                                onClick={handleConfirmDelete}
                            >
                                Delete Room
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {calendarRoom && (
                <RoomAvailabilityCalendarModal
                    room={calendarRoom}
                    onClose={() => setCalendarRoom(null)}
                />
            )}
        </div>
    );
};

export default RoomsModule;
