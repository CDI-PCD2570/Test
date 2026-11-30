import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { GoogleSheetConnectionInfo } from '../types/budget';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

const googleProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory token caching (never persisted to localStorage/sessionStorage)
let isSigningIn = false;
let cachedGoogleAccessToken: string | null = null;

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedGoogleAccessToken = null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (code === 'auth/popup-closed-by-user') {
    return 'ปิดหน้าต่างเข้าสู่ระบบ Google ก่อนดำเนินการเสร็จสิ้น';
  }
  if (code === 'auth/popup-blocked') {
    return 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปเพื่อเข้าสู่ระบบด้วย Google';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'โดเมนนี้ยังไม่ได้รับอนุญาตในการตั้งค่า Google Sign-In';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'คำขอเข้าสู่ระบบก่อนหน้าถูกยกเลิก กรุณาลองใหม่อีกครั้ง';
  }
  return err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อบัญชี Google ได้';
}

export function initFirebaseAuth(
  onChange: (user: User | null, accessToken: string | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      cachedGoogleAccessToken = null;
    }
    onChange(user, user ? cachedGoogleAccessToken : null);
  });
}

export async function upsertUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (
    user.displayName?.trim() ||
    user.email?.split('@')[0] ||
    'ผู้ใช้งาน Google'
  ).slice(0, 120);
  const photoURL = user.photoURL?.trim().slice(0, 500) || undefined;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        displayName,
        photoURL: photoURL || deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function signInWithGoogle(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedGoogleAccessToken = credential?.accessToken || null;
    await upsertUserProfile(result.user);
    return {
      user: result.user,
      accessToken: cachedGoogleAccessToken,
    };
  } catch (err) {
    throw new Error(formatGoogleAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function signOutFromGoogle(): Promise<void> {
  cachedGoogleAccessToken = null;
  await signOut(auth);
}

function buildOptionalSheetFieldsForCreate(
  conn: Pick<GoogleSheetConnectionInfo, 'sheetName' | 'gid' | 'spreadsheetTitle'>
): Record<string, string> {
  const extra: Record<string, string> = {};
  if (conn.sheetName && conn.sheetName.trim()) {
    extra.sheetName = conn.sheetName.trim().slice(0, 120);
  }
  if (conn.gid && /^\d+$/.test(conn.gid.trim())) {
    extra.gid = conn.gid.trim().slice(0, 30);
  }
  if (conn.spreadsheetTitle && conn.spreadsheetTitle.trim()) {
    extra.spreadsheetTitle = conn.spreadsheetTitle.trim().slice(0, 200);
  }
  return extra;
}

function normalizeAutoSyncSeconds(val: number): number {
  return [0, 3, 5, 10, 30, 60].includes(val) ? val : 5;
}

const REVOKED_LEGACY_SHEET_ID = '1lsNw3XNzA1WW22NGGNJm6g6Uoyl-ahCeXyzVlGR_MDw';
const REVOKED_LEGACY_CUTOFF_MS = Date.parse('2026-11-30T03:55:00.000Z');

export function isRevokedLegacyDefaultSnapshot(
  sheetId: string,
  updatedAtMs: number | null
): boolean {
  if (sheetId !== REVOKED_LEGACY_SHEET_ID) return false;
  return updatedAtMs === null || updatedAtMs <= REVOKED_LEGACY_CUTOFF_MS;
}

export async function loadFirestoreDefaultSheetRaw(): Promise<{
  connection: GoogleSheetConnectionInfo;
  updatedAtMs: number | null;
} | null> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'default_sheet'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const sheetId = typeof data.sheetId === 'string' ? data.sheetId.trim() : '';
    if (!sheetId) return null;
    const ts = data.updatedAt as { toMillis?: () => number } | undefined;
    const updatedAtMs = typeof ts?.toMillis === 'function' ? ts.toMillis() : null;
    return {
      connection: {
        sheetId,
        sheetName: typeof data.sheetName === 'string' ? data.sheetName : undefined,
        gid: typeof data.gid === 'string' ? data.gid : undefined,
        spreadsheetTitle:
          typeof data.spreadsheetTitle === 'string' ? data.spreadsheetTitle : undefined,
        autoSyncSeconds: normalizeAutoSyncSeconds(Number(data.autoSyncSeconds)),
      },
      updatedAtMs,
    };
  } catch {
    return null;
  }
}

export async function loadFirestoreDefaultSheet(): Promise<GoogleSheetConnectionInfo | null> {
  const raw = await loadFirestoreDefaultSheetRaw();
  if (!raw) return null;
  if (isRevokedLegacyDefaultSnapshot(raw.connection.sheetId, raw.updatedAtMs)) {
    return null;
  }
  return raw.connection;
}

