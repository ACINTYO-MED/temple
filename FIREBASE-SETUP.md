# Firebase setup for the admin page

The admin page (`admin.html`) uses Firebase only to check the login email and password.
It does not use a Firebase database. Firebase's free plan is enough.

## 1. Project and login (done)

- Project: `temple-6ec93`, connected in `js/firebase-config.js`.
- **Authentication → Sign-in method → Email/Password** is turned on.
- **Authentication → Settings → Authorized domains** includes `aghorchinnamasta.org`.

## 2. Add the people who may log in

**Authentication → Users → Add user**: type the person's email and a password, then **Add user**.
Only people listed there can log in. To stop someone, select them there and **Delete account** (or **Disable account**).

Recommended: **Authentication → Settings → User actions** → untick **Enable create (sign-up)**,
so nobody can create their own account; only the people you add can log in.

## 3. First login on each device

1. Open `https://aghorchinnamasta.org/admin.html` and log in.
2. The first time on a device, paste the GitHub key (how to make it is shown on that screen).
   It is saved in that browser only.
3. Upload photos and videos. They appear on the ఫోటోలు and వీడియోలు pages within 1–2 minutes.
