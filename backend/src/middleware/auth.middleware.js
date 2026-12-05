/* Decides who the current user is. The browser never chooses its own user ID. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// AUTH_MODE=demo signs every request in as the profile named by an environment variable.
// It is for local development only; server.js refuses to start in demo mode in production
// or on a non-loopback HOST. With real sign-in, both helpers below resolve to the same user.
function signInAs(demoEnvVar, fallbackEnvVar) {
  return (req, res, next) => {
    if (process.env.AUTH_MODE === 'demo') {
      const id = process.env[demoEnvVar] || (fallbackEnvVar && process.env[fallbackEnvVar]);
      if (!UUID.test(id || '')) return next(new Error(`${demoEnvVar} must be a profile UUID.`));
      req.user = { id };
      return next();
    }
    // Supabase Auth sign-in is not implemented yet.
    res.status(401).json({ error: 'Please sign in.' });
  };
}

// Student pages sign in as DEMO_STUDENT_ID; host pages as DEMO_HOST_ID (or the student if unset).
const requireUser = signInAs('DEMO_STUDENT_ID');
const requireHostUser = signInAs('DEMO_HOST_ID', 'DEMO_STUDENT_ID');

module.exports = { requireUser, requireHostUser };
