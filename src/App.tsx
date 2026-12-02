import React, { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { GlobalModals } from './components/Modals';
import { DKAssistant } from './components/DKAssistant';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingModal } from './components/OnboardingModal';
import { HomePage } from './pages/HomePage';
import { CategoryPage } from './pages/CategoryPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { BasketPage } from './pages/BasketPage';
import { AccountPage } from './pages/AccountPage';
import { OrdersPage } from './pages/OrdersPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { AdminPage } from './pages/AdminPage';
import { HelpPage, SearchPage, SmartBasketPage } from './pages/ExtraPages';
import {
  NotFoundPage,
  PrivacyPolicyPage,
  ResetPasswordPage,
  TermsPage,
  VerifyEmailPage,
} from './pages/LegalAndStatusPages';
import { initAnalytics } from './services/analytics';
import { installGlobalErrorHandlers } from './services/errorTracking';

export const App: React.FC = () => {
  useEffect(() => {
    initAnalytics();
    installGlobalErrorHandlers();
  }, []);

  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <GlobalModals />
          <OnboardingModal />
          <DKAssistant />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/cl/:slug" element={<CategoryPage />} />
            <Route path="/pd/:id" element={<ProductDetailPage />} />
            <Route path="/basket" element={<BasketPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/orders/:id" element={<OrdersPage />} />
            <Route path="/track-order/:orderId" element={<TrackOrderPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/smart-basket" element={<SmartBasketPage />} />
            <Route path="/help" element={<HelpPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
};

export default App;
