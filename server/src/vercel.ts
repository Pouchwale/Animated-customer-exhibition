/**
 * Vercel entry point: the whole API as one serverless function (api/index.mjs re-exports this). Vercel serves the
 * website itself (client/dist) as static files, so this app only answers /api/*. No listen(), no keep-alive ping:
 * Vercel starts and stops function instances itself. The database is Supabase, through its transaction pooler.
 */
import { env } from './config/env.js';
import { getProvider } from './engine/index.js';
import { createApp } from './app.js';

getProvider(env.RECOMMENDER); // fail fast on a bad RECOMMENDER value

export default createApp();
