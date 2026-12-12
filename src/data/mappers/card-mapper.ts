import { CARD_FINISHES, type Card, type CardFinish, type CardStatus } from '../../domain/entities/card';
import type { CardDto } from '../dto/card-dto';

function isCardFinish(value: string): value is CardFinish {
  return (CARD_FINISHES as readonly string[]).includes(value);
}

function toCardStatus(value: string | undefined): CardStatus {
  return value === 'frozen' ? 'frozen' : 'active';
}

export function mapCardDtoToEntity(dto: CardDto): Card {
  return {
    id: dto.id,
    finish: isCardFinish(dto.finish) ? dto.finish : 'classic',
    last4: dto.last4,
    fullNumber: dto.fullNumber,
    holderName: dto.holderName,
    expiryMonth: dto.expiryMonth,
    expiryYear: dto.expiryYear,
    cvv: dto.cvv,
    status: toCardStatus(dto.status),
  };
}
