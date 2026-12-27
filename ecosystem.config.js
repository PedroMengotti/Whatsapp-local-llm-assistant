module.exports = {
  apps: [
    {
      name: "secretario-whatsapp",
      script: "./index.js",
      max_memory_restart: "500M",
      cron_restart: "0 4,12,20 * * *",
      autorestart: true,
      watch: false
    }
  ]
};