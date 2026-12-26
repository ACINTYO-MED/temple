/* Firebase project settings for the upload page (admin.html).
   Copy these from Firebase console → Project settings → Your apps → Web app → "SDK setup and configuration" (Config).
   These values are not secret: Firebase security rules (firestore.rules) protect the data. */

export const firebaseConfig = {
  apiKey: "AIzaSyC3gsR_kLHxFaBBtcGvFyH3R9Z9GLfquc0", // Provided after registering
  authDomain: "temple-6ec93.firebaseapp.com",
  projectId: "temple-6ec93",
  storageBucket: "temple-6ec93.firebasestorage.app",
  // Realtime Database address (Firebase console → Realtime Database → Data, shown at the top).
  databaseURL: "https://temple-6ec93-default-rtdb.asia-southeast1.firebasedatabase.app",
  messagingSenderId: "982658797836",
  appId: "1:982658797836:web:be213d223753556897b929", // Provided after registering
};
