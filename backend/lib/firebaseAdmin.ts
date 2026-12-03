import * as admin from 'firebase-admin';

function parseServiceAccount(): admin.ServiceAccount {
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_B64?.trim();
  if (!b64) {
    throw new Error('Variável FIREBASE_SERVICE_ACCOUNT_B64 não configurada.');
  }

  const jsonStr = Buffer.from(b64, 'base64').toString('utf8');
  return JSON.parse(jsonStr) as admin.ServiceAccount;
}

export function getFirebaseAdminApp(): admin.app.App {
  if (admin.apps.length > 0) {
    return admin.app();
  }

  return admin.initializeApp({
    credential: admin.credential.cert(parseServiceAccount()),
  });
}

export function getAdminAuth(): admin.auth.Auth {
  return getFirebaseAdminApp().auth();
}

export function getAdminDb(): admin.firestore.Firestore {
  return getFirebaseAdminApp().firestore();
}

export function getAdminMessaging(): admin.messaging.Messaging {
  return getFirebaseAdminApp().messaging();
}
