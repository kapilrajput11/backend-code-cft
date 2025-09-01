module.exports = {
  apps: [
    {
      name: 'sportsdual',
      script: 'dist/main.js',
      wait_ready: true,
      kill_timeout: 300000,
    },
  ],
};