export async function saveFirestoreSheetConnection(
  connection: Pick<
    GoogleSheetConnectionInfo,
    'sheetId' | 'sheetName' | 'gid' | 'spreadsheetTitle' | 'autoSyncSeconds'
  >,
  user: User
): Promise<void> {
  if (!user.emailVerified) return;

  const autoSyncSeconds = normalizeAutoSyncSeconds(connection.autoSyncSeconds);
  const sheetId = connection.sheetId.trim().slice(0, 160);
  const optionalCreate = buildOptionalSheetFieldsForCreate(connection);

  // Ensure user profile exists before writing saved_sheets (Master Gate)
  await upsertUserProfile(user);

  const defaultPath = 'app_config/default_sheet';
  const defaultRef = doc(db, 'app_config', 'default_sheet');
  try {
    const snap = await getDoc(defaultRef);
    if (!snap.exists()) {
      await setDoc(defaultRef, {
        sheetId,
        ...optionalCreate,
        autoSyncSeconds,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(defaultRef, {
        sheetId,
        sheetName: optionalCreate.sheetName ?? deleteField(),
        gid: optionalCreate.gid ?? deleteField(),
        spreadsheetTitle: optionalCreate.spreadsheetTitle ?? deleteField(),
        autoSyncSeconds,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, defaultPath);
  }

  const savedId = sheetId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const savedPath = `users/${user.uid}/saved_sheets/${savedId}`;
  const savedRef = doc(db, 'users', user.uid, 'saved_sheets', savedId);
  try {
    const snap = await getDoc(savedRef);
    if (!snap.exists()) {
      await setDoc(savedRef, {
        ownerId: user.uid,
        sheetId,
        ...optionalCreate,
        autoSyncSeconds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(savedRef, {
        sheetId,
        sheetName: optionalCreate.sheetName ?? deleteField(),
        gid: optionalCreate.gid ?? deleteField(),
        spreadsheetTitle: optionalCreate.spreadsheetTitle ?? deleteField(),
        autoSyncSeconds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, savedPath);
  }
}

export async function clearFirestoreDefaultSheet(user: User | null): Promise<void> {
  if (!user || !user.emailVerified) return;
  const path = 'app_config/default_sheet';
  try {
    const ref = doc(db, 'app_config', 'default_sheet');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteFirestoreSavedSheet(
  user: User | null,
  sheetId: string
): Promise<void> {
  if (!user || !user.emailVerified || !sheetId.trim()) return;
  const savedId = sheetId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const path = `users/${user.uid}/saved_sheets/${savedId}`;
  try {
    const ref = doc(db, 'users', user.uid, 'saved_sheets', savedId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function purgeRevokedLegacyConnectionFromFirestore(user: User): Promise<void> {
  if (!user.emailVerified) return;
  try {
    const raw = await loadFirestoreDefaultSheetRaw();
    if (raw && isRevokedLegacyDefaultSnapshot(raw.connection.sheetId, raw.updatedAtMs)) {
      await clearFirestoreDefaultSheet(user).catch(() => {});
    }
    const savedId = REVOKED_LEGACY_SHEET_ID;
    const savedRef = doc(db, 'users', user.uid, 'saved_sheets', savedId);
    const savedSnap = await getDoc(savedRef);
    if (savedSnap.exists()) {
      const data = savedSnap.data() as Record<string, unknown>;
      const ts = data.updatedAt as { toMillis?: () => number } | undefined;
      const updatedAtMs = typeof ts?.toMillis === 'function' ? ts.toMillis() : null;
      if (isRevokedLegacyDefaultSnapshot(savedId, updatedAtMs)) {
        await deleteDoc(savedRef).catch(() => {});
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function listUserSavedSheets(uid: string): Promise<GoogleSheetConnectionInfo[]> {
  const path = `users/${uid}/saved_sheets`;
  try {
    const q = query(collection(db, 'users', uid, 'saved_sheets'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const sheetId = typeof data.sheetId === 'string' ? data.sheetId.trim() : '';
        if (!sheetId) return null;
        return {
          sheetId,
          sheetName: typeof data.sheetName === 'string' ? data.sheetName : undefined,
          gid: typeof data.gid === 'string' ? data.gid : undefined,
          spreadsheetTitle:
            typeof data.spreadsheetTitle === 'string' ? data.spreadsheetTitle : undefined,
          autoSyncSeconds: normalizeAutoSyncSeconds(Number(data.autoSyncSeconds)),
        } as GoogleSheetConnectionInfo;
      })
      .filter((item): item is GoogleSheetConnectionInfo => item !== null);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
