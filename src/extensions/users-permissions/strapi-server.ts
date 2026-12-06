/**
 * Account linking for third-party sign-in.
 *
 * Strapi's stock `providers.connect` matches an existing user on **email AND
 * provider together**. So somebody who registered with a password and later
 * taps "Sign in with Google" hits `Email is already taken.` and cannot get in —
 * the two records are treated as different people even though it is one human
 * with one mailbox. Turning off `unique_email` is worse: it creates a second
 * account, and this app hangs progress off `user.id`, so the user would lose
 * every completed experience.
 *
 * This override keeps one account per email address and attaches the provider
 * to it.
 *
 * ## Why not link every provider automatically
 *
 * Linking on email alone is an account-takeover path when the provider does not
 * guarantee the address belongs to the person signing in. Google and Apple do
 * (Google requires a verified address on the account; Apple issues the address
 * itself). Facebook historically did not, and Strapi's built-in Facebook
 * profile mapper does not return a verification flag at all, so there is
 * nothing to check even if we wanted to.
 *
 * Providers listed in `TRUSTED_PROVIDERS` therefore link silently. Anything
 * else is refused with a message telling the user to sign in with their
 * password first — deliberately a dead end rather than a silent takeover.
 */

const TRUSTED_PROVIDERS = ['google', 'apple'];

/** Message the app matches on to offer "sign in with your password instead". */
const UNTRUSTED_LINK_ERROR = 'Tento e-mail už u nás účet má. Přihlas se prosím heslem.';

const jwt = require('jsonwebtoken');
const jwkToPem = require('jwk-to-pem');

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';
/** The app's bundle id (see `app.json`'s `ios.bundleIdentifier`) — the `aud`
 * claim on a token from native Sign in with Apple (no browser involved, so
 * there is no separate Services ID to configure). */
const APPLE_AUDIENCE = process.env.APPLE_BUNDLE_ID || 'cz.kpzapp';

let appleKeysCache: { keys: any[]; fetchedAt: number } | null = null;

async function getApplePublicKey(kid: string): Promise<string> {
  const isStale = !appleKeysCache || Date.now() - appleKeysCache.fetchedAt > 60 * 60 * 1000;
  if (isStale) {
    const res = await fetch(APPLE_KEYS_URL);
    if (!res.ok) throw new Error('Nepodařilo se ověřit přihlášení přes Apple.');
    const body: any = await res.json();
    appleKeysCache = { keys: body.keys, fetchedAt: Date.now() };
  }
  const key = appleKeysCache!.keys.find((k: any) => k.kid === kid);
  if (!key) throw new Error('Nepodařilo se ověřit přihlášení přes Apple.');
  return jwkToPem(key);
}

/**
 * Verifies an Apple `identityToken` — a JWT the OS hands straight to the
 * client during native Sign in with Apple, with no browser redirect and
 * therefore no `access_token` exchange like Google/Facebook go through.
 *
 * The `email` claim is present on *every* sign-in, not just the first one
 * (unlike the `email`/`fullName` fields the client also gets back from
 * `AppleAuthentication.signInAsync()`, which Apple only fills in once) — so
 * deriving the account email from the verified token here, rather than from
 * what the client reports, works for repeat logins too.
 */
export async function verifyAppleIdentityToken(identityToken: string): Promise<{ email: string }> {
  const decoded = jwt.decode(identityToken, { complete: true });
  const kid = decoded?.header?.kid;
  if (!kid) throw new Error('Neplatný token od Apple.');

  const pem = await getApplePublicKey(kid);
  const payload = jwt.verify(identityToken, pem, {
    algorithms: ['RS256'],
    issuer: APPLE_ISSUER,
    audience: APPLE_AUDIENCE,
  });

  if (!payload?.email) throw new Error('Apple neposkytlo e-mailovou adresu.');
  return { email: String(payload.email).toLowerCase() };
}

export interface ExistingUser {
  id: number;
  provider: string;
  blocked: boolean;
}

export type AccountAction =
  | { type: 'use'; user: ExistingUser }
  | { type: 'create' }
  | { type: 'link'; user: ExistingUser }
  | { type: 'reject'; reason: string };

/**
 * The actual account-linking decision, pulled out of `connect()` as a pure
 * function (no DB/HTTP calls) so it can be unit-tested directly against
 * plain data instead of needing a live Strapi + database instance.
 *
 * `existing` is every user already found for the incoming e-mail — at most
 * one per provider, since `connect()` always matches by e-mail first.
 */
export function resolveAccountAction(
  existing: ExistingUser[],
  provider: string,
  allowRegister: boolean,
): AccountAction {
  // Already signed in with this exact provider before — nothing to do.
  const sameProvider = existing.find((u) => u.provider === provider);
  if (sameProvider) {
    if (sameProvider.blocked) return { type: 'reject', reason: 'Your account has been blocked.' };
    return { type: 'use', user: sameProvider };
  }

  if (existing.length === 0) {
    if (!allowRegister) return { type: 'reject', reason: 'Register action is actually not available.' };
    return { type: 'create' };
  }

  // The email is known under a different provider (typically 'local').
  const [user] = existing;
  if (user.blocked) return { type: 'reject', reason: 'Your account has been blocked.' };

  if (!TRUSTED_PROVIDERS.includes(provider)) {
    return { type: 'reject', reason: UNTRUSTED_LINK_ERROR };
  }

  // Link: keep the same user id (and therefore all their progress), just
  // record which provider they came in with.
  return { type: 'link', user };
}

