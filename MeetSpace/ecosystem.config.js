// PM2 process file: keeps the server running in the background and restarts it on crash
module.exports = {
  apps: [{
    name: 'meetspace',
    script: 'server.js',
    env: { NODE_ENV: 'production', PORT: 4000 },
    max_restarts: 10,
    autorestart: true
  }]
};
