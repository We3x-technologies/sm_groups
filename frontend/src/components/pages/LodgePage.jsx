import { useState, useEffect } from 'react';
import Header from '../Header';
import Footer from '../Footer';
import { roomApi } from '../../services/api';
import serviceLodge from '../../assets/images/service-lodge.jpg';

// Amenity Icon Mapper
const getAmenityIcon = (iconName, amenityName = '') => {
  const key = String(iconName || amenityName || '').toLowerCase();
  if (key.includes('wifi')) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.55a11 11 0 0 1 14.08 0" /><path d="M1.42 9a16 16 0 0 1 21.16 0" /><path d="M8.53 16.11a6 6 0 0 1 6.95 0" /><line x1="12" y1="20" x2="12.01" y2="20" />
      </svg>
    );
  }
  if (key.includes('ac') || key.includes('air') || key.includes('condition')) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </svg>
    );
  }
  if (key.includes('tv') || key.includes('television')) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="7" width="20" height="15" rx="2" ry="2" /><polyline points="17 2 12 7 7 2" />
      </svg>
    );
  }
  if (key.includes('hot') || key.includes('water') || key.includes('geyser')) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
      </svg>
    );
  }
  if (key.includes('parking') || key.includes('car')) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="4" /><path d="M9 17V7h4a3 3 0 0 1 0 6H9" />
      </svg>
    );
  }
  if (key.includes('power') || key.includes('backup') || key.includes('generator')) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
};

// Image URL Resolver - dynamic across localhost and live production
const resolveRoomImgUrl = (img) => {
  if (!img) return null;
  const cleanBase = (import.meta.env?.VITE_ASSET_BASE_URL?.trim() || (import.meta.env?.DEV ? 'http://localhost/sm_groups/backend' : '/backend')).replace(/\/+$/, '');
  if (typeof img === 'string') {
    if (img.startsWith('http') || img.startsWith('blob:') || img.startsWith('data:')) return img;
    return `${cleanBase}/${img.replace(/^\/+/, '')}`;
  }
  if (img.url && (img.url.startsWith('http') || img.url.startsWith('blob:') || img.url.startsWith('data:'))) return img.url;
  if (img.image_path) {
    if (img.image_path.startsWith('http') || img.image_path.startsWith('blob:') || img.image_path.startsWith('data:')) return img.image_path;
    return `${cleanBase}/${img.image_path.replace(/^\/+/, '')}`;
  }
  if (img.url) {
    return `${cleanBase}/${img.url.replace(/^\/+/, '')}`;
  }
  return null;
};

// Helper to reliably extract array of rooms from various backend response shapes
const extractRoomsArray = (res) => {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.data)) return res.data;
  if (Array.isArray(res.data?.data?.rooms)) return res.data.data.rooms;
  if (Array.isArray(res.data?.rooms)) return res.data.rooms;
  if (Array.isArray(res.data?.data)) return res.data.data;
  if (res.data?.data && typeof res.data.data === 'object' && (res.data.data.room_id || res.data.data.id)) {
    return [res.data.data];
  }
  return [];
};