export default (plugin: any) => {
  addDeleteMe(plugin);

  // Strapi's own provider registry (services/providers-registry.js) ships
  // google/facebook/github/… but no Apple entry — add one so the stock
  // `/api/auth/apple/callback?access_token=<identityToken>` route (same one
  // Google/Facebook use) accepts Apple's token too.
  const baseProvidersRegistryFactory = plugin.services['providers-registry'];
  plugin.services['providers-registry'] = (ctx: { strapi: any }) => {
    const registry = baseProvidersRegistryFactory(ctx);
    registry.add('apple', {
      enabled: true,
      icon: 'apple',
      grantConfig: {},
      async authCallback({ accessToken }: { accessToken: string }) {
        const { email } = await verifyAppleIdentityToken(accessToken);
        return { username: email.split('@')[0], email };
      },
    });
    return registry;
  };

  const baseProvidersFactory = plugin.services.providers;

  plugin.services.providers = ({ strapi }: { strapi: any }) => {
    const base = baseProvidersFactory({ strapi });

    /** Same as the plugin's internal helper, which is not exported. */
    const getProfile = async (provider: string, query: any) => {
      const accessToken = query.access_token || query.code || query.oauth_token;
      const providers = await strapi
        .store({ type: 'plugin', name: 'users-permissions', key: 'grant' })
        .get();
      return strapi
        .plugin('users-permissions')
        .service('providers-registry')
        .run({ provider, query, accessToken, providers });
    };

    return {
      ...base,

      async connect(provider: string, query: any) {
        const accessToken = query.access_token || query.code || query.oauth_token;
        if (!accessToken) throw new Error('No access_token.');

        const profile = await getProfile(provider, query);
        const email = String(profile.email ?? '').toLowerCase();
        if (!email) throw new Error('Email was not available.');

        const userQuery = strapi.db.query('plugin::users-permissions.user');
        const existing = await userQuery.findMany({ where: { email } });
        const advanced = await strapi
          .store({ type: 'plugin', name: 'users-permissions', key: 'advanced' })
          .get();

        const action = resolveAccountAction(existing, provider, !!advanced.allow_register);

        switch (action.type) {
          case 'use':
            return action.user;
          case 'reject':
            throw new Error(action.reason);
          case 'create':
            return createUser(strapi, { profile, email, provider, advanced });
          case 'link':
            // `confirmed` is set because the provider has already established
            // they control the mailbox.
            strapi.log.info(
              `[users-permissions] linking ${provider} to existing user ${action.user.id} (${email})`,
            );
            return userQuery.update({
              where: { id: action.user.id },
              data: { provider, confirmed: true },
            });
        }
      },
    };
  };

  return plugin;
};

/** Mirrors the plugin's own user creation for a first-time provider sign-in. */
async function createUser(
  strapi: any,
  {
    profile,
    email,
    provider,
    advanced,
  }: { profile: any; email: string; provider: string; advanced: any },
) {
  const defaultRole = await strapi.db
    .query('plugin::users-permissions.role')
    .findOne({ where: { type: advanced.default_role } });

  const base = (profile.username && String(profile.username).trim()) || email.split('@')[0];
  const username = await findValidUsername(strapi, base);

  return strapi.db.query('plugin::users-permissions.user').create({
    data: { ...profile, username, email, provider, role: defaultRole.id, confirmed: true },
  });
}

/** Append a suffix until the username is free, like the plugin does. */
async function findValidUsername(strapi: any, base: string) {
  const userQuery = strapi.db.query('plugin::users-permissions.user');
  let candidate = base;
  for (let i = 0; i < 20; i++) {
    const taken = await userQuery.findOne({ where: { username: candidate } });
    if (!taken) return candidate;
    candidate = `${base}${Math.floor(Math.random() * 10000)}`;
  }
  return `${base}${Date.now()}`;
}


/**
 * `DELETE /users/me` — the caller deletes their own account.
 *
 * The id comes from the JWT, never from the path, so this can only ever remove
 * the caller. That is also why the stock `DELETE /users/:id` (the `destroy`
 * action) stays ungranted: handing it to signed-in users would let anyone
 * delete anyone by guessing an id.
 *
 * The route is **unshifted**, not pushed: `/users/:id` is already registered
 * and would otherwise match `/users/me` first, with `:id = 'me'`.
 */
function addDeleteMe(plugin: any) {
  plugin.controllers.user.deleteMe = async (ctx: any) => {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();

    // Both logs have a required relation to the user, so they go first.
    const removed = await strapi.db
      .query('api::progress-event.progress-event')
      .deleteMany({ where: { user: userId } });
    const removedBookmarks = await strapi.db
      .query('api::bookmark-event.bookmark-event')
      .deleteMany({ where: { user: userId } });

    await strapi.db.query('plugin::users-permissions.user').delete({ where: { id: userId } });

    strapi.log.info(
      `[users-permissions] user ${userId} deleted their account (${removed?.count ?? 0} progress events, ${removedBookmarks?.count ?? 0} bookmark events)`,
    );
    ctx.status = 204;
  };

  plugin.routes['content-api'].routes.unshift({
    method: 'DELETE',
    path: '/users/me',
    handler: 'user.deleteMe',
    config: { prefix: '', policies: [] },
  });
}
