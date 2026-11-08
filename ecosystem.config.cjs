module.exports = {
  apps: [{
    name: 'minuraamatupidamine',
    cwd: 'D:/programmid/MinuRaamatupidamine',
    script: 'src/server.js',
    instances: 1,
    exec_mode: 'fork',
    env: {
      NODE_ENV: 'production',
      PORT: 3000,
      TRUST_PROXY: '1',
      HTTPS: '1'
      // SESSION_SECRET jms sea .env failis (dotenv laeb selle)
    },
    max_memory_restart: '300M',
    time: true
  }]
};
