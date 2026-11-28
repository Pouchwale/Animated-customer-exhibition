// Vercel serverless function: every /api/* request (see the rewrites in vercel.json) goes to the Express app.
// The app is built into server/dist/vercel.js by `npm run build` before Vercel packages this function.
export { default } from '../server/dist/vercel.js';
