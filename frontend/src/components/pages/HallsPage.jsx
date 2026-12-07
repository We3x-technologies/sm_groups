import { useState, useEffect, useCallback, useMemo } from 'react';
import Select from 'react-select';
import Header from '../Header';
import Footer from '../Footer';
import DatePicker from '../DatePicker';
import { hallApi } from '../../services/api';
import { validateRequiredFields } from '../../services/formValidation';
import serviceMahal from '../../assets/images/service-mahal.jpg';

// React Select styling matching customer portal theme
const reactSelectStyles = {
  control: (base, state) => ({
    ...base,
    backgroundColor: state.isFocused ? '#ffffff' : '#faf7f2',
    borderColor: state.isFocused ? '#d4a017' : 'rgba(212, 160, 23, 0.25)',
    borderRadius: '10px',
    minHeight: '42px',
    boxShadow: state.isFocused ? '0 0 0 3px rgba(212, 160, 23, 0.15)' : 'none',
    '&:hover': {
      borderColor: '#d4a017',
    },
    cursor: 'pointer',
    fontFamily: 'var(--font-sans, inherit)',
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? '#d4a017'
      : state.isFocused
        ? '#faf7f2'
        : '#ffffff',
    color: state.isSelected ? '#1a1612' : 'var(--text-primary, #1c1917)',
    fontWeight: state.isSelected ? '700' : '500',
    fontSize: '0.88rem',
    cursor: 'pointer',
    '&:active': {
      backgroundColor: '#f5edd8',
    },
  }),
  placeholder: (base) => ({
    ...base,
    color: '#a8a29e',
    fontSize: '0.88rem',
  }),
  singleValue: (base) => ({
    ...base,
    color: 'var(--text-primary, #1c1917)',
    fontSize: '0.88rem',
    fontWeight: '600',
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
    zIndex: 9999,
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
    backgroundColor: 'rgba(212, 160, 23, 0.15)',
  }),
};

// Modal Dropdown Options
const eventTypeOptions = [
  { value: 'Traditional Wedding', label: 'Traditional Wedding' },
  { value: 'Wedding Reception', label: 'Wedding Reception' },
  { value: 'Engagement Ceremony', label: 'Engagement Ceremony' },
  { value: 'Birthday Celebration', label: 'Birthday Celebration' },
  { value: 'Corporate Event', label: 'Corporate Event' },
  { value: 'Other Function', label: 'Other Function' },
];

const timeSlotOptions = [
  { value: 'Morning (6 AM - 2 PM)', label: 'Morning (6 AM - 2 PM)' },
  { value: 'Evening (4 PM - 11 PM)', label: 'Evening (4 PM - 11 PM)' },
  { value: 'Full Day', label: 'Full Day (24 Hrs)' },
];

// Image URL Resolver - only returns valid backend URLs, never substitutes random stock photos
const resolveHallImgUrl = (img) => {
  if (!img) return null;
  const cleanBase = (import.meta.env?.VITE_ASSET_BASE_URL?.trim() || (import.meta.env?.DEV ? 'http://localhost/sm_groups/backend' : '/backend')).replace(/\/+$/, '');
  if (typeof img === 'string') {
    if (img.startsWith('http') || img.startsWith('blob:') || img.startsWith('data:')) return img;
    return `${cleanBase}/${img.replace(/^\/+/, '')}`;
  }
  if (img.url) return img.url;
  if (img.image_path) {
    if (img.image_path.startsWith('http') || img.image_path.startsWith('blob:') || img.image_path.startsWith('data:')) return img.image_path;
    return `${cleanBase}/${img.image_path.replace(/^\/+/, '')}`;
  }
  return null;
};

// Facility Icon Mapper
const getFacilityIcon = (facilityName = '') => {
  const key = facilityName.toLowerCase();
  if (key.includes('air') || key.includes('ac')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </svg>
    );
  }
  if (key.includes('cater') || key.includes('food') || key.includes('dining')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    );
  }
  if (key.includes('park')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="4" /><path d="M9 17V7h4a3 3 0 0 1 0 6H9" />
      </svg>
    );
  }
  if (key.includes('sound') || key.includes('audio') || key.includes('mic')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
};

