import { factories } from '@strapi/strapi';

// Events are append-only: the app only ever appends them. No update/delete over
// the REST API — history must stay intact. `find`/`findOne` are not exposed
// either: reading is done through the custom `GET /diet-checkin-events/me`
// route (see routes/me.ts), scoped to the caller's own history. Leaving
// `findOne` out also keeps `/diet-checkin-events/:id` from shadowing `/me`.
export default factories.createCoreRouter('api::diet-checkin-event.diet-checkin-event', {
  only: ['create'],
});
