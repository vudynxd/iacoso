import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import { validateSessionToken } from '../db/repository.ts';

export interface AuthRequest extends Request {
  user?: {
    uid: string;
    email?: string;
    username: string;
    role: string;
    authType: 'session' | 'firebase';
    firebaseToken?: DecodedIdToken;
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Acceso denegado: Se requiere autenticación previa.',
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Acceso denegado: Token vacío.',
    });
  }

  try {
    // 1. Try persistent PostgreSQL operator session token
    const session = await validateSessionToken(token);
    if (session) {
      req.user = {
        uid: session.userUid || `op_${session.username}`,
        username: session.username,
        role: session.role,
        authType: 'session',
      };
      return next();
    }

    // 2. Fallback: verify Firebase Auth ID token (Google Sign-In)
    const decodedToken = await adminAuth.verifyIdToken(token);
    const email = decodedToken.email || `${decodedToken.uid}@cotta.local`;
    const dbUser = await getOrCreateUser(decodedToken.uid, email, decodedToken.name);

    req.user = {
      uid: decodedToken.uid,
      email,
      username: decodedToken.name || email.split('@')[0] || 'Admin',
      role: dbUser?.role || 'Administrador',
      authType: 'firebase',
      firebaseToken: decodedToken,
    };
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      error: 'Sesión inválida, revocada o expirada. Inicie sesión nuevamente.',
    });
  }
};
