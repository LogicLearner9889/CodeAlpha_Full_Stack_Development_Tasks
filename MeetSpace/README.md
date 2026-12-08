# MeetSpace

## Run it
| Way | Command |
|---|---|
| Simplest | `npm install` then `npm start` |
| Mac/Linux one-liner | `./start.sh` |
| Windows | double-click `start.bat` |
| Development (auto-restart on edit, Node 18.11+) | `npm run dev` |
| Background / production | `npm i -g pm2` then `npm run pm2:start` |

Open http://localhost:4000 in two browser windows. Register two users and join the
same room code with the same encryption passphrase.

## Background process (PM2)
- Start: `npm run pm2:start`
- Logs: `npm run pm2:logs`
- Stop: `npm run pm2:stop`
- Start on boot: `pm2 startup` then `pm2 save`

## Notes
- Change port: `PORT=5000 npm start` (Mac/Linux) or `set PORT=5000 && npm start` (Windows CMD)
- Camera/mic/screen need HTTPS or localhost. For other devices use a tunnel (`ngrok http 4000`).
- Add a TURN server to `ICE` in public/index.html for strict networks.
