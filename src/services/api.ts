const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');
const isPlaceholderBase =
  !rawApiBase ||
  rawApiBase.includes('yourdomain.com') ||
  rawApiBase.includes('example.com');

export const API_BASE = isPlaceholderBase ? '' : rawApiBase;

export function apiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(apiUrl(path), {
    ...options,
    headers,
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: 'customer' | 'admin';
  emailVerified?: boolean;
  onboardingCompleted?: boolean;
  createdAt?: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  addressType?: 'Home' | 'Work' | 'Other';
  recipientName: string;
  phone: string;
  houseNo?: string;
  street?: string;
  area?: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  latitude?: number | null;
  longitude?: number | null;
  deliveryInstructions?: string;
  isDefault: boolean;
}

export interface ServiceabilityResult {
  serviceable: boolean;
  distanceKm: number | null;
  maxRadiusKm: number;
  estimatedMins: number | null;
  nearestStore: {
    id: string;
    name: string;
    city: string;
    area: string;
  } | null;
  message: string;
}

export interface ReverseGeocodeResult {
  address: {
    houseNo: string;
    street: string;
    area: string;
    line1: string;
    city: string;
    state: string;
    pincode: string;
    latitude: number;
    longitude: number;
    formattedAddress: string;
  };
  serviceability: ServiceabilityResult;
}

export interface OrderItemRecord {
  productId: string;
  variantId: string;
  productName: string;
  brand: string;
  packSize: string;
  unitPriceInr: number;
  unitMrpInr: number;
  quantity: number;
  lineTotalInr: number;
  image: string;
}

export interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  emailStatus: 'pending' | 'accepted' | 'delivered' | 'failed';
  emailAttemptCount: number;
  emailSentAt?: string | null;
  emailError?: string | null;
}

export interface InvoiceRecord extends InvoiceSummary {
  orderId: string;
  orderNumber: string;
  customerId: string;
  deliveryDate: string;
  subtotalInr: number;
  discountInr: number;
  deliveryChargeInr: number;
  taxInr: number;
  totalInr: number;
  amountPaidInr: number;
  currency: string;
  paymentMethod: string;
  paymentStatus: string;
  razorpayPaymentId?: string | null;
  snapshot?: {
    orderNumber?: string;
    orderDate?: string;
    deliveryDate?: string;
    customer?: {
      name?: string;
      email?: string;
      phone?: string;
      address?: {
        line1?: string;
        line2?: string;
        city?: string;
        state?: string;
        pincode?: string;
      };
    };
    items?: Array<{
      serial: number;
      sku?: string;
      name: string;
      packSize: string;
      quantity: number;
      unitPriceInr: number;
      discountInr: number;
      lineTotalInr: number;
    }>;
    summary?: {
      subtotalInr: number;
      productSavingsInr?: number;
      couponCode?: string;
      couponDiscountInr?: number;
      deliveryChargeInr: number;
      taxInr: number;
      totalInr: number;
      amountPaidInr: number;
      paymentMethod: string;
      paymentStatus: string;
      razorpayPaymentId?: string | null;
    };
  };
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  address: SavedAddress;
  deliverySlot: string;
  couponCode?: string;
  paymentMethod: 'cod' | 'razorpay';
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  orderStatus:
    | 'Pending confirmation'
    | 'Confirmed'
    | 'Processing'
    | 'Packed'
    | 'Out for delivery'
    | 'Delivered'
    | 'Cancelled'
    | 'Refunded';
  deliveryDate?: string | null;
  subtotalInr: number;
  discountInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
  createdAt: string;
  updatedAt: string;
  invoice?: InvoiceSummary | null;
  items: OrderItemRecord[];
}

export async function downloadInvoicePdf(orderNumber: string, invoiceNumber?: string) {
  const res = await fetch(
    apiUrl(`/api/orders/${encodeURIComponent(orderNumber)}/invoice/pdf`),
    { credentials: 'include' }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Unable to download invoice (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoiceNumber || orderNumber}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadDemoInvoicePdf(orderNumber: string) {
  const res = await fetch(
    apiUrl(`/api/orders/${encodeURIComponent(orderNumber)}/invoice/demo-pdf`),
    { credentials: 'include' }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Unable to download demo invoice (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `DEMO-${orderNumber}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
