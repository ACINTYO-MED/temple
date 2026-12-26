# Firebase setup for the admin page

The admin page (`admin.html`) uses Firebase for the login, and to keep the GitHub key
in one private place so every admin can upload from any device. Firebase's free plan is enough.

## 1. Project and login (done)

- Project: `temple-6ec93`, connected in `js/firebase-config.js`.
- **Authentication → Sign-in method → Email/Password** is turned on.
- **Authentication → Settings → Authorized domains** includes `aghorchinnamasta.org`.

## 2. Allow only the people you add (required)

**Authentication → Settings → User actions** → untick **Enable create (sign-up)** → **Save**.
Without this, anyone could create their own account and read the GitHub key.

## 3. Add the people who may log in

**Authentication → Users → Add user**: type the person's email and a password, then **Add user**.
To stop someone, select them there and **Delete account** (or **Disable account**).

## 4. Create the database for the GitHub key (once, about 2 minutes, free, no card)

1. **Build → Realtime Database → Create Database**.
2. Location: **Singapore (asia-southeast1)**. Choose **Start in locked mode**. **Enable**.
3. Open the **Rules** tab, delete everything there, paste the whole of `database.rules.json`, and click **Publish**.
4. On the **Data** tab, check that the address at the top is
   `https://temple-6ec93-default-rtdb.asia-southeast1.firebasedatabase.app`.
   If it is different (another location was chosen), put that address in `databaseURL` in `js/firebase-config.js`.

Nothing else is needed in the database: the admin page saves the key there itself.

## 5. Save the GitHub key once

1. Open `https://aghorchinnamasta.org/admin.html` and log in.
2. Paste the GitHub key when asked (how to make it is shown on that screen) and save.
   From then on every admin, on any device, uploads without the key.
3. If a key saved earlier on a device is found, the page moves it into Firebase automatically.

If the database from step 4 is not created yet, the key is kept on that device only, and
uploads still work there.
