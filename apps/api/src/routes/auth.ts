import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod/v4';
import { getDummyHash, hashPassword, hashToken, newSessionToken, verifyPassword } from '../auth/crypto';
import { forgetSession, forgetUser, requireAuth, SESSION_DAYS } from '../auth/middleware';
import { RateLimiter } from '../auth/rateLimit';
import { MAX_PASSWORD, MIN_PASSWORD, newRecoveryCode, normaliseRecoveryCode, passwordProblem } from '../auth/passwordPolicy';
import { checkEmailCode, EMAIL_RE, emailConfigured, sendEmailCode } from '../auth/emailCode';
import { googleConfigured, verifyGoogleIdToken } from '../auth/google';
import { makeSignupToken, readSignupToken, type SignupClaim } from '../auth/signupToken';
import type { User } from '../auth/store';
import { getAuthStore } from '../lib/stores';
import { logger } from '../lib/logger';

const router = Router();

export const USERNAME_RE = /^@[A-Za-z0-9_]{1,30}$/;
export { MIN_PASSWORD };

/** Accepts "name" or "@name"; returns "@name". */
export function normaliseUsername(raw: string): string {
  const t = raw.trim();
  return t.startsWith('@') ? t : `@${t}`;
}

const Username = z.string().max(40).transform(normaliseUsername);
const Password = z.string().min(1).max(MAX_PASSWORD);
const Credentials = z.object({ username: Username, password: Password });
// currentPassword may be left out by accounts that don't have one yet (Google / email sign-in).
const ChangePassword = z.object({ currentPassword: Password.optional(), newPassword: Password });
const PasswordOnly = z.object({ password: Password });
const Recover = z.object({ username: Username, code: z.string().min(4).max(40), newPassword: Password });

// Slow down guessing: per IP and per target username; signups per IP.
const loginByIp = new RateLimiter(Number(process.env.LOGIN_LIMIT_PER_IP) || 20, 15 * 60_000);
const loginByUser = new RateLimiter(8, 15 * 60_000);
const signupByIp = new RateLimiter(Number(process.env.SIGNUP_LIMIT_PER_HOUR) || 10, 60 * 60_000);
// Emailed codes: sends per IP and per address, and wrong codes per IP.
const emailSendByIp = new RateLimiter(10, 60 * 60_000);
const emailSendByAddress = new RateLimiter(5, 60 * 60_000);

const ipOf = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'unknown';

function tooMany(res: Response, seconds: number) {
  res.set('Retry-After', String(seconds));
  res.status(429).json({ error: `Too many attempts. Try again in ${Math.ceil(seconds / 60)} min.` });
}

/** A fresh one-time recovery code: only its hash is kept; the code is shown to the user once. */
async function issueRecoveryCode(userId: string): Promise<string> {
  const code = newRecoveryCode();
  await (await getAuthStore()).setRecoveryCodeHash(userId, await hashPassword(code));
  forgetUser(userId);
  return code;
}

async function startSession(user: User) {
  const token = newSessionToken();
  const store = await getAuthStore();
  await store.createSession(hashToken(token), user.id, new Date(Date.now() + SESSION_DAYS * 86400_000));
  return { token, user };
}

router.post('/signup', async (req, res, next) => {
  try {
    const ip = ipOf(req);
    const wait = signupByIp.retryAfter(ip);
    if (wait) return tooMany(res, wait);

    const parsed = Credentials.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Username and password are required.' });
    const { username, password } = parsed.data;
    if (!USERNAME_RE.test(username)) {
      return void res.status(400).json({ error: 'Username can only contain letters, numbers, and underscores (max 30).' });
    }
    const problem = await passwordProblem(password, username);
    if (problem) return void res.status(400).json({ error: problem });
    signupByIp.hit(ip);

    const store = await getAuthStore();
    const created = await store.createUser({ id: randomUUID(), username, passwordHash: await hashPassword(password) });
    if (!created) return void res.status(409).json({ error: 'That username is already taken.' });
    logger.info({ userId: created.id }, 'account created');
    const recoveryCode = await issueRecoveryCode(created.id);
    const user = { ...created, hasRecoveryCode: true };
    res.status(201).json({ ...(await startSession(user)), recoveryCode });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = Credentials.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Username and password are required.' });
    const { username, password } = parsed.data;
    const ip = ipOf(req);
    const userKey = username.toLowerCase();
    const wait = Math.max(loginByIp.retryAfter(ip), loginByUser.retryAfter(userKey));
    if (wait) return tooMany(res, wait);

    const store = await getAuthStore();
    const found = await store.findByUsername(username);
    // Always run one hash so a missing user costs the same time as a wrong password.
    const ok = await verifyPassword(password, found?.passwordHash ?? await getDummyHash());
    // Google / email accounts without a password can't log in with one (the dummy never matches).
    if (!found || !found.passwordHash || !ok) {
      loginByIp.hit(ip);
      loginByUser.hit(userKey);
      return void res.status(401).json({ error: 'Incorrect username or password.' });
    }
    loginByUser.reset(userKey);
    const { passwordHash: _omit, recoveryCodeHash: _r, ...user } = found;
    res.json(await startSession(user));
  } catch (err) {
    next(err);
  }
});

