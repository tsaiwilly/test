const { app } = require('./app');

const initialPort = parseInt(process.env.PORT, 10) || 3000;

function start(port) {
  const server = app.listen(port, () => {
    const address = server.address();
    const actualPort = typeof address === 'object' && address ? address.port : port;
    console.log(`Server running on http://localhost:${actualPort}`);
  });
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE' && port !== 0) {
      console.warn(`Port ${port} in use, falling back to a random available port...`);
      start(0);
      return;
    }
    throw err;
  });
}

start(initialPort);
