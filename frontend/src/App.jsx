import { useState, useEffect, useCallback } from 'react'
import Header from './components/Header'
import HeroSection from './components/HeroSection'
import AboutSection from './components/AboutSection'
import ServicesSection from './components/ServicesSection'
import Footer from './components/Footer'
import LoginPage from './components/LoginPage'
import RegisterPage from './components/RegisterPage'
import DashboardLayout from './partials/Layout'
import AdminDashboard from './components/AdminDashboard'
import RoomTypesModule from './components/RoomTypesModule'
import RoomsModule from './components/RoomsModule'
import HallTypesModule from './components/HallTypesModule'
import HallsModule from './components/HallsModule'
import HallFacilitiesModule from './components/HallFacilitiesModule'
import AmenitiesModule from './components/AmenitiesModule'
import FoodModule from './components/FoodModule'
import DiningModule from './components/DiningModule'
import CateringModule from './components/CateringModule'
import BookingsModule from './components/BookingsModule'
import RoomCalendarModule from './components/RoomCalendarModule'
import GlobalLeadsModule from './components/GlobalLeadsModule'
import NotificationsModule from './components/NotificationsModule'
import ReportsModule from './components/ReportsModule'
import PaymentsModule from './components/PaymentsModule'
import StaffModule from './components/StaffModule'
import { isRoleAuthenticated, getAuthSession } from './services/Utils'

// Page components
import AboutPage from './components/pages/AboutPage'
import HallsPage from './components/pages/HallsPage'
import HallDetailsPage from './components/pages/HallDetailsPage'
import MahalPage from './components/pages/MahalPage'
import EventHallPage from './components/pages/EventHallPage'
import CateringPage from './components/pages/CateringPage'
import CateringDetailsPage from './components/pages/CateringDetailsPage'
import RestaurantPage from './components/pages/RestaurantPage'
import RestaurantDetailsPage from './components/pages/RestaurantDetailsPage'
import LodgePage from './components/pages/LodgePage'
import RoomDetailsPage from './components/pages/RoomDetailsPage'
import GalleryPage from './components/pages/GalleryPage'
import FacilitiesPage from './components/pages/FacilitiesPage'
import ContactPage from './components/pages/ContactPage'
import ProfilePage from './components/pages/ProfilePage'
import MyBookingsPage from './components/pages/MyBookingsPage'

const KNOWN_ROUTES = [
  '/login', '/register', '/profile', '/account', '/my-bookings', '/my-reservations', '/dashboard', '/dashboard/profile', '/dashboard/account', '/dashboard/room-types', '/dashboard/rooms', '/dashboard/hall-types', '/dashboard/halls', '/dashboard/hall-facilities', '/dashboard/amenities', '/dashboard/food', '/dashboard/dining', '/dashboard/catering', '/dashboard/bookings', '/dashboard/room-calendar', '/dashboard/payments', '/dashboard/payment', '/payments', '/payment', '/dashboard/leads', '/dashboard/global-leads', '/dashboard/notifications', '/dashboard/reports', '/dashboard/report', '/reports', '/report', '/dashboard/staff', '/staff',
  '/about', '/halls', '/catering', '/restaurant', '/lodge', '/gallery', '/facilities', '/contact',
  '/services', '/services/halls', '/services/mahal', '/services/event-hall', '/services/catering', '/services/restaurant', '/services/lodge',
];

const normalizeRoutePath = (path) => {
  if (!path || typeof path !== 'string') return '/';
  const clean = path.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  return clean;
};

const isRecognizedRoute = (rawPath) => {
  const path = normalizeRoutePath(rawPath);
  if (KNOWN_ROUTES.some((r) => path === r || path.startsWith('/dashboard'))) return true;
  if (path.startsWith('/halls/') || path.startsWith('/hall/')) return true;
  if (path.startsWith('/catering/') || path.startsWith('/services/catering/')) return true;
  if (path.startsWith('/restaurant/') || path.startsWith('/services/restaurant/') || path.startsWith('/dining/')) return true;
  if (path.startsWith('/lodge/') || path.startsWith('/rooms/') || path.startsWith('/room/')) return true;
  return false;
};

