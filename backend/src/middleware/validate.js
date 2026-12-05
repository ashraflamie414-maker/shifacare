const { ZodError } = require('zod');
const { bad } = require('../utils/httpError');

// validate(schema, 'body' | 'query' | 'params'): replaces the input with the parsed (cleaned) value.
const validate = (schema, where = 'body') => (req, res, next) => {
  try {
    req[where] = schema.parse(req[where] ?? {});
    next();
  } catch (e) {
    if (e instanceof ZodError) {
      const details = e.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      return next(bad(details[0] ? `${details[0].path ? details[0].path + ': ' : ''}${details[0].message}` : 'Invalid input', { details }));
    }
    next(e);
  }
};
module.exports = validate;
