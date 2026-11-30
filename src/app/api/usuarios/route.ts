import { NextRequest, NextResponse } from 'next/server';
import { initializeApp, getApps, cert, ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'node:fs';
import path from 'node:path';

function parsearServiceAccount(rawJson: string): ServiceAccount {
  try {
    return JSON.parse(rawJson) as ServiceAccount;
  } catch {
    const sanitizado = rawJson.replace(/\r?\n/g, '\\n');
    return JSON.parse(sanitizado) as ServiceAccount;
  }
}

function initAdmin() {
  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      const serviceAccount = parsearServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
      initializeApp({
        credential: cert(serviceAccount),
      });
    } else if (
      process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
    ) {
      initializeApp({
        credential: cert({
          projectId: process.env.FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
    } else {
      const keyPath = path.join(process.cwd(), 'serviceAccountKey.json');
      if (!fs.existsSync(keyPath)) {
        throw new Error(
          'Falta FIREBASE_SERVICE_ACCOUNT_KEY en variables de entorno y no existe serviceAccountKey.json.'
        );
      }
      const serviceAccount = parsearServiceAccount(fs.readFileSync(keyPath, 'utf8'));
      initializeApp({
        credential: cert(serviceAccount),
      });
    }
  }

  return {
    authAdmin: getAuth(),
    dbAdmin: getFirestore(),
  };
}

export async function POST(req: NextRequest) {
  try {
    let body: {
      nombre?: string;
      correo?: string;
      password?: string;
      usarDev?: boolean;
      rolBase?: string;
      modulos?: string[];
      pin?: string;
      choferId?: string | null;
      uidManual?: string;
    };

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Cuerpo JSON inválido en la petición.' }, { status: 400 });
    }

    const {
      nombre,
      correo,
      password,
      usarDev = false,
      rolBase = 'patio',
      modulos = [],
      pin = '',
      choferId = null,
      uidManual = '',
    } = body;

    if (!correo || !correo.includes('@')) {
      return NextResponse.json({ error: 'Debes ingresar un correo válido.' }, { status: 400 });
    }

    if (password && password.length < 6) {
      return NextResponse.json(
        { error: 'La contraseña debe tener al menos 6 caracteres.' },
        { status: 400 }
      );
    }

    const { authAdmin, dbAdmin } = initAdmin();
    const correoLimpio = correo.trim().toLowerCase();
    const nombreLimpio = (nombre || '').trim() || correoLimpio;
    const colUsuarios = usarDev ? 'dev_usuarios' : 'usuarios';

    let uid: string;
    try {
      const existente = await authAdmin.getUserByEmail(correoLimpio);
      uid = existente.uid;
      await authAdmin.updateUser(uid, {
        displayName: nombreLimpio,
        ...(password ? { password } : {}),
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/user-not-found') {
        if (!password) {
          return NextResponse.json(
            {
              error:
                'Debes ingresar una contraseña de al menos 6 caracteres para crear el usuario.',
            },
            { status: 400 }
          );
        }
        const creado = await authAdmin.createUser({
          email: correoLimpio,
          password,
          displayName: nombreLimpio,
        });
        uid = creado.uid;
      } else {
        throw err;
      }
    }

    const ahora = new Date().toISOString();
    const docId = uidManual.trim() || uid;
    const userDocRef = dbAdmin.collection(colUsuarios).doc(docId);
    const userSnap = await userDocRef.get();

    const modulosFinales =
      rolBase === 'sistemas'
        ? ['patio', 'monitor', 'flota', 'chofer', 'catalogos']
        : Array.isArray(modulos)
          ? modulos
          : [];

    await userDocRef.set(
      {
        uid,
        nombre: nombreLimpio,
        correo: correoLimpio,
        rolBase,
        modulos: modulosFinales,
        pin: pin.trim(),
        choferId: choferId || null,
        activo: true,
        actualizadoEn: ahora,
        ...(userSnap.exists ? {} : { creadoEn: ahora }),
      },
      { merge: true }
    );

    return NextResponse.json({
      ok: true,
      uid,
      docId,
      correo: correoLimpio,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Error interno al guardar el usuario';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}