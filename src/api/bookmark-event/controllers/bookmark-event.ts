import { factories } from '@strapi/strapi';

export default factories.createCoreController(
  'api::bookmark-event.bookmark-event',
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
          .documents('api::bookmark-event.bookmark-event')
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
        .documents('api::bookmark-event.bookmark-event')
        .create({ data: { ...input, user: userId } as any });

      const sanitized = (await this.sanitizeOutput?.(created, ctx)) ?? created;
      ctx.status = 201;
      return this.transformResponse?.(sanitized) ?? { data: sanitized };
    },

    /**
     * `GET /bookmark-events/me` — the caller's current bookmarks, derived by
     * replaying their own event log in chronological order.
     *
     * Unlike progress, this is not monotonic: a `removed` event really drops
     * a slug. That makes this response authoritative rather than something to
     * union with local state — the client replaces its local set with this
     * after flushing its own queue, instead of merging the two.
     *
     * `experienceBookmarkedAt` carries each currently-bookmarked experience's
     * `occurredAt` from the event that (re-)added it — the client uses this to
     * schedule its bookmark reminder, so a bookmark made on another device
     * gets its real save date here instead of the client having to guess
     * "now". A slug removed then re-added later gets the later date, which is
     * the correct "been waiting since" for that bookmark.
     *
     * Response: `{ data: { experiences: string[], topics: string[], experienceBookmarkedAt: Record<string, string> } }`
     */
    async me(ctx) {
      const userId = ctx.state.user?.id;
      if (!userId) return ctx.unauthorized();

      const PAGE = 500;
      const events: { type: string; target: string; slug: string; occurredAt: string }[] = [];
      for (let start = 0; ; start += PAGE) {
        const page = await strapi.documents('api::bookmark-event.bookmark-event').findMany({
          filters: { user: { id: userId } },
          fields: ['type', 'target', 'slug', 'occurredAt'],
          sort: ['occurredAt:asc', 'id:asc'],
          start,
          limit: PAGE,
        });
        events.push(...(page as any[]));
        if (page.length < PAGE) break;
      }

      const topics = new Set<string>();
      // slug -> occurredAt of the event that (re-)added it.
      const experiences = new Map<string, string>();
      for (const event of events) {
        if (event.target === 'topic') {
          if (event.type === 'removed') topics.delete(event.slug);
          else if (event.slug) topics.add(event.slug);
          continue;
        }
        if (event.type === 'removed') experiences.delete(event.slug);
        else if (event.slug) experiences.set(event.slug, event.occurredAt);
      }

      return {
        data: {
          experiences: [...experiences.keys()],
          topics: [...topics],
          experienceBookmarkedAt: Object.fromEntries(experiences),
        },
      };
    },
  }),
);
