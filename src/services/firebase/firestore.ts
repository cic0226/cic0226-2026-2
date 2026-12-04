import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { app } from './app';
import { emulatorHost, useEmulators } from '@/config/firebase.config';
export const db = getFirestore(app);
const state = globalThis as typeof globalThis & { __mapeeiFirestoreEmulator?: boolean };
if (useEmulators && !state.__mapeeiFirestoreEmulator) {
  connectFirestoreEmulator(db, emulatorHost, 8080);
  state.__mapeeiFirestoreEmulator = true;
}
