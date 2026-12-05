class HttpError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}
const bad = (m, d) => new HttpError(400, m, d);
const unauthorized = (m = 'Authentication required') => new HttpError(401, m);
const forbidden = (m = 'You do not have permission to do this') => new HttpError(403, m);
const notFound = (m = 'Not found') => new HttpError(404, m);
const conflict = (m, d) => new HttpError(409, m, d);
module.exports = { HttpError, bad, unauthorized, forbidden, notFound, conflict };
