import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  apiFetch,
  ReverseGeocodeResult,
  SavedAddress,
  ServiceabilityResult,
} from '../services/api';
import { DeliveryMap } from './DeliveryMap';
import './Modals.css';

export const GlobalModals: React.FC = () => {
  const {
    isLocationModalOpen,
    setLocationModalOpen,
    location,
    setLocation,
    isAuthModalOpen,
    setAuthModalOpen,
    user,
    loginWithPassword,
    registerAccount,
    signOut,
  } = useApp();

  // Location modal state
  const [locTab, setLocTab] = useState<'gps' | 'saved'>('gps');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [detectingGps, setDetectingGps] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [locError, setLocError] = useState('');
  const [serviceability, setServiceability] = useState<ServiceabilityResult | null>(null);
  const [showManualForm, setShowManualForm] = useState(false);

  const [draftAddr, setDraftAddr] = useState({
    houseNo: location.houseNo || '',
    street: location.street || '',
    area: location.area || '',
    city: location.city || '',
    state: location.state || '',
    pincode: location.pincode || '',
    latitude: location.latitude ?? (null as number | null),
    longitude: location.longitude ?? (null as number | null),
    addressType: (location.addressType || 'Home') as 'Home' | 'Work' | 'Other',
    deliveryInstructions: location.deliveryInstructions || '',
  });
  const [savingLoc, setSavingLoc] = useState(false);

  // Auth modal state
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [authInfo, setAuthInfo] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isLocationModalOpen) return;
    setLocError('');
    if (user) {
      apiFetch<{ addresses: SavedAddress[] }>('/api/account/addresses')
        .then((res) => setSavedAddresses(res.addresses))
        .catch(() => {});
    } else {
      setSavedAddresses([]);
    }
  }, [isLocationModalOpen, user]);

  const reverseGeocodeAndCheck = async (lat: number, lng: number) => {
    setGeocoding(true);
    setLocError('');
    try {
      const res = await apiFetch<ReverseGeocodeResult>(
        `/api/location/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
      );
      setDraftAddr((prev) => ({
        ...prev,
        houseNo: res.address.houseNo || prev.houseNo,
        street: res.address.street || '',
        area: res.address.area || res.address.line1 || '',
        city: res.address.city || '',
        state: res.address.state || '',
        pincode: res.address.pincode || '',
        latitude: res.address.latitude,
        longitude: res.address.longitude,
      }));
      setServiceability(res.serviceability);
      setShowManualForm(true);
    } catch (error) {
      setDraftAddr((prev) => ({
        ...prev,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
      }));
      setShowManualForm(true);
      setLocError(
        error instanceof Error
          ? error.message
          : 'Could not convert GPS coordinates to an address. Please enter your address manually.'
      );
    } finally {
      setGeocoding(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocError('Geolocation is not supported by your browser. Please enter your address manually.');
      setShowManualForm(true);
      return;
    }

    setDetectingGps(true);
    setLocError('');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setDetectingGps(false);
        await reverseGeocodeAndCheck(position.coords.latitude, position.coords.longitude);
      },
      (geoErr) => {
        setDetectingGps(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setLocError(
            'Location permission was denied. Please allow location access in your browser or enter your address manually.'
          );
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setLocError(
            'GPS coordinates are currently unavailable. Please try again or enter your address manually.'
          );
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setLocError('Location detection timed out. Please try again.');
        } else {
          setLocError('Unable to detect your location. Please enter your address manually.');
        }
        setShowManualForm(true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleCheckManualServiceability = async () => {
    setLocError('');
    if (!draftAddr.city.trim() || !/^\d{6}$/.test(draftAddr.pincode.trim())) {
      setLocError('Please enter a valid city and 6-digit PIN code to check delivery availability.');
      return null;
    }
    try {
      const res = await apiFetch<ServiceabilityResult>('/api/location/check-serviceability', {
        method: 'POST',
        body: JSON.stringify({
          lat: draftAddr.latitude,
          lng: draftAddr.longitude,
          city: draftAddr.city.trim(),
          pincode: draftAddr.pincode.trim(),
        }),
      });
      setServiceability(res);
      return res;
    } catch (error) {
      setLocError(error instanceof Error ? error.message : 'Unable to check delivery availability.');
      return null;
    }
  };

  const handleConfirmLocation = async () => {
    setLocError('');
    const line1 = [draftAddr.houseNo.trim(), draftAddr.street.trim()]
      .filter(Boolean)
      .join(', ') || draftAddr.area.trim();

    if (line1.length < 3 || draftAddr.city.trim().length < 2 || !/^\d{6}$/.test(draftAddr.pincode.trim())) {
      setLocError('Please ensure street/area, city, and a valid 6-digit PIN code are filled in.');
      return;
    }

    setSavingLoc(true);
    try {
      let check = serviceability;
      if (!check) {
        check = await handleCheckManualServiceability();
      }
      if (!check) {
        setSavingLoc(false);
        return;
      }

      const displayArea = [draftAddr.area.trim() || line1, draftAddr.pincode.trim()]
        .filter(Boolean)
        .join(', ');

      let savedId: string | undefined;
      if (user && check.serviceable) {
        try {
          const saved = await apiFetch<{ address: SavedAddress }>('/api/account/addresses', {
            method: 'POST',
            body: JSON.stringify({
              label: draftAddr.addressType,
              addressType: draftAddr.addressType,
              recipientName: user.name,
              phone: user.phone || '9999999999',
              houseNo: draftAddr.houseNo.trim(),
              street: draftAddr.street.trim(),
              area: draftAddr.area.trim(),
              line1,
              line2: draftAddr.area.trim(),
              city: draftAddr.city.trim(),
              state: draftAddr.state.trim() || 'Karnataka',
              pincode: draftAddr.pincode.trim(),
              latitude: draftAddr.latitude,
              longitude: draftAddr.longitude,
              deliveryInstructions: draftAddr.deliveryInstructions.trim(),
              isDefault: true,
            }),
          });
          savedId = saved.address.id;
        } catch {
          // If phone missing on user profile or validation differs, still confirm session location
        }
      }

      setLocation({
        id: check.nearestStore?.id || 'custom',
        city: draftAddr.city.trim(),
        area: displayArea,
        houseNo: draftAddr.houseNo.trim(),
        street: draftAddr.street.trim(),
        line1,
        state: draftAddr.state.trim(),
        pincode: draftAddr.pincode.trim(),
        latitude: draftAddr.latitude,
        longitude: draftAddr.longitude,
        addressType: draftAddr.addressType,
        deliveryInstructions: draftAddr.deliveryInstructions.trim(),
        serviceable: check.serviceable,
        distanceKm: check.distanceKm,
        nearestStoreName: check.nearestStore?.name || null,
        estimatedMins: check.estimatedMins,
        isConfirmed: true,
        savedAddressId: savedId,
      });
      setLocationModalOpen(false);
    } finally {
      setSavingLoc(false);
    }
  };

  const handleSelectSavedAddress = async (addr: SavedAddress) => {
    setLocError('');
    const check = await apiFetch<ServiceabilityResult>('/api/location/check-serviceability', {
      method: 'POST',
      body: JSON.stringify({
        lat: addr.latitude ?? null,
        lng: addr.longitude ?? null,
        city: addr.city,
        pincode: addr.pincode,
      }),
    }).catch(() => null);

    setLocation({
      id: check?.nearestStore?.id || 'saved',
      city: addr.city,
      area: [addr.area || addr.line1, addr.pincode].filter(Boolean).join(', '),
      houseNo: addr.houseNo || '',
      street: addr.street || '',
      line1: addr.line1,
      state: addr.state,
      pincode: addr.pincode,
      latitude: addr.latitude ?? null,
      longitude: addr.longitude ?? null,
      addressType: addr.addressType || 'Home',
      deliveryInstructions: addr.deliveryInstructions || '',
      serviceable: check ? check.serviceable : true,
      distanceKm: check?.distanceKm ?? null,
      nearestStoreName: check?.nearestStore?.name ?? null,
      estimatedMins: check?.estimatedMins ?? 15,
      isConfirmed: true,
      savedAddressId: addr.id,
    });
    setLocationModalOpen(false);
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr('');
    setAuthInfo('');
    setBusy(true);
    try {
      if (authMode === 'forgot') {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
          throw new Error('Please enter your registered email address.');
        }
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim() }),
        });
        setAuthInfo(res.message);
      } else if (authMode === 'login') {
        if (!identifier.trim() || !password) {
          throw new Error('Please enter your email/phone and password.');
        }
        await loginWithPassword(identifier.trim(), password);
      } else {
        if (name.trim().length < 2) throw new Error('Please enter your full name.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
          throw new Error('Please enter a valid email address.');
        }
        if (!/^\d{10}$/.test(phone.trim())) {
          throw new Error('Please enter a valid 10-digit mobile number.');
        }
        if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
          throw new Error(
            'Password must be at least 8 characters and include a letter and a number.'
          );
        }
        await registerAccount({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
        });
      }
      setPassword('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {isLocationModalOpen && (
        <div className="modal-backdrop" onClick={() => setLocationModalOpen(false)}>
          <div className="bb-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bb-modal__head">
              <div>
                <h3>Select delivery location</h3>
                <p>Detect your live GPS location or choose a saved delivery address</p>
              </div>
              <button
                type="button"
                className="bb-modal__close"
                onClick={() => setLocationModalOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {user && savedAddresses.length > 0 && (
              <div className="dk-loc-tabs">
                <button
                  type="button"
                  className={`dk-loc-tab ${locTab === 'gps' ? 'is-active' : ''}`}
                  onClick={() => setLocTab('gps')}
                >
                  Detect / Enter Address
                </button>
                <button
                  type="button"
                  className={`dk-loc-tab ${locTab === 'saved' ? 'is-active' : ''}`}
                  onClick={() => setLocTab('saved')}
                >
                  Saved Addresses ({savedAddresses.length})
                </button>
              </div>
            )}

            {locTab === 'saved' && user ? (
              <div className="bb-loc-list">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    className={`bb-loc-row ${
                      location.savedAddressId === addr.id ? 'is-selected' : ''
                    }`}
                    onClick={() => handleSelectSavedAddress(addr)}
                  >
                    <MapPin size={17} />
                    <div>
                      <strong>
                        {addr.addressType || addr.label} — {addr.recipientName}
                      </strong>
                      <span>
                        {addr.line1}, {addr.city} - {addr.pincode}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="dk-gps-btn"
                  onClick={handleUseCurrentLocation}
                  disabled={detectingGps || geocoding}
                >
                  {detectingGps || geocoding ? (
                    <>
                      <Loader2 size={17} className="dk-spin" />
                      {detectingGps ? 'Detecting GPS location...' : 'Resolving address...'}
                    </>
                  ) : (
                    <>
                      <LocateFixed size={17} />
                      Use My Current Location
                    </>
                  )}
                </button>

                {locError && (
                  <div className="dk-loc-status dk-loc-status--err" role="alert">
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{locError}</span>
                    </div>
                    <button
                      type="button"
                      className="dk-btn-secondary"
                      style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
                      onClick={handleUseCurrentLocation}
                    >
                      <RefreshCw size={12} /> Try Again
                    </button>
                  </div>
                )}

                {serviceability && (
                  <div
                    className={`dk-loc-status ${
                      serviceability.serviceable ? 'dk-loc-status--ok' : 'dk-loc-status--warn'
                    }`}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      {serviceability.serviceable ? (
                        <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                      ) : (
                        <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                      )}
                      <div>
                        <strong>
                          {serviceability.serviceable
                            ? 'Delivery Available'
                            : 'Delivery Unavailable'}
                        </strong>
                        <div style={{ fontSize: 12 }}>{serviceability.message}</div>
                      </div>
                    </div>
                  </div>
                )}

                {draftAddr.latitude !== null && draftAddr.longitude !== null && (
                  <DeliveryMap
                    latitude={draftAddr.latitude}
                    longitude={draftAddr.longitude}
                    onPositionChange={(lat, lng) => reverseGeocodeAndCheck(lat, lng)}
                  />
                )}

                {!showManualForm ? (
                  <button
                    type="button"
                    className="dk-btn-secondary"
                    style={{ width: '100%' }}
                    onClick={() => setShowManualForm(true)}
                  >
                    Enter Address Manually
                  </button>
                ) : (
                  <div className="dk-addr-form">
                    <div className="dk-type-pills">
                      {(['Home', 'Work', 'Other'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={`dk-type-pill ${
                            draftAddr.addressType === t ? 'is-active' : ''
                          }`}
                          onClick={() => setDraftAddr({ ...draftAddr, addressType: t })}
                        >
                          {t}
                        </button>
                      ))}
                    </div>

                    <div className="dk-addr-grid">
                      <input
                        type="text"
                        className="bb-modal__input"
                        placeholder="House / Flat / Building No."
                        value={draftAddr.houseNo}
                        onChange={(e) => setDraftAddr({ ...draftAddr, houseNo: e.target.value })}
                      />
                      <input
                        type="text"
                        className="bb-modal__input"
                        placeholder="Street / Road"
                        value={draftAddr.street}
                        onChange={(e) => setDraftAddr({ ...draftAddr, street: e.target.value })}
                      />
                    </div>

                    <div className="dk-addr-grid">
                      <input
                        type="text"
                        className="bb-modal__input"
                        placeholder="Area / Locality"
                        value={draftAddr.area}
                        onChange={(e) => setDraftAddr({ ...draftAddr, area: e.target.value })}
                      />
                      <input
                        type="text"
                        className="bb-modal__input"
                        placeholder="City"
                        value={draftAddr.city}
                        onChange={(e) => {
                          setDraftAddr({ ...draftAddr, city: e.target.value });
                          setServiceability(null);
                        }}
                      />
                    </div>

                    <div className="dk-addr-grid">
                      <input
                        type="text"
                        className="bb-modal__input"
                        placeholder="State"
                        value={draftAddr.state}
                        onChange={(e) => setDraftAddr({ ...draftAddr, state: e.target.value })}
                      />
                      <input
                        type="text"
                        className="bb-modal__input"
                        placeholder="6-digit PIN Code"
                        value={draftAddr.pincode}
                        onChange={(e) => {
                          setDraftAddr({ ...draftAddr, pincode: e.target.value });
                          setServiceability(null);
                        }}
                      />
                    </div>

                    <input
                      type="text"
                      className="bb-modal__input"
                      placeholder="Delivery instructions (e.g., Leave at door)"
                      value={draftAddr.deliveryInstructions}
                      onChange={(e) =>
                        setDraftAddr({ ...draftAddr, deliveryInstructions: e.target.value })
                      }
                    />

                    <div className="dk-loc-actions">
                      <button
                        type="button"
                        className="dk-btn-secondary"
                        onClick={handleCheckManualServiceability}
                      >
                        Check Availability
                      </button>
                      <button
                        type="button"
                        className="dk-btn-confirm"
                        disabled={savingLoc || (serviceability !== null && !serviceability.serviceable)}
                        onClick={handleConfirmLocation}
                      >
                        {savingLoc ? 'Confirming...' : 'Confirm Location'}
                      </button>
                      <button
                        type="button"
                        className="dk-btn-secondary"
                        onClick={() => {
                          setServiceability(null);
                          setDraftAddr((prev) => ({ ...prev, latitude: null, longitude: null }));
                          handleUseCurrentLocation();
                        }}
                      >
                        Change Location
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {isAuthModalOpen && (
        <div className="modal-backdrop" onClick={() => setAuthModalOpen(false)}>
          <div className="bb-modal bb-modal--sm" onClick={(e) => e.stopPropagation()}>
            <div className="bb-modal__head">
              <div>
                <h3>
                  {user
                    ? 'Account Profile'
                    : authMode === 'login'
                    ? 'Login to DK Market'
                    : 'Create DK Market Account'}
                </h3>
                <p>
                  {user
                    ? `Signed in${user.role === 'admin' ? ' (Admin)' : ''}`
                    : 'Fresh Products. Better Prices.'}
                </p>
              </div>
              <button
                type="button"
                className="bb-modal__close"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {user ? (
              <div className="bb-account-box">
                <strong>{user.name}</strong>
                {user.email && <span>{user.email}</span>}
                {user.phone && <span>+91 {user.phone}</span>}

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    width: '100%',
                    marginTop: '8px',
                  }}
                >
                  <Link
                    to="/account"
                    className="bb-secondary-link"
                    onClick={() => setAuthModalOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '10px',
                      border: '1px solid #d4d4d4',
                      borderRadius: '6px',
                      fontWeight: 600,
                    }}
                  >
                    <User size={16} /> My Profile & Addresses
                  </Link>
                  <Link
                    to="/orders"
                    className="bb-secondary-link"
                    onClick={() => setAuthModalOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '10px',
                      border: '1px solid #d4d4d4',
                      borderRadius: '6px',
                      fontWeight: 600,
                    }}
                  >
                    <ShoppingBag size={16} /> My Orders
                  </Link>
                  {user.role === 'admin' && (
                    <Link
                      to="/admin"
                      className="bb-secondary-link"
                      onClick={() => setAuthModalOpen(false)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '10px',
                        border: '1px solid #5e9400',
                        color: '#5e9400',
                        borderRadius: '6px',
                        fontWeight: 700,
                      }}
                    >
                      <ShieldCheck size={16} /> Admin Order Console
                    </Link>
                  )}
                </div>

                <button
                  type="button"
                  className="bb-primary-btn"
                  onClick={async () => {
                    await signOut();
                    setAuthModalOpen(false);
                  }}
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <form onSubmit={handleAuth} className="bb-auth-form">
                <div style={{ display: 'flex', gap: '8px', marginBottom: '4px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setErr('');
                    }}
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: '6px',
                      border: '1px solid #d4d4d4',
                      background: authMode === 'login' ? '#5e9400' : '#fff',
                      color: authMode === 'login' ? '#fff' : '#333',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setErr('');
                    }}
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: '6px',
                      border: '1px solid #d4d4d4',
                      background: authMode === 'register' ? '#5e9400' : '#fff',
                      color: authMode === 'register' ? '#fff' : '#333',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Create Account
                  </button>
                </div>

                {authMode === 'forgot' ? (
                  <>
                    <input
                      type="email"
                      className="bb-modal__input"
                      placeholder="Registered Email Address"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoFocus
                    />
                  </>
                ) : authMode === 'login' ? (
                  <input
                    type="text"
                    className="bb-modal__input"
                    placeholder="Email or 10-digit Phone"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    autoFocus
                  />
                ) : (
                  <>
                    <input
                      type="text"
                      className="bb-modal__input"
                      placeholder="Full Name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoFocus
                    />
                    <input
                      type="email"
                      className="bb-modal__input"
                      placeholder="Email Address"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <input
                      type="tel"
                      className="bb-modal__input"
                      placeholder="10-digit Mobile Number"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </>
                )}

                {authMode !== 'forgot' && (
                  <input
                    type="password"
                    className="bb-modal__input"
                    placeholder="Password (min 8 chars, letter + number)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                )}

                {authMode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('forgot');
                      setErr('');
                      setAuthInfo('');
                    }}
                    style={{
                      alignSelf: 'flex-end',
                      fontSize: 12,
                      color: '#5e9400',
                      fontWeight: 600,
                      textDecoration: 'underline',
                    }}
                  >
                    Forgot Password?
                  </button>
                )}

                {err && <p className="bb-auth-err">{err}</p>}
                {authInfo && (
                  <p style={{ margin: 0, fontSize: 12.5, color: '#166534', fontWeight: 600 }}>
                    {authInfo}
                  </p>
                )}
                <button type="submit" className="bb-primary-btn" disabled={busy}>
                  {busy
                    ? 'Please wait...'
                    : authMode === 'forgot'
                    ? 'Send Reset Link'
                    : authMode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
                </button>
                <p style={{ margin: 0, fontSize: 11.5, color: '#6b7280', textAlign: 'center' }}>
                  By continuing, you agree to DK Market&apos;s{' '}
                  <Link
                    to="/terms"
                    onClick={() => setAuthModalOpen(false)}
                    style={{ color: '#5e9400', fontWeight: 600 }}
                  >
                    Terms
                  </Link>{' '}
                  &amp;{' '}
                  <Link
                    to="/privacy-policy"
                    onClick={() => setAuthModalOpen(false)}
                    style={{ color: '#5e9400', fontWeight: 600 }}
                  >
                    Privacy Policy
                  </Link>
                  .
                </p>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
