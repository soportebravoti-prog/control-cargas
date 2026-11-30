import { NextRequest, NextResponse } from 'next/server';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'node:fs';
import path from 'node:path';

function initAdmin() {
  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      initializeApp({
        credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY)),
      });
    } else {
      const keyPath = path.join(process.cwd(), 'serviceAccountKey.json');
      const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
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
    const body = await req.json();
    const {
      choferId,
      nombre,
      correo,
      password,
      usarDev = false,
      rolBase = 'chofer',
      modulos = ['chofer'],
    } = body as {
      choferId: string;
      nombre: string;
      correo: string;
      password?: string;
      usarDev?: boolean;
      rolBase?: string;
      modulos?: string[];
    };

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
            { error: 'Debes asignar una contraseña de al menos 6 caracteres para un usuario nuevo.' },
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
    const message = error instanceof Error ? error.message : 'Error interno al vincular chofer';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}