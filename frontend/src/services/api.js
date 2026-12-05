import axios from 'axios';
import { getAuthSession, clearAuthSession, updateAccessToken, AUTH_KEYS } from './Utils.js';

// Predefined Base URL:
// Use Vite's same-origin /backend proxy in development so the browser does not call Apache directly.
// In production or custom environments, respect VITE_API_BASE_URL if provided, else fall back to relative path.
// Environment & Base URL Resolution:
// 1. Vite development always uses its same-origin '/backend' proxy.
// 2. Other environments respect VITE_API_BASE_URL when provided.
// 3. Otherwise, detect whether the app runs under /sm_groups or the domain root.
const rawApiBase = import.meta.env?.VITE_API_BASE_URL;
const isDev = Boolean(import.meta.env?.DEV);

const resolveDefaultBaseUrl = () => {
    if (isDev) {
        return '/backend';
    }
    if (rawApiBase && rawApiBase.trim()) {
        return rawApiBase.trim().replace(/\/+$/, '');
    }
    if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/sm_groups')) {
        return '/sm_groups/backend';
    }
    return '/backend';
};

const BASE_URL = resolveDefaultBaseUrl();

// In-flight refresh promises mapped by role to safely coordinate concurrent 401s
const refreshPromises = {
    customer: null,
    admin: null,
};

// Route protection checker: ensures guests on public pages are not forcibly redirected to login
const isProtectedRouteForRole = (pathname, role) => {
    if (!pathname) return false;
    const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';

    if (role === 'admin' || role === 'staff') {
        return (
            cleanPath.startsWith('/dashboard') ||
            cleanPath === '/reports' ||
            cleanPath === '/report' ||
            cleanPath === '/payments' ||
            cleanPath === '/payment' ||
            cleanPath === '/staff' ||
            cleanPath === '/profile' ||
            cleanPath === '/account'
        );
    }

    if (role === 'customer') {
        return (
            cleanPath === '/my-bookings' ||
            cleanPath === '/my-reservations' ||
            cleanPath === '/bookings' ||
            cleanPath === '/profile' ||
            cleanPath === '/account'
        );
    }

    return false;
};

const apiClient = axios.create({
    baseURL: BASE_URL,
    timeout: 20000,
    headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
    },
});

