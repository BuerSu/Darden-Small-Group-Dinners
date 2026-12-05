/* Last stop for errors: log details on the server, send a safe message to the browser. */
function notFound(req, res) {
  res.status(404).json({ error: 'Not found.' });
}

// Errors the service/controller created on purpose (validation, not found,
// forbidden) carry a 4xx status and a message that is safe to show the user.
// Anything else is a 500 with a generic message, so database details never leak.
function handleError(error, req, res, next) {
  console.error(error);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Please try again.' : error.message });
}

module.exports = { notFound, handleError };
