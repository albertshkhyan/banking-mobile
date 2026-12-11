/**
 * Web twin of token-storage.ts: expo-secure-store has no web implementation, so tokens live in
 * localStorage for the development build in the browser. Native builds use the Keychain/Keystore.
 */
import type { TokenStorage } from './token-storage';

export type { TokenStorage } from './token-storage';

const ACCESS_TOKEN_KEY = 'access_token';
const REFRESH_TOKEN_KEY = 'refresh_token';

function storage(): Storage | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function createTokenStorage(): TokenStorage {
  return {
    async getAccessToken() {
      return storage()?.getItem(ACCESS_TOKEN_KEY) ?? null;
    },
    async setAccessToken(token: string) {
      storage()?.setItem(ACCESS_TOKEN_KEY, String(token));
    },
    async deleteAccessToken() {
      storage()?.removeItem(ACCESS_TOKEN_KEY);
    },
    async getRefreshToken() {
      return storage()?.getItem(REFRESH_TOKEN_KEY) ?? null;
    },
    async setRefreshToken(token: string) {
      storage()?.setItem(REFRESH_TOKEN_KEY, String(token));
    },
    async deleteRefreshToken() {
      storage()?.removeItem(REFRESH_TOKEN_KEY);
    },
    async clearTokens() {
      storage()?.removeItem(ACCESS_TOKEN_KEY);
      storage()?.removeItem(REFRESH_TOKEN_KEY);
    },
  };
}