// Request Interceptor: Inject token automatically and configure headers for JSON / FormData
apiClient.interceptors.request.use(
    (config) => {
        // Retrieve token with role-isolation support (Admin/Staff vs Customer)
        let token = config.token;
        let resolvedRole = config.authRole || config._authRole;

        if (!token) {
            const adminToken = localStorage.getItem(AUTH_KEYS.ADMIN.ACCESS_TOKEN);
            const customerToken = localStorage.getItem(AUTH_KEYS.CUSTOMER.ACCESS_TOKEN);
            const lastRole = localStorage.getItem(AUTH_KEYS.LAST_ACTIVE_ROLE);

            // Context-aware route checking to prevent cross-session token bleeding
            const currentPath = typeof window !== 'undefined' ? (window.location?.pathname || '') : '';
            const isAdminRoute = currentPath.startsWith('/dashboard') || currentPath.startsWith('/admin') || currentPath.startsWith('/reports') || currentPath.startsWith('/staff') || currentPath.startsWith('/payments');

            if (resolvedRole === 'customer') {
                token = customerToken;
            } else if (resolvedRole === 'admin' || resolvedRole === 'staff') {
                token = adminToken;
            } else if (isAdminRoute) {
                // Admin/Staff routes must never fall back to a customer token
                token = adminToken;
                resolvedRole = adminToken ? (lastRole === 'staff' ? 'staff' : 'admin') : null;
            } else if (lastRole === 'customer') {
                token = customerToken;
                resolvedRole = customerToken ? 'customer' : null;
            } else if (lastRole === 'admin' || lastRole === 'staff') {
                token = adminToken;
                resolvedRole = adminToken ? lastRole : null;
            } else {
                token = customerToken || adminToken;
                resolvedRole = customerToken ? 'customer' : (adminToken ? 'admin' : null);
            }
        }

        // Track whether an authentication token was used and which role it belongs to
        config._tokenUsed = token || null;
        config._authRole = resolvedRole || (config._tokenUsed ? (config.authRole || 'customer') : null);

        if (token) {
            config.headers = config.headers || {};
            if (typeof config.headers.set === 'function') {
                config.headers.set('Authorization', `Bearer ${token}`);
            } else {
                config.headers.Authorization = `Bearer ${token}`;
            }
        }

        // Automatic FormData header handling: allow Axios / browser to set multipart boundary
        if (config.data instanceof FormData) {
            if (config.headers && typeof config.headers.delete === 'function') {
                config.headers.delete('Content-Type');
            } else if (config.headers) {
                delete config.headers['Content-Type'];
            }
        }

        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Response Interceptor: Standardized response, concurrent token refresh & error handling
apiClient.interceptors.response.use(
    (response) => {
        const data = response.data;
        const isPhpSuccess = data?.status !== false;

        return {
            success: isPhpSuccess,
            data,
            status: response.status,
            error: isPhpSuccess ? null : (data?.message || `Request failed with status ${response.status}`),
        };
    },
    async (error) => {
        const originalRequest = error.config || {};
        const status = error.response?.status || 500;
        const errorData = error.response?.data || null;
        const errorMessage = errorData?.message || error.message || 'Something went wrong';

        const customError = {
            success: false,
            data: errorData,
            status,
            error: errorMessage,
        };

        const requestUrl = originalRequest.url || '';
        const isAuthEndpoint = requestUrl.includes('/auth/login.php') || requestUrl.includes('/auth/refresh_token.php');

        // Check if 401 should trigger refresh token flow:
        // 1. Must be a 401 Unauthorized status
        // 2. Must not be a login or refresh endpoint itself
        // 3. Must not have already been retried (_retry flag prevents infinite retry loops)
        // 4. Must not be explicitly marked as a refresh request (_isRefreshRequest)
        // 5. Must have used an auth token (guest requests must NOT attempt refresh or force redirect)
        if (
            status === 401 &&
            !isAuthEndpoint &&
            !originalRequest._retry &&
            !originalRequest._isRefreshRequest &&
            originalRequest._tokenUsed
        ) {
            const role = originalRequest._authRole === 'admin' || originalRequest._authRole === 'staff' ? 'admin' : 'customer';
            const refreshToken = localStorage.getItem(
                role === 'admin' ? AUTH_KEYS.ADMIN.REFRESH_TOKEN : AUTH_KEYS.CUSTOMER.REFRESH_TOKEN
            );

            if (refreshToken) {
                try {
                    // Check if a refresh request for this role is already in-flight.
                    // Capture the existing promise BEFORE any async gap to avoid race windows.
                    if (!refreshPromises[role]) {
                        refreshPromises[role] = (async () => {
                            try {
                                const refreshUrl = `${BASE_URL.replace(/\/+$/, '')}/auth/refresh_token.php`;
                                // Direct axios post to avoid recursive interceptor loops
                                const res = await axios.post(
                                    refreshUrl,
                                    { refresh_token: refreshToken },
                                    {
                                        headers: {
                                            'Content-Type': 'application/json',
                                            'Accept': 'application/json',
                                        },
                                        timeout: 15000,
                                    }
                                );

                                if (res.data?.status === true && res.data?.data?.access_token) {
                                    const newAccessToken = res.data.data.access_token;
                                    updateAccessToken(role, newAccessToken);
                                    return newAccessToken;
                                } else {
                                    throw new Error(res.data?.message || 'Token refresh failed');
                                }
                            } catch (refreshErr) {
                                const refreshStatus = refreshErr.response?.status;
                                const isAuthRejection = refreshStatus === 401 || refreshStatus === 422 || refreshStatus === 403;

                                // Only clean up session when backend explicitly rejects the refresh token as invalid/expired
                                if (isAuthRejection) {
                                    clearAuthSession(role);
                                    if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
                                        if (isProtectedRouteForRole(window.location.pathname, role)) {
                                            window.location.href = '/login';
                                        }
                                    }
                                }
                                throw refreshErr;
                            } finally {
                                // Clear in-flight promise so the next independent refresh attempt can start fresh.
                                // All callers that already awaited this reference will continue with the settled value.
                                refreshPromises[role] = null;
                            }
                        })();
                    }

                    // Capture the in-flight promise reference before awaiting.
                    // This ensures concurrent callers share one refresh call regardless of when finally runs.
                    const pendingRefresh = refreshPromises[role];

                    // Await in-flight refresh promise (handles all concurrent 401 requests safely)
                    const newAccessToken = await pendingRefresh;

                    // Mark request as retried to guarantee loop prevention
                    originalRequest._retry = true;
                    originalRequest.token = newAccessToken;
                    originalRequest.headers = originalRequest.headers || {};
                    if (typeof originalRequest.headers.set === 'function') {
                        originalRequest.headers.set('Authorization', `Bearer ${newAccessToken}`);
                    } else {
                        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
                    }

                    // Re-execute original request with new token
                    return apiClient(originalRequest);
                } catch (refreshErr) {
                    // Refresh failed, return standardized custom error
                    return Promise.resolve(customError);
                }
            } else {
                // No refresh token available: clear session for this role and redirect if on protected route
                clearAuthSession(role);
                if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
                    if (isProtectedRouteForRole(window.location.pathname, role)) {
                        window.location.href = '/login';
                    }
                }
            }
        }

        // Resolve instead of reject so calling components don't crash and receive consistent { success, data, status, error }
        return Promise.resolve(customError);
    }
);

