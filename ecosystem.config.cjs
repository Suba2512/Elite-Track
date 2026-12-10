module.exports = {
  apps: [
    {
      name: 'elite-track-backend',
      script: 'Obj3/dist/server.js',
      instances: 1, // Keep single instance so scheduled discovery & 10 PM IST cron do not duplicate
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      env: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
    },
  ],
};
