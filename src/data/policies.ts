export const STORE_POLICIES = {
  brandName: 'DK Market',
  tagline: 'Fresh Products. Better Prices.',
  delivery: {
    express: '10-minute express delivery on eligible items in supported areas.',
    scheduled: 'Same-day (6 PM - 8 PM) and next-day (7 AM - 9 AM) scheduled delivery slots.',
    freeDeliveryThresholdInr: 199,
    deliveryFeeBelowThresholdInr: 25,
    minimumOrderInr: 0,
  },
  payments: [
    'UPI (Google Pay, PhonePe, Paytm)',
    'Credit & Debit Cards',
    'DK Wallet',
    'Cash on Delivery (COD)',
  ],
  returnsAndRefunds:
    'Perishable items (fruits, vegetables, dairy, meat) can be reported for replacement or refund within 24 hours of delivery. Packaged goods are eligible within 48 hours if unopened or damaged.',
  support: {
    email: 'support@dkmarket.in',
    phone: '1800-123-4567 (Mon-Sun, 7 AM - 11 PM)',
    helpPage: '/help',
  },
} as const;