// Simple Wrapper APIs matching reference architecture
export const api = {
    get: (url, config = {}) => apiClient.get(url, config),
    post: (url, data = {}, config = {}) => apiClient.post(url, data, config),
    put: (url, data = {}, config = {}) => apiClient.put(url, data, config),
    delete: (url, dataOrConfig = {}, config = {}) => {
        // Handle both api.delete(url, config) and api.delete(url, payload, config)
        if (dataOrConfig && (dataOrConfig.headers || dataOrConfig.params || dataOrConfig.token)) {
            return apiClient.delete(url, dataOrConfig);
        }
        return apiClient.delete(url, { ...config, data: dataOrConfig });
    },
    patch: (url, data = {}, config = {}) => apiClient.patch(url, data, config),
};

/**
 * Standard Hall API Service Contract
 */
export const hallApi = {
    list: (params = '') => api.get(`/hall/list.php${params ? `?${params}` : ''}`),
    view: (hallId) => api.get(`/hall/view.php?hall_id=${Number(hallId)}`),
    create: (data) => api.post('/hall/create.php', data),
    update: (data) => api.post('/hall/update.php', data),
    delete: (hallId) => api.post('/hall/delete.php', { hall_id: Number(hallId) }),
    uploadImage: (hallId, file, altText = '', isPrimary = false) => {
        if (!hallId || !file) {
            return Promise.resolve({
                success: false,
                data: null,
                status: 422,
                error: 'Both hall_id and image file are required to upload.'
            });
        }
        const formData = new FormData();
        formData.append('hall_id', String(hallId));
        formData.append('image', file);
        if (altText) formData.append('alt_text', altText.trim());
        formData.append('is_primary', isPrimary ? '1' : '0');
        return api.post('/hall/upload_img.php', formData);
    },
    deleteImage: (hallId, imageId) => {
        if (!hallId || !imageId) {
            return Promise.resolve({
                success: false,
                data: null,
                status: 422,
                error: 'Both hall_id and image_id are required to delete an image.'
            });
        }
        return api.post('/hall/delete_img.php', {
            hall_id: Number(hallId),
            image_id: Number(imageId)
        });
    },
    updateFacilities: (hallId, facilityIds = []) => {
        return api.post('/hall/update_facilities.php', {
            hall_id: Number(hallId),
            facility_ids: facilityIds
        });
    },
    createLead: (data) => api.post('/hall/lead/create.php', data),
    listLeads: (params = '') => {
        let queryString = '';
        if (typeof params === 'string') {
            queryString = params ? (params.startsWith('?') ? params : `?${params}`) : '';
        } else if (params && typeof params === 'object') {
            const sp = new URLSearchParams();
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '') {
                    sp.append(k, String(v));
                }
            });
            queryString = sp.toString() ? `?${sp.toString()}` : '';
        }
        return api.get(`/hall/lead/list.php${queryString}`);
    },
    viewLead: (leadId) => api.get(`/hall/lead/view.php?lead_id=${Number(leadId)}`),
};

