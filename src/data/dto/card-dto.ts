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
  /** 'active' or 'frozen'; anything else (or nothing, from an older server) maps to 'active'. */
  status?: string;
};