function App() {
  const [currentPath, setCurrentPath] = useState(() => {
    const path = window.location.pathname;
    if (isRecognizedRoute(path)) {
      return `${normalizeRoutePath(path)}${window.location.search || ''}`;
    }
    return '/';
  });

  const navigate = useCallback((path) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (isRecognizedRoute(path)) {
        setCurrentPath(`${normalizeRoutePath(path)}${window.location.search || ''}`);
      } else {
        setCurrentPath('/');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const cleanPath = normalizeRoutePath(currentPath);

  // Dynamic Page Title
  useEffect(() => {
    const titles = {
      '/': 'SM Lodge & SM Mahal — Premium Event Venues & Celebrations',
      '/lodge': 'SM Lodge & Luxury Suites — SM Lodge & SM Mahal',
      '/services/lodge': 'SM Lodge & Luxury Suites — SM Lodge & SM Mahal',
      '/halls': 'Convention & Wedding Halls — SM Lodge & SM Mahal',
      '/services/halls': 'Convention & Wedding Halls — SM Lodge & SM Mahal',
      '/catering': 'Catering Services & Menus — SM Lodge & SM Mahal',
      '/services/catering': 'Catering Services & Menus — SM Lodge & SM Mahal',
      '/restaurant': 'Restaurant & Dining Packages — SM Lodge & SM Mahal',
      '/services/restaurant': 'Restaurant & Dining Packages — SM Lodge & SM Mahal',
      '/about': 'About Us — SM Lodge & SM Mahal',
      '/gallery': 'Photo Gallery — SM Lodge & SM Mahal',
      '/facilities': 'Facilities & Amenities — SM Lodge & SM Mahal',
      '/contact': 'Contact Us — SM Lodge & SM Mahal',
      '/login': 'Login — SM Lodge & SM Mahal',
      '/register': 'Create Account — SM Lodge & SM Mahal',
      '/profile': 'My Profile — SM Lodge & SM Mahal',
      '/account': 'My Account — SM Lodge & SM Mahal',
      '/my-bookings': 'My Reservations — SM Lodge & SM Mahal',
      '/my-reservations': 'My Reservations — SM Lodge & SM Mahal',
    };
    if (cleanPath.startsWith('/dashboard')) {
      document.title = 'Admin Dashboard — SM Lodge & SM Mahal';
    } else if (cleanPath.startsWith('/lodge/') || cleanPath.startsWith('/rooms/') || cleanPath.startsWith('/room/')) {
      document.title = 'Room Details — SM Lodge & SM Mahal';
    } else if (cleanPath.startsWith('/halls/') || cleanPath.startsWith('/hall/')) {
      document.title = 'Hall Details — SM Lodge & SM Mahal';
    } else if (cleanPath.startsWith('/catering/')) {
      document.title = 'Catering Package — SM Lodge & SM Mahal';
    } else if (cleanPath.startsWith('/restaurant/')) {
      document.title = 'Dining Details — SM Lodge & SM Mahal';
    } else {
      document.title = titles[cleanPath] || 'SM Lodge & SM Mahal — Premium Event Venues & Celebrations';
    }
  }, [cleanPath]);

  // Auth pages (unchanged)
  if (cleanPath === '/login') return <LoginPage onNavigate={navigate} />;
  if (cleanPath === '/register') return <RegisterPage onNavigate={navigate} />;

  // Profile & Account Page (Protected Route for Customer, Staff, Admin)
  if (cleanPath === '/profile' || cleanPath === '/account') {
    if (!isRoleAuthenticated('customer') && !isRoleAuthenticated('admin') && !isRoleAuthenticated('staff')) {
      return <LoginPage onNavigate={navigate} />;
    }
    return <ProfilePage onNavigate={navigate} />;
  }

  // Customer My Bookings Page (Protected Customer Route)
  if (cleanPath === '/my-bookings' || cleanPath === '/my-reservations' || cleanPath === '/bookings') {
    if (!isRoleAuthenticated('customer')) {
      return <LoginPage onNavigate={navigate} />;
    }
    return <MyBookingsPage onNavigate={navigate} />;
  }

  // Standalone /reports redirect support
  if (cleanPath === '/reports' || cleanPath === '/report') {
    if (!isRoleAuthenticated('admin')) {
      return <LoginPage onNavigate={navigate} />;
    }
    return (
      <DashboardLayout onNavigate={navigate} activePath="/dashboard/reports">
        <ReportsModule onNavigate={navigate} />
      </DashboardLayout>
    );
  }

  // Standalone /payments redirect support
  if (cleanPath === '/payments' || cleanPath === '/payment') {
    if (!isRoleAuthenticated('admin')) {
      return <LoginPage onNavigate={navigate} />;
    }
    return (
      <DashboardLayout onNavigate={navigate} activePath="/dashboard/payments">
        <PaymentsModule onNavigate={navigate} />
      </DashboardLayout>
    );
  }

  // Dashboard modules (Protected Admin Routes)
  if (cleanPath === '/dashboard' || cleanPath.startsWith('/dashboard')) {
    if (!isRoleAuthenticated('admin')) {
      return <LoginPage onNavigate={navigate} />;
    }
    const dashboardCleanPath = cleanPath;
    const urlParams = new URLSearchParams(currentPath.includes('?') ? currentPath.split('?')[1] : window.location.search);
    const subTab = urlParams.get('tab');

    let dashboardContent = <AdminDashboard onNavigate={navigate} />;
    if (cleanPath === '/dashboard/room-types') {
      dashboardContent = <RoomTypesModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/rooms') {
      dashboardContent = <RoomsModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/hall-types') {
      dashboardContent = <HallTypesModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/halls') {
      dashboardContent = <HallsModule onNavigate={navigate} initialTab={subTab} />;
    } else if (cleanPath === '/dashboard/hall-facilities') {
      dashboardContent = <HallFacilitiesModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/amenities') {
      dashboardContent = <AmenitiesModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/food') {
      dashboardContent = <FoodModule onNavigate={navigate} initialTab={subTab} />;
    } else if (cleanPath === '/dashboard/dining') {
      dashboardContent = <DiningModule onNavigate={navigate} initialTab={subTab} />;
    } else if (cleanPath === '/dashboard/catering') {
      dashboardContent = <CateringModule onNavigate={navigate} initialTab={subTab} />;
    } else if (cleanPath === '/dashboard/bookings') {
      const adminSession = getAuthSession('admin');
      if (subTab === 'calendar' && adminSession?.user?.role !== 'staff') {
        dashboardContent = <RoomCalendarModule onNavigate={navigate} />;
      } else {
        dashboardContent = <BookingsModule onNavigate={navigate} />;
      }
    } else if (cleanPath === '/dashboard/room-calendar') {
      const adminSession = getAuthSession('admin');
      if (adminSession?.user?.role === 'staff') {
        dashboardContent = <BookingsModule onNavigate={navigate} />;
      } else {
        dashboardContent = <RoomCalendarModule onNavigate={navigate} />;
      }
    } else if (
      cleanPath === '/dashboard/payments' ||
      cleanPath === '/dashboard/payment' ||
      cleanPath.startsWith('/dashboard/payments') ||
      cleanPath.startsWith('/dashboard/payment')
    ) {
      dashboardContent = <PaymentsModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/leads' || cleanPath === '/dashboard/global-leads') {
      dashboardContent = <GlobalLeadsModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/notifications') {
      dashboardContent = <NotificationsModule onNavigate={navigate} />;
    } else if (
      cleanPath === '/dashboard/reports' ||
      cleanPath === '/dashboard/report' ||
      cleanPath.startsWith('/dashboard/reports') ||
      cleanPath.startsWith('/dashboard/report')
    ) {
      dashboardContent = <ReportsModule onNavigate={navigate} />;
    } else if (cleanPath === '/dashboard/profile' || cleanPath === '/dashboard/account') {
      dashboardContent = <ProfilePage onNavigate={navigate} isDashboardView={true} />;
    } else if (
      cleanPath === '/dashboard/staff' ||
      cleanPath === '/staff' ||
      cleanPath.startsWith('/dashboard/staff')
    ) {
      const adminSession = getAuthSession('admin');
      if (adminSession?.user?.role === 'staff') {
        dashboardContent = <AdminDashboard onNavigate={navigate} />;
      } else {
        dashboardContent = <StaffModule onNavigate={navigate} />;
      }
    }

    return (
      <DashboardLayout onNavigate={navigate} activePath={subTab ? `${cleanPath}?tab=${subTab}` : cleanPath}>
        {dashboardContent}
      </DashboardLayout>
    );
  }

  // Hall Details Dedicated Page
  if (cleanPath.startsWith('/halls/') || cleanPath.startsWith('/hall/')) {
    const parts = cleanPath.split('/');
    const hallId = parts[parts.length - 1];
    if (hallId && !isNaN(Number(hallId))) {
      return <HallDetailsPage hallId={Number(hallId)} onNavigate={navigate} />;
    }
  }

  // Catering Details Dedicated Page
  if (cleanPath.startsWith('/catering/') || cleanPath.startsWith('/services/catering/')) {
    const parts = cleanPath.split('/');
    const packageId = parts[parts.length - 1];
    if (packageId && !isNaN(Number(packageId))) {
      return <CateringDetailsPage packageId={Number(packageId)} onNavigate={navigate} />;
    }
  }

  // Restaurant & Dining Details Dedicated Page
  if (cleanPath.startsWith('/restaurant/') || cleanPath.startsWith('/services/restaurant/') || cleanPath.startsWith('/dining/')) {
    const parts = cleanPath.split('/');
    const packageId = parts[parts.length - 1];
    if (packageId && !isNaN(Number(packageId))) {
      return <RestaurantDetailsPage packageId={Number(packageId)} onNavigate={navigate} />;
    }
  }

  // Room Details Dedicated Page
  if (cleanPath.startsWith('/lodge/') || cleanPath.startsWith('/rooms/') || cleanPath.startsWith('/room/')) {
    const parts = cleanPath.split('/');
    const roomId = parts[parts.length - 1];
    if (roomId && !isNaN(Number(roomId))) {
      return <RoomDetailsPage roomId={Number(roomId)} onNavigate={navigate} />;
    }
  }

  // Service routes (Reusing existing header navigation pages as single source of truth)
  if (
    cleanPath === '/halls' ||
    cleanPath === '/services' ||
    cleanPath === '/services/halls' ||
    cleanPath === '/services/mahal' ||
    cleanPath === '/services/event-hall'
  ) {
    return <HallsPage onNavigate={navigate} />;
  }
  if (cleanPath === '/catering' || cleanPath === '/services/catering') return <CateringPage onNavigate={navigate} />;
  if (cleanPath === '/lodge' || cleanPath === '/services/lodge') return <LodgePage onNavigate={navigate} />;
  if (cleanPath === '/restaurant' || cleanPath === '/services/restaurant') return <RestaurantPage onNavigate={navigate} />;

  // Standalone pages
  if (cleanPath === '/about') return <AboutPage onNavigate={navigate} />;
  if (cleanPath === '/gallery') return <GalleryPage onNavigate={navigate} />;
  if (cleanPath === '/facilities') return <FacilitiesPage onNavigate={navigate} />;
  if (cleanPath === '/contact') return <ContactPage onNavigate={navigate} />;

  // Home page (slimmed down)
  return (
    <>
      <Header onNavigate={navigate} currentPage="/" />
      <main>
        <HeroSection onNavigate={navigate} />
        <AboutSection />
        <ServicesSection onNavigate={navigate} />
      </main>
      <Footer onNavigate={navigate} />
    </>
  );
}

export default App;
