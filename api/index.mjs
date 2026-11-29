// Vercel serverless function: every /api/* request (see the rewrites in vercel.json) goes to the Express app.
// The app is built into server/dist/vercel.mjs by `npm run build` before Vercel packages this function.
// If it cannot start (e.g. a missing environment variable), every request gets a JSON 500 naming the problem
// instead of Vercel's bare FUNCTION_INVOCATION_FAILED. Setting names only, never their values.
let app;
let failure;
try {
  ({ default: app } = await import('../server/dist/vercel.mjs'));
} catch (err) {
  console.error('[api] could not start:', err);
  failure = {
    error: 'The server could not start.',
    ...(err?.settings ? { fix: `Check these environment variables in Vercel, then redeploy: ${err.settings.join(', ')}` } : { reason: err?.code ?? err?.name ?? 'startup error' }),
  };
}

export default function handler(req, res) {
  if (app) return app(req, res);
  res.statusCode = 500;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(failure));
}
