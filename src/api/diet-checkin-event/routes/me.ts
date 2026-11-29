/**
 * Custom route: the signed-in user's own latest diet check-in.
 *
 * Kept in its own file (next to the core router) because it is not a CRUD
 * action. The core router deliberately exposes only `create`, so there is no
 * `/diet-checkin-events/:id` route that could swallow `/diet-checkin-events/me`.
 */
export default {
  routes: [
    {
      method: 'GET',
      path: '/diet-checkin-events/me',
      handler: 'diet-checkin-event.me',
      config: {
        policies: [],
      },
    },
  ],
};
