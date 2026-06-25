require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.set('io', io);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/projects', require('./src/routes/projects'));
app.use('/api/tasks', require('./src/routes/tasks'));

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'RebornMC Task Manager' }));

// Socket.IO
io.on('connection', (socket) => {
  socket.on('join:project', (projectId) => {
    socket.join(`project:${projectId}`);
  });
  socket.on('leave:project', (projectId) => {
    socket.leave(`project:${projectId}`);
  });
  socket.on('disconnect', () => {});
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 RebornMC Task Manager lancé sur http://localhost:${PORT}`);
});