export const roomTypeApi = {
    list: (params = '') => api.get(`/room_type/list.php${params ? `?${params}` : ''}`),
    create: (data) => api.post('/room_type/create.php', data),
    update: (data) => api.post('/room_type/update.php', data),
    delete: (roomTypeId) => api.post('/room_type/delete.php', { room_type_id: Number(roomTypeId) }),
};

export const amenityApi = {
    list: (params = '') => api.get(`/aminity/list.php${params ? `?${params}` : ''}`),
    create: (data) => api.post('/aminity/create.php', data),
    update: (data) => api.post('/aminity/update.php', data),
    delete: (amenityId) => api.post('/aminity/delete.php', { amenity_id: Number(amenityId) }),
};

/**
 * Standard Room API Service Contract
 */
export const roomApi = {
    list: (params = '') => api.get(`/room/list.php${params ? `?${params}` : ''}`),
    view: (roomId) => api.get(`/room/view.php?room_id=${Number(roomId)}`),
    availability: (params = '') => api.get(`/room/availablity.php${params ? `?${params}` : ''}`),
    amenityList: (params = '') => api.get(`/room/aminity_list.php${params ? `?${params}` : ''}`),
    create: (data) => api.post('/room/create.php', data),
    update: (data) => api.post('/room/update.php', data),
    delete: (roomId) => api.post('/room/delete.php', { room_id: Number(roomId) }),
    updateAmenities: (roomId, amenityIds = []) => {
        return api.post('/room/update_aminity.php', {
            room_id: Number(roomId),
            amenity_ids: amenityIds.map((id) => Number(id)).filter((id) => !isNaN(id) && id > 0)
        });
    },
    uploadImage: (roomId, file, altText = '', isPrimary = false) => {
        if (!roomId || !file) {
            return Promise.resolve({
                success: false,
                data: null,
                status: 422,
                error: 'Both room_id and image file are required to upload.'
            });
        }
        const formData = new FormData();
        formData.append('room_id', String(roomId));
        formData.append('image', file);
        if (altText) formData.append('alt_text', altText.trim());
        formData.append('is_primary', isPrimary ? '1' : '0');
        return api.post('/room/upload_img.php', formData);
    },
    deleteImage: (roomId, imageId) => {
        if (!roomId || !imageId) {
            return Promise.resolve({
                success: false,
                data: null,
                status: 422,
                error: 'Both room_id and image_id are required to delete an image.'
            });
        }
        return api.post('/room/delete_img.php', {
            room_id: Number(roomId),
            image_id: Number(imageId)
        });
    }
};

/**
 * Standard Hall Facility API Service Contract
 */
export const hallFacilityApi = {
    list: (params = '') => api.get(`/hall_facilities/list.php${params ? `?${params}` : ''}`),
    create: (data) => api.post('/hall_facilities/create.php', data),
    update: (data) => api.post('/hall_facilities/update.php', data),
    delete: (facilityId) => api.post('/hall_facilities/delete.php', { facility_id: Number(facilityId) }),
};

/**
 * Standard Food Items & Categories API Service Contract
 */
export const foodItemApi = {
    list: (params = '') => api.get(`/food/item/list.php${params ? `?${params}` : ''}`),
    view: (itemId) => api.get(`/food/item/view.php?food_item_id=${Number(itemId)}`),
    create: (formData) => api.post('/food/item/create.php', formData),
    update: (formData) => api.post('/food/item/update.php', formData),
    delete: (itemId) => api.post('/food/item/delete.php', { food_item_id: Number(itemId) }),
};

export const foodCategoryApi = {
    list: (params = '') => {
        let queryString = '';
        if (typeof params === 'string') {
            queryString = params ? (params.startsWith('?') ? params : `?${params}`) : '';
        } else if (params && typeof params === 'object') {
            const sp = new URLSearchParams();
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '') {
                    sp.append(k, String(v));
                }
            });
            queryString = sp.toString() ? `?${sp.toString()}` : '';
        }
        return api.get(`/food/categories/list.php${queryString}`);
    },
    create: (data) => api.post('/food/categories/create.php', data),
    update: (data) => api.post('/food/categories/update.php', data),
    delete: (catId) => api.post('/food/categories/delete.php', { category_id: Number(catId) }),
};

