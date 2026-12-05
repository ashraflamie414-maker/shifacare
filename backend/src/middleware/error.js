const { HttpError } = require('../utils/httpError');
const config = require('../config');

const notFoundHandler = (req, res) => res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });

// One place that turns every error into a clean JSON answer with the right status code.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.data || {}) });
  if (err.name === 'MulterError') {
    return err.code === 'LIMIT_FILE_SIZE'
      ? res.status(413).json({ error: 'The file is larger than 4 MB.' })
      : res.status(400).json({ error: 'Invalid file upload.' });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) return res.status(400).json({ error: 'Malformed JSON body' });
  if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid value' });
  if (err.name === 'ValidationError') return res.status(400).json({ error: Object.values(err.errors)[0]?.message || 'Invalid data' });
  if (err.code === 11000) return res.status(409).json({ error: 'This value already exists' });
  if (err.message === 'CORS_BLOCKED') return res.status(403).json({ error: 'Origin not allowed' });
  if (!config.isTest) console.error('[error]', req.method, req.originalUrl, err);
  return res.status(500).json({ error: 'Internal server error' });
};

module.exports = { notFoundHandler, errorHandler };
