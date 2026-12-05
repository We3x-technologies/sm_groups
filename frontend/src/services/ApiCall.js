import axios from 'axios';
import { deleteAllCookies, getCookie, reloadWindow } from './Utils';

const rawApiBase = import.meta.env?.VITE_API_BASE_URL;
const isDev = Boolean(import.meta.env?.DEV);

const resolveDefaultBaseUrl = () => {
    if (rawApiBase && rawApiBase.trim()) {
        return rawApiBase.trim().replace(/\/+$/, '');
    }
    if (isDev) {
        return '/sm_groups/backend';
    }
    if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/sm_groups')) {
        return '/sm_groups/backend';
    }
    return '/backend';
};

const BASE_URL = resolveDefaultBaseUrl();

const ApiCall = axios.create({
    baseURL: BASE_URL,
    timeout: 20000,
    headers: { 'Content-Type': 'application/json' }
});

ApiCall.interceptors.request.use(
    (config) => {
        const token = getCookie('token');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        // Automatically handle FormData requests to let browser set boundary
        if (config.data instanceof FormData) {
            delete config.headers['Content-Type'];
        }

        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

ApiCall.interceptors.response.use(
    (response) => {
        return response.data;
    },
    (error) => {
        if (error?.response?.status === 401) {
            deleteAllCookies();
            localStorage.removeItem('persist:root');
            reloadWindow();
        }
        return Promise.reject(error);
    }
);

export default ApiCall;
