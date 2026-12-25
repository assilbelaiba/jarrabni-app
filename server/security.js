// Rules for the browser, sent as headers with every answer. They limit the damage
// if a bug ever lets a student's text run as code on someone else's screen.

const helmet = require('helmet');
const { createLimiter } = require('./rateLimit');

const headers = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"], // only our own files: no inline scripts, nothing from other sites
      scriptSrcAttr: ["'none'"], // no onclick="..." or onerror="..."
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"], // nobody can show our pages inside theirs
      requireTrustedTypesFor: ["'script'"], // the browser refuses innerHTML = "text"
    },
  },
  strictTransportSecurity: false, // turn this on once the site uses HTTPS
});

const requests = createLimiter({ limit: 300, windowMs: 5 * 60 * 1000 });

// For every /api request.
function apiGuard(req, res, next) {
  res.set('Cache-Control', 'no-store'); // answers can be personal, so browsers keep no copy
  const sendsData = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (sendsData && !req.is('application/json')) {
    return res.status(415).json({ error: 'json_only', message: 'Send JSON.' });
  }
  requests.middleware(req, res, next);
}

module.exports = { headers, apiGuard };
