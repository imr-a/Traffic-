import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  await setPersistence(auth, browserLocalPersistence);
  try {
    const result = await signInWithPopup(auth, provider);
    // Force a fresh Firebase ID token so the backend always receives a
    // currently valid token after the Google account picker closes.
    return result?.user ? await result.user.getIdToken(true) : null;
  } catch (error) {
    if (error.code === 'auth/popup-blocked' || error.code === 'auth/cancelled-popup-request') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw error;
  }
}

export async function getRedirectGoogleToken() {
  const result = await getRedirectResult(auth);
  return result?.user ? await result.user.getIdToken(true) : null;
}

export function observeGoogleSession(callback) {
  return onAuthStateChanged(auth, callback);
}

export function getCurrentGoogleToken() {
  return auth.currentUser ? auth.currentUser.getIdToken(true) : Promise.resolve(null);
}

export async function signOutGoogleSession() {
  try {
    await firebaseSignOut(auth);
  } catch {
    // Ignore signout error
  }
}
