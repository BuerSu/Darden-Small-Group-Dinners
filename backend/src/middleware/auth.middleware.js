/* Decides who the current user is. The browser never chooses its own user ID. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// AUTH_MODE=demo signs every request in as DEMO_STUDENT_ID. It is for local development only;
// server.js refuses to start in demo mode in production or on a non-loopback HOST.
function requireUser(req, res, next) {
  if (process.env.AUTH_MODE === 'demo') {
    const id = process.env.DEMO_STUDENT_ID;
    if (!UUID.test(id || '')) return next(new Error('DEMO_STUDENT_ID must be a profile UUID.'));
    req.user = { id };
    return next();
  }
  // Supabase Auth sign-in is not implemented yet.
  res.status(401).json({ error: 'Sign in to browse dinners.' });
}

module.exports = { requireUser };
