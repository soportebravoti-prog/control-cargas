'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from 'react';
import {
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
} from 'firebase/firestore';
import {
  auth,
  db,
  coleccionUsuarios,
  PerfilUsuario,
  ModuloApp,
} from '@/lib/firebase';

interface AuthContextType {
  user: User | null;
  perfil: PerfilUsuario | null;
  cargando: boolean;
  tieneAcceso: (modulo: ModuloApp) => boolean;
  cerrarSesion: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  perfil: null,
  cargando: true,
  tieneAcceso: () => false,
  cerrarSesion: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [perfil, setPerfil] = useState<PerfilUsuario | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let activo = true;
    let unsubAuth: (() => void) | null = null;
    let unsubPerfil: (() => void) | null = null;

    const iniciar = async () => {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        // Ignorar si ya está configurada
      }

      if (!activo) return;

      unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
        if (unsubPerfil) {
          unsubPerfil();
          unsubPerfil = null;
        }

        setUser(firebaseUser);

        if (!firebaseUser) {
          setPerfil(null);
          setCargando(false);
          return;
        }

        setCargando(true);
        const correoMinusculas = (firebaseUser.email || '').trim().toLowerCase();
        const refPorUid = doc(db, coleccionUsuarios(), firebaseUser.uid);

        unsubPerfil = onSnapshot(
          refPorUid,
          (snapUid) => {
            if (snapUid.exists()) {
              const data = snapUid.data() as PerfilUsuario;
              setPerfil({
                ...data,
                uid: data.uid || snapUid.id,
                nombre:
                  (data.nombre || '').trim() ||
                  (firebaseUser.displayName || '').trim() ||
                  firebaseUser.email ||
                  'Usuario',
                correo: ((data.correo || firebaseUser.email || '') as string)
                  .trim()
                  .toLowerCase(),
              });
              setCargando(false);
              return;
            }

            const qTodosUsuarios = collection(db, coleccionUsuarios());
            if (unsubPerfil) unsubPerfil();
            unsubPerfil = onSnapshot(
              qTodosUsuarios,
              (snapTodos) => {
                const docEncontrado = snapTodos.docs.find((d) => {
                  const data = d.data() as Partial<PerfilUsuario>;
                  const correoDoc = String(data.correo || '').trim().toLowerCase();
                  return (
                    d.id === firebaseUser.uid ||
                    data.uid === firebaseUser.uid ||
                    (Boolean(correoMinusculas) && correoDoc === correoMinusculas)
                  );
                });

                if (docEncontrado) {
                  const data = docEncontrado.data() as PerfilUsuario;
                  setPerfil({
                    ...data,
                    uid: data.uid || docEncontrado.id,
                    nombre:
                      (data.nombre || '').trim() ||
                      (firebaseUser.displayName || '').trim() ||
                      firebaseUser.email ||
                      'Usuario',
                    correo: ((data.correo || firebaseUser.email || '') as string)
                      .trim()
                      .toLowerCase(),
                  });
                } else {
                  setPerfil({
                    uid: firebaseUser.uid,
                    nombre:
                      (firebaseUser.displayName || '').trim() ||
                      firebaseUser.email ||
                      'Usuario',
                    correo: correoMinusculas,
                    rolBase: 'patio',
                    modulos: [],
                    activo: true,
                  });
                }
                setCargando(false);
              },
              () => {
                setPerfil({
                  uid: firebaseUser.uid,
                  nombre:
                    (firebaseUser.displayName || '').trim() ||
                    firebaseUser.email ||
                    'Usuario',
                  correo: correoMinusculas,
                  rolBase: 'patio',
                  modulos: [],
                  activo: true,
                });
                setCargando(false);
              }
            );
          },
          () => {
            setPerfil({
              uid: firebaseUser.uid,
              nombre:
                (firebaseUser.displayName || '').trim() ||
                firebaseUser.email ||
                'Usuario',
              correo: correoMinusculas,
              rolBase: 'patio',
              modulos: [],
              activo: true,
            });
            setCargando(false);
          }
        );
      });
    };

    iniciar();

    return () => {
      activo = false;
      if (unsubPerfil) unsubPerfil();
      if (unsubAuth) unsubAuth();
    };
  }, []);

  const tieneAcceso = (modulo: ModuloApp): boolean => {
    if (!perfil || !perfil.activo) return false;
    if (perfil.rolBase === 'sistemas') return true;
    return Array.isArray(perfil.modulos) && perfil.modulos.includes(modulo);
  };

  const cerrarSesion = async () => {
    await signOut(auth);
    setUser(null);
    setPerfil(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, perfil, cargando, tieneAcceso, cerrarSesion }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}