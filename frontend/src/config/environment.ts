const readEnv = (value: string | undefined, fallback = ""): string => value?.trim() || fallback;

export const environment = {
  apiBaseUrl: readEnv(import.meta.env.VITE_API_BASE_URL, "http://localhost:8000/api/v1"),
  firebase: {
    apiKey: readEnv(import.meta.env.VITE_FIREBASE_API_KEY),
    authDomain: readEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: readEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID),
    storageBucket: readEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: readEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: readEnv(import.meta.env.VITE_FIREBASE_APP_ID),
  },
} as const;

export const isFirebaseConfigured = Object.values(environment.firebase).every(Boolean);
