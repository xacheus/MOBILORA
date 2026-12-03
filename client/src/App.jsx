/* MOVENTRA route tree. */
import React from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { TopNav, BottomNav, Footer } from './components/Layout.jsx';
import { ToastHost, useAuth } from './store.jsx';
import { Spinner } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import Explore from './pages/Explore.jsx';
import TransportSearch from './pages/TransportSearch.jsx';
import VehicleDetail from './pages/VehicleDetail.jsx';
import PropertySearch from './pages/PropertySearch.jsx';
import PropertyDetail from './pages/PropertyDetail.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Bookings from './pages/Bookings.jsx';
import BookingDetail from './pages/BookingDetail.jsx';
import { ConversationList, Thread } from './pages/Messages.jsx';
import Favorites from './pages/Favorites.jsx';
import Profile from './pages/Profile.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Landlord from './pages/Landlord.jsx';
import Admin from './pages/Admin.jsx';
import Verification from './pages/Verification.jsx';

function Protected() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return <Outlet />;
}

function Shell() {
  return (
    <>
      <TopNav />
      <main style={{ minHeight: '60vh' }}><Outlet /></main>
      <Footer />
      <BottomNav />
      <ToastHost />
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="explore" element={<Explore />} />
        <Route path="transport" element={<TransportSearch />} />
        <Route path="transport/:id" element={<VehicleDetail />} />
        <Route path="properties" element={<PropertySearch />} />
        <Route path="properties/:id" element={<PropertyDetail />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />

        <Route element={<Protected />}>
          <Route path="bookings" element={<Bookings />} />
          <Route path="bookings/:id" element={<BookingDetail />} />
          <Route path="messages" element={<ConversationList />} />
          <Route path="messages/:id" element={<Thread />} />
          <Route path="favorites" element={<Favorites />} />
          <Route path="profile" element={<Profile />} />
          <Route path="dashboard/*" element={<Dashboard />} />
          <Route path="landlord" element={<Landlord />} />
          <Route path="verification" element={<Verification />} />
          <Route path="admin" element={<Admin />} />
        </Route>

        <Route path="*" element={<div className="wrap center" style={{ padding: 80 }}><h1>Page not found</h1><p className="muted">The page you're looking for doesn't exist.</p></div>} />
      </Route>
    </Routes>
  );
}