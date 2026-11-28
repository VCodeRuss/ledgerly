@echo off
rem Run Firefly III's own recurrence cron, never create transactions in Ledgerly.
cd /d "%~dp0.."
docker compose --env-file .env.dev -f docker-compose.dev.yml exec -T --user www-data firefly php /var/www/html/artisan firefly-iii:cron --create-recurring
exit /b %errorlevel%
