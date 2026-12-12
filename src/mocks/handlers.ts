import { http, HttpResponse } from 'msw';
import type { AccountDto } from '../data/dto/account-dto';
import type { CardDto } from '../data/dto/card-dto';
import type { TransactionDto } from '../data/dto/transaction-dto';
import type { NotificationDto } from '../data/dto/notification-dto';
import type { AuthResponseDto, LoginResponseDto } from '../data/dto/auth-dto';
import type { MeDto } from '../data/dto/me-dto';
import type { AccountsSummaryDto } from '../data/dto/accounts-summary-dto';
import type { UnreadCountDto } from '../data/dto/unread-count-dto';
import seed from './users.json';

// ─── Error simulation: set to true to force one endpoint to fail (for testing error state)
const SIMULATE_ERROR = false;

const MOCK_DELAY_MS_MIN = 300;
const MOCK_DELAY_MS_MAX = 800;

function delay(): Promise<void> {
  const ms = MOCK_DELAY_MS_MIN + Math.random() * (MOCK_DELAY_MS_MAX - MOCK_DELAY_MS_MIN);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const accounts: AccountDto[] = [
  { id: '1', name: 'Main', type: 'checking', balance: 12500.5, currency: 'USD' },
  { id: '2', name: 'Savings', type: 'savings', balance: 50000, currency: 'USD' },
];

const transactions: TransactionDto[] = [
  {
    id: 't1',
    accountId: '1',
    amount: -8.5,
    currency: 'USD',
    type: 'debit',
    description: 'Coffee shop',
    date: new Date().toISOString(),
    merchant: 'Starbucks Coffee',
    status: 'posted',
  },
  {
    id: 't2',
    accountId: '1',
    amount: 5250,
    currency: 'USD',
    type: 'credit',
    description: 'Transfer in',
    date: new Date(Date.now() - 864e5).toISOString(),
    merchant: 'Salary Deposit',
    status: 'posted',
  },
  {
    id: 't3',
    accountId: '1',
    amount: -156.42,
    currency: 'USD',
    type: 'debit',
    description: 'Online purchase',
    date: new Date(Date.now() - 2 * 864e5).toISOString(),
    merchant: 'Amazon Purchase',
    status: 'posted',
  },
  {
    id: 't4',
    accountId: '1',
    amount: -15.99,
    currency: 'USD',
    type: 'debit',
    description: 'Subscription',
    date: new Date(Date.now() - 3 * 864e5).toISOString(),
    merchant: 'Netflix Subscription',
    status: 'posted',
  },
  {
    id: 't5',
    accountId: '1',
    amount: -50,
    currency: 'USD',
    type: 'debit',
    description: 'Grocery',
    date: new Date(Date.now() - 4 * 864e5).toISOString(),
    merchant: 'Whole Foods',
    status: 'pending',
  },
];

const notifications: NotificationDto[] = [
  {
    id: 'n1',
    title: 'Payment received',
    body: 'You received $200.',
    read: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'n2',
    title: 'Security alert',
    body: 'New device logged in.',
    read: false,
    createdAt: new Date().toISOString(),
  },
];

/** Demo sign-ins shared with scripts/mock-server.js; Create Account adds to this list in memory. */
type MockUser = { id: string; email: string; password: string; firstName: string; lastName: string };
const users: MockUser[] = seed.users.map((u) => ({ ...u }));

function findUser(email: string | undefined): MockUser | undefined {
  const wanted = (email ?? '').trim().toLowerCase();
  return users.find((u) => u.email.toLowerCase() === wanted);
}

function authUserOf(user: MockUser): AuthResponseDto['user'] {
  return { id: user.id, name: `${user.firstName} ${user.lastName}`.trim(), email: user.email };
}

function meOf(user: MockUser): MeDto {
  return { id: user.id, firstName: user.firstName, lastName: user.lastName };
}

/** The signed-in user's cards: eight finishes with standard test numbers. Same data as scripts/mock-server.js. */
function cardsFor(user: MockUser): CardDto[] {
  const holderName = `${user.firstName} ${user.lastName}`.trim();
  return [
    { id: 'c1', finish: 'classic', last4: '4242', fullNumber: '4242424242424242', holderName, expiryMonth: 12, expiryYear: 2028, cvv: '123' },
    { id: 'c2', finish: 'black', last4: '4444', fullNumber: '5555555555554444', holderName, expiryMonth: 3, expiryYear: 2029, cvv: '318' },
    { id: 'c3', finish: 'rose-gold', last4: '5556', fullNumber: '4000056655665556', holderName, expiryMonth: 7, expiryYear: 2027, cvv: '902' },
    { id: 'c4', finish: 'gold', last4: '8431', fullNumber: '371449635398431', holderName, expiryMonth: 11, expiryYear: 2030, cvv: '1234' },
    { id: 'c5', finish: 'lavender', last4: '3222', fullNumber: '2223003122003222', holderName, expiryMonth: 5, expiryYear: 2029, cvv: '457' },
    { id: 'c6', finish: 'navy', last4: '1111', fullNumber: '4111111111111111', holderName, expiryMonth: 9, expiryYear: 2027, cvv: '764' },
    { id: 'c7', finish: 'silver', last4: '5100', fullNumber: '5105105105105100', holderName, expiryMonth: 1, expiryYear: 2030, cvv: '285' },
    { id: 'c8', finish: 'forest', last4: '1881', fullNumber: '4012888888881881', holderName, expiryMonth: 8, expiryYear: 2028, cvv: '640' },
  ];
}

/** userId -> ids of that user's frozen cards (in memory, like scripts/mock-server.js). */
const frozenCards = new Map<string, Set<string>>();
const FREEZE_DELAY_MS_MIN = 600;
const FREEZE_DELAY_MS_MAX = 1200;
/** Set to true to make every freeze / unfreeze fail, to test the app's rollback. */
const SIMULATE_FREEZE_ERROR = false;

function frozenSetFor(userId: string): Set<string> {
  let set = frozenCards.get(userId);
  if (!set) {
    set = new Set();
    frozenCards.set(userId, set);
  }
  return set;
}

function withStatus(user: MockUser, card: CardDto): CardDto {
  return { ...card, status: frozenSetFor(user.id).has(card.id) ? 'frozen' : 'active' };
}

const accountsSummary: AccountsSummaryDto = {
  totalBalance: 62500.5,
  availableFunds: 61234.5,
  currency: 'USD',
};

/** In-memory token store for MSW: access tokens expire after this ms to simulate expiry and trigger refresh. */
const ACCESS_TOKEN_TTL_MS = 2000;

/** token -> when it was issued and for whom */
const accessTokens = new Map<string, { issuedAt: number; userId: string }>();
/** token -> userId */
const refreshTokens = new Map<string, string>();

function generateToken(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

function isAccessTokenValid(token: string): boolean {
  const entry = accessTokens.get(token);
  if (entry == null) return false;
  return Date.now() - entry.issuedAt < ACCESS_TOKEN_TTL_MS;
}

/** The signed-in user behind a request's Bearer token (call after requireAuth). */
function currentUser(request: Request): MockUser {
  const token = request.headers.get('Authorization')?.slice(7) ?? '';
  const userId = accessTokens.get(token)?.userId;
  return users.find((u) => u.id === userId) ?? users[0];
}

function issueTokens(userId: string): { accessToken: string; refreshToken: string } {
  const accessToken = generateToken('at');
  const refreshToken = generateToken('rt');
  accessTokens.set(accessToken, { issuedAt: Date.now(), userId });
  refreshTokens.set(refreshToken, userId);
  return { accessToken, refreshToken };
}

function requireAuth(request: Request): HttpResponse<{ message: string }> | null {
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) {
    return HttpResponse.json({ message: 'Missing or invalid Authorization' }, { status: 401 });
  }
  const token = auth.slice(7);
  if (!isAccessTokenValid(token)) {
    return HttpResponse.json({ message: 'Token expired or invalid' }, { status: 401 });
  }
  return null;
}

/** GET /auth/me: 200 if valid Bearer token, else 401. */
function handleAuthMe(request: Request) {
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) {
    return new HttpResponse(null, { status: 401 });
  }
  const token = auth.slice(7);
  if (!isAccessTokenValid(token)) {
    return new HttpResponse(null, { status: 401 });
  }
  return HttpResponse.json({ user: authUserOf(currentUser(request)) });
}