export const roomFoodPackageApi = {
    list: (params = '') => api.get(`/food/room_package/list.php${params ? `?${params}` : ''}`),
    view: (packageId) => api.get(`/food/room_package/view.php?package_id=${Number(packageId)}`),
    create: (data) => api.post('/food/room_package/create.php', data),
    update: (data) => api.post('/food/room_package/update.php', data),
    delete: (packageId) => api.post('/food/room_package/delete.php', { package_id: Number(packageId) }),
};

/**
 * Standard Dining API Service Contract
 */
export const diningApi = {
    // Packages
    listPackages: (params = '') => api.get(`/dining/package/list.php${params ? `?${params}` : ''}`),
    viewPackage: (packageId) => api.get(`/dining/package/view.php?package_id=${Number(packageId)}`),
    createPackage: (formData) => api.post('/dining/package/create.php', formData),
    updatePackage: (formData) => api.post('/dining/package/update.php', formData),
    deletePackage: (packageId) => api.post('/dining/package/delete.php', { package_id: Number(packageId) }),

    // Leads / Inquiries
    listLeads: (params = '') => api.get(`/dining/lead/list.php${params ? `?${params}` : ''}`),
    viewLead: (leadId) => api.get(`/dining/lead/view.php?lead_id=${Number(leadId)}`),
    createLead: (data) => api.post('/dining/lead/create.php', data),
    updateLeadStatus: (leadId, status) => api.post('/lead/update_status.php', {
        lead_id: Number(leadId),
        status: String(status).toLowerCase().trim()
    }),
    convertLead: (leadIdOrData, maybeAmount) => {
        const lead_id = typeof leadIdOrData === 'object' && leadIdOrData !== null ? leadIdOrData.lead_id : leadIdOrData;
        const converted_amount = typeof leadIdOrData === 'object' && leadIdOrData !== null ? leadIdOrData.converted_amount : maybeAmount;
        return api.post('/lead/convert.php', {
            lead_id: Number(lead_id),
            converted_amount: Number(converted_amount)
        });
    },

    // Food Catalog Items (for Package Item selection)
    listFoodItems: (params = 'limit=100&status=active') => api.get(`/food/item/list.php${params ? `?${params}` : ''}`),
};

/**
 * Standard Authentication API Service Contract
 */
export const authApi = {
    profile: (config = {}) => api.get('/auth/profile.php', {
        authRole: 'customer',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Pragma': 'no-cache', ...(config.headers || {}) },
        ...config
    }),
    logout: (config = {}) => api.post('/auth/logout.php', {}, { authRole: 'customer', ...config }),
    adminProfile: (config = {}) => api.get('/auth/profile.php', {
        authRole: 'admin',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Pragma': 'no-cache', ...(config.headers || {}) },
        ...config
    }),
    updateAdminProfile: (data, config = {}) => api.post('/auth/admin.php', data, { authRole: 'admin', ...config }),
    adminLogout: (config = {}) => api.post('/auth/logout.php', {}, { authRole: 'admin', ...config }),
    staffProfile: (config = {}) => api.get('/auth/profile.php', {
        authRole: 'staff',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Pragma': 'no-cache', ...(config.headers || {}) },
        ...config
    }),
    staffLogout: (config = {}) => api.post('/auth/logout.php', {}, { authRole: 'staff', ...config }),
    staffList: (params = '', config = {}) => api.get(`/auth/staff_list.php${params ? `?${params}` : ''}`, { authRole: 'admin', ...config }),
    login: (data) => api.post('/auth/login.php', data),
    adminLogin: (data, config = {}) => api.post('/auth/login.php', data, config),
    customerRegister: (data) => api.post('/auth/customer_register.php', data),
    refreshToken: (tokenOrRole, config = {}) => {
        let refreshToken = typeof tokenOrRole === 'string' && tokenOrRole.length > 30 ? tokenOrRole : null;
        let role = typeof tokenOrRole === 'string' && tokenOrRole.length <= 30 ? tokenOrRole : (config.authRole || 'customer');
        if (!refreshToken) {
            const session = getAuthSession(role);
            refreshToken = session?.refreshToken;
        }
        if (!refreshToken) {
            return Promise.resolve({
                success: false,
                data: null,
                status: 422,
                error: 'Refresh token is required.'
            });
        }
        return api.post('/auth/refresh_token.php', { refresh_token: refreshToken }, { _isRefreshRequest: true, authRole: role, ...config });
    },
};

