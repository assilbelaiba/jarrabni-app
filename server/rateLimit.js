// Slows down anyone who sends too many requests. It counts per IP address in a Map,
// and each count starts again when its time window ends.

function createLimiter({ limit, windowMs }) {
  const visitors = new Map();

  const cleanUp = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of visitors) if (entry.resetAt <= now) visitors.delete(ip);
  }, 60_000);
  cleanUp.unref(); // this timer alone must not keep the server running

  function count(req) {
    const now = Date.now();
    const entry = visitors.get(req.ip);
    if (entry && entry.resetAt > now) entry.count += 1;
    else visitors.set(req.ip, { count: 1, resetAt: now + windowMs });
  }

  function isBlocked(req) {
    const entry = visitors.get(req.ip);
    return entry !== undefined && entry.resetAt > Date.now() && entry.count >= limit;
  }

  function refuse(req, res) {
    const seconds = Math.max(1, Math.ceil((visitors.get(req.ip).resetAt - Date.now()) / 1000));
    res.set('Retry-After', String(seconds));
    res.status(429).json({ error: 'too_many_requests', message: 'Too many requests. Wait a little, then try again.' });
  }

  function middleware(req, res, next) {
    if (isBlocked(req)) return refuse(req, res);
    count(req);
    next();
  }

  return { count, isBlocked, refuse, middleware };
}

module.exports = { createLimiter };
