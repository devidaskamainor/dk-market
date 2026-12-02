import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BB_LOCATIONS, PackVariant, Product } from '../data/mockData';
import { apiFetch, AuthUser } from '../services/api';
import { trackEvent } from '../services/analytics';

export interface BasketItem {
  product: Product;
  variant: PackVariant;
  quantity: number;
}

export interface DeliveryLocation {
  id: string;
  city: string;
  area: string;
  houseNo?: string;
  street?: string;
  line1?: string;
  state?: string;
  pincode?: string;
  latitude?: number | null;
  longitude?: number | null;
  addressType?: 'Home' | 'Work' | 'Other';
  deliveryInstructions?: string;
  serviceable?: boolean;
  distanceKm?: number | null;
  nearestStoreName?: string | null;
  estimatedMins?: number | null;
  isConfirmed?: boolean;
  savedAddressId?: string;
}

interface AppContextValue {
  location: DeliveryLocation;
  setLocation: (loc: DeliveryLocation) => void;
  user: AuthUser | null;
  authLoading: boolean;
  setUser: React.Dispatch<React.SetStateAction<AuthUser | null>>;
  signIn: (name: string, phone: string) => void;
  loginWithPassword: (identifier: string, password: string) => Promise<AuthUser>;
  registerAccount: (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<AuthUser>;
  signOut: () => Promise<void>;

  isLocationModalOpen: boolean;
  setLocationModalOpen: (open: boolean) => void;
  isAuthModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;

  basket: BasketItem[];
  addToBasket: (product: Product, variant: PackVariant, qtyToAdd?: number) => void;
  removeFromBasket: (productId: string, variantId: string) => void;
  deleteFromBasket: (productId: string, variantId: string) => void;
  clearBasket: () => void;
  basketCount: number;
  basketTotal: number;
  basketSavings: number;

  savedIds: string[];
  toggleSaved: (productId: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [location, setLocation] = useState<DeliveryLocation>(() => {
    try {
      const saved = localStorage.getItem('bb_location');
      return saved ? JSON.parse(saved) : { ...BB_LOCATIONS[0], serviceable: true, estimatedMins: 10 };
    } catch {
      return { ...BB_LOCATIONS[0], serviceable: true, estimatedMins: 10 };
    }
  });

  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const saved = localStorage.getItem('bb_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authLoading, setAuthLoading] = useState(true);

  const [basket, setBasket] = useState<BasketItem[]>(() => {
    try {
      const saved = localStorage.getItem('bb_basket');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('bb_saved');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isLocationModalOpen, setLocationModalOpen] = useState(false);
  const [isAuthModalOpen, setAuthModalOpen] = useState(false);

  const skipNextCartSyncRef = useRef(false);

  const syncBasketFromServer = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: BasketItem[] }>('/api/cart');
      if (Array.isArray(res.items) && res.items.length > 0) {
        skipNextCartSyncRef.current = true;
        setBasket(res.items);
      }
    } catch {
      // Ignore if unauthenticated or offline
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ user: AuthUser | null }>('/api/auth/me');
        if (!active) return;
        setUser(res.user);
        if (res.user) {
          await syncBasketFromServer();
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [syncBasketFromServer]);

  useEffect(() => {
    localStorage.setItem('bb_location', JSON.stringify(location));
  }, [location]);

  useEffect(() => {
    if (user) localStorage.setItem('bb_user', JSON.stringify(user));
    else localStorage.removeItem('bb_user');
  }, [user]);

  useEffect(() => {
    localStorage.setItem('bb_basket', JSON.stringify(basket));
    if (!user) return;
    if (skipNextCartSyncRef.current) {
      skipNextCartSyncRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      apiFetch('/api/cart', {
        method: 'PUT',
        body: JSON.stringify({
          items: basket.map((b) => ({
            productId: b.product.id,
            variantId: b.variant.id,
            quantity: b.quantity,
          })),
        }),
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [basket, user]);

  useEffect(() => {
    localStorage.setItem('bb_saved', JSON.stringify(savedIds));
  }, [savedIds]);

  const signIn = (name: string, phone: string) => {
    setUser({
      id: 'local',
      name: name || 'DK Market Shopper',
      phone,
      email: null,
      role: 'customer',
    });
    setAuthModalOpen(false);
  };

  const loginWithPassword = async (identifier: string, password: string) => {
    const res = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setUser(res.user);
    setAuthModalOpen(false);
    await syncBasketFromServer();
    return res.user;
  };

  const registerAccount = async (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
  }) => {
    const res = await apiFetch<{ user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setUser(res.user);
    setAuthModalOpen(false);
    return res.user;
  };

  const signOut = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setUser(null);
  };

  const addToBasket = (product: Product, variant: PackVariant, qtyToAdd = 1) => {
    const step = Math.max(1, Math.round(qtyToAdd));
    trackEvent('add_to_cart', {
      item_id: product.id,
      item_name: product.name,
      price: variant.price,
      quantity: step,
    });
    setBasket((prev) => {
      const existing = prev.find(
        (b) => b.product.id === product.id && b.variant.id === variant.id
      );
      if (existing) {
        return prev.map((b) =>
          b.product.id === product.id && b.variant.id === variant.id
            ? { ...b, quantity: Math.min(20, b.quantity + step) }
            : b
        );
      }
      return [...prev, { product, variant, quantity: Math.min(20, step) }];
    });
  };

  const removeFromBasket = (productId: string, variantId: string) => {
    setBasket((prev) =>
      prev
        .map((b) =>
          b.product.id === productId && b.variant.id === variantId
            ? { ...b, quantity: b.quantity - 1 }
            : b
        )
        .filter((b) => b.quantity > 0)
    );
  };

  const deleteFromBasket = (productId: string, variantId: string) => {
    setBasket((prev) =>
      prev.filter((b) => !(b.product.id === productId && b.variant.id === variantId))
    );
  };

  const clearBasket = () => setBasket([]);

  const toggleSaved = (productId: string) => {
    setSavedIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const basketCount = basket.reduce((acc, b) => acc + b.quantity, 0);
  const basketTotal = basket.reduce((acc, b) => acc + b.variant.price * b.quantity, 0);
  const basketSavings = basket.reduce(
    (acc, b) => acc + Math.max(0, b.variant.mrp - b.variant.price) * b.quantity,
    0
  );

  return (
    <AppContext.Provider
      value={{
        location,
        setLocation,
        user,
        authLoading,
        setUser,
        signIn,
        loginWithPassword,
        registerAccount,
        signOut,
        isLocationModalOpen,
        setLocationModalOpen,
        isAuthModalOpen,
        setAuthModalOpen,
        basket,
        addToBasket,
        removeFromBasket,
        deleteFromBasket,
        clearBasket,
        basketCount,
        basketTotal,
        basketSavings,
        savedIds,
        toggleSaved,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