export const handlers = [
  http.get('*/auth/me', async ({ request }) => {
    await delay();
    return handleAuthMe(request);
  }),
  http.get('*/me', async ({ request }) => {
    await delay();
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    if (SIMULATE_ERROR) {
      return HttpResponse.json({ message: 'Server error' }, { status: 500 });
    }
    return HttpResponse.json(meOf(currentUser(request)));
  }),
  http.get('*/accounts/summary', async ({ request }) => {
    await delay();
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    if (SIMULATE_ERROR) {
      return HttpResponse.json({ message: 'Server error' }, { status: 500 });
    }
    return HttpResponse.json(accountsSummary);
  }),
  http.get('*/notifications/unread-count', async ({ request }) => {
    await delay();
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    const count = notifications.filter((n) => !n.read).length;
    const payload: UnreadCountDto = { count };
    return HttpResponse.json(payload);
  }),
  http.post('*/auth/login', async ({ request }) => {
    await delay();
    const body = (await request.json()) as { email?: string; password?: string };
    const user = findUser(body?.email);
    if (!user || body?.password !== user.password) {
      return HttpResponse.json({ message: 'Invalid email or password' }, { status: 401 });
    }
    const payload: LoginResponseDto = { user: authUserOf(user), ...issueTokens(user.id) };
    return HttpResponse.json(payload);
  }),
  http.post('*/auth/refresh', async ({ request }) => {
    await delay();
    const body = (await request.json()) as { refreshToken?: string };
    const refreshToken = body?.refreshToken;
    if (!refreshToken || !refreshTokens.has(refreshToken)) {
      return HttpResponse.json({ message: 'Invalid or expired refresh token' }, { status: 401 });
    }
    const userId = refreshTokens.get(refreshToken) ?? users[0].id;
    refreshTokens.delete(refreshToken);
    return HttpResponse.json(issueTokens(userId));
  }),
  http.post('*/auth/register', async ({ request }) => {
    await delay();
    const body = (await request.json()) as { name?: string; email?: string; password?: string };
    if (!body?.name || !body?.email || !body?.password) {
      return HttpResponse.json({ message: 'Missing required fields' }, { status: 400 });
    }
    if (findUser(body.email)) {
      return HttpResponse.json({ message: 'An account with this email already exists' }, { status: 409 });
    }
    const [firstName, ...rest] = body.name.trim().split(/\s+/);
    const user: MockUser = {
      id: String(users.length + 1),
      email: body.email.trim(),
      password: body.password,
      firstName,
      lastName: rest.join(' '),
    };
    users.push(user);
    return HttpResponse.json({ user: authUserOf(user) }, { status: 201 });
  }),
  http.get('*/accounts', async ({ request }) => {
    await delay();
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    return HttpResponse.json(accounts);
  }),
  http.get('*/cards', async ({ request }) => {
    await delay();
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    const user = currentUser(request);
    return HttpResponse.json(cardsFor(user).map((card) => withStatus(user, card)));
  }),
  http.post('*/cards/:cardId/:action', async ({ request, params }) => {
    const action = String(params.action);
    if (action !== 'freeze' && action !== 'unfreeze') return new HttpResponse(null, { status: 404 });
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    const user = currentUser(request);
    const card = cardsFor(user).find((c) => c.id === params.cardId);
    const ms = FREEZE_DELAY_MS_MIN + Math.random() * (FREEZE_DELAY_MS_MAX - FREEZE_DELAY_MS_MIN);
    await new Promise((resolve) => setTimeout(resolve, ms));
    if (!card) return HttpResponse.json({ message: 'Card not found' }, { status: 404 });
    if (SIMULATE_FREEZE_ERROR) {
      return HttpResponse.json({ message: 'Could not reach the card network. Try again.' }, { status: 503 });
    }
    const frozen = frozenSetFor(user.id);
    if (action === 'freeze') frozen.add(card.id);
    else frozen.delete(card.id);
    return HttpResponse.json(withStatus(user, card));
  }),
  http.get('*/transactions', async ({ request }) => {
    await delay();
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 10) || 10, 100);
    return HttpResponse.json(transactions.slice(0, limit));
  }),
  http.get('*/notifications', async ({ request }) => {
    await delay();
    const unauth = requireAuth(request);
    if (unauth) return unauth;
    return HttpResponse.json(notifications);
  }),
];
