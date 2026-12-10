import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import bundledFirebaseConfig from '../../firebase-applet-config-dev.json';

let envFirebaseConfig: Record<string, unknown> = {};
if (import.meta.env.VITE_FIREBASE_APPLET_CONFIG) {
  try {
    envFirebaseConfig = JSON.parse(import.meta.env.VITE_FIREBASE_APPLET_CONFIG);
  } catch (err) {
    console.warn('Invalid VITE_FIREBASE_APPLET_CONFIG JSON, falling back to firebase-applet-config.json:', err);
  }
}

const firebaseConfig =
  typeof envFirebaseConfig.projectId === 'string' && envFirebaseConfig.projectId
    ? envFirebaseConfig
    : bundledFirebaseConfig;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
