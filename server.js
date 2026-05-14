'use strict';

require('dotenv').config();

const http = require('http');
const { Server } = require('socket.io');

const connectDB = require('./server/config/db');
const app = require('./server/app');
const { initSocket } = require('./server/socket/socketHandler');
const { initScheduler } = require('./server/services/schedulerService');

const PORT = process.env.PORT || 3000;

const start = async () => {
  // ── Connect to MongoDB ───────────────────────────────────────────────────────
  await connectDB();

  // ── Create HTTP server ───────────────────────────────────────────────────────
  const httpServer = http.createServer(app);

  // ── Initialize Socket.IO ─────────────────────────────────────────────────────
  const io = new Server(httpServer, {
    cors: { origin: '*' },
    transports: ['websocket', 'polling'],
  });

  // Make io accessible inside route controllers via req.app.get('io')
  app.set('io', io);

  // Register Socket.IO connection/disconnect logging
  initSocket(io);

  // ── Start scheduler (daily report at 08:00) ─────────────────────────────────
  initScheduler();

  // ── Listen ───────────────────────────────────────────────────────────────────
  httpServer.listen(PORT, () => {
    console.log(`\n⚡ IoT Maintenance Server running on http://localhost:${PORT}`);
    console.log(`   Environment : ${process.env.NODE_ENV || 'development'}`);
    console.log(`   Dashboard   : http://localhost:${PORT}`);
    console.log(`   API Base    : http://localhost:${PORT}/api\n`);
  });

  // ── Graceful shutdown ────────────────────────────────────────────────────────
  const shutdown = (signal) => {
    console.log(`\n[SERVER] ${signal} received. Shutting down gracefully...`);
    httpServer.close(() => {
      console.log('[SERVER] HTTP server closed.');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

start().catch((err) => {
  console.error('[SERVER] Fatal startup error:', err.message);
  process.exit(1);
});
