import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
// import firebaseConfig from '../../firebase-applet-config.json';

const firebaseConfig = JSON.parse(
  import.meta.env.VITE_FIREBASE_APPLET_CONFIG ?? "{}",
);

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
