import { createRequire } from 'node:module';
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const require = createRequire(import.meta.url);
const serviceAccount = require('../serviceAccountKey.json');

initializeApp({
  credential: cert(serviceAccount),
});

const authAdmin = getAuth();
const dbAdmin = getFirestore();

const VINCULACIONES = [
  {
    buscarNombre: 'didter',
    correo: 'soportebravo.ti@gmail.com',
    rolBaseDefault: 'sistemas',
    modulosDefault: ['patio', 'monitor', 'flota', 'chofer', 'catalogos'],
  },
  {
    buscarNombre: 'william',
    correo: 'adminvehiculosbravo@gmail.com',
    rolBaseDefault: 'flota',
    modulosDefault: ['flota', 'chofer'],
  },
  {
    buscarNombre: 'manuel',
    correo: 'auditoria.interna@cafisu.com.mx',
    rolBaseDefault: 'chofer',
    modulosDefault: ['chofer'],
  },
];

function normalizar(texto = '') {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

async function procesarEntorno(usarDev) {
  const colChoferes = usarDev ? 'dev_choferes' : 'choferes';
  const colUsuarios = usarDev ? 'dev_usuarios' : 'usuarios';

  const snapChoferes = await dbAdmin.collection(colChoferes).get();
  const ahora = new Date().toISOString();

  for (const item of VINCULACIONES) {
    const docChofer = snapChoferes.docs.find((d) =>
      normalizar(d.data()?.nombre || '').includes(normalizar(item.buscarNombre))
    );

    if (!docChofer) {
      console.warn(`[${colChoferes}] No se encontró chofer que coincida con "${item.buscarNombre}"`);
      continue;
    }

    const userRecord = await authAdmin.getUserByEmail(item.correo);
    const uid = userRecord.uid;

    await dbAdmin.collection(colChoferes).doc(docChofer.id).set(
      {
        correo: item.correo,
        uidUsuario: uid,
        actualizadoEn: ahora,
      },
      { merge: true }
    );

    const userRef = dbAdmin.collection(colUsuarios).doc(uid);
    const userSnap = await userRef.get();
    const prev = userSnap.exists ? userSnap.data() : {};

    const modulosFinales =
      Array.isArray(prev?.modulos) && prev.modulos.length > 0
        ? Array.from(new Set([...prev.modulos, 'chofer']))
        : item.modulosDefault;

    await userRef.set(
      {
        uid,
        nombre: prev?.nombre || docChofer.data()?.nombre || item.buscarNombre,
        correo: item.correo,
        rolBase: prev?.rolBase || item.rolBaseDefault,
        modulos: modulosFinales,
        activo: true,
        choferId: docChofer.id,
        actualizadoEn: ahora,
      },
      { merge: true }
    );

    console.log(
      `OK [${colChoferes} -> ${colUsuarios}] ${docChofer.data()?.nombre} (${docChofer.id}) -> ${item.correo} (uid: ${uid})`
    );
  }
}

async function main() {
  await procesarEntorno(false);
  await procesarEntorno(true);
  console.log('Vinculación completada.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Error vinculando choferes:', err);
  process.exit(1);
});