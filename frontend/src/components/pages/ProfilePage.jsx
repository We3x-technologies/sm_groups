import { useState, useEffect, useCallback } from 'react';
import Header from '../Header';
import Footer from '../Footer';
import { authApi } from '../../services/api';
import { clearAuthSession, clearAllAuthSessions, getAuthSession, isRoleAuthenticated, AUTH_KEYS } from '../../services/Utils';

const ProfilePage = ({ onNavigate, isDashboardView = false }) => {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  // Edit Profile States (Supported for Admin role via backend /auth/admin.php)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editFormData, setEditFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
  });
  const [editFormErrors, setEditFormErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // ─────────────────────────────────────────────────────────────
  // TOAST HELPER
  // ─────────────────────────────────────────────────────────────
  const showToast = (text, type = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // ─────────────────────────────────────────────────────────────
  // IDENTIFY ACTIVE SESSION ROLE
  // ─────────────────────────────────────────────────────────────
  const getActiveRole = useCallback(() => {
    const staffSession = getAuthSession('staff');
    const adminSession = getAuthSession('admin');
    const customerSession = getAuthSession('customer');

    // Dashboard profile view is strictly for Admin/Staff
    if (isDashboardView) {
      if (staffSession?.isAuthenticated && (staffSession.role === 'staff' || staffSession.user?.role === 'staff')) {
        return 'staff';
      }
      if (adminSession?.isAuthenticated && (adminSession.role === 'admin' || adminSession.user?.role === 'admin')) {
        return 'admin';
      }
      return 'admin';
    }

    // Public /profile route: respect last active role first to avoid cross-role hijacking
    const lastRole = localStorage.getItem(AUTH_KEYS.LAST_ACTIVE_ROLE);
    if (lastRole === 'customer' && customerSession?.isAuthenticated) {
      return 'customer';
    }
    if (lastRole === 'staff' && staffSession?.isAuthenticated && (staffSession.role === 'staff' || staffSession.user?.role === 'staff')) {
      return 'staff';
    }
    if (lastRole === 'admin' && adminSession?.isAuthenticated && (adminSession.role === 'admin' || adminSession.user?.role === 'admin')) {
      return 'admin';
    }

    if (customerSession?.isAuthenticated) {
      return 'customer';
    }
    if (staffSession?.isAuthenticated && (staffSession.role === 'staff' || staffSession.user?.role === 'staff')) {
      return 'staff';
    }
    if (adminSession?.isAuthenticated && (adminSession.role === 'admin' || adminSession.user?.role === 'admin')) {
      return 'admin';
    }
    return 'customer';
  }, [isDashboardView]);

  // ─────────────────────────────────────────────────────────────
  // FETCH USER PROFILE (/auth/profile.php)
  // ─────────────────────────────────────────────────────────────
  const fetchProfile = useCallback(async () => {
    // Immediately clear profile state to prevent stale data leakage between user switches
    setProfile(null);
    setLoading(true);
    setError(null);
    try {
      const activeRole = getActiveRole();
      const session = getAuthSession(activeRole);

      if (!session?.isAuthenticated || !session?.token) {
        setProfile(null);
        if (!isRoleAuthenticated('customer') && !isRoleAuthenticated('admin') && !isRoleAuthenticated('staff')) {
          onNavigate('/login');
          return;
        }
      }

      let res;
      if (activeRole === 'staff') {
        res = await authApi.staffProfile();
      } else if (activeRole === 'admin') {
        res = await authApi.adminProfile();
      } else {
        res = await authApi.profile();
      }

      if (res.success && res.data?.status && res.data?.data) {
        const profileData = res.data.data;
        // Verify response role matches active scope before persisting in component state
        if (activeRole === 'customer' && (profileData.role === 'admin' || profileData.role === 'staff')) {
          console.warn('Role mismatch detected in profile payload. Clearing stale state.');
          setProfile(null);
          clearAllAuthSessions();
          onNavigate('/login');
          return;
        }
        setProfile(profileData);
      } else {
        setProfile(null);
        const errorMsg = res.error || res.data?.message || 'Failed to load profile details.';
        setError(errorMsg);
      }
    } catch (err) {
      setProfile(null);
      setError(err.message || 'An unexpected error occurred while loading profile.');
    } finally {
      setLoading(false);
    }
  }, [getActiveRole, onNavigate]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // ─────────────────────────────────────────────────────────────
  // LOGOUT FLOW (/auth/logout.php)
  // ─────────────────────────────────────────────────────────────
  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    const activeRole = profile?.role || getActiveRole();

    try {
      if (activeRole === 'staff') {
        await authApi.staffLogout();
      } else if (activeRole === 'admin') {
        await authApi.adminLogout();
      } else {
        await authApi.logout();
      }
    } catch (err) {
      console.warn('Backend logout warning:', err.message);
    } finally {
      // Completely purge all authentication credentials, user records, and profile state
      setProfile(null);
      clearAllAuthSessions();
      setIsLoggingOut(false);
      setLogoutModalOpen(false);

      if (onNavigate) {
        onNavigate('/login');
      } else {
        window.location.href = '/login';
      }
    }
  };

  // ─────────────────────────────────────────────────────────────
  // EDIT PROFILE FLOW (Admin Supported via /auth/admin.php)
  // ─────────────────────────────────────────────────────────────
  const handleOpenEditModal = () => {
    if (!profile) return;
    setEditFormData({
      name: profile.name || '',
      email: profile.email || '',
      phone: profile.phone || '',
      password: '',
      confirm_password: '',
    });
    setEditFormErrors({});
    setShowPassword(false);
    setShowConfirmPassword(false);
    setIsEditModalOpen(true);
  };

  const handleInputChange = (field, value) => {
    setEditFormData((prev) => ({ ...prev, [field]: value }));
    setEditFormErrors((prev) => {
      const updated = { ...prev, [field]: null, submit: null };
      if (field === 'password' && updated.confirm_password) {
        updated.confirm_password = null;
      }
      return updated;
    });
  };

  // ─────────────────────────────────────────────────────────────
  // PASSWORD FIELD RESTRICTIONS (Prevent Copy / Paste / Drop)
  // ─────────────────────────────────────────────────────────────
  const handlePreventCopyCut = (e) => {
    e.preventDefault();
  };

  const handlePreventPaste = (e) => {
    e.preventDefault();
  };

  const handleNewPasswordKeyDown = (e) => {
    const isModifier = (e.ctrlKey || e.metaKey) && !e.altKey;
    // Restrict Copy (Ctrl/Cmd + C) and Cut (Ctrl/Cmd + X)
    if (isModifier && ['c', 'C', 'x', 'X'].includes(e.key)) {
      e.preventDefault();
      return;
    }
    // Block Windows shortcuts: Ctrl + Insert (Copy), Shift + Delete (Cut)
    if ((e.ctrlKey && e.key === 'Insert') || (e.shiftKey && e.key === 'Delete')) {
      e.preventDefault();
      return;
    }
  };

  const handleConfirmPasswordKeyDown = (e) => {
    const isModifier = (e.ctrlKey || e.metaKey) && !e.altKey;
    // Restrict Paste (Ctrl/Cmd + V), Copy (Ctrl/Cmd + C), Cut (Ctrl/Cmd + X)
    if (isModifier && ['v', 'V', 'c', 'C', 'x', 'X'].includes(e.key)) {
      e.preventDefault();
      return;
    }
    // Block Windows shortcuts: Shift + Insert (Paste), Ctrl + Insert (Copy), Shift + Delete (Cut)
    if (
      (e.shiftKey && e.key === 'Insert') ||
      (e.ctrlKey && e.key === 'Insert') ||
      (e.shiftKey && e.key === 'Delete')
    ) {
      e.preventDefault();
      return;
    }
  };

  const validateEditForm = () => {
    const errors = {};
    const trimmedName = editFormData.name.trim();
    const trimmedEmail = editFormData.email.trim();
    const trimmedPhone = editFormData.phone.trim();
    const password = editFormData.password;
    const confirmPassword = editFormData.confirm_password;

    // Name Validation
    if (!trimmedName) {
      errors.name = 'Full name is required.';
    } else if (trimmedName.length < 2 || trimmedName.length > 100) {
      errors.name = 'Name must be between 2 and 100 characters.';
    } else if (!/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(trimmedName)) {
      errors.name = 'Name can contain only letters and single spaces.';
    }

    // Email Validation
    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (trimmedEmail.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    // Phone Validation (Indian 10-digit mobile)
    if (!trimmedPhone) {
      errors.phone = 'Phone number is required.';
    } else if (!/^[6-9][0-9]{9}$/.test(trimmedPhone)) {
      errors.phone = 'Please enter a valid 10-digit Indian mobile number (starts with 6-9).';
    } else if (/^(\d)\1{9}$/.test(trimmedPhone)) {
      errors.phone = 'Please enter a valid phone number (cannot be all identical digits).';
    }

    // Optional Password Validation - aligned strictly with backend admin.php contracts
    if (password) {
      if (password.length < 8 || password.length > 72) {
        errors.password = 'Password must be between 8 and 72 characters.';
      } else if (/\s/.test(password)) {
        errors.password = 'Password cannot contain spaces.';
      }

      if (!confirmPassword) {
        errors.confirm_password = 'Confirm password is required.';
      } else if (password !== confirmPassword) {
        errors.confirm_password = 'Passwords do not match.';
      }
    } else if (confirmPassword) {
      errors.password = 'Please enter a new password.';
    }

    setEditFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!validateEditForm()) {
      showToast('Please correct the validation errors before submitting.', 'error');
      return;
    }

    setIsSubmitting(true);
    setEditFormErrors({});

    try {
      const payload = {
        name: editFormData.name.trim(),
        email: editFormData.email.trim().toLowerCase(),
        phone: editFormData.phone.trim(),
      };

      if (editFormData.password) {
        payload.password = editFormData.password;
        payload.confirm_password = editFormData.confirm_password;
      }

      const res = await authApi.updateAdminProfile(payload);

      if (res.success && res.data?.status && res.data?.data) {
        const updatedData = res.data.data;
        // Update local profile state
        setProfile((prev) => ({
          ...prev,
          name: updatedData.name,
          email: updatedData.email,
          phone: updatedData.phone,
          updated_at: new Date().toISOString(),
        }));

        // Update localStorage session for admin user
        const existingSession = getAuthSession('admin');
        if (existingSession?.user) {
          const updatedUser = {
            ...existingSession.user,
            name: updatedData.name,
            email: updatedData.email,
            phone: updatedData.phone,
          };
          localStorage.setItem(AUTH_KEYS.ADMIN.USER, JSON.stringify(updatedUser));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('auth-change'));
          }
        }

        showToast(res.data.message || 'Administrator profile updated successfully!', 'success');
        setIsEditModalOpen(false);
      } else {
        const errorMsg = res.error || res.data?.message || 'Failed to update administrator profile.';
        setEditFormErrors({ submit: errorMsg });
        showToast(errorMsg, 'error');
      }
    } catch (err) {
      const errText = err.message || 'An unexpected error occurred during update.';
      setEditFormErrors({ submit: errText });
      showToast(errText, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const isStaffUser = profile?.role === 'staff' || getActiveRole() === 'staff';
  const isAdminUser = profile?.role === 'admin' || getActiveRole() === 'admin';

  const content = (
    <>
      {/* Toast Notification */}
      {toastMessage && (
        <div className={`admin-toast admin-toast--${toastMessage.type}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 11.08 V12 a10 10 0 1 1 -5.93 -9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Profile Hero Banner */}
      <section className="profile-hero-section">
        <div className="profile-hero-inner">
          <div className="profile-hero-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <span>
              {isStaffUser ? 'Staff Account' : (isAdminUser ? 'Administrator Account' : 'Customer Account')}
            </span>
          </div>
          <h1 className="profile-hero-title">
            {isStaffUser ? 'Staff Profile & Credentials' : (isAdminUser ? 'Administrator Profile' : 'My Profile & Account')}
          </h1>
          <p className="profile-hero-subtitle">
            {isStaffUser
              ? 'Manage your staff credentials and review your SM Lodge & SM Mahal internal operations profile.'
              : (isAdminUser
                ? 'Manage your executive administrator credentials and system access permissions.'
                : 'Manage your guest account details and explore your SM Lodge & SM Mahal hospitality privileges.')}
          </p>
        </div>
      </section>

      {/* Profile Content Container */}
      <div className="profile-container">
        {loading && (
          <div className="profile-state-card profile-state--loading">
            <div className="profile-spinner"></div>
            <p>Retrieving your verified {isStaffUser ? 'staff' : (isAdminUser ? 'admin' : 'customer')} profile...</p>
          </div>
        )}

        {!loading && error && (
          <div className="profile-state-card profile-state--error">
            <div className="profile-error-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h3 className="profile-error-title">Unable to Load Profile</h3>
            <p className="profile-error-desc">{error}</p>
            <div className="profile-error-actions">
              <button type="button" className="profile-btn profile-btn--primary" onClick={fetchProfile}>
                Retry Loading
              </button>
              <button type="button" className="profile-btn profile-btn--secondary" onClick={() => onNavigate('/login')}>
                Re-Login
              </button>
            </div>
          </div>
        )}

        {!loading && !error && profile && (
          <div className="profile-layout-grid">
            {/* Left Column: Profile Card */}
            <aside className="profile-sidebar-card">
              <div className="profile-avatar-wrap">
                <div className="profile-avatar-circle">
                  {getInitials(profile.name)}
                </div>
                <span className={`profile-status-dot profile-status-dot--${profile.status || 'active'}`} title={`Account Status: ${profile.status}`} />
              </div>

              <h2 className="profile-card-name">{profile.name}</h2>
              <p className="profile-card-email">{profile.email}</p>

              <div className="profile-tags-row">
                <span className="profile-role-tag">
                  {isStaffUser ? 'Staff Member' : (isAdminUser ? 'Administrator' : 'Guest Account')}
                </span>
                <span className={`profile-status-tag profile-status-tag--${profile.status || 'active'}`}>
                  {profile.status === 'active' ? 'Active Member' : profile.status}
                </span>
              </div>

              <div className="profile-card-meta">
                <div className="profile-meta-item">
                  <span className="profile-meta-label">
                    {isStaffUser ? 'Staff ID' : (isAdminUser ? 'Admin ID' : 'Customer ID')}
                  </span>
                  <span className="profile-meta-value">#{profile.user_id}</span>
                </div>
                <div className="profile-meta-item">
                  <span className="profile-meta-label">Member Since</span>
                  <span className="profile-meta-value">{formatDate(profile.created_at)}</span>
                </div>
              </div>

              <div className="profile-sidebar-actions">
                {isAdminUser && (
                  <button
                    type="button"
                    className="profile-btn profile-btn--secondary"
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '11px 18px', borderRadius: '10px', marginBottom: '8px' }}
                    onClick={handleOpenEditModal}
                    id="sidebar-edit-profile-btn"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    <span>Edit Profile Details</span>
                  </button>
                )}

                {isStaffUser || isAdminUser ? (
                  <button
                    type="button"
                    className="profile-btn profile-btn--primary"
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '11px 18px', borderRadius: '10px' }}
                    onClick={() => onNavigate('/dashboard/bookings')}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    <span>Manage Bookings</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="profile-btn profile-btn--primary"
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '11px 18px', borderRadius: '10px' }}
                    onClick={() => onNavigate('/my-bookings')}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    <span>My Room Bookings</span>
                  </button>
                )}

                <button
                  type="button"
                  className="profile-logout-btn"
                  onClick={() => setLogoutModalOpen(true)}
                  disabled={isLoggingOut}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>{isLoggingOut ? 'Logging out...' : 'Log Out Account'}</span>
                </button>
              </div>
            </aside>

            {/* Right Column: Profile Overview & Details */}
            <div className="profile-main-details">
              {/* Details Card */}
              <div className="profile-card">
                <div className="profile-card__header">
                  <div className="profile-card__title-wrap">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    <h3 className="profile-card__title">
                      {isStaffUser ? 'Verified Staff Account Details' : (isAdminUser ? 'Administrator Account Details' : 'Verified Account Information')}
                    </h3>
                  </div>
                  {isAdminUser ? (
                    <button
                      type="button"
                      className="profile-btn profile-btn--secondary"
                      onClick={handleOpenEditModal}
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px', fontSize: '0.82rem' }}
                      id="header-edit-profile-btn"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                      <span>Edit Profile</span>
                    </button>
                  ) : (
                    <span className="profile-viewonly-badge">View Only</span>
                  )}
                </div>

                <div className="profile-fields-grid">
                  <div className="profile-field-box">
                    <span className="profile-field-label">Full Name</span>
                    <span className="profile-field-value">{profile.name || '—'}</span>
                  </div>

                  <div className="profile-field-box">
                    <span className="profile-field-label">Email Address</span>
                    <span className="profile-field-value">{profile.email || '—'}</span>
                  </div>

                  <div className="profile-field-box">
                    <span className="profile-field-label">Phone Number</span>
                    <span className="profile-field-value">{profile.phone || 'Not provided'}</span>
                  </div>

                  <div className="profile-field-box">
                    <span className="profile-field-label">Account Role</span>
                    <span className="profile-field-value" style={{ textTransform: 'capitalize' }}>
                      {profile.role || (isStaffUser ? 'Staff' : (isAdminUser ? 'Admin' : 'Customer'))}
                    </span>
                  </div>

                  <div className="profile-field-box">
                    <span className="profile-field-label">Registration Date</span>
                    <span className="profile-field-value">{formatDate(profile.created_at)}</span>
                  </div>

                  <div className="profile-field-box">
                    <span className="profile-field-label">Last Updated</span>
                    <span className="profile-field-value">{formatDate(profile.updated_at)}</span>
                  </div>
                </div>

                {/* Role Limitation Notice for Staff Role Without Backend Update Endpoints */}
                {!isAdminUser && isStaffUser && (
                  <div className="profile-role-notice" style={{ marginTop: '16px', padding: '12px 16px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" style={{ flexShrink: 0, marginTop: '2px' }}>
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="16" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12.01" y2="8" />
                    </svg>
                    <div style={{ fontSize: '0.82rem', color: '#64748b', lineHeight: 1.45 }}>
                      <strong style={{ color: '#334155' }}>Staff Profile Notice:</strong> Staff account credentials and contact details are managed centrally by the administrator. Contact your system administrator to update account information.
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Navigation / Explore Privileges */}
              <div className="profile-card profile-explore-card">
                <div className="profile-card__header">
                  <div className="profile-card__title-wrap">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                    <h3 className="profile-card__title">
                      {isStaffUser || isAdminUser ? 'Operational Quick Access' : 'SM Lodge & SM Mahal Services & Bookings'}
                    </h3>
                  </div>
                </div>

                <p className="profile-explore-desc">
                  {isStaffUser || isAdminUser
                    ? 'Access and manage core property reservations, guest check-ins, financial audit trails, and hall bookings.'
                    : 'Ready for your next reservation? Explore our premium accommodation suites, banquet halls, and dining experiences.'}
                </p>

                <div className="profile-shortcuts-grid">
                  {isStaffUser || isAdminUser ? (
                    <>
                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/dashboard/bookings')}>
                        <div className="profile-shortcut-icon">🏨</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Room Bookings</span>
                          <span className="profile-shortcut-sub">Check-in / Check-out</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/dashboard/payments')}>
                        <div className="profile-shortcut-icon">💳</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Payments & Audits</span>
                          <span className="profile-shortcut-sub">Razorpay transaction status</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/dashboard/catering?tab=leads')}>
                        <div className="profile-shortcut-icon">🍽️</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Inquiries & Leads</span>
                          <span className="profile-shortcut-sub">Catering and hall inquiries</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/dashboard/halls')}>
                        <div className="profile-shortcut-icon">🏛️</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Hall Venues</span>
                          <span className="profile-shortcut-sub">Banquet venue details</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/lodge')}>
                        <div className="profile-shortcut-icon">🏨</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Lodge & Rooms</span>
                          <span className="profile-shortcut-sub">Browse available rooms</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/halls')}>
                        <div className="profile-shortcut-icon">🏛️</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Banquet & Halls</span>
                          <span className="profile-shortcut-sub">Plan grand occasions</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      {/* Temporarily hidden Dining Concept
                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/restaurant')}>
                        <div className="profile-shortcut-icon">🍽️</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Dining & Restaurant</span>
                          <span className="profile-shortcut-sub">Curated food experiences</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>
                      */}

                      <button type="button" className="profile-shortcut-item" onClick={() => onNavigate('/contact')}>
                        <div className="profile-shortcut-icon">📞</div>
                        <div className="profile-shortcut-info">
                          <span className="profile-shortcut-title">Help & Support</span>
                          <span className="profile-shortcut-sub">Reach our concierge desk</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );

  return (
    <div className="profile-page-wrapper">
      {!isDashboardView && <Header onNavigate={onNavigate} currentPage="/profile" />}

      <main className="profile-main-content">
        {content}
      </main>

      {/* ─── EDIT ADMINISTRATOR PROFILE MODAL ─── */}
      {isEditModalOpen && (
        <div className="admin-modal-overlay" onClick={() => !isSubmitting && setIsEditModalOpen(false)}>
          <div className="admin-modal admin-modal--medium" style={{ maxWidth: '540px' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="admin-modal__header">
              <div className="admin-modal__title-wrap">
                <h3 className="admin-modal__title">Edit Administrator Profile</h3>
                <p className="admin-modal__subtitle">
                  Update your executive credentials and system contact information.
                </p>
              </div>
              <button
                type="button"
                className="admin-modal__close-btn"
                onClick={() => setIsEditModalOpen(false)}
                aria-label="Close dialog"
                disabled={isSubmitting}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="admin-modal__form">
              <div className="admin-modal__body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                {editFormErrors.submit && (
                  <div className="admin-form-alert admin-form-alert--error" style={{ marginBottom: '16px' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                    <span>{editFormErrors.submit}</span>
                  </div>
                )}

                {/* Full Name */}
                <div className="admin-form-group">
                  <label className="admin-form-label" htmlFor="edit-admin-name">
                    Full Name <span className="admin-form-required">*</span>
                  </label>
                  <input
                    type="text"
                    id="edit-admin-name"
                    className={`admin-form-input ${editFormErrors.name ? 'admin-form-input--error' : ''}`}
                    placeholder="e.g. Executive Administrator"
                    value={editFormData.name}
                    onChange={(e) => handleInputChange('name', e.target.value)}
                    disabled={isSubmitting}
                    maxLength={100}
                  />
                  {editFormErrors.name && (
                    <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                      {editFormErrors.name}
                    </span>
                  )}
                </div>

                {/* Email Address */}
                <div className="admin-form-group">
                  <label className="admin-form-label" htmlFor="edit-admin-email">
                    Email Address <span className="admin-form-required">*</span>
                  </label>
                  <input
                    type="email"
                    id="edit-admin-email"
                    className={`admin-form-input ${editFormErrors.email ? 'admin-form-input--error' : ''}`}
                    placeholder="e.g. admin@smgroups.com"
                    value={editFormData.email}
                    onChange={(e) => handleInputChange('email', e.target.value)}
                    disabled={isSubmitting}
                    maxLength={150}
                  />
                  {editFormErrors.email && (
                    <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                      {editFormErrors.email}
                    </span>
                  )}
                </div>

                {/* Phone Number */}
                <div className="admin-form-group">
                  <label className="admin-form-label" htmlFor="edit-admin-phone">
                    Mobile Phone Number <span className="admin-form-required">*</span>
                  </label>
                  <input
                    type="tel"
                    id="edit-admin-phone"
                    className={`admin-form-input ${editFormErrors.phone ? 'admin-form-input--error' : ''}`}
                    placeholder="10-digit Indian mobile number"
                    value={editFormData.phone}
                    onChange={(e) => handleInputChange('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                    disabled={isSubmitting}
                    maxLength={10}
                  />
                  {editFormErrors.phone && (
                    <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                      {editFormErrors.phone}
                    </span>
                  )}
                </div>

                {/* Security / Password (Optional) */}
                <div style={{ marginTop: '20px', borderTop: '1px solid #f1f5f9', paddingTop: '16px' }}>
                  <div style={{ marginBottom: '12px' }}>
                    <strong style={{ fontSize: '0.9rem', color: '#1e293b', display: 'block' }}>Change Password</strong>
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Leave blank to keep your current password unchanged.</span>
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-form-label" htmlFor="edit-admin-password">
                      New Password
                    </label>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        id="edit-admin-password"
                        className={`admin-form-input ${editFormErrors.password ? 'admin-form-input--error' : ''}`}
                        placeholder="Enter new password "
                        value={editFormData.password}
                        onChange={(e) => handleInputChange('password', e.target.value)}
                        onCopy={handlePreventCopyCut}
                        onCut={handlePreventCopyCut}
                        onDragStart={handlePreventCopyCut}
                        onKeyDown={handleNewPasswordKeyDown}
                        disabled={isSubmitting}
                        autoComplete="new-password"
                        style={{ paddingRight: '40px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        disabled={isSubmitting}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        style={{
                          position: 'absolute',
                          right: '10px',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: showPassword ? '#d4a017' : '#94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '4px',
                        }}
                      >
                        {showPassword ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                            <line x1="2" y1="2" x2="22" y2="22" />
                          </svg>
                        )}
                      </button>
                    </div>
                    {editFormErrors.password && (
                      <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                        {editFormErrors.password}
                      </span>
                    )}
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-form-label" htmlFor="edit-admin-confirm-password">
                      Confirm New Password {editFormData.password ? <span className="admin-form-required">*</span> : null}
                    </label>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        id="edit-admin-confirm-password"
                        className={`admin-form-input ${editFormErrors.confirm_password ? 'admin-form-input--error' : ''}`}
                        placeholder={editFormData.password ? 'Confirm new password' : 'Enter new password first'}
                        value={editFormData.confirm_password}
                        onChange={(e) => handleInputChange('confirm_password', e.target.value)}
                        onPaste={handlePreventPaste}
                        onCopy={handlePreventCopyCut}
                        onCut={handlePreventCopyCut}
                        onDrop={handlePreventPaste}
                        onDragStart={handlePreventCopyCut}
                        onKeyDown={handleConfirmPasswordKeyDown}
                        onContextMenu={handlePreventPaste}
                        disabled={isSubmitting || !editFormData.password}
                        autoComplete="new-password"
                        style={{ paddingRight: '40px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        disabled={isSubmitting || !editFormData.password}
                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        style={{
                          position: 'absolute',
                          right: '10px',
                          background: 'none',
                          border: 'none',
                          cursor: editFormData.password ? 'pointer' : 'default',
                          color: showConfirmPassword ? '#d4a017' : '#94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '4px',
                          opacity: editFormData.password ? 1 : 0.5,
                        }}
                      >
                        {showConfirmPassword ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                            <line x1="2" y1="2" x2="22" y2="22" />
                          </svg>
                        )}
                      </button>
                    </div>
                    {editFormErrors.confirm_password && (
                      <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                        {editFormErrors.confirm_password}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="admin-modal__footer">
                <button
                  type="button"
                  className="admin-secondary-btn"
                  onClick={() => setIsEditModalOpen(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-primary-btn"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── CONFIRM LOGOUT MODAL ─── */}
      {logoutModalOpen && (
        <div className="profile-modal-overlay" onClick={() => !isLoggingOut && setLogoutModalOpen(false)}>
          <div className="profile-modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="profile-modal-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </div>
            <h3 className="profile-modal-title">Sign Out of Account?</h3>
            <p className="profile-modal-desc">
              Are you sure you want to end your {isStaffUser ? 'staff' : (isAdminUser ? 'administrator' : 'customer')} session on this device?
            </p>
            <div className="profile-modal-actions">
              <button
                type="button"
                className="profile-btn profile-btn--secondary"
                onClick={() => setLogoutModalOpen(false)}
                disabled={isLoggingOut}
              >
                Cancel
              </button>
              <button
                type="button"
                className="profile-btn profile-btn--danger"
                onClick={handleLogout}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? 'Signing out...' : 'Yes, Sign Out'}
              </button>
            </div>
          </div>
        </div>
      )}

      {!isDashboardView && <Footer onNavigate={onNavigate} />}
    </div>
  );
};

export default ProfilePage;

