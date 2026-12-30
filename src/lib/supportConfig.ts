export const SUPPORT_CONFIG = {
  creatorName: 'PumPumPum',
  kofiHandle: 'pumpumpum',
  kofiUrl: import.meta.env.VITE_KOFI_URL || 'https://ko-fi.com/pumpumpum',
  coffeePriceUsd: 2,
  tagline: 'Coffee causes dehydration, so I drink it black. It’s called inner balance.',
  paymentMethods: ['Credit & Debit Cards', 'Apple Pay', 'Google Pay', 'GrabPay'],
} as const;

export const COFFEE_TIERS = [
  { count: 1, label: '1 Coffee', amountUsd: 2, note: 'A local kopi — thank you!' },
  { count: 2, label: '2 Coffees', amountUsd: 4, note: 'Covers a few months of domain cost' },
  { count: 3, label: '3 Coffees', amountUsd: 6, note: 'Half a year of domain renewal' },
  { count: 5, label: '5 Coffees', amountUsd: 10, note: 'Covers nearly a full year of domain cost!' },
] as const;
