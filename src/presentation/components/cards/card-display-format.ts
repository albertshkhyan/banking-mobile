import { formatCardNumber } from '../../../shared/utils/card-utils';

/** Display helpers shared by the 2D and 3D card renderings. */

/** MM/YY */
export function formatCardExpiry(month: number, year: number): string {
  const mm = String(month).padStart(2, '0');
  const yy = String(year).slice(-2);
  return `${mm}/${yy}`;
}

/** •••• •••• •••• 4242 */
export function maskCardNumber(last4: string): string {
  return `•••• •••• •••• ${last4}`;
}

/** Full number grouped for the card's network (e.g. 4-4-4-4, Amex 4-6-5) when revealed; masked otherwise. */
export function displayCardNumber(
  data: { last4: string; fullNumber?: string },
  revealed: boolean
): string {
  return revealed && data.fullNumber ? formatCardNumber(data.fullNumber) : maskCardNumber(data.last4);
}
