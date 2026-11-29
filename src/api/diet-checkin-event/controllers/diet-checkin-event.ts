import { factories } from '@strapi/strapi';

export default factories.createCoreController(
  'api::diet-checkin-event.diet-checkin-event',
  ({ strapi }) => ({
    /**
     * The app only ever creates events. The owning user always comes from the
     * JWT — never from the request body — so nobody can write history for
     * someone else. `clientEventId` makes retries idempotent: the app may send
     * its offline queue twice (e.g. the connection drops mid-sync) and the
     * duplicate is answered with the already-stored event instead of an error.
     */
    async create(ctx) {
      const userId = ctx.state.user?.id;
      if (!userId) return ctx.unauthorized();

      const body = (ctx.request.body?.data ?? {}) as Record<string, unknown>;

      const clientEventId = body.clientEventId;
      if (typeof clientEventId === 'string' && clientEventId) {
        const existing = await strapi
          .documents('api::diet-checkin-event.diet-checkin-event')
          .findFirst({ filters: { clientEventId } });
        if (existing) {
          const sanitized = (await this.sanitizeOutput?.(existing, ctx)) ?? existing;
          return this.transformResponse?.(sanitized) ?? { data: sanitized };
        }
      }

      // Drop everything the client may not write (including any `user` it
      // tries to smuggle in), then attach the user from the JWT ourselves —
      // input sanitization rejects `user` in the request body, so the create
      // goes through the documents API instead of the core action.
      const input = ((await this.sanitizeInput?.(body, ctx)) ?? body) as Record<string, unknown>;
      const created = await strapi
        .documents('api::diet-checkin-event.diet-checkin-event')
        .create({ data: { ...input, user: userId } as any });

      const sanitized = (await this.sanitizeOutput?.(created, ctx)) ?? created;
      ctx.status = 201;
      return this.transformResponse?.(sanitized) ?? { data: sanitized };
    },

    /**
     * `GET /diet-checkin-events/me` — the caller's most recent check-in, or
     * `null` if they have never answered. Unlike bookmarks/progress, there is
     * nothing to replay: each row already carries the resulting `dietNow`, so
     * the latest one by `occurredAt` is simply the current state. The app uses
     * this to decide whether to show the one-question baseline (no previous
     * row) or the personalized follow-up (matching `dietNow` against the CMS
     * `options` list) and whether `intervalDays` has elapsed since.
     *
     * Response: `{ data: { dietNow, changed, occurredAt } | null }`
     */
    async me(ctx) {
      const userId = ctx.state.user?.id;
      if (!userId) return ctx.unauthorized();

      const latest = await strapi
        .documents('api::diet-checkin-event.diet-checkin-event')
        .findFirst({
          filters: { user: { id: userId } },
          fields: ['dietNow', 'changed', 'occurredAt'],
          sort: ['occurredAt:desc'],
        });

      return { data: latest ?? null };
    },
  }),
);
