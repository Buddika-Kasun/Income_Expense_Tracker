import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import bundledFirebaseConfig from '../../firebase-applet-config-dev.json' with { type: 'json' };

import "dotenv/config";

type FirebaseAppletConfig = {
  projectId: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  storageBucket?: string;
  messagingSenderId?: string;
};

let envFirebaseConfig: Partial<FirebaseAppletConfig> = {};
if (process.env.VITE_FIREBASE_APPLET_CONFIG) {
  try {
    envFirebaseConfig = JSON.parse(process.env.VITE_FIREBASE_APPLET_CONFIG);
  } catch (err) {
    console.warn('Invalid VITE_FIREBASE_APPLET_CONFIG JSON, falling back to firebase-applet-config.json:', err);
  }
}

const firebaseConfig: FirebaseAppletConfig = envFirebaseConfig.projectId
  ? (envFirebaseConfig as FirebaseAppletConfig)
  : bundledFirebaseConfig;
  // : {
  //   projectId: process.env.FIREBASE_PROJECT_ID || '',
  // };


if (!firebaseConfig?.projectId) {
  throw new Error(
    "Firebase config is missing projectId. Set VITE_FIREBASE_APPLET_CONFIG or provide firebase-applet-config.json.",
  );
}

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth();
