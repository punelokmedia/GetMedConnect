import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

// Firebase web settings are public. Keep the default project together so a
// partial deployment override cannot mix settings from two Firebase projects.
const defaultConfig = {
  apiKey: 'AIzaSyCDtUGVSLsLniW2T-0LKRWQEnJOnP5BkMo',
  authDomain: 'getmedconnect-4c06a.firebaseapp.com',
  projectId: 'getmedconnect-4c06a',
  appId: '1:171980211826:web:654f0212d0abf68cafa4eb',
};
const override = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
};
const config = Object.values(override).every(Boolean) ? override : defaultConfig;

export const isFirebaseConfigured = Object.values(config).every(Boolean);

export const auth = isFirebaseConfigured
  ? getAuth(getApps().length ? getApp() : initializeApp(config))
  : null;
