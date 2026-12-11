import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

import type { Account } from '../../../domain/entities/account';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Per-account accent, by position: one colour that reads on white cards, one on the blue gradient. */
const ACCENTS = [
  { onSurface: '#3C61B2', onBrand: '#FFFFFF' },
  { onSurface: '#0891B2', onBrand: '#7DD3FC' },
  { onSurface: '#D97706', onBrand: '#FCD34D' },
  { onSurface: '#7C3AED', onBrand: '#C4B5FD' },
] as const;

export function accountAccent(index: number) {
  return ACCENTS[index % ACCENTS.length];
}

export function accountIcon(type: string): IconName {
  switch (type) {
    case 'checking':
      return 'wallet-outline';
    case 'savings':
      return 'trending-up-outline';
    default:
      return 'card-outline';
  }
}

/** "checking" → "Checking". */
export function accountTypeLabel(type: string): string {
  return type ? type[0].toUpperCase() + type.slice(1) : 'Account';
}

export function formatMoney(value: number, currency: string): string {
  const amount = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = value < 0 ? '-' : '';
  return currency === 'USD' ? `${sign}$${amount}` : `${sign}${amount} ${currency}`;
}

/** Each account's share of the total, as whole percentages (0 when the total is 0). */
export function accountShares(accounts: Account[]): number[] {
  const total = accounts.reduce((sum, a) => sum + Math.max(a.balance, 0), 0);
  return accounts.map((a) => (total > 0 ? Math.max(a.balance, 0) / total : 0));
}
