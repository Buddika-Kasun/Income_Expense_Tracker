import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { ensureUserWorkspaceSeeded } from '../db/seed.ts';
import { adminAuth } from './firebase-admin.ts';

export interface DbUserRecord {
  id: number;
  uid: string;
  email: string;
  name: string;
  avatarUrl: string;
  isAdmin: boolean;
  isDev: boolean;
  rolesConfiguredInEnv: boolean;
  canClaimInitialRoles: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUserRecord;
  effectiveUserId?: number;
  activeTestAccount?: {
    id: number;
    name: string;
    email: string;
  } | null;
}

export function parseEmailAllowlist(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes('@'))
  );
}

export function getEnvRoleAllowlists() {
  const adminEmails = parseEmailAllowlist(process.env.ADMIN_EMAILS);
  const devEmails = parseEmailAllowlist(process.env.DEV_EMAILS);
  return {
    adminEmails,
    devEmails,
    adminEnvSet: adminEmails.size > 0,
    devEnvSet: devEmails.size > 0,
  };
}

let initialRolesClaimedKnown = false;

export function markInitialRolesClaimed() {
  initialRolesClaimedKnown = true;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  emailVerified: boolean,
  name: string,
  avatarUrl: string
): Promise<DbUserRecord> {
  try {
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    let user = existingRows[0];
    if (!user) {
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email,
          name,
          avatarUrl,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email,
            name,
            avatarUrl,
          },
        })
        .returning();
      user = inserted[0];
    } else if (
      user.email !== email ||
      user.name !== name ||
      user.avatarUrl !== avatarUrl
    ) {
      const updated = await db
        .update(users)
        .set({
          email,
          name,
          avatarUrl,
        })
        .where(eq(users.id, user.id))
        .returning();
      user = updated[0] || user;
    }

    await ensureUserWorkspaceSeeded(user.id);

    const { adminEmails, devEmails, adminEnvSet, devEnvSet } = getEnvRoleAllowlists();
    const normalizedEmail = email.trim().toLowerCase();

    const isAdmin = adminEnvSet
      ? emailVerified && adminEmails.has(normalizedEmail)
      : user.isAdminClaimed;

    const isDev = devEnvSet
      ? emailVerified && devEmails.has(normalizedEmail)
      : user.isDevClaimed;

    let canClaimInitialRoles = false;
    if (!adminEnvSet && !devEnvSet && !isAdmin && !isDev && !initialRolesClaimedKnown) {
      const existingClaimed = await db
        .select({ id: users.id })
        .from(users)
        .where(or(eq(users.isAdminClaimed, true), eq(users.isDevClaimed, true)))
        .limit(1);
      if (existingClaimed.length > 0) {
        initialRolesClaimedKnown = true;
      } else {
        canClaimInitialRoles = true;
      }
    }

    return {
      id: user.id,
      uid: user.uid,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      isAdmin,
      isDev,
      rolesConfiguredInEnv: adminEnvSet || devEnvSet,
      canClaimInitialRoles,
    };
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing sign-in token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email || '',
      Boolean(decoded.email_verified),
      decoded.name || decoded.email?.split('@')[0] || 'User',
      decoded.picture || ''
    );

    const testHeader = req.header('x-dev-test-user-id');
    if (testHeader && testHeader.trim() !== '') {
      if (!req.dbUser.isDev) {
        return res.status(403).json({
          error: 'Forbidden: Developer access required to switch to a QA test account',
        });
      }
      const testId = Number(testHeader.trim());
      if (!Number.isInteger(testId) || testId <= 0) {
        return res.status(400).json({ error: 'Invalid QA test account ID' });
      }
      const [testUser] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, testId), eq(users.isTestAccount, true)));
      if (!testUser) {
        return res.status(403).json({
          error: 'Forbidden: Target account is not an isolated QA test account',
        });
      }
      await ensureUserWorkspaceSeeded(testUser.id);
      req.effectiveUserId = testUser.id;
      req.activeTestAccount = {
        id: testUser.id,
        name: testUser.name,
        email: testUser.email,
      };
    } else {
      req.effectiveUserId = req.dbUser.id;
      req.activeTestAccount = null;
    }

    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.dbUser?.isAdmin) {
    return res.status(403).json({ error: 'Forbidden: Admin access required' });
  }
  next();
};

export const requireDev = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.dbUser?.isDev) {
    return res.status(403).json({ error: 'Forbidden: Developer access required' });
  }
  next();
};
