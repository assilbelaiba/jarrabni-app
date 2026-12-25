const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { headers, apiGuard } = require('./security');
const { deleteOldWorkFolders } = require('./runner/sandbox');
const { Refused, giveBackUnfinishedTries } = require('./runs');
const { InvalidField } = require('./validate');
const reviews = require('./grader/reviews');

const app = express();
// 127.0.0.1 means only this PC. For the pilot, HOST=0.0.0.0 also lets phones and PCs on the same Wi-Fi in.
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3000;

// Every request goes through these from top to bottom, until one of them answers.
app.use(headers);
app.use((req, res, next) => {
  const start = Date.now();
  // Log the path without the "?..." part, and never the headers: they can hold secrets.
  const { method, path: url } = req;
  res.on('finish', () => console.log(`${method} ${url} ${res.statusCode} ${Date.now() - start}ms`));
  next();
});
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api', apiGuard, express.json({ limit: '100kb' }));
app.use('/api', (req, res, next) => {
  req.body ??= {}; // an empty request has no body at all, and reading a field of it would crash
  next();
});
app.use('/api/trials', require('./routes/trials'));
app.use('/api/runs', require('./routes/runs'));
app.use('/api/leaderboard', require('./routes/leaderboard'));
app.use('/api/company', require('./routes/company'));
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'not_found', message: 'This address does not exist.' });
});

// Express calls this when any route above throws. It needs all four arguments.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof InvalidField) {
    return res.status(400).json({ error: 'invalid_field', field: error.field, message: error.message });
  }
  if (error instanceof Refused) {
    return res.status(error.status).json({ error: error.error, message: error.message });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'too_large', message: 'Your file is larger than 50 KB.' });
  }
  if (error.type?.startsWith('entity.') || error.type?.startsWith('encoding.') || error instanceof URIError) {
    return res.status(400).json({ error: 'bad_request', message: 'The request could not be read.' });
  }
  console.error(error); // the details stay on the server
  res.status(500).json({ error: 'server_error', message: 'Something went wrong on our side. Try again.' });
});

// True for "npm start". False when a test loads this file, because tests choose their own port.
if (require.main === module) {
  app.listen(PORT, HOST, (error) => {
    if (error) throw error;
    console.log(`yo http://localhost:${PORT}`);
    if (HOST === '0.0.0.0') {
      const addresses = Object.values(os.networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
      console.log('From another device on your Wi-Fi, try:');
      for (const { address } of addresses) console.log(`  http://${address}:${PORT}`);
    }
    // Only now: a second server on the same port has already stopped at the error above.
    deleteOldWorkFolders();
    giveBackUnfinishedTries();
    reviews.start();
  });
}

module.exports = app;
