import { generateKeyPairSync, type KeyObject } from 'crypto';

import { resolveAccountAction, type ExistingUser } from './strapi-server';

function user(overrides: Partial<ExistingUser>): ExistingUser {
  return { id: 1, provider: 'local', blocked: false, ...overrides };
}

describe('resolveAccountAction', () => {
  it('creates a new account when the e-mail is unknown', () => {
    expect(resolveAccountAction([], 'google', true)).toEqual({ type: 'create' });
  });

  it('refuses to create an account when registration is disabled', () => {
    const action = resolveAccountAction([], 'google', false);
    expect(action.type).toBe('reject');
  });

  it('reuses the existing user on a repeat sign-in with the same provider', () => {
    const existing = user({ provider: 'google' });
    expect(resolveAccountAction([existing], 'google', true)).toEqual({
      type: 'use',
      user: existing,
    });
  });

  it('rejects a repeat sign-in if that account is blocked', () => {
    const existing = user({ provider: 'google', blocked: true });
    const action = resolveAccountAction([existing], 'google', true);
    expect(action.type).toBe('reject');
  });

  it('links a trusted provider (google) onto an existing local account', () => {
    const existing = user({ provider: 'local' });
    expect(resolveAccountAction([existing], 'google', true)).toEqual({
      type: 'link',
      user: existing,
    });
  });

  it('links a trusted provider (apple) onto an existing local account', () => {
    const existing = user({ provider: 'local' });
    expect(resolveAccountAction([existing], 'apple', true)).toEqual({
      type: 'link',
      user: existing,
    });
  });

  it('refuses to link an untrusted provider (facebook) onto an existing local account', () => {
    const existing = user({ provider: 'local' });
    const action = resolveAccountAction([existing], 'facebook', true);
    expect(action.type).toBe('reject');
  });

  it('refuses to link onto a blocked account, regardless of provider', () => {
    const existing = user({ provider: 'local', blocked: true });
    const action = resolveAccountAction([existing], 'google', true);
    expect(action.type).toBe('reject');
  });
});

describe('verifyAppleIdentityToken', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = 'test-key-1';
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as object), kid, alg: 'RS256', use: 'sig' };

  const basePayload = {
    iss: 'https://appleid.apple.com',
    aud: 'cz.kpzapp',
    exp: Math.floor(Date.now() / 1000) + 300,
    email: 'test@privaterelay.appleid.com',
  };

  function sign(payload: object, signingKey: KeyObject = privateKey, signingKid = kid) {
    const jsonwebtoken = require('jsonwebtoken');
    const pem = signingKey.export({ type: 'pkcs8', format: 'pem' });
    return jsonwebtoken.sign(payload, pem, { algorithm: 'RS256', keyid: signingKid });
  }

  // Fresh module per test: the real function caches Apple's keys at module
  // scope, which would otherwise make these tests depend on run order.
  let verifyAppleIdentityToken: typeof import('./strapi-server').verifyAppleIdentityToken;

  beforeEach(() => {
    jest.resetModules();
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ keys: [jwk] }),
    })) as unknown as typeof fetch;
    verifyAppleIdentityToken = require('./strapi-server').verifyAppleIdentityToken;
  });

  it('accepts a validly signed token and returns the e-mail', async () => {
    await expect(verifyAppleIdentityToken(sign(basePayload))).resolves.toEqual({
      email: 'test@privaterelay.appleid.com',
    });
  });

  it('rejects an expired token', async () => {
    const token = sign({ ...basePayload, exp: Math.floor(Date.now() / 1000) - 10 });
    await expect(verifyAppleIdentityToken(token)).rejects.toThrow();
  });

  it('rejects the wrong issuer', async () => {
    const token = sign({ ...basePayload, iss: 'https://evil.example.com' });
    await expect(verifyAppleIdentityToken(token)).rejects.toThrow();
  });

  it('rejects the wrong audience (a different app)', async () => {
    const token = sign({ ...basePayload, aud: 'com.someone.else' });
    await expect(verifyAppleIdentityToken(token)).rejects.toThrow();
  });

  it('rejects a token with no e-mail claim', async () => {
    const { email, ...rest } = basePayload;
    await expect(verifyAppleIdentityToken(sign(rest))).rejects.toThrow();
  });

  it('rejects a token signed with a key Apple never published', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const token = sign(basePayload, other.privateKey, 'unknown-kid');
    await expect(verifyAppleIdentityToken(token)).rejects.toThrow();
  });

  it("fetches Apple's keys once and reuses them for a second token", async () => {
    await verifyAppleIdentityToken(sign(basePayload));
    await verifyAppleIdentityToken(sign({ ...basePayload, email: 'second@example.com' }));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
