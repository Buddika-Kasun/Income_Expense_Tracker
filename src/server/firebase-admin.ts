import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
// import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

import "dotenv/config";

const firebaseConfig = JSON.parse(
  process.env.VITE_FIREBASE_APPLET_CONFIG ?? "{}",
) as {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  storageBucket: string;
  messagingSenderId: string;
};

if (!firebaseConfig.projectId) {
  throw new Error(
    "FIREBASE_APPLET_CONFIG env var is missing or invalid. " +
      "Set it in .env / Railway variables.",
  );
}

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth();
