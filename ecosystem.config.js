// ecosystem.config.js
module.exports = {
  apps: [
    {
      name: 'weston',
      script: 'src/index.js',
      cwd: __dirname,
      watch: false,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      max_memory_restart: '512M',
      kill_timeout: 5000,
      shutdown_with_message: true,
      wait_ready: false,
      env: {
        NODE_ENV: 'production',
      },
      error_file: './logs/weston-error.log',
      out_file: './logs/weston-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
    },
    {
      name: 'weston-web',
      script: 'web/server.js',
      cwd: __dirname,
      watch: false,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      max_memory_restart: '256M',
      kill_timeout: 5000,
      env: {
        NODE_ENV: 'production',
      },
      error_file: './logs/weston-web-error.log',
      out_file: './logs/weston-web-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
    },
  ],
};
