import { api } from './api';

/**
 * Catering Module API Service
 * Handles Catering Packages and Catering Leads/Inquiries with full backend contracts.
 */
export const cateringApi = {
    // ─── Catering Packages ───
    listPackages: (queryString = '') =>
        api.get(`/catering/package/list.php${queryString ? `?${queryString}` : ''}`),

    viewPackage: (packageId) =>
        api.get(`/catering/package/view.php?package_id=${encodeURIComponent(packageId)}`),

    createPackage: (formData) =>
        api.post('/catering/package/create.php', formData),

    updatePackage: (formData) =>
        api.post('/catering/package/update.php', formData),

    deletePackage: (packageId) =>
        api.post('/catering/package/delete.php', { package_id: packageId }),

    // ─── Catering Leads / Inquiries ───
    listLeads: (queryString = '') =>
        api.get(`/catering/lead/list.php${queryString ? `?${queryString}` : ''}`),

    viewLead: (leadId) =>
        api.get(`/catering/lead/view.php?lead_id=${encodeURIComponent(leadId)}`),

    createLead: (leadData) =>
        api.post('/catering/lead/create.php', leadData),

    updateLeadStatus: (leadId, status) =>
        api.post('/lead/update_status.php', {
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

    // ─── Food Item Catalog for bundling into catering packages ───
    listFoodItems: (queryString = 'limit=100&status=active') =>
        api.get(`/food/item/list.php${queryString ? `?${queryString}` : ''}`),
};

export default cateringApi;