export const roomAvailabilityBlockApi = {
    list: (roomId = null) => api.get(`/room/availability_blocks.php${roomId === null ? '' : `?room_id=${Number(roomId)}`}`, { authRole: 'admin', withCredentials: true }),
    create: (data) => api.post('/room/availability_blocks.php', data, { authRole: 'admin', withCredentials: true }),
    update: (data) => api.put('/room/availability_blocks.php', data, { authRole: 'admin', withCredentials: true }),
    cancel: (id) => api.delete(`/room/availability_blocks.php?id=${Number(id)}`, { authRole: 'admin', withCredentials: true }),
};

/**
 * Standard Booking API Service Contract
 */
export const bookingApi = {
    list: (params = '', config = {}) => api.get(`/booking/list.php${params ? `?${params}` : ''}`, config),
    view: (bookingId, config = {}) => api.get(`/booking/view.php?booking_id=${Number(bookingId)}`, config),
    invoice: (bookingId, download = false, config = {}) => api.get(
        `/booking/invoice.php?booking_id=${Number(bookingId)}${download ? '&download=1' : ''}`,
        { responseType: 'blob', ...config }
    ),
    create: (data, config = {}) => api.post('/booking/create.php', data, { authRole: 'customer', ...config }),
    adminCreate: (data, config = {}) => api.post('/booking/admin_create.php', data, { authRole: 'admin', ...config }),
    manualCollect: (data, config = {}) => api.post('/booking/manual_collect.php', data, { authRole: 'admin', ...config }),
    refund: (data, config = {}) => api.post('/booking/refund.php', data, { authRole: 'admin', ...config }),
    cancel: (data, config = {}) => api.post('/booking/cancel.php', data, config),
    history: (params = '', config = {}) => api.get(`/booking/history.php${params ? `?${params}` : ''}`, config),
    checkIn: (bookingId, config = {}) => api.post('/booking/check_in.php', { booking_id: Number(bookingId) }, { authRole: 'admin', ...config }),
    checkOut: (bookingId, config = {}) => api.post('/booking/check_out.php', { booking_id: Number(bookingId) }, { authRole: 'admin', ...config }),
};

/**
 * Standard Customer Payment API Service Contract
 */
export const paymentApi = {
    createOrder: (data, config = {}) => {
        const payload = typeof data === 'number' || typeof data === 'string'
            ? { booking_id: Number(data) }
            : { booking_id: Number(data?.booking_id) };
        return api.post('/payment/create_order.php', payload, { authRole: 'customer', ...config });
    },
    verify: (data, config = {}) => {
        const payload = {
            booking_id: Number(data?.booking_id),
            razorpay_order_id: String(data?.razorpay_order_id || '').trim(),
            razorpay_payment_id: String(data?.razorpay_payment_id || '').trim(),
            razorpay_signature: String(data?.razorpay_signature || '').trim(),
        };
        return api.post('/payment/verify.php', payload, { authRole: 'customer', ...config });
    },
    status: (params = '', config = {}) => {
        let queryString = '';
        if (typeof params === 'object' && params !== null) {
            const searchParams = new URLSearchParams();
            Object.entries(params).forEach(([key, val]) => {
                if (val !== undefined && val !== null && val !== '') {
                    searchParams.append(key, String(val));
                }
            });
            queryString = searchParams.toString();
        } else if (typeof params === 'string' && params) {
            queryString = params.startsWith('?') ? params.slice(1) : params;
        }
        return api.get(`/payment/status.php${queryString ? `?${queryString}` : ''}`, { authRole: 'customer', ...config });
    },
    history: (params = '', config = {}) => {
        let queryString = '';
        if (typeof params === 'object' && params !== null) {
            const searchParams = new URLSearchParams();
            Object.entries(params).forEach(([key, val]) => {
                if (val !== undefined && val !== null && val !== '') {
                    searchParams.append(key, String(val));
                }
            });
            queryString = searchParams.toString();
        } else if (typeof params === 'string' && params) {
            queryString = params.startsWith('?') ? params.slice(1) : params;
        }
        return api.get(`/payment/history.php${queryString ? `?${queryString}` : ''}`, { authRole: 'customer', ...config });
    },
};

export default api;


