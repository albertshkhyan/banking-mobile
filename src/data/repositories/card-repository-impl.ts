import type { CardRepository } from '../../domain/repositories/card-repository';
import type { ApiClient } from '../api/api-client';
import { isErr } from '../../shared/types/result';
import { mapCardDtoToEntity } from '../mappers/card-mapper';
import type { CardDto } from '../dto/card-dto';

export function createCardRepository(api: ApiClient): CardRepository {
  return {
    async getCards() {
      const res = await api.get<CardDto[]>('/cards');
      if (isErr(res)) return res;
      return { ok: true, value: res.value.map(mapCardDtoToEntity) };
    },
  };
}
