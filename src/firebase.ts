import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import firebaseConfig from "../firebase-applet-config.json";

// Firebase remains the identity provider. Application data now lives in Neon
// and is accessed only through authenticated Vercel Functions.
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Kept as a harmless compatibility argument for the Firestore-shaped API
// adapter in src/lib/firestore-api.ts. No Firestore client is initialized.
export const db = Object.freeze({ provider: "neon-api" });
