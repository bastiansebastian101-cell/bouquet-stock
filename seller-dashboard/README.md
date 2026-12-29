# navazano.cz seller dashboard

A private website for you (the owner) and your sellers: training, places, call records, orders and an owner overview.
Everyone uses the same link and logs in with their own name and password.

- It is a separate app. It does **not** change your navazano.cz website or the bouquet stock app.
- It runs on your own server. All data stays there, in one database file.
- It uses no AI service and no outside code libraries.

---

## 1. What you need

1. **A small server (VPS)** with Ubuntu 24.04 and 1 GB of memory or more. Any hosting company is fine.
   Ordinary web hosting that only offers PHP will not work.
2. **A web address** for the dashboard. Either:
   - a completely new domain, or
   - a subdomain such as `prodejci.navazano.cz`. This needs one new DNS record. Your website stays as it is.

## 2. Put it online (about 5 commands)

**Step 1. Point the address to your server.** Where you manage your domain, add a DNS record:
type `A`, name = your chosen address, value = the IP address of your server.

**Step 2. Copy this folder to the server.** On your computer, open a terminal next to the folder `seller-dashboard`:

```
scp -r seller-dashboard root@YOUR_SERVER_IP:/opt/
```

**Step 3. Connect to the server and install Docker:**

```
ssh root@YOUR_SERVER_IP
curl -fsSL https://get.docker.com | sh
```

**Step 4. Write your address into the settings:**

```
cd /opt/seller-dashboard
cp .env.example .env
nano .env
```

Change `DOMAIN=` to your address. Save with Ctrl+O, Enter, and close with Ctrl+X.

**Step 5. Start it:**

```
docker compose up -d --build
docker compose logs app
```

The second command shows your **owner name and password**. Write the password down: it is shown only once.

Open `https://your-address` and log in. The secure connection (https) is set up by itself within a minute or so.
Ports 80 and 443 must be open in the server's firewall.

## 3. First steps after login

1. Click your name at the top right and choose **Změnit heslo / Change password**.
2. Look around with the sample data (5 invented hotels). To see what a seller sees, click **Nové heslo / Reset password** at the sample seller and log in as them in a private window.
3. In **Přehled / Overview**, click **Smazat ukázková data / Delete sample data**. Your own data is not touched.
4. Click **Přidat prodejce / Add seller**. The dashboard makes a password and a ready message with the link. Copy it and send it to the seller.
5. In **Místa / Places**, add places or import them from Excel or CSV. Tick the boxes to assign many places at once.
6. In **Školení / Training**, add your video and check the instructions and FAQ.

### File for importing places

The first row must contain column names. Only the name is required.

| Název | Typ | Adresa | Telefon | Kontaktní osoba | Poznámka | Prodejce |
|---|---|---|---|---|---|---|
| Hotel Příklad | hotel | Hlavní 1, České Budějovice | +420 123 456 789 | Jana | | Petr |

English names (Name, Type, Address, Phone, Contact person, Note, Seller) work too.
A place with the same name and address is not added twice.

## 4. How things are counted

- **Week** = bouquet price × number of bouquets + 50 Kč delivery (one delivery each Monday).
- **Month** = 4 weeks.
- **Commission** = 20 % of the bouquet price, without delivery. One hotel: 999 × 4 × 20 % = 799 Kč per month.
- Only **active** orders count. Samples, paused and cancelled orders are 0 Kč.
- If you change prices, existing orders keep their old price.
- Sellers cannot change prices or delivery fees. When a seller edits an order, you see it marked as changed.
- **Follow-ups:** a new record for the same place closes the older follow-up.
- **Remove a seller:** they cannot log in any more and their places become unassigned. Their records and orders stay.

New orders appear while the dashboard is open (it checks every 15 seconds). It does not send emails or phone notifications.

## 5. Backup (please do this)

Click **Stáhnout zálohu / Download backup** in the overview, for example every Monday. Keep the file private: it contains all customer data.
Uploaded videos are not in this file, so keep your original videos.

**Put a backup back** (this replaces the current data). Copy the file to `/opt/seller-dashboard/backup.db` on the server, then:

```
cd /opt/seller-dashboard
docker compose stop app
docker compose cp backup.db app:/data/navazano.db
docker compose run --rm --user root app sh -c "rm -f /data/navazano.db-wal /data/navazano.db-shm; chown node:node /data/navazano.db"
docker compose start app
```

## 6. Common tasks

Run these in `/opt/seller-dashboard`.

| I want to | Command |
|---|---|
| Set a new owner password (forgotten) | `docker compose exec app node reset-owner.js` |
| Restart | `docker compose restart` |
| See errors | `docker compose logs --tail 50` |
| Update after changing the code | `docker compose up -d --build` |
| Stop | `docker compose down` |

Your data survives restarts and updates. **Never run `docker compose down -v`: the `-v` deletes all data.**

If a seller forgets their password, click **Nové heslo / Reset password** in the overview.

## 7. Try it on your own computer

Install [Node.js](https://nodejs.org) 22.13 or newer. In this folder run:

```
node server.js
```

Your password is printed in the window. Open http://localhost:3000. The data is in the folder `data`.

## 8. Security

- Passwords are stored only as scrypt hashes. Nobody can read them, not even you.
- The server checks every request, so sellers get only their own places, records and orders.
- After 8 wrong passwords, login is blocked for 15 minutes.
- Search engines are told not to list the site.
- Keep the server updated: `apt update && apt upgrade` once a month.
- The dashboard stores names and phone numbers of contact people, so data protection rules (GDPR) apply to you.

## For developers

Node.js with built-in SQLite (`node:sqlite`), no npm packages. Run the tests with `npm test`.
`lib/api.js` has the rules and permissions, `public/app.js` the pages, `public/i18n.js` all Czech and English texts.

## Desktop program (Windows and Mac)

`desktop/build.sh` makes `Navazano-Windows.zip` and `Navazano-Mac.zip`: unzip, double-click, nothing to install.
The program runs only on that one computer and has its own data. Sellers need the server version (part 2).
