import { NextRequest, NextResponse } from 'next/server';
import { initializeApp, getApps, cert, ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'node:fs';
import path from 'node:path';

export const runtime = 'nodejs';

function parsearServiceAccount(rawJson: string): ServiceAccount {
  try {
    return JSON.parse(rawJson) as ServiceAccount;
  } catch {
    // Respaldo por si private_key tiene saltos de línea reales dentro del string JSON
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
      choferId?: string;
      nombre?: string;
      correo?: string;
      password?: string;
      usarDev?: boolean;
      rolBase?: string;
      modulos?: string[];
    };

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Cuerpo JSON inválido en la petición.' }, { status: 400 });
    }

    const {
      choferId,
      nombre,
      correo,
      password,
      usarDev = false,
      rolBase = 'chofer',
      modulos = ['chofer'],
    } = body;

    if (!choferId || !nombre || !correo || !correo.includes('@')) {
      return NextResponse.json(
        { error: 'Faltan datos válidos (choferId, nombre o correo).' },
        { status: 400 }
      );
    }

    if (password && password.length < 6) {
      return NextResponse.json(
        { error: 'La contraseña debe tener al menos 6 caracteres.' },
        { status: 400 }
      );
    }

    const { authAdmin, dbAdmin } = initAdmin();
    const correoLimpio = correo.trim().toLowerCase();
    const colUsuarios = usarDev ? 'dev_usuarios' : 'usuarios';
    const colChoferes = usarDev ? 'dev_choferes' : 'choferes';

    let uid: string;
    try {
      const existente = await authAdmin.getUserByEmail(correoLimpio);
      uid = existente.uid;
      await authAdmin.updateUser(uid, {
        displayName: nombre.trim(),
        ...(password ? { password } : {}),
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/user-not-found') {
        if (!password) {
          return NextResponse.json(
            {
              error:
                'Debes asignar una contraseña de al menos 6 caracteres para un usuario nuevo.',
            },
            { status: 400 }
          );
        }
        const creado = await authAdmin.createUser({
          email: correoLimpio,
          password,
          displayName: nombre.trim(),
        });
        uid = creado.uid;
      } else {
        throw err;
      }
    }

    const ahora = new Date().toISOString();
    const userDocRef = dbAdmin.collection(colUsuarios).doc(uid);
    const userSnap = await userDocRef.get();
    const datosPrevios = userSnap.exists ? userSnap.data() : {};

    const rolFinal = datosPrevios?.rolBase || rolBase;
    const modulosFinales =
      Array.isArray(datosPrevios?.modulos) && datosPrevios.modulos.length > 0
        ? Array.from(new Set([...datosPrevios.modulos, 'chofer']))
        : modulos;

    await userDocRef.set(
      {
        uid,
        nombre: datosPrevios?.nombre || nombre.trim(),
        correo: correoLimpio,
        rolBase: rolFinal,
        modulos: modulosFinales,
        activo: true,
        choferId,
        actualizadoEn: ahora,
        ...(userSnap.exists ? {} : { creadoEn: ahora }),
      },
      { merge: true }
    );

    await dbAdmin.collection(colChoferes).doc(choferId).set(
      {
        correo: correoLimpio,
        uidUsuario: uid,
        actualizadoEn: ahora,
      },
      { merge: true }
    );

    return NextResponse.json({ ok: true, uid, correo: correoLimpio, choferId });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Error interno al vincular chofer';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}