const LodgePage = ({ onNavigate }) => {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    const loadRooms = async () => {
      try {
        const firstPage = await roomApi.list('limit=100&page=1');
        if (!firstPage.success) {
          throw new Error(firstPage.error || 'Failed to load rooms.');
        }

        const pagination = firstPage.data?.data?.pagination;
        const totalPages = Number(pagination?.total_pages || 1);
        if (!Number.isInteger(totalPages) || totalPages < 1) {
          throw new Error('The room list returned invalid pagination data.');
        }

        const pageRequests = [];
        for (let page = 2; page <= totalPages; page += 1) {
          pageRequests.push(roomApi.list(`limit=100&page=${page}`));
        }

        const additionalPages = await Promise.all(pageRequests);
        const failedPage = additionalPages.find((response) => !response.success);
        if (failedPage) {
          throw new Error(failedPage.error || 'Failed to load all rooms.');
        }

        if (isCurrent) {
          setRooms([
            ...extractRoomsArray(firstPage),
            ...additionalPages.flatMap(extractRoomsArray),
          ]);
        }
      } catch (err) {
        if (isCurrent) {
          setError(err.message || 'Failed to load rooms.');
          setRooms([]);
        }
      } finally {
        if (isCurrent) setLoading(false);
      }
    };

    loadRooms();
    return () => {
      isCurrent = false;
    };
  }, [reloadKey]);

  const handleNavigateDetails = (roomId) => {
    onNavigate(`/lodge/${roomId}`);
  };

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    setReloadKey((key) => key + 1);
  };

  return (
    <>
      <Header onNavigate={onNavigate} currentPage="/lodge" />

      <main>
        {/* Hero Section */}
        <div className="page-hero page-hero--service page-hero--lodge">
          <img src={serviceLodge} alt="SM Lodge Accommodation" className="page-hero__bg-img" />
          <div className="page-hero__overlay" />
          <div className="page-hero__content">
            <span className="page-hero__badge">Online Room Booking</span>
            <h1 className="page-hero__title">SM Lodge & Luxury Suites</h1>
            <p className="page-hero__desc">
              Hygienic, comfortable guest suites and AC luxury rooms conveniently located right beside our grand marriage venues.
            </p>
          </div>
        </div>

        <div className="service-page lodge-page">
          <div className="service-page__container">

            <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
              Explore all our active rooms. Availability is checked after you choose dates on the booking page.
            </p>

            {/* Error banner */}
            {error && (
              <div style={{ padding: '12px 18px', borderRadius: '10px', background: '#fee2e2', color: '#b91c1c', fontSize: '0.88rem', marginBottom: '20px' }}>
                <span>{error}</span>
              </div>
            )}

            {/* Room Listing Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h2 className="service-page__heading" style={{ margin: 0 }}>
                All Guest Rooms & Suites
              </h2>
              {!loading && (
                <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#854d0e', background: '#ffffff', padding: '4px 12px', borderRadius: '20px', border: '1px solid #fef08a', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                  {rooms.length} {rooms.length === 1 ? 'Room' : 'Rooms'} Listed
                </span>
              )}
            </div>

            {/* Loading Skeleton */}
            {loading && (
              <div className="lodge-rooms-grid">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="lodge-card-skeleton">
                    <div className="lodge-skeleton-img" />
                    <div className="lodge-skeleton-body">
                      <div className="lodge-skeleton-line" style={{ width: '40%' }} />
                      <div className="lodge-skeleton-line" style={{ width: '80%', height: '22px' }} />
                      <div className="lodge-skeleton-line" style={{ width: '60%' }} />
                      <div className="lodge-skeleton-line" style={{ width: '100%', height: '36px', marginTop: 'auto' }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Empty State */}
            {!loading && rooms.length === 0 && (
              <div className="dashboard-empty-state" style={{ background: '#ffffff', borderRadius: '18px', border: '1px solid rgba(212, 160, 23, 0.2)' }}>
                <div className="dashboard-empty-state__icon-wrap">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9" />
                  </svg>
                </div>
                <h3 className="dashboard-empty-state__title">No Rooms to Display</h3>
                <p className="dashboard-empty-state__desc">
                  There are no active rooms available to display right now. Please check back soon.
                </p>
                <button type="button" className="service-page__cta-btn" onClick={handleRetry}>
                  Try Again
                </button>
              </div>
            )}

            {/* Room Cards Grid */}
            {!loading && rooms.length > 0 && (
              <div className="lodge-rooms-grid">
                {rooms.map((room) => {
                  const roomId = room.id || room.room_id;
                  const firstImg = Array.isArray(room.images) && room.images.length > 0 ? room.images[0] : room.image_path;
                  const imgUrl = resolveRoomImgUrl(firstImg);
                  const listedPricePerNight = Number(room.price_per_night ?? 0);
                  const pricePerNight = Number(room.pricing?.final_price_per_night ?? listedPricePerNight);
                  const validPrice = !isNaN(pricePerNight) ? pricePerNight : 0;
                  const grossPricePerNight = Number(room.pricing?.gross_price_per_night ?? listedPricePerNight);
                  const discountPerNight = Number(room.pricing?.discount_amount_per_night ?? 0);
                  const bedConfiguration = Array.isArray(room.bed_types) && room.bed_types.length > 0
                    ? room.bed_types.join(' + ')
                    : `${room.bed_count} ${room.bed_type || 'Bed(s)'}`;
                  return (
                    <div key={roomId} className="lodge-room-card" id={`room-card-${roomId}`}>
                      {/* Image or Clean No-Photo State */}
                      <div className="lodge-room-img-container">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={room.name || `Room ${room.room_number}`}
                            className="lodge-room-img"
                            loading="lazy"
                          />
                        ) : (
                          <div className="dynamic-card-no-img">
                            <div className="dynamic-card-no-img__icon">
                              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9" />
                              </svg>
                            </div>
                            <span className="dynamic-card-no-img__title">{room.name || `Room #${room.room_number}`}</span>
                            <span className="dynamic-card-no-img__tag">{room.room_type?.name || 'SM Lodge'}</span>
                          </div>
                        )}
                        <span className="lodge-room-type-tag">
                          {room.room_type?.name || 'Standard Room'}
                        </span>
                      </div>

                      {/* Content */}
                      <div className="lodge-room-content">
                        <div className="lodge-room-header">
                          <h3 className="lodge-room-name">{room.name || `Room #${room.room_number}`}</h3>
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Room #{room.room_number}
                          </span>
                        </div>

                        {/* Capacity & Beds Info */}
                        <div style={{ display: 'flex', gap: '12px', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                            </svg>
                            Up to {room.guest_capacity} Guests
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9" />
                            </svg>
                            {bedConfiguration}
                          </span>
                        </div>

                        {/* Amenities Chips */}
                        {Array.isArray(room.amenities) && room.amenities.length > 0 && (
                          <div className="lodge-room-amenities-row">
                            {room.amenities.filter(Boolean).slice(0, 3).map((amenity, idx) => {
                              const name = typeof amenity === 'string' ? amenity : (amenity.name || '');
                              const icon = typeof amenity === 'object' && amenity ? (amenity.icon || '') : '';
                              if (!name && !icon) return null;
                              return (
                                <span key={idx} className="lodge-room-amenity-chip">
                                  {getAmenityIcon(icon, name)}
                                  <span>{name || 'Amenity'}</span>
                                </span>
                              );
                            })}
                            {room.amenities.length > 3 && (
                              <span className="lodge-room-amenity-chip lodge-room-amenity-chip--more">
                                +{room.amenities.length - 3}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Footer: Price + Actions */}
                        <div className="lodge-room-footer">
                          <div className="lodge-room-price-block">
                            <div className="lodge-room-price-val">
                              ₹{validPrice.toLocaleString('en-IN')}
                              <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)' }}>/night</span>
                            </div>
                            {discountPerNight > 0 && (
                              <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                                <span style={{ textDecoration: 'line-through' }}>₹{grossPricePerNight.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                                {' '}save ₹{discountPerNight.toLocaleString('en-IN', { maximumFractionDigits: 2 })} · GST included
                              </div>
                            )}
                          </div>

                          <div className="lodge-room-actions">
                            <button
                              type="button"
                              className="lodge-btn-view"
                              onClick={() => handleNavigateDetails(roomId)}
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              className="lodge-btn-book"
                              onClick={() => handleNavigateDetails(roomId)}
                            >
                              Book Now
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer onNavigate={onNavigate} />
    </>
  );
};

export default LodgePage;