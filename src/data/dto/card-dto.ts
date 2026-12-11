export type CardDto = {
  id: string;
  /** One of the domain's CARD_FINISHES; anything else maps to 'classic'. */
  finish: string;
  last4: string;
  fullNumber: string;
  holderName: string;
  expiryMonth: number;
  expiryYear: number;
  cvv: string;
};
