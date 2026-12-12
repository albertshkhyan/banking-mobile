/**
 * Local mock API for the app when EXPO_PUBLIC_USE_MOCKS is on.
 * Supports access + refresh token flow; protected routes require Bearer token.
 * Sign in with a demo user from src/mocks/users.json, or one made with Create Account (kept in
 * memory until the server stops).
 * Run: npm run mock:server (or npm run dev).
 *
 * Freeze / unfreeze answer after a short, varied delay like a real network. To test the app's
 * rollback, start with MOCK_FREEZE_FAIL=1 and every freeze / unfreeze request fails with a 503.
 */
const http = require('http');
const seed = require('../src/mocks/users.json');

const users = seed.users.map((u) => ({ ...u }));

/** userId -> ids of that user's frozen cards. In memory: everything thaws when the server restarts. */
const frozenCards = new Map();
const FREEZE_DELAY_MS_MIN = 600;
const FREEZE_DELAY_MS_MAX = 1200;
const FREEZE_FAIL = process.env.MOCK_FREEZE_FAIL === '1';

function frozenSetFor(userId) {
  let set = frozenCards.get(userId);
  if (!set) {
    set = new Set();
    frozenCards.set(userId, set);
  }
  return set;
}

function withStatus(user, card) {
  return { ...card, status: frozenSetFor(user.id).has(card.id) ? 'frozen' : 'active' };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findUser(email) {
  const wanted = String(email ?? '').trim().toLowerCase();
  return users.find((u) => u.email.toLowerCase() === wanted);
}

function displayName(user) {
  return `${user.firstName} ${user.lastName}`.trim();
}

const PORT = 3099;
const ACCESS_TOKEN_TTL_MS = 2000;

const accounts = [
  { id: '1', name: 'Main', type: 'checking', balance: 12500.5, currency: 'USD' },
  { id: '2', name: 'Savings', type: 'savings', balance: 50000, currency: 'USD' },
];

const transactions = [
  { id: 't1', accountId: '1', amount: -8.5, currency: 'USD', type: 'debit', description: 'Coffee shop', date: new Date().toISOString(), merchant: 'Starbucks Coffee', status: 'posted' },
  { id: 't2', accountId: '1', amount: 5250, currency: 'USD', type: 'credit', description: 'Transfer in', date: new Date(Date.now() - 864e5).toISOString(), merchant: 'Salary Deposit', status: 'posted' },
  { id: 't3', accountId: '1', amount: -156.42, currency: 'USD', type: 'debit', description: 'Online purchase', date: new Date(Date.now() - 2 * 864e5).toISOString(), merchant: 'Amazon Purchase', status: 'posted' },
  { id: 't4', accountId: '1', amount: -15.99, currency: 'USD', type: 'debit', description: 'Subscription', date: new Date(Date.now() - 3 * 864e5).toISOString(), merchant: 'Netflix Subscription', status: 'posted' },
  { id: 't5', accountId: '1', amount: -50, currency: 'USD', type: 'debit', description: 'Grocery', date: new Date(Date.now() - 4 * 864e5).toISOString(), merchant: 'Whole Foods', status: 'pending' },
];

/**
 * The signed-in user's cards: eight finishes, one card each, with standard test numbers (a Visa,
 * Mastercards and an Amex, to exercise the number grouping). Shared with src/mocks/handlers.ts.
 */
function cardsFor(user) {
  const holderName = displayName(user);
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

const notifications = [
  { id: 'n1', title: 'Payment received', body: 'You received $200.', read: false, createdAt: new Date().toISOString() },
];

/** token -> { issuedAt, userId } */
const accessTokens = new Map();
/** token -> userId */
const refreshTokens = new Map();

function generateToken(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

function isAccessValid(token) {
  const entry = accessTokens.get(token);
  if (entry == null) return false;
  return Date.now() - entry.issuedAt < ACCESS_TOKEN_TTL_MS;
}

/** The signed-in user behind a request's Bearer token (call after requireAuth). */
function currentUser(req) {
  const entry = accessTokens.get(getAuthHeader(req));
  return users.find((u) => u.id === entry?.userId) ?? users[0];
}

function issueTokens(userId) {
  const accessToken = generateToken('at');
  const refreshToken = generateToken('rt');
  accessTokens.set(accessToken, { issuedAt: Date.now(), userId });
  refreshTokens.set(refreshToken, userId);
  return { accessToken, refreshToken };
}

function getAuthHeader(req) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7);
}

function requireAuth(res, req) {
  const token = getAuthHeader(req);
  if (!token) {
    res.writeHead(401, { 'Content-Type': 'application/json', ...CORS_HEADERS });
    res.end(JSON.stringify({ message: 'Missing or invalid Authorization' }));
    return false;
  }
  if (!isAccessValid(token)) {
    res.writeHead(401, { 'Content-Type': 'application/json', ...CORS_HEADERS });
    res.end(JSON.stringify({ message: 'Token expired or invalid' }));
    return false;
  }
  return true;
}

/** The web build runs on another origin (Metro's port), so the browser needs these to call us. */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...CORS_HEADERS });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  if (path === '/auth/login' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const { email, password } = body;
      const user = findUser(email);
      if (user && password === user.password) {
        send(res, 200, {
          user: { id: user.id, name: displayName(user), email: user.email },
          ...issueTokens(user.id),
        });
      } else {
        send(res, 401, { message: 'Invalid email or password' });
      }
    } catch {
      send(res, 400, { message: 'Bad request' });
    }
    return;
  }

  if (path === '/auth/refresh' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const { refreshToken } = body;
      if (!refreshToken || !refreshTokens.has(refreshToken)) {
        send(res, 401, { message: 'Invalid or expired refresh token' });
        return;
      }
      const userId = refreshTokens.get(refreshToken);
      refreshTokens.delete(refreshToken);
      send(res, 200, issueTokens(userId));
    } catch {
      send(res, 400, { message: 'Bad request' });
    }
    return;
  }

  if (path === '/auth/register' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const { name, email, password } = body;
      if (!name || !email || !password) {
        send(res, 400, { message: 'Missing required fields' });
      } else if (findUser(email)) {
        send(res, 409, { message: 'An account with this email already exists' });
      } else {
        const [firstName, ...rest] = String(name).trim().split(/\s+/);
        const user = { id: String(users.length + 1), email: String(email).trim(), password, firstName, lastName: rest.join(' ') };
        users.push(user);
        send(res, 201, { user: { id: user.id, name: displayName(user), email: user.email } });
      }
    } catch {
      send(res, 400, { message: 'Bad request' });
    }
    return;
  }

  const freezeRoute = path.match(/^\/cards\/([^/]+)\/(freeze|unfreeze)$/);
  if (freezeRoute && req.method === 'POST') {
    if (!requireAuth(res, req)) return;
    const user = currentUser(req);
    const cardId = decodeURIComponent(freezeRoute[1]);
    const card = cardsFor(user).find((c) => c.id === cardId);
    await sleep(FREEZE_DELAY_MS_MIN + Math.random() * (FREEZE_DELAY_MS_MAX - FREEZE_DELAY_MS_MIN));
    if (!card) {
      send(res, 404, { message: 'Card not found' });
      return;
    }
    if (FREEZE_FAIL) {
      send(res, 503, { message: 'Could not reach the card network. Try again.' });
      return;
    }
    const frozen = frozenSetFor(user.id);
    if (freezeRoute[2] === 'freeze') frozen.add(card.id);
    else frozen.delete(card.id);
    send(res, 200, withStatus(user, card));
    return;
  }

  if (req.method !== 'GET') {
    res.writeHead(405, CORS_HEADERS);
    res.end();
    return;
  }

  if (path === '/auth/me') {
    const token = getAuthHeader(req);
    if (!token || !isAccessValid(token)) {
      res.writeHead(401, CORS_HEADERS);
      res.end();
      return;
    }
    const user = currentUser(req);
    send(res, 200, { user: { id: user.id, name: displayName(user), email: user.email } });
    return;
  }

  if (path === '/me') {
    if (!requireAuth(res, req)) return;
    const user = currentUser(req);
    send(res, 200, { id: user.id, firstName: user.firstName, lastName: user.lastName });
    return;
  }

  if (path === '/accounts/summary') {
    if (!requireAuth(res, req)) return;
    send(res, 200, { totalBalance: 62500.5, availableFunds: 61234.5, currency: 'USD' });
    return;
  }

  if (path === '/notifications/unread-count') {
    if (!requireAuth(res, req)) return;
    const count = notifications.filter((n) => !n.read).length;
    send(res, 200, { count });
    return;
  }

  if (path === '/accounts') {
    if (!requireAuth(res, req)) return;
    send(res, 200, accounts);
    return;
  }
  if (path === '/cards') {
    if (!requireAuth(res, req)) return;
    const user = currentUser(req);
    send(res, 200, cardsFor(user).map((card) => withStatus(user, card)));
    return;
  }
  if (path === '/transactions') {
    if (!requireAuth(res, req)) return;
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 10) || 10, 100);
    send(res, 200, transactions.slice(0, limit));
    return;
  }
  if (path === '/notifications') {
    if (!requireAuth(res, req)) return;
    send(res, 200, notifications);
    return;
  }

  res.writeHead(404, CORS_HEADERS);
  res.end();
});

server.listen(PORT, () => {
  console.log(`[mocks] API http://localhost:${PORT} (token auth: login -> accessToken/refreshToken, protected: /accounts, /cards, /cards/:id/freeze|unfreeze, /transactions, /notifications)`);
  console.log('[mocks] Access token TTL:', ACCESS_TOKEN_TTL_MS, 'ms (401 after expiry to test refresh)');
  console.log(`[mocks] Demo sign-ins (passwords in src/mocks/users.json): ${seed.users.map((u) => u.email).join(', ')}`);
});
