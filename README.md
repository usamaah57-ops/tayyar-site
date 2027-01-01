# طيّار — Tayyar

Prototype flight + hotel search (Arabic RTL). Prices are demo until Travelpayouts API is connected server-side.

## Deploy on Railway
1. Create a new GitHub repo (e.g. `tayyar-site`) and push this folder's contents to its root.
2. Railway → New Project → Deploy from GitHub repo → select the repo.
3. Railway auto-detects Node; start command is `npm start` (server.js listens on `$PORT`).
4. Settings → Networking → Generate Domain to get a public `*.up.railway.app` URL.
5. Use that public URL as the Travelpayouts project traffic-source link, join Aviasales, then connect the API token server-side (never in client code/chat).

## Custom domain (later, needs purchase approval)
Railway → Settings → Networking → Custom Domain → add domain, then add the shown CNAME at the registrar.

Domain check 2027-01-01 (RDAP): fly-tayyar.com, tayyarfly.com, flytayyar.com, tayyar.app returned 404 (likely available); gotayyar.com is registered; tayyar.travel inconclusive (403 from RDAP). Verify price/availability at registrar before buying.