const HallsPage = ({ onNavigate }) => {
  const [halls, setHalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [selectedHall, setSelectedHall] = useState(null);
  const [selectedType, setSelectedType] = useState('all');

  // Enquiry Modal state
  const [enquiringHall, setEnquiringHall] = useState(null);
  const [isSubmittingEnquiry, setIsSubmittingEnquiry] = useState(false);
  const [enquirySuccess, setEnquirySuccess] = useState(null);
  const [enquiryFormErrors, setEnquiryFormErrors] = useState({});
  const [enquiryFormData, setEnquiryFormData] = useState({
    customer_name: '',
    customer_phone: '',
    customer_email: '',
    event_type: 'Wedding',
    event_date: '',
    event_time: 'Full Day',
    guest_count: 500,
    food_required: true,
    decoration_required: true,
    other_requirements: '',
  });

  // Fetch halls from backend
  const fetchHalls = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await hallApi.list('limit=50&status=available');
      if (res.success && res.data?.data) {
        setHalls(res.data.data);
      } else if (res.success && Array.isArray(res.data)) {
        setHalls(res.data);
      } else {
        setHalls([]);
        if (res.error) setError(res.error);
      }
    } catch (err) {
      setError(err.message || 'Failed to load halls.');
      setHalls([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHalls();
  }, [fetchHalls]);

  // Unique hall types
  const hallTypes = useMemo(() => {
    const types = new Set();
    halls.forEach((h) => {
      const typeName = h.hall_type?.name;
      if (typeName) types.add(typeName);
    });
    return Array.from(types);
  }, [halls]);

  // Hall Type options for React Select
  const hallTypeOptions = useMemo(() => {
    return [
      { value: 'all', label: 'All Venue Types' },
      ...hallTypes.map((t) => ({ value: t, label: t }))
    ];
  }, [hallTypes]);

  // Dynamic Hall options for React Select
  const hallOptions = useMemo(() => {
    return halls.map((h) => ({
      value: h.id,
      label: h.name,
      hallType: h.hall_type?.name,
    }));
  }, [halls]);

  // Filtered halls
  const filteredHalls = useMemo(() => {
    return halls.filter((h) => {
      const matchHall = !selectedHall || h.id === selectedHall.value;
      const matchType =
        selectedType === 'all' ||
        (h.hall_type?.name && h.hall_type.name.toLowerCase() === selectedType.toLowerCase());
      return matchHall && matchType;
    });
  }, [halls, selectedHall, selectedType]);

  // Open Enquiry Modal
  const handleOpenEnquire = (hall) => {
    setEnquiringHall(hall);
    setEnquirySuccess(null);
    setEnquiryFormErrors({});
    setEnquiryFormData({
      customer_name: '',
      customer_phone: '',
      customer_email: '',
      event_type: hall.hall_type?.name?.includes('Party') ? 'Birthday / Party' : 'Wedding Reception',
      event_date: '',
      event_time: 'Full Day',
      guest_count: hall.capacity || 500,
      food_required: true,
      decoration_required: true,
      other_requirements: '',
    });
  };

  // Submit Enquiry
  const handleEnquirySubmit = async (e) => {
    e.preventDefault();
    const validation = validateRequiredFields(enquiryFormData, ['customer_name', 'customer_phone']);
    if (!validation.isValid) {
      setEnquiryFormErrors(validation.errors);
      return;
    }

    setIsSubmittingEnquiry(true);
    setEnquiryFormErrors({});
    try {
      const payload = {
        customer_name: enquiryFormData.customer_name.trim(),
        customer_phone: enquiryFormData.customer_phone.trim(),
        customer_email: enquiryFormData.customer_email.trim() || undefined,
        hall_id: Number(enquiringHall.id),
        event_type: enquiryFormData.event_type,
        event_date: enquiryFormData.event_date || undefined,
        event_time: enquiryFormData.event_time || undefined,
        guest_count: Number(enquiryFormData.guest_count) || undefined,
        food_required: enquiryFormData.food_required,
        decoration_required: enquiryFormData.decoration_required,
        other_requirements: enquiryFormData.other_requirements.trim() || undefined,
      };

      const res = await hallApi.createLead(payload);
      if (res.success) {
        setEnquirySuccess({
          reference: res.data?.data?.lead?.lead_reference || 'Ref Generated',
          message: 'Your hall enquiry has been registered successfully! Our event coordination team will contact you shortly.',
        });
      } else {
        setEnquiryFormErrors({ submit: res.error || 'Failed to submit enquiry. Please try again.' });
      }
    } catch (err) {
      setEnquiryFormErrors({ submit: err.message || 'An unexpected error occurred.' });
    } finally {
      setIsSubmittingEnquiry(false);
    }
  };

  return (
    <>
      <Header onNavigate={onNavigate} currentPage="/halls" />

      <main>
        {/* Hero Section */}
        <div className="page-hero page-hero--service">
          <img src={serviceMahal} alt="SM Lodge & SM Mahal Halls & Venues" className="page-hero__bg-img" />
          <div className="page-hero__overlay" />
          <div className="page-hero__content">
            <span className="page-hero__badge">Marriage & Event Venues</span>
            <h1 className="page-hero__title">Grand Halls & Celebrations</h1>
            <p className="page-hero__desc">
              Majestic, air-conditioned marriage and party halls engineered for unforgettable South Indian weddings, grand receptions, and celebrations.
            </p>
          </div>
        </div>

        <div className="service-page">
          <div className="service-page__container">

            {/* Filter Bar */}
            <section className="lodge-search-wrapper">
              <div className="lodge-search-grid">
                {/* Select Hall Dropdown */}
                <div className="lodge-field-group">
                  <label className="lodge-field-label" htmlFor="hall-select-filter">
                    <span>Select Hall</span>
                  </label>
                  <Select
                    inputId="hall-select-filter"
                    options={hallOptions}
                    value={selectedHall}
                    onChange={(selected) => setSelectedHall(selected)}
                    placeholder="Select Hall..."
                    isClearable
                    isSearchable
                    styles={reactSelectStyles}
                    className="react-select-container"
                    classNamePrefix="react-select"
                    noOptionsMessage={({ inputValue }) =>
                      inputValue ? `No venue matches "${inputValue}"` : 'No venues available'
                    }
                  />
                </div>

                {/* Hall Type Filter */}
                <div className="lodge-field-group">
                  <label className="lodge-field-label" htmlFor="hall-type-filter">
                    <span>Venue Category</span>
                  </label>
                  <Select
                    inputId="hall-type-filter"
                    options={hallTypeOptions}
                    value={hallTypeOptions.find((o) => o.value === selectedType) || hallTypeOptions[0]}
                    onChange={(selected) => setSelectedType(selected ? selected.value : 'all')}
                    placeholder="Select Venue Category..."
                    isSearchable={false}
                    styles={reactSelectStyles}
                    className="react-select-container"
                    classNamePrefix="react-select"
                  />
                </div>

                {/* Clear Filters */}
                {(selectedHall || selectedType !== 'all') && (
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button
                      type="button"
                      className="lodge-btn-reset"
                      style={{ width: '100%', height: '42px' }}
                      onClick={() => {
                        setSelectedHall(null);
                        setSelectedType('all');
                      }}
                    >
                      Reset Filters
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Error banner */}
            {error && (
              <div style={{ padding: '14px 20px', borderRadius: '12px', background: '#fee2e2', color: '#b91c1c', marginBottom: '24px' }}>
                <span>{error}</span>
              </div>
            )}

            {/* Halls Grid */}
            <section className="service-page__section" id="halls-catalog">
              {/* Scoped CSS for Hall Cards & Grid to ensure equal dimensions, alignment, and zero clipping */}
              <style>{`
                .hall-rooms-grid {
                  display: grid;
                  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
                  gap: 28px;
                  align-items: stretch;
                  width: 100%;
                  box-sizing: border-box;
                  margin-bottom: 48px;
                }
                @media (min-width: 1200px) {
                  .hall-rooms-grid {
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                  }
                }
                @media (max-width: 1199px) and (min-width: 768px) {
                  .hall-rooms-grid {
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 24px;
                  }
                }
                @media (max-width: 767px) {
                  .hall-rooms-grid {
                    grid-template-columns: minmax(0, 1fr);
                    gap: 20px;
                  }
                }
                .hall-custom-card {
                  height: 100%;
                  display: flex;
                  flex-direction: column;
                  background: #ffffff;
                  border: 1px solid rgba(40, 30, 20, 0.1);
                  border-radius: 18px;
                  overflow: hidden;
                  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.04);
                  transition: transform 0.3s ease, box-shadow 0.3s ease, border-color 0.3s ease;
                  box-sizing: border-box;
                  min-width: 0;
                  width: 100%;
                }
                .hall-custom-card:hover {
                  transform: translateY(-4px);
                  box-shadow: 0 12px 30px rgba(212, 160, 23, 0.16);
                  border-color: rgba(212, 160, 23, 0.45);
                }
                .hall-custom-card .lodge-room-img-container {
                  position: relative;
                  width: 100%;
                  height: 220px;
                  min-height: 220px;
                  max-height: 220px;
                  overflow: hidden;
                  background: #f1ece4;
                }
                .hall-custom-card .lodge-room-img {
                  width: 100%;
                  height: 100%;
                  object-fit: cover;
                  display: block;
                  transition: transform 0.5s ease;
                }
                .hall-custom-card:hover .lodge-room-img {
                  transform: scale(1.05);
                }
                .hall-custom-card .dynamic-card-no-img {
                  width: 100%;
                  height: 100%;
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  justify-content: center;
                  background: linear-gradient(135deg, #fdfbf7 0%, #f4ede1 100%);
                  padding: 16px;
                  text-align: center;
                  box-sizing: border-box;
                }
                .hall-custom-card .lodge-room-content {
                  padding: 22px 24px;
                  display: flex;
                  flex-direction: column;
                  flex: 1;
                  box-sizing: border-box;
                  min-width: 0;
                }
                .hall-custom-card .lodge-room-header {
                  margin-bottom: 10px;
                }
                .hall-custom-card .lodge-room-title {
                  font-family: var(--font-serif);
                  font-size: 1.25rem;
                  font-weight: 700;
                  color: var(--text-primary);
                  line-height: 1.35;
                  height: 2.7em;
                  display: -webkit-box;
                  -webkit-line-clamp: 2;
                  -webkit-box-orient: vertical;
                  overflow: hidden;
                  margin: 0;
                  word-break: break-word;
                }
                .hall-custom-card .lodge-room-specs {
                  display: flex;
                  align-items: center;
                  gap: 14px;
                  height: 42px;
                  min-height: 42px;
                  padding: 0;
                  margin-bottom: 12px;
                  border-top: 1px solid rgba(0, 0, 0, 0.06);
                  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
                  box-sizing: border-box;
                }
                .hall-custom-card .lodge-room-amenities-row {
                  display: flex;
                  flex-wrap: wrap;
                  gap: 6px;
                  min-height: 28px;
                  margin-bottom: 16px;
                  align-items: center;
                  box-sizing: border-box;
                }
                .hall-custom-card .hall-card-footer {
                  margin-top: auto;
                  padding-top: 16px;
                  border-top: 1px solid rgba(40, 30, 20, 0.08);
                  display: flex;
                  flex-direction: column;
                  gap: 12px;
                  width: 100%;
                  box-sizing: border-box;
                }
                .hall-custom-card .hall-card-price-block {
                  display: flex;
                  flex-direction: column;
                  gap: 3px;
                  min-height: 40px;
                  justify-content: center;
                  width: 100%;
                  box-sizing: border-box;
                }
                .hall-custom-card .hall-card-price-label {
                  font-size: 0.68rem;
                  font-weight: 700;
                  text-transform: uppercase;
                  letter-spacing: 0.06em;
                  color: var(--gold-700);
                }
                .hall-custom-card .hall-card-price-val {
                  font-family: var(--font-sans);
                  font-size: 0.95rem;
                  font-weight: 700;
                  color: var(--text-primary);
                  line-height: 1.3;
                  display: -webkit-box;
                  -webkit-line-clamp: 2;
                  -webkit-box-orient: vertical;
                  overflow: hidden;
                  word-break: break-word;
                }
                .hall-custom-card .hall-card-actions {
                  display: grid;
                  grid-template-columns: 1fr 1fr;
                  gap: 10px;
                  width: 100%;
                  box-sizing: border-box;
                }
                .hall-custom-card .hall-card-actions .lodge-btn-view,
                .hall-custom-card .hall-card-actions .lodge-btn-book {
                  width: 100%;
                  height: 40px;
                  padding: 0 8px;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  font-size: 0.84rem;
                  font-weight: 700;
                  border-radius: 8px;
                  box-sizing: border-box;
                  white-space: nowrap;
                  text-align: center;
                }
                @media (max-width: 360px) {
                  .hall-custom-card .lodge-room-content {
                    padding: 16px;
                  }
                  .hall-custom-card .hall-card-actions {
                    grid-template-columns: 1fr;
                  }
                }
              `}</style>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
                <h2 className="service-page__heading" style={{ margin: 0 }}>Available Halls & Venues</h2>
                {!loading && (
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#854d0e', background: '#ffffff', padding: '4px 12px', borderRadius: '20px', border: '1px solid #fef08a', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                    {filteredHalls.length} {filteredHalls.length === 1 ? 'Venue' : 'Venues'} Available
                  </span>
                )}
              </div>

              {/* Loading Skeleton */}
              {loading && (
                <div className="hall-rooms-grid">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="hall-custom-card lodge-card-skeleton" style={{ height: '480px' }}>
                      <div className="lodge-skeleton-img" style={{ height: '220px' }} />
                      <div className="lodge-skeleton-body" style={{ padding: '22px 24px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <div className="lodge-skeleton-line" style={{ width: '40%', height: '14px', marginBottom: '8px' }} />
                        <div className="lodge-skeleton-line" style={{ width: '85%', height: '24px', marginBottom: '14px' }} />
                        <div className="lodge-skeleton-line" style={{ width: '70%', height: '16px', marginBottom: '12px' }} />
                        <div className="lodge-skeleton-line" style={{ width: '55%', height: '16px', marginBottom: '20px' }} />
                        <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div className="lodge-skeleton-line" style={{ height: '40px', borderRadius: '8px' }} />
                          <div className="lodge-skeleton-line" style={{ height: '40px', borderRadius: '8px' }} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Empty State */}
              {!loading && filteredHalls.length === 0 && (
                <div className="dashboard-empty-state" style={{ background: '#ffffff', borderRadius: '18px', border: '1px solid rgba(212, 160, 23, 0.2)' }}>
                  <div className="dashboard-empty-state__icon-wrap">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    </svg>
                  </div>
                  <h3 className="dashboard-empty-state__title">No Venues Found</h3>
                  <p className="dashboard-empty-state__desc">No halls match your current filter settings. Reset filters to view all venues.</p>
                  <button type="button" className="service-page__cta-btn" onClick={() => { setSearchQuery(''); setSelectedType('all'); }}>
                    Show All Halls
                  </button>
                </div>
              )}

              {/* Real Hall Cards */}
              {!loading && filteredHalls.length > 0 && (
                <div className="hall-rooms-grid">
                  {filteredHalls.map((hall) => {
                    const primaryImg = hall.images?.find((img) => img.is_primary) || hall.images?.[0] || hall.image_path || hall.image;
                    const imgUrl = resolveHallImgUrl(primaryImg);

                    return (
                      <div key={hall.id} className="hall-custom-card lodge-room-card" id={`hall-card-${hall.id}`}>
                        {/* Image or Clean No-Photo State */}
                        <div className="lodge-room-img-container">
                          {imgUrl ? (
                            <img
                              src={imgUrl}
                              alt={hall.name}
                              className="lodge-room-img"
                              loading="lazy"
                            />
                          ) : (
                            <div className="dynamic-card-no-img">
                              <div className="dynamic-card-no-img__icon">
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                                  <polyline points="9 22 9 12 15 12 15 22" />
                                </svg>
                              </div>
                              <span className="dynamic-card-no-img__title">{hall.name}</span>
                              <span className="dynamic-card-no-img__tag">{hall.hall_type?.name || 'Grand Venue'}</span>
                            </div>
                          )}
                          <span className="lodge-room-type-tag">
                            {hall.hall_type?.name || 'Grand Venue'}
                          </span>
                        </div>

                        {/* Content */}
                        <div className="lodge-room-content">
                          <div className="lodge-room-header">
                            <h3 className="lodge-room-title" title={hall.name}>{hall.name}</h3>
                          </div>

                          {/* Key Specs */}
                          <div className="lodge-room-specs">
                            <div className="lodge-room-spec-item" title="Guest Capacity">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                                <circle cx="9" cy="7" r="4" />
                              </svg>
                              <span>{hall.capacity ? `${hall.capacity} Guests` : 'On Request'}</span>
                            </div>
                            {hall.area && (
                              <div className="lodge-room-spec-item" title="Hall Area">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <rect x="3" y="3" width="18" height="18" rx="2" />
                                </svg>
                                <span>{hall.area.toString().toLowerCase().includes('sq') ? hall.area : `${hall.area} sq.ft`}</span>
                              </div>
                            )}
                          </div>

                          {/* Top 3 Facilities */}
                          <div className="lodge-room-amenities-row">
                            {hall.facilities && hall.facilities.length > 0 ? (
                              <>
                                {hall.facilities.slice(0, 3).map((fac, idx) => (
                                  <span key={idx} className="lodge-room-amenity-chip">
                                    {getFacilityIcon(fac.name)}
                                    <span>{fac.name}</span>
                                  </span>
                                ))}
                                {hall.facilities.length > 3 && (
                                  <span className="lodge-room-amenity-chip lodge-room-amenity-chip--more">
                                    +{hall.facilities.length - 3} more
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="lodge-room-amenity-chip" style={{ opacity: 0.65, fontStyle: 'italic', background: 'transparent', borderColor: 'transparent' }}>
                                Full venue amenities available
                              </span>
                            )}
                          </div>

                          {/* Footer: Price + Actions */}
                          <div className="hall-card-footer">
                            <div className="hall-card-price-block">
                              <span className="hall-card-price-label">Pricing / Tariff</span>
                              <div className="hall-card-price-val" title={hall.price_description || 'Custom Quote'}>
                                {hall.price_description || 'Custom Quote'}
                              </div>
                            </div>

                            <div className="hall-card-actions">
                              <button
                                type="button"
                                className="lodge-btn-view"
                                onClick={() => onNavigate(`/halls/${hall.id}`)}
                              >
                                View Details
                              </button>
                              <button
                                type="button"
                                className="lodge-btn-book"
                                onClick={() => handleOpenEnquire(hall)}
                              >
                                Enquire Now
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Hall Enquiry Modal */}
      {enquiringHall && (
        <div className="lodge-modal-backdrop" onClick={() => !isSubmittingEnquiry && setEnquiringHall(null)}>
          <div className="lodge-modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '640px' }} role="dialog" aria-modal="true">
            <div className="lodge-modal-header">
              <div className="lodge-modal-title-group">
                <span className="lodge-modal-badge">Booking Enquiry</span>
                <h2 className="lodge-modal-title">{enquiringHall.name}</h2>
              </div>
              {!isSubmittingEnquiry && (
                <button
                  type="button"
                  className="lodge-modal-close-btn"
                  onClick={() => setEnquiringHall(null)}
                  aria-label="Close dialog"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>

            <div className="lodge-modal-body">
              {enquirySuccess ? (
                <div style={{ textAlign: 'center', padding: '24px 12px' }}>
                  <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--text-primary)', marginBottom: '8px' }}>
                    Enquiry Submitted Successfully
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: '1.6', marginBottom: '16px' }}>
                    {enquirySuccess.message}
                  </p>
                  <div style={{ background: '#f8fafc', padding: '12px 20px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'inline-block', marginBottom: '20px' }}>
                    <span style={{ fontSize: '0.78rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block' }}>
                      Lead Reference Code
                    </span>
                    <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{enquirySuccess.reference}</strong>
                  </div>
                  <div>
                    <button
                      type="button"
                      className="lodge-btn-book"
                      style={{ padding: '10px 24px' }}
                      onClick={() => setEnquiringHall(null)}
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleEnquirySubmit} noValidate>
                  {enquiryFormErrors.submit && (
                    <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#fee2e2', color: '#b91c1c', fontSize: '0.85rem', marginBottom: '16px' }}>
                      {enquiryFormErrors.submit}
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '14px' }}>
                    {/* Name */}
                    <div className="lodge-field-group">
                      <label className="lodge-field-label">Your Name *</label>
                      <input
                        type="text"
                        className="lodge-field-input"
                        placeholder="e.g. Senthil Kumar"
                        value={enquiryFormData.customer_name}
                        onChange={(e) => {
                          setEnquiryFormData({ ...enquiryFormData, customer_name: e.target.value });
                          if (enquiryFormErrors.customer_name) setEnquiryFormErrors(prev => ({ ...prev, customer_name: undefined }));
                        }}
                      />
                      {enquiryFormErrors.customer_name && (
                        <span style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>{enquiryFormErrors.customer_name}</span>
                      )}
                    </div>

                    {/* Phone */}
                    <div className="lodge-field-group">
                      <label className="lodge-field-label">Phone Number *</label>
                      <input
                        type="tel"
                        className="lodge-field-input"
                        placeholder="e.g. 9876543210"
                        value={enquiryFormData.customer_phone}
                        onChange={(e) => {
                          setEnquiryFormData({ ...enquiryFormData, customer_phone: e.target.value });
                          if (enquiryFormErrors.customer_phone) setEnquiryFormErrors(prev => ({ ...prev, customer_phone: undefined }));
                        }}
                      />
                      {enquiryFormErrors.customer_phone && (
                        <span style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>{enquiryFormErrors.customer_phone}</span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '14px' }}>
                    {/* Email */}
                    <div className="lodge-field-group">
                      <label className="lodge-field-label">Email Address</label>
                      <input
                        type="email"
                        className="lodge-field-input"
                        placeholder="e.g. senthil@gmail.com"
                        value={enquiryFormData.customer_email}
                        onChange={(e) => setEnquiryFormData({ ...enquiryFormData, customer_email: e.target.value })}
                      />
                    </div>

                    {/* Event Type */}
                    <div className="lodge-field-group">
                      <label className="lodge-field-label">Event Type</label>
                      <Select
                        options={eventTypeOptions}
                        value={eventTypeOptions.find((o) => o.value === enquiryFormData.event_type) || eventTypeOptions[0]}
                        onChange={(opt) => setEnquiryFormData({ ...enquiryFormData, event_type: opt ? opt.value : 'Traditional Wedding' })}
                        isSearchable={false}
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '14px' }}>
                    {/* Date */}
                    <div className="lodge-field-group">
                      <label className="lodge-field-label">Preferred Date</label>
                      <DatePicker
                        className="lodge-field-input"
                        value={enquiryFormData.event_date}
                        onChange={(e) => setEnquiryFormData({ ...enquiryFormData, event_date: e.target.value })}
                        placeholder="Select Date"
                      />
                    </div>

                    {/* Session */}
                    <div className="lodge-field-group">
                      <label className="lodge-field-label">Time Slot</label>
                      <Select
                        options={timeSlotOptions}
                        value={timeSlotOptions.find((o) => o.value === enquiryFormData.event_time) || timeSlotOptions[0]}
                        onChange={(opt) => setEnquiryFormData({ ...enquiryFormData, event_time: opt ? opt.value : 'Morning (6 AM - 2 PM)' })}
                        isSearchable={false}
                        styles={reactSelectStyles}
                        className="react-select-container"
                        classNamePrefix="react-select"
                        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                      />
                    </div>

                    {/* Guests */}
                    <div className="lodge-field-group">
                      <label className="lodge-field-label">Expected Guests</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        className="lodge-field-input"
                        value={enquiryFormData.guest_count}
                        onChange={(e) => setEnquiryFormData({ ...enquiryFormData, guest_count: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Requirements Checkboxes */}
                  <div style={{ display: 'flex', gap: '20px', marginBottom: '14px', padding: '10px 0' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={enquiryFormData.food_required}
                        onChange={(e) => setEnquiryFormData({ ...enquiryFormData, food_required: e.target.checked })}
                      />
                      <span>Catering / Food Required</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={enquiryFormData.decoration_required}
                        onChange={(e) => setEnquiryFormData({ ...enquiryFormData, decoration_required: e.target.checked })}
                      />
                      <span>Decoration Required</span>
                    </label>
                  </div>

                  {/* Special Notes */}
                  <div className="lodge-field-group" style={{ marginBottom: '18px' }}>
                    <label className="lodge-field-label">Special Requirements / Notes</label>
                    <textarea
                      rows="2"
                      className="lodge-field-input"
                      placeholder="Additional details about your event..."
                      value={enquiryFormData.other_requirements}
                      onChange={(e) => setEnquiryFormData({ ...enquiryFormData, other_requirements: e.target.value })}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                    <button
                      type="button"
                      className="lodge-btn-view"
                      disabled={isSubmittingEnquiry}
                      onClick={() => setEnquiringHall(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="lodge-btn-book"
                      disabled={isSubmittingEnquiry}
                    >
                      {isSubmittingEnquiry ? 'Submitting...' : 'Submit Enquiry'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      <Footer onNavigate={onNavigate} />
    </>
  );
};

export default HallsPage;