// Change password (needs the current one). Signs out every other device.
// A wrong password answers 403, not 401: the app signs out on any 401.
router.post('/password', requireAuth, async (req, res, next) => {
  try {
    const parsed = ChangePassword.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Enter your current and new password.' });
    const { currentPassword, newPassword } = parsed.data;
    const me = req.user!;
    const key = me.username.toLowerCase();
    const wait = loginByUser.retryAfter(key);
    if (wait) return tooMany(res, wait);
    const store = await getAuthStore();
    const found = await store.findByUsername(me.username);
    if (!found) return void res.status(403).json({ error: 'Your current password is incorrect.' });
    // An account without a password (Google / email sign-in) can add one.
    if (found.passwordHash && !(currentPassword && await verifyPassword(currentPassword, found.passwordHash))) {
      loginByUser.hit(key);
      return void res.status(403).json({ error: 'Your current password is incorrect.' });
    }
    if (newPassword === currentPassword) return void res.status(400).json({ error: 'Pick a password you haven\'t used here before.' });
    const problem = await passwordProblem(newPassword, me.username);
    if (problem) return void res.status(400).json({ error: problem });
    await store.setPasswordHash(me.id, await hashPassword(newPassword));
    await store.deleteUserSessions(me.id, req.sessionTokenHash);
    forgetUser(me.id);
    logger.info({ userId: me.id, added: !found.passwordHash }, 'password changed');
    res.json({ ok: true, user: { ...me, hasPassword: true } });
  } catch (err) {
    next(err);
  }
});

// A new recovery code (needs the password). The old code stops working.
router.post('/recovery-code', requireAuth, async (req, res, next) => {
  try {
    const parsed = PasswordOnly.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Enter your password.' });
    const me = req.user!;
    const key = me.username.toLowerCase();
    const wait = loginByUser.retryAfter(key);
    if (wait) return tooMany(res, wait);
    const found = await (await getAuthStore()).findByUsername(me.username);
    if (!found || !found.passwordHash || !(await verifyPassword(parsed.data.password, found.passwordHash))) {
      loginByUser.hit(key);
      return void res.status(403).json({ error: 'That password is incorrect.' });
    }
    const recoveryCode = await issueRecoveryCode(me.id);
    res.json({ recoveryCode, user: { ...me, hasRecoveryCode: true } });
  } catch (err) {
    next(err);
  }
});

