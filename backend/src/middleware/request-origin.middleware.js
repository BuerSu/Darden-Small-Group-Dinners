/* State-changing browser requests must originate from this app and use JSON. */
function requireSameOriginJson(req, res, next) {
  const reject = () => res.status(403).json({ error: 'This request must come from this application.' });
  if (req.get('Sec-Fetch-Site') === 'cross-site') return reject();
  const origin = req.get('Origin');
  if (origin) {
    try {
      const expected = new URL(process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`).origin;
      if (new URL(origin).origin !== expected) return reject();
    } catch { return reject(); }
  }
  // JSON triggers CORS preflight for foreign browser origins. CLI clients may omit Origin.
  if (!req.is('application/json')) return res.status(415).json({ error: 'Send this request as application/json.' });
  next();
}
module.exports = { requireSameOriginJson };
