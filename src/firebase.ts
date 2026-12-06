// The previous Firebase-backed data layer has been replaced by Neon Auth + Vercel Functions.
// Kept as a small compatibility export for components using the Firestore-shaped API.
export const db = Object.freeze({ provider: "neon-api" });
