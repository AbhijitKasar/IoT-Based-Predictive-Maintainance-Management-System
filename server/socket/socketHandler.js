'use strict';

/**
 * socketHandler.js
 * Initializes Socket.IO event listeners and exports an emit helper.
 * The io instance is set on the Express app via app.set('io', io)
 * and retrieved in controllers via req.app.get('io').
 */

let _io = null;

const initSocket = (io) => {
  _io = io;

  io.on('connection', (socket) => {
    console.log(`[SOCKET] Client connected: ${socket.id}`);

    socket.on('disconnect', (reason) => {
      console.log(`[SOCKET] Client disconnected: ${socket.id} — reason: ${reason}`);
    });
  });

  console.log('[SOCKET] Socket.IO initialized.');
};

/**
 * Emit a new sensor reading to all connected browser clients.
 * @param {object} io - Socket.IO server instance
 * @param {object} data - Enriched sensor reading payload
 */
const emitSensorData = (io, data) => {
  if (io) {
    io.emit('new_sensor_data', data);
  }
};

module.exports = { initSocket, emitSensorData };