// Forgot password: username + recovery code + new password. The code is used up and a new
// one is issued; every existing session is signed out.
router.post('/recover', async (req, res, next) => {
  try {
    const parsed = Recover.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Enter your username, recovery code and a new password.' });
    const { username, newPassword } = parsed.data;
    const code = normaliseRecoveryCode(parsed.data.code);
    const ip = ipOf(req);
    const key = username.toLowerCase();
    const wait = Math.max(loginByIp.retryAfter(ip), loginByUser.retryAfter(key));
    if (wait) return tooMany(res, wait);
    const store = await getAuthStore();
    const found = await store.findByUsername(username);
    const ok = await verifyPassword(code, found?.recoveryCodeHash ?? await getDummyHash());
    if (!found || !found.recoveryCodeHash || !ok) {
      loginByIp.hit(ip);
      loginByUser.hit(key);
      return void res.status(401).json({ error: "That username and recovery code don't match." });
    }
    const problem = await passwordProblem(newPassword, found.username);
    if (problem) return void res.status(400).json({ error: problem });
    await store.setPasswordHash(found.id, await hashPassword(newPassword));
    await store.deleteUserSessions(found.id);
    loginByUser.reset(key);
    const recoveryCode = await issueRecoveryCode(found.id);
    const { passwordHash: _p, recoveryCodeHash: _r, ...user } = found;
    logger.info({ userId: found.id }, 'password reset with recovery code');
    res.json({ ...(await startSession({ ...user, hasRecoveryCode: true })), recoveryCode });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------------ Google / emailed-code sign-in
// Both prove who someone is; a known account signs straight in, a new one gets a signupToken
// and picks a username (POST /complete). These accounts have no password until they add one.

router.get('/options', (_req, res) => {
  res.json({ google: googleConfigured(), email: emailConfigured() });
});

/** A free username from a name or email: letters, digits and _ only, numbered if taken. */
async function suggestUsername(from: string | null): Promise<string> {
  const store = await getAuthStore();
  let base = (from ?? '').normalize('NFKD').replace(/[^\w\s.-]/g, '').trim()
    .replace(/[\s.-]+/g, '_').replace(/[^A-Za-z0-9_]/g, '').replace(/^_+|_+$/g, '').slice(0, 20).toLowerCase();
  if (base.length < 3) base = 'moviefan';
  for (let i = 0; i < 20; i++) {
    const name = `@${i === 0 ? base : `${base}${i < 10 ? i + 1 : Math.floor(Math.random() * 9000) + 1000}`}`;
    if (!(await store.findByUsername(name))) return name;
  }
  return `@${base}${Date.now() % 100000}`;
}

async function signInOrAskUsername(res: Response, existing: User | null, claim: SignupClaim, hint: string | null) {
  if (existing) return void res.json(await startSession(existing));
  res.json({ needsUsername: true, signupToken: makeSignupToken(claim), suggestion: await suggestUsername(hint) });
}

const GoogleBody = z.object({ idToken: z.string().min(20).max(8192) });

router.post('/google', async (req, res, next) => {
  try {
    if (!googleConfigured()) return void res.status(503).json({ error: "Google sign-in isn't set up yet." });
    const parsed = GoogleBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Missing Google sign-in.' });
    const ip = ipOf(req);
    const wait = loginByIp.retryAfter(ip);
    if (wait) return tooMany(res, wait);
    const g = await verifyGoogleIdToken(parsed.data.idToken);
    if (!g) {
      loginByIp.hit(ip);
      return void res.status(401).json({ error: "Google sign-in didn't work. Try again." });
    }
    const store = await getAuthStore();
    let user = await store.findByGoogleSub(g.sub);
    // Same verified email as an account made with an emailed code: that's this person, link it.
    if (!user && g.email) {
      const byEmail = await store.findByEmail(g.email);
      if (byEmail) {
        await store.linkGoogle(byEmail.id, g.sub, g.email);
        forgetUser(byEmail.id);
        user = { ...byEmail, hasGoogle: true };
      }
    }
    await signInOrAskUsername(res, user, { kind: 'google', sub: g.sub, email: g.email, name: g.name },
      g.name ?? g.email?.split('@')[0] ?? null);
  } catch (err) {
    next(err);
  }
});

const EmailBody = z.object({ email: z.string().trim().toLowerCase().max(254).regex(EMAIL_RE) });
const EmailVerify = EmailBody.extend({ code: z.string().trim().regex(/^\d{6}$/) });

router.post('/email/start', async (req, res, next) => {
  try {
    if (!emailConfigured()) return void res.status(503).json({ error: "Email sign-in isn't set up yet." });
    const parsed = EmailBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Enter a valid email address.' });
    const { email } = parsed.data;
    const ip = ipOf(req);
    const wait = Math.max(emailSendByIp.retryAfter(ip), emailSendByAddress.retryAfter(email));
    if (wait) return tooMany(res, wait);
    emailSendByIp.hit(ip);
    emailSendByAddress.hit(email);
    try {
      await sendEmailCode(email);
    } catch {
      return void res.status(502).json({ error: "Couldn't send the email. Try again in a minute." });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/email/verify', async (req, res, next) => {
  try {
    if (!emailConfigured()) return void res.status(503).json({ error: "Email sign-in isn't set up yet." });
    const parsed = EmailVerify.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Enter the 6-digit code from the email.' });
    const { email, code } = parsed.data;
    const ip = ipOf(req);
    const wait = loginByIp.retryAfter(ip);
    if (wait) return tooMany(res, wait);
    if (!checkEmailCode(email, code)) {
      loginByIp.hit(ip);
      return void res.status(401).json({ error: "That code isn't right, or it expired. Check the email or send a new one." });
    }
    const store = await getAuthStore();
    await signInOrAskUsername(res, await store.findByEmail(email), { kind: 'email', email }, email.split('@')[0]);
  } catch (err) {
    next(err);
  }
});

const Complete = z.object({ signupToken: z.string().min(10).max(4096), username: Username });

function usernameProblem(username: string): string | null {
  return USERNAME_RE.test(username) ? null : 'Usernames can only use letters, numbers and underscores (max 30).';
}

// Live check while picking a username (only for someone holding a signupToken).
router.post('/username-check', async (req, res, next) => {
  try {
    const parsed = Complete.safeParse(req.body);
    if (!parsed.success || !readSignupToken(parsed.data.signupToken)) {
      return void res.status(400).json({ error: 'Start again with Google or email.' });
    }
    const problem = usernameProblem(parsed.data.username);
    if (problem) return void res.json({ available: false, error: problem });
    const taken = await (await getAuthStore()).findByUsername(parsed.data.username);
    res.json({ available: !taken, error: taken ? 'That username is taken.' : undefined });
  } catch (err) {
    next(err);
  }
});

router.post('/complete', async (req, res, next) => {
  try {
    const parsed = Complete.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Pick a username.' });
    const claim = readSignupToken(parsed.data.signupToken);
    if (!claim) return void res.status(400).json({ error: 'That took too long. Start again with Google or email.' });
    const { username } = parsed.data;
    const problem = usernameProblem(username);
    if (problem) return void res.status(400).json({ error: problem });

    const store = await getAuthStore();
    // Already finished on another tab/device: just sign in.
    const already = claim.kind === 'google' ? await store.findByGoogleSub(claim.sub) : await store.findByEmail(claim.email);
    if (already) return void res.json(await startSession(already));

    const ip = ipOf(req);
    const wait = signupByIp.retryAfter(ip);
    if (wait) return tooMany(res, wait);
    if (await store.findByUsername(username)) return void res.status(409).json({ error: 'That username is taken.' });
    const created = await store.createUser({
      id: randomUUID(), username, passwordHash: null,
      googleSub: claim.kind === 'google' ? claim.sub : null,
      email: claim.email,
    });
    if (!created) {
      // Lost a race for the username, or the email belongs to a password account made meanwhile.
      if (await store.findByUsername(username)) return void res.status(409).json({ error: 'That username is taken.' });
      return void res.status(409).json({ error: 'That email is already on an account. Log in with it instead.' });
    }
    signupByIp.hit(ip);
    logger.info({ userId: created.id, via: claim.kind }, 'account created');
    res.status(201).json(await startSession(created));
  } catch (err) {
    next(err);
  }
});

router.post('/logout-others', requireAuth, async (req, res, next) => {
  try {
    await (await getAuthStore()).deleteUserSessions(req.user!.id, req.sessionTokenHash);
    forgetUser(req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const store = await getAuthStore();
    await store.deleteSession(req.sessionTokenHash!);
    forgetSession(req.sessionTokenHash!);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

const MePatch = z.object({ hasSeenTutorial: z.boolean().optional(), isPrivate: z.boolean().optional() })
  .refine(b => b.hasSeenTutorial !== undefined || b.isPrivate !== undefined);

router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const parsed = MePatch.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid request' });
    const store = await getAuthStore();
    const id = req.user!.id;
    if (parsed.data.hasSeenTutorial !== undefined) await store.setTutorialSeen(id, parsed.data.hasSeenTutorial);
    if (parsed.data.isPrivate !== undefined) {
      await store.setPrivate(id, parsed.data.isPrivate);
      // Going public lets everyone who asked in.
      if (!parsed.data.isPrivate) await store.acceptAllPending(id);
    }
    forgetUser(id);
    res.json({ user: await store.findById(id) });
  } catch (err) {
    next(err);
  }
});

export default router;
