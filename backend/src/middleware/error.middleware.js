/* Last stop for errors: log details on the server, send a generic message to the browser. */
function notFound(req, res) {
  res.status(404).json({ error: 'Not found.' });
}

// eslint-disable-next-line no-unused-vars
function handleError(error, req, res, next) {
  console.error(error);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

module.exports = { notFound, handleError };
