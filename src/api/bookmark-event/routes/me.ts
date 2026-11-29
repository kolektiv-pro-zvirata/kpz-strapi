/**
 * Custom route: the signed-in user's own bookmarks.
 *
 * Kept in its own file (next to the core router) because it is not a CRUD
 * action. The core router deliberately exposes only `create`, so there is no
 * `/bookmark-events/:id` route that could swallow `/bookmark-events/me`.
 */
export default {
  routes: [
    {
      method: 'GET',
      path: '/bookmark-events/me',
      handler: 'bookmark-event.me',
      config: {
        policies: [],
      },
    },
  ],
};
