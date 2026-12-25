export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Endpoint not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(err, req, res, _next) {
  const status = Number(err.statusCode || err.status || 500);
  if (status >= 500 && status !== 503) {
    console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err);
  }
  const message =
    status >= 500 && process.env.NODE_ENV === 'production'
      ? 'An internal server error occurred. Please try again shortly.'
      : err.message || 'Request failed';
  res.status(status).json({
    error: message,
    ...(err.code ? { code: err.code } : {})
  });
}
