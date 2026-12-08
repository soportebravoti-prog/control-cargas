'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BrowserQRCodeReader } from '@zxing/browser';
import { onAuthStateChanged } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Box,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Download,
  FileText,
  Flag,
  Frown,
  Fuel,
  Home,
  Loader2,
  Lock,
  MapPin,
  Meh,
  Play,
  QrCode,
  RefreshCw,
  Route,
  Share2,
  ShieldCheck,
  Smile,
  Sparkles,
  SquareCheck,
  Trash2,
  Truck,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  auth,
  Chofer,
  coleccion,
  coleccionUsuarios,
  db,
  NivelRevision,
  obtenerTituloUnidad,
  PerfilUsuario,
  Unidad,
} from '@/lib/firebase';
import { BotonTema, useTemaApp } from '@/components/BotonTema';
import ProteccionModulo from '@/components/ProteccionModulo';
import BarraSesionModulo from '@/components/BarraSesionModulo';

interface CargaDoc {
  id: string;
  unidad?: string;
  unidadNombre?: string;
  unidadModelo?: string;
  unidadAnio?: string | number | null;
  unidadId?: string;
  chofer?: string;
  choferNombre?: string;
  choferId?: string;
  destino?: string;
  remisiones?: string[];
  estado?: string;
  fechaIso?: string;
  fechaOperacion?: string;
  horaInicio?: string;
  horaLlegada?: string;
  horaSalida?: string;
  horaRegreso?: string;
}

type UnidadExtendida = Unidad & {
  marca?: string;
  modelo?: string;
  submarca?: string;
  version?: string;
  descripcion?: string;
  tipo?: string;
  color?: string;
  anio?: string | number | null;
  tieneCaja?: boolean;
};

interface InfoUnidadEnRuta {
  unidadId: string;
  unidadNombre: string;
  choferNombre: string;
  estado: string;
  destino?: string;
}

interface RegistroLimpiezaDoc {
  id: string;
  unidadId?: string;
  unidadNombre?: string;
  choferId?: string;
  choferNombre?: string;
  fechaIso?: string;
  creadoEn?: string;
  fechaProximoLavado?: string;
  incluyeLavadoUnidad?: boolean;
  incluyeLimpiezaCaja?: boolean;
  unidadConCaja?: boolean;
  fotoInterior?: string;
  fotoExterior?: string;
  fotoCaja?: string;
  fotoLimpieza?: string;
}

interface CierreUnidadDoc {
  id: string;
  unidadId?: string;
  unidadNombre?: string;
  choferId?: string;
  choferNombre?: string;
  kilometrajeFinal?: number | null;
  kilometraje?: number | null;
  fechaIso?: string;
  fechaOperacion?: string;
  horaTexto?: string;
  creadoEn?: string;
}

interface ResumenCierreJornada {
  fechaIso: string;
  horaTexto: string;
  unidadNombre: string;
  choferNombre: string;
  kmInicial: number | null;
  kmFinal: number | null;
  kmRecorridos: number | null;
  nivelCombustible: NivelTanque;
  limpieza: 'LIMPIA' | 'REQUIERE_LAVADO';
  tieneGolpeODano: boolean;
  descripcionDano: string;
  litrosDia: number;
  montoGasolinaDia: number;
  cargasCount: number;
  incluyeLavado: boolean;
  estadoLavadoTexto: string;
  revisionResumen: string;
}

interface CumplimientoSemanalChofer {
  id: string;
  nombre: string;
  fotoPerfil?: string;
  puntosSemana: number;
  metaSemana: number;
  porcentaje: number;
  diasActivos: number;
}

type NivelTanque = 'VACIO' | '1/4' | '1/2' | '3/4' | 'LLENO';
type TipoCapturaLavado = 'interior' | 'exterior' | 'caja';

const CLAVE_CHOFER_STORAGE = 'chofer-seleccionado-bravo';
const CLAVE_UNIDAD_STORAGE = 'unidad-seleccionada-bravo';
const NIVELES_TANQUE: NivelTanque[] = ['VACIO', '1/4', '1/2', '3/4', 'LLENO'];

const hoyLocalIso = () => new Date().toLocaleDateString('en-CA');
const horaActualMx = () =>
  new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });

function sumarDiasIso(fechaIso: string, dias: number): string {
  const [y, m, d] = fechaIso.split('-').map(Number);
  if (!y || !m || !d) return fechaIso;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + dias);
  return dt.toLocaleDateString('en-CA');
}

function obtenerRangoSemanaActual(fechaIso: string): {
  inicioSemana: string;
  finSemana: string;
} {
  const [y, m, d] = fechaIso.split('-').map(Number);
  if (!y || !m || !d) {
    return { inicioSemana: fechaIso, finSemana: fechaIso };
  }
  const dt = new Date(y, m - 1, d);
  const diaSemana = dt.getDay(); // 0 = domingo, 1 = lunes ... 6 = sábado
  const offsetLunes = diaSemana === 0 ? -6 : 1 - diaSemana;
  const lunes = new Date(y, m - 1, d + offsetLunes);
  const domingo = new Date(
    lunes.getFullYear(),
    lunes.getMonth(),
    lunes.getDate() + 6
  );
  return {
    inicioSemana: lunes.toLocaleDateString('en-CA'),
    finSemana: domingo.toLocaleDateString('en-CA'),
  };
}

function diferenciaDiasIso(desdeIso: string, hastaIso: string): number {
  const [y1, m1, d1] = desdeIso.split('-').map(Number);
  const [y2, m2, d2] = hastaIso.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  return Math.round(
    (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000
  );
}

function formatearFechaCortaEs(fechaIso: string): string {
  const [y, m, d] = fechaIso.split('-').map(Number);
  if (!y || !m || !d) return fechaIso;
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function normalizar(txt?: string | number | null): string {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

const mismoNombre = (a?: string, b?: string) =>
  Boolean(normalizar(a) && normalizar(a) === normalizar(b));

const esMoctezumaUser = (n?: string | null, c?: string | null) =>
  normalizar(n).includes('moctezuma') || normalizar(c).includes('moctezuma');

const unidadCarga = (cg: CargaDoc) => (cg.unidadNombre || cg.unidad || '').trim();
const choferCarga = (cg: CargaDoc) => (cg.choferNombre || cg.chofer || '').trim();

function esFechaDeHoy(docFecha?: string): boolean {
  if (!docFecha) return true;
  const hoyLocal = hoyLocalIso();
  const hoyUtc = new Date().toISOString().slice(0, 10);
  return docFecha === hoyLocal || docFecha === hoyUtc;
}

function esCargaAbierta(estado?: string): boolean {
  const e = normalizar(estado).replace(/\s+/g, '_');
  return (
    Boolean(e) &&
    !['finalizada', 'finalizado', 'completada', 'completado', 'cancelada', 'cancelado'].includes(e)
  );
}

function esCargaEnRuta(estado?: string): boolean {
  const e = normalizar(estado).replace(/\s+/g, '_');
  return e.includes('ruta') || e.includes('salio') || e.includes('transito');
}

function extraerIdQr(raw: string): string {
  const limpio = raw.trim();
  try {
    const p = new URL(limpio).searchParams.get('unidad');
    if (p) return p.trim();
  } catch {
    // No es URL
  }
  return limpio.startsWith('unidad:') ? limpio.replace('unidad:', '').trim() : limpio;
}

function unidadTieneCaja(u?: UnidadExtendida | null): boolean {
  if (!u) return false;
  if (typeof u.tieneCaja === 'boolean') return u.tieneCaja;
  const txt = normalizar(
    [obtenerTituloUnidad(u), u.nombre, u.tipo, u.modelo, u.submarca, u.version, u.descripcion]
      .filter(Boolean)
      .join(' ')
  );
  if (!txt || ['sedan', 'aveo', 'tsuru', 'march'].some((k) => txt.includes(k))) return false;
  return [
    'caja',
    'batea',
    'thermo',
    'refrigerad',
    'redilas',
    'estacas',
    'furgon',
    'panel',
    'van',
    'camion',
    'camioneta',
    'pickup',
    'pick up',
    'np300',
    'hilux',
    'ranger',
    'isuzu',
    'hino',
    '3.5',
    '3 1/2',
    'torton',
    'rabon',
  ].some((k) => txt.includes(k));
}

function detalleModelo(u: UnidadExtendida): string {
  const base = normalizar(obtenerTituloUnidad(u));
  const vistos = new Set<string>();
  return [u.marca, u.modelo, u.anio ? String(u.anio) : '', u.tipo, u.color]
    .map((v) => (v || '').trim())
    .filter((item) => {
      const n = normalizar(item);
      if (!n || n === base || vistos.has(n)) return false;
      vistos.add(n);
      return true;
    })
    .join(' • ');
}

function perteneceUnidad(
  reg: { unidadId?: string; unidadNombre?: string },
  u?: UnidadExtendida | null
): boolean {
  if (!u) return false;
  if (reg.unidadId) return reg.unidadId === u.id;
  const nr = normalizar(reg.unidadNombre);
  if (!nr) return false;
  return (
    nr === normalizar(obtenerTituloUnidad(u)) ||
    (Boolean(u.nombre) && nr === normalizar(u.nombre))
  );
}

function cargaPerteneceAUnidadExacta(
  cg: CargaDoc,
  unidad: UnidadExtendida,
  todasLasUnidades?: UnidadExtendida[]
): boolean {
  if (cg.unidadId) {
    return cg.unidadId === unidad.id;
  }

  const nombreCarga = normalizar(unidadCarga(cg));
  if (!nombreCarga) return false;

  const tituloUnidad = normalizar(obtenerTituloUnidad(unidad));
  const nombreUnidad = normalizar(unidad.nombre);
  const coincideTexto =
    nombreCarga === tituloUnidad || (Boolean(nombreUnidad) && nombreCarga === nombreUnidad);
  if (!coincideTexto) return false;

  if (
    cg.unidadAnio !== undefined &&
    cg.unidadAnio !== null &&
    String(cg.unidadAnio).trim() !== '' &&
    unidad.anio !== undefined &&
    unidad.anio !== null &&
    String(unidad.anio).trim() !== '' &&
    String(cg.unidadAnio).trim() !== String(unidad.anio).trim()
  ) {
    return false;
  }

  const modeloCarga = normalizar(cg.unidadModelo);
  const modeloUnidad = normalizar(detalleModelo(unidad));
  if (modeloCarga && modeloUnidad && modeloCarga !== modeloUnidad) {
    const anioCarga = normalizar(cg.unidadAnio);
    const anioUnidad = normalizar(unidad.anio);
    if (anioCarga && anioUnidad && anioCarga !== anioUnidad) {
      return false;
    }
  }

  if (todasLasUnidades && todasLasUnidades.length > 0) {
    const candidatas = todasLasUnidades.filter((item) => {
      const tItem = normalizar(obtenerTituloUnidad(item));
      const nItem = normalizar(item.nombre);
      return tItem === nombreCarga || (Boolean(nItem) && nItem === nombreCarga);
    });
    if (candidatas.length > 1) {
      return false;
    }
  }

  return true;
}

function comprimirFoto(file: File, maxDim = 720, calidad = 0.55): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const escala = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * escala));
        canvas.height = Math.max(1, Math.round(img.height * escala));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('No se pudo procesar la foto'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', calidad));
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Error al leer archivo'));
    reader.readAsDataURL(file);
  });
}

function crearPdfCierre(info: ResumenCierreJornada): Blob {
  const esc = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const lineas = [
    'CIERRE DIARIO DE UNIDAD Y CHOFER',
    `Fecha: ${info.fechaIso} | Hora: ${info.horaTexto}`,
    `Unidad: ${info.unidadNombre} | Chofer: ${info.choferNombre}`,
    '',
    'REVISION DE SALIDA:',
    info.revisionResumen,
    '',
    'GASOLINA DEL DIA:',
    `Cargas: ${info.cargasCount} | Litros: ${info.litrosDia.toFixed(2)} L | Monto: $${info.montoGasolinaDia.toFixed(2)} MXN`,
    '',
    'CIERRE Y ENTREGA:',
    `Km inicial: ${info.kmInicial ?? '---'} | Km final: ${info.kmFinal ?? '---'}${
      info.kmRecorridos !== null ? ` (+${info.kmRecorridos} km)` : ''
    }`,
    `Gasolina: ${info.nivelCombustible} | Limpieza: ${info.estadoLavadoTexto}`,
    `Danos: ${info.tieneGolpeODano ? `SI (${info.descripcionDano || 'Sin detalle'})` : 'NO'}`,
  ];

  const stream = [
    'BT',
    '/F1 10 Tf',
    '42 790 Td',
    '15 TL',
    ...lineas.map((l, i) => (i === 0 ? `(${esc(l)}) Tj` : `T* (${esc(l)}) Tj`)),
    'ET',
  ].join('\n');

  const len = new TextEncoder().encode(stream).length;
  const pdf =
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
    `2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n` +
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n` +
    `4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n` +
    `5 0 obj\n<< /Length ${len} >>\nstream\n${stream}\nendstream\nendobj\n` +
    `xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000181 00000 n \n0000000296 00000 n \n` +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${346 + len}\n%%EOF`;

  return new Blob([new TextEncoder().encode(pdf)], { type: 'application/pdf' });
}

function obtenerIniciales(nombre?: string): string {
  const partes = String(nombre || 'CH')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length === 0) return 'CH';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0] || ''}${partes[1][0] || ''}`.toUpperCase();
}

function ContenidoChofer() {
  const tema = useTemaApp();
  const esOscuro = tema === 'dark';
  const unidadQueryParam = useSearchParams().get('unidad') || '';

  const [choferes, setChoferes] = useState<Chofer[]>([]);
  const [unidades, setUnidades] = useState<UnidadExtendida[]>([]);
  const [cargas, setCargas] = useState<CargaDoc[]>([]);
  const [perfilesUsuario, setPerfilesUsuario] = useState<PerfilUsuario[]>([]);
  const [usuarioAuth, setUsuarioAuth] = useState<{ uid: string; email: string } | null>(null);

  const [reportesSemanaDocs, setReportesSemanaDocs] = useState<Array<Record<string, unknown>>>([]);
  const [revisionesHoy, setRevisionesHoy] = useState<
    Array<{
      unidadId?: string;
      unidadNombre?: string;
      choferId?: string;
      choferNombre?: string;
      kilometraje?: number | null;
      nivelCombustible?: string;
      aceite?: string;
      anticongelante?: string;
      llantas?: string;
    }>
  >([]);
  const [gasolinaHoyDocs, setGasolinaHoyDocs] = useState<
    Array<{
      unidadId?: string;
      unidadNombre?: string;
      litros?: number | null;
      monto?: number | null;
    }>
  >([]);
  const [cierresHoyDocs, setCierresHoyDocs] = useState<Array<Record<string, unknown>>>([]);
  const [historialCierres, setHistorialCierres] = useState<CierreUnidadDoc[]>([]);
  const [historialLimpieza, setHistorialLimpieza] = useState<RegistroLimpiezaDoc[]>([]);

  const [choferId, setChoferId] = useState('');
  const [unidadId, setUnidadId] = useState('');
  const [cambiandoUnidad, setCambiandoUnidad] = useState(false);
  const [origenAsignacion, setOrigenAsignacion] = useState<
    'QR' | 'PATIO' | 'BASE' | 'MANUAL' | null
  >(null);
  const [modalUnidadEnRuta, setModalUnidadEnRuta] = useState<InfoUnidadEnRuta | null>(null);

  const aplicoChoferRef = useRef('');
  const seleccionManualRef = useRef(false);
  const bloqueRevisionRef = useRef<HTMLDivElement | null>(null);
  const syncCajaRef = useRef('');
  const syncKmRef = useRef('');

  const [pestana, setPestana] = useState<'ruta' | 'gasolina' | 'lavado' | 'cierre'>('ruta');
  const [mensajeEstado, setMensajeEstado] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const reproducirSonido = useCallback((tipo: 'SALIDA' | 'FINALIZADA') => {
    try {
      const a = new Audio(
        tipo === 'SALIDA' ? '/sonido-salida.mp3' : '/sonido-finalizado.mp3'
      );
      a.volume = 1;
      a.play().catch(() => {});
    } catch {
      // Ignorar si el navegador bloquea audio
    }
  }, []);

  // Escáner QR y visor de imágenes
  const [escanerAbierto, setEscanerAbierto] = useState(false);
  const [errorEscaner, setErrorEscaner] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const fotoQrInputRef = useRef<HTMLInputElement | null>(null);
  const [imagenAmpliada, setImagenAmpliada] = useState<{
    titulo: string;
    src: string;
  } | null>(null);

  // Ruta y revisión inicial
  const [destinoSinRemision, setDestinoSinRemision] = useState('');
  const [forzarRevisionSalida, setForzarRevisionSalida] = useState(false);
  const [kmInicialHoy, setKmInicialHoy] = useState<number | null>(null);
  const [nivelCombustibleSalida, setNivelCombustibleSalida] = useState<NivelTanque>('3/4');
  const [aceite, setAceite] = useState<NivelRevision>('OK');
  const [anticongelante, setAnticongelante] = useState<NivelRevision>('OK');
  const [llantas, setLlantas] = useState<NivelRevision>('OK');
  const [limpiezaSalida, setLimpiezaSalida] = useState<NivelRevision>('OK');
  const [kilometrajeSalida, setKilometrajeSalida] = useState('');
  const [observacionesSalida, setObservacionesSalida] = useState('');
  const [fotoTableroSalida, setFotoTableroSalida] = useState('');
  const [procesandoFoto, setProcesandoFoto] = useState(false);

  // Gasolina
  const [litros, setLitros] = useState('');
  const [monto, setMonto] = useState('');
  const [nivelCombustibleGasolina, setNivelCombustibleGasolina] =
    useState<NivelTanque>('LLENO');
  const [notasGasolina, setNotasGasolina] = useState('');
  const [fotoTicketGas, setFotoTicketGas] = useState('');
  const [leyendoTicketIa, setLeyendoTicketIa] = useState(false);
  const [avisoIaTicket, setAvisoIaTicket] = useState('');

  // Lavado (cámara en vivo)
  const [unidadConCajaMarcada, setUnidadConCajaMarcada] = useState(false);
  const [fotoInteriorCamara, setFotoInteriorCamara] = useState('');
  const [fotoExteriorCamara, setFotoExteriorCamara] = useState('');
  const [fotoCajaCamara, setFotoCajaCamara] = useState('');
  const [comentarioLimpieza, setComentarioLimpieza] = useState('');
  const [camaraLavadoObjetivo, setCamaraLavadoObjetivo] =
    useState<TipoCapturaLavado | null>(null);
  const [errorCamaraLavado, setErrorCamaraLavado] = useState('');
  const videoLavadoRef = useRef<HTMLVideoElement | null>(null);
  const streamLavadoRef = useRef<MediaStream | null>(null);

  // Cierre de día
  const [nivelCombustibleCierre, setNivelCombustibleCierre] = useState<NivelTanque>('1/2');
  const [kilometrajeCierre, setKilometrajeCierre] = useState('');
  const [limpiezaEntrega, setLimpiezaEntrega] = useState<'LIMPIA' | 'REQUIERE_LAVADO'>(
    'LIMPIA'
  );
  const [tieneGolpeODano, setTieneGolpeODano] = useState(false);
  const [descripcionDano, setDescripcionDano] = useState('');
  const [fotoDano, setFotoDano] = useState('');
  const [fotoTableroCierre, setFotoTableroCierre] = useState('');
  const [jornadaCerradaInfo, setJornadaCerradaInfo] = useState<{
    hora: string;
    unidad: string;
  } | null>(null);
  const [resumenCierrePdf, setResumenCierrePdf] =
    useState<ResumenCierreJornada | null>(null);
  const [avisoCompartir, setAvisoCompartir] = useState('');

  const mostrarAviso = useCallback((texto: string) => {
    setErrorBanner(null);
    setMensajeEstado(texto);
    window.setTimeout(() => setMensajeEstado((p) => (p === texto ? null : p)), 4500);
  }, []);

  const mostrarError = useCallback((texto: string, enfocarNiveles = false) => {
    setMensajeEstado(null);
    setErrorBanner(texto);
    if (enfocarNiveles) {
      setForzarRevisionSalida(true);
      window.requestAnimationFrame(() =>
        bloqueRevisionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      );
    }
    window.setTimeout(() => setErrorBanner(null), 6500);
  }, []);

  useEffect(() => {
    const alEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImagenAmpliada(null);
        setModalUnidadEnRuta(null);
      }
    };
    window.addEventListener('keydown', alEsc);
    return () => window.removeEventListener('keydown', alEsc);
  }, []);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) =>
      setUsuarioAuth(
        u ? { uid: u.uid, email: (u.email || '').trim().toLowerCase() } : null
      )
    );

    const hoy = hoyLocalIso();
    const { inicioSemana, finSemana } = obtenerRangoSemanaActual(hoy);

    const unsubC = onSnapshot(
      query(collection(db, coleccion('choferes')), where('activo', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Chofer));
        list.sort((a, b) => a.nombre.localeCompare(b.nombre));
        setChoferes(list);
      }
    );

    const unsubU = onSnapshot(
      query(collection(db, coleccion('unidades')), where('activo', '==', true)),
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as UnidadExtendida)
        );
        list.sort((a, b) =>
          obtenerTituloUnidad(a).localeCompare(obtenerTituloUnidad(b))
        );
        setUnidades(list);
      }
    );

    const unsubCr = onSnapshot(collection(db, coleccion('cargas')), (snap) =>
      setCargas(snap.docs.map((d) => ({ id: d.id, ...d.data() } as CargaDoc)))
    );

    const unsubUsr = onSnapshot(collection(db, coleccionUsuarios()), (snap) =>
      setPerfilesUsuario(
        snap.docs.map((d) => {
          const data = d.data() as Partial<PerfilUsuario>;
          return {
            uid: data.uid || d.id,
            nombre: data.nombre || data.correo || d.id,
            correo: (data.correo || '').trim().toLowerCase(),
            rolBase: data.rolBase || 'patio',
            modulos: Array.isArray(data.modulos) ? data.modulos : [],
            pin: data.pin || '',
            activo: data.activo !== false,
            choferId: data.choferId || null,
            unidadId: data.unidadId || null,
          } as PerfilUsuario;
        })
      )
    );

    const unsubSemana = onSnapshot(
      query(
        collection(db, coleccion('reportes_flota')),
        where('fechaIso', '>=', inicioSemana),
        where('fechaIso', '<=', finSemana)
      ),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as Record<string, unknown>);
        setReportesSemanaDocs(docs);

        const docsHoy = docs.filter((r) => String(r.fechaIso || '') === hoy);
        setRevisionesHoy(
          docsHoy
            .filter((r) => (r.tipo || r.tipoReporte) === 'REVISION_SALIDA')
            .map((r) => ({
              unidadId: r.unidadId as string | undefined,
              unidadNombre: r.unidadNombre as string | undefined,
              choferId: r.choferId as string | undefined,
              choferNombre: r.choferNombre as string | undefined,
              kilometraje:
                typeof r.kilometraje === 'number' ? r.kilometraje : null,
              nivelCombustible: r.nivelCombustible as string | undefined,
              aceite: r.aceite as string | undefined,
              anticongelante: r.anticongelante as string | undefined,
              llantas: r.llantas as string | undefined,
            }))
        );
        setGasolinaHoyDocs(
          docsHoy
            .filter((r) =>
              ['CARGA_GASOLINA', 'GASOLINA'].includes(
                String(r.tipo || r.tipoReporte || '').toUpperCase()
              )
            )
            .map((r) => ({
              unidadId: r.unidadId as string | undefined,
              unidadNombre: r.unidadNombre as string | undefined,
              litros: Number(r.litros) || null,
              monto: Number(r.monto) || null,
            }))
        );
        setCierresHoyDocs(
          docsHoy.filter(
            (r) =>
              String(r.tipo || r.tipoReporte || '').toUpperCase() === 'CIERRE_DIA'
          )
        );
      }
    );

    const unsubLim = onSnapshot(
      query(
        collection(db, coleccion('reportes_flota')),
        where('tipo', '==', 'EVIDENCIA_LIMPIEZA')
      ),
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as RegistroLimpiezaDoc)
        );
        list.sort((a, b) =>
          String(b.creadoEn || '').localeCompare(String(a.creadoEn || ''))
        );
        setHistorialLimpieza(list);
      }
    );

    const unsubCierres = onSnapshot(
      query(collection(db, coleccion('reportes_flota')), where('tipo', '==', 'CIERRE_DIA')),
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as CierreUnidadDoc)
        );
        list.sort((a, b) =>
          String(b.creadoEn || '').localeCompare(String(a.creadoEn || ''))
        );
        setHistorialCierres(list);
      }
    );

    return () => {
      unsubAuth();
      unsubC();
      unsubU();
      unsubCr();
      unsubUsr();
      unsubSemana();
      unsubLim();
      unsubCierres();
    };
  }, []);

  const perfilActual = useMemo<PerfilUsuario | null>(() => {
    if (!usuarioAuth) return null;
    return (
      perfilesUsuario.find((p) => p.uid === usuarioAuth.uid) ||
      (usuarioAuth.email
        ? perfilesUsuario.find((p) => p.correo === usuarioAuth.email) || null
        : null)
    );
  }, [usuarioAuth, perfilesUsuario]);

  const choferVinculado = useMemo<Chofer | null>(() => {
    if (!choferes.length) return null;
    if (perfilActual?.choferId) {
      const f = choferes.find((c) => c.id === perfilActual.choferId);
      if (f) return f;
    }
    if (usuarioAuth?.email) {
      const f = choferes.find(
        (c) =>
          normalizar((c as Chofer & { correo?: string }).correo) ===
          usuarioAuth.email
      );
      if (f) return f;
    }
    return perfilActual?.nombre
      ? choferes.find((c) => mismoNombre(c.nombre, perfilActual.nombre)) || null
      : null;
  }, [choferes, perfilActual, usuarioAuth]);

  const bloquearChofer = Boolean(
    perfilActual && (perfilActual.rolBase === 'chofer' || choferVinculado)
  );
  const choferesDisponibles = bloquearChofer
    ? choferVinculado
      ? [choferVinculado]
      : []
    : choferes;
  const choferActual = useMemo(
    () => choferes.find((c) => c.id === choferId) || null,
    [choferes, choferId]
  );
  const esMoctezuma =
    esMoctezumaUser(choferActual?.nombre) ||
    esMoctezumaUser(
      perfilActual?.nombre,
      perfilActual?.correo || usuarioAuth?.email
    );

  const nombreOperador =
    choferActual?.nombre ||
    perfilActual?.nombre ||
    (esMoctezuma ? 'Moctezuma' : 'Chofer');
  const idOperador =
    choferActual?.id || perfilActual?.choferId || usuarioAuth?.uid || '';

  // Cumplimiento semanal (lunes a domingo) por chofer
  const rangoSemana = useMemo(() => obtenerRangoSemanaActual(hoyLocalIso()), []);

  const rankingSemanalChoferes = useMemo<CumplimientoSemanalChofer[]>(() => {
    const coincideConChofer = (
      docChoferId: unknown,
      docChoferNombre: unknown,
      ch: Chofer
    ) => {
      const idStr = String(docChoferId || '').trim();
      const nomStr = String(docChoferNombre || '').trim();
      if (idStr && idStr === ch.id) return true;
      return mismoNombre(nomStr, ch.nombre);
    };

    const lista = choferes.map((ch) => {
      const repsSemana = reportesSemanaDocs.filter((r) => {
        const tipo = String(r.tipo || r.tipoReporte || '').toUpperCase();
        const esReporteValido = [
          'REVISION_SALIDA',
          'CARGA_GASOLINA',
          'GASOLINA',
          'EVIDENCIA_LIMPIEZA',
          'CIERRE_DIA',
        ].includes(tipo);
        if (!esReporteValido) return false;
        return coincideConChofer(r.choferId, r.choferNombre, ch);
      });

      const cargasSemana = cargas.filter((cg) => {
        const f = String(cg.fechaOperacion || cg.fechaIso || '');
        if (!f || f < rangoSemana.inicioSemana || f > rangoSemana.finSemana) return false;
        if (normalizar(cg.estado) === 'cancelada') return false;
        return coincideConChofer(cg.choferId, choferCarga(cg), ch);
      });

      const puntosSemana = repsSemana.length + cargasSemana.length;
      const diasSet = new Set<string>([
        ...repsSemana.map((r) => String(r.fechaIso || r.fechaOperacion || '')).filter(Boolean),
        ...cargasSemana.map((cg) => String(cg.fechaOperacion || cg.fechaIso || '')).filter(Boolean),
      ]);
      const diasActivos = diasSet.size;
      const metaSemana = Math.max(2, diasActivos * 2, cargasSemana.length * 2);
      const porcentaje =
        puntosSemana === 0
          ? 0
          : Math.min(100, Math.round((puntosSemana / metaSemana) * 100));

      return {
        id: ch.id,
        nombre: ch.nombre,
        fotoPerfil: ch.fotoPerfil,
        puntosSemana,
        metaSemana,
        porcentaje,
        diasActivos,
      };
    });

    return lista.sort((a, b) => {
      if (b.puntosSemana !== a.puntosSemana) return b.puntosSemana - a.puntosSemana;
      if (b.porcentaje !== a.porcentaje) return b.porcentaje - a.porcentaje;
      return a.nombre.localeCompare(b.nombre);
    });
  }, [choferes, reportesSemanaDocs, cargas, rangoSemana]);

  const topDosChoferes = useMemo(
    () => rankingSemanalChoferes.slice(0, 2),
    [rankingSemanalChoferes]
  );

  const estadoActualChoferSemana = useMemo<CumplimientoSemanalChofer | null>(() => {
    if (choferActual) {
      return (
        rankingSemanalChoferes.find((item) => item.id === choferActual.id) || null
      );
    }
    if (choferVinculado) {
      return (
        rankingSemanalChoferes.find((item) => item.id === choferVinculado.id) || null
      );
    }
    return null;
  }, [choferActual, choferVinculado, rankingSemanalChoferes]);

  const nivelCaraChofer = useMemo(() => {
    if (!estadoActualChoferSemana) return null;
    if (estadoActualChoferSemana.porcentaje >= 75) {
      return {
        tipo: 'BIEN' as const,
        etiqueta: 'Todo bien esta semana',
        detalle: `Llevas ${estadoActualChoferSemana.puntosSemana} reportes/acciones (${estadoActualChoferSemana.porcentaje}%). ¡Sigue así!`,
      };
    }
    if (estadoActualChoferSemana.porcentaje >= 35) {
      return {
        tipo: 'REGULAR' as const,
        etiqueta: 'Vas más o menos esta semana',
        detalle: `Llevas ${estadoActualChoferSemana.puntosSemana} reportes/acciones (${estadoActualChoferSemana.porcentaje}%). Reporta niveles, limpieza y cierre.`,
      };
    }
    return {
      tipo: 'BAJO' as const,
      etiqueta: 'Faltan reportes esta semana',
      detalle:
        estadoActualChoferSemana.puntosSemana === 0
          ? 'No has reportado salida, niveles, limpieza ni cierre esta semana.'
          : `Solo llevas ${estadoActualChoferSemana.puntosSemana} reporte(s) (${estadoActualChoferSemana.porcentaje}%).`,
    };
  }, [estadoActualChoferSemana]);

  const jornadaCerradaHoy = useMemo(() => {
    if (!nombreOperador && !idOperador) return false;
    return cierresHoyDocs.some(
      (r) =>
        (idOperador && String(r.choferId || '') === idOperador) ||
        mismoNombre(String(r.choferNombre || ''), nombreOperador)
    );
  }, [cierresHoyDocs, idOperador, nombreOperador]);

  const unidadInicioJornada = useMemo<UnidadExtendida | null>(() => {
    if (!nombreOperador && !idOperador) return null;
    const rev = revisionesHoy.find(
      (r) =>
        (idOperador && r.choferId === idOperador) ||
        mismoNombre(r.choferNombre, nombreOperador)
    );
    if (rev) {
      const u =
        (rev.unidadId ? unidades.find((x) => x.id === rev.unidadId) : undefined) ||
        unidades.find((x) =>
          perteneceUnidad({ unidadNombre: rev.unidadNombre }, x)
        );
      if (u) return u;
    }
    const cg = cargas.find(
      (c) =>
        esFechaDeHoy(c.fechaOperacion || c.fechaIso) &&
        normalizar(c.estado) !== 'cancelada' &&
        ((idOperador && c.choferId === idOperador) ||
          mismoNombre(choferCarga(c), nombreOperador)) &&
        Boolean(c.unidadId || unidadCarga(c))
    );
    if (!cg) return null;
    return (
      (cg.unidadId ? unidades.find((x) => x.id === cg.unidadId) : undefined) ||
      unidades.find((x) => cargaPerteneceAUnidadExacta(cg, x, unidades)) ||
      null
    );
  }, [revisionesHoy, cargas, unidades, idOperador, nombreOperador]);

  const unidadActual = useMemo(
    () => unidades.find((u) => u.id === unidadId) || null,
    [unidades, unidadId]
  );
  const unidadParaCierre = useMemo(
    () => unidadInicioJornada || unidadActual,
    [unidadInicioJornada, unidadActual]
  );
  const tituloUnidadActual = unidadActual ? obtenerTituloUnidad(unidadActual) : '';
  const tituloUnidadCierre = unidadParaCierre
    ? obtenerTituloUnidad(unidadParaCierre)
    : '';

  useEffect(() => {
    if (
      pestana === 'cierre' &&
      unidadInicioJornada &&
      unidadId !== unidadInicioJornada.id
    ) {
      setCambiandoUnidad(false);
      setUnidadId(unidadInicioJornada.id);
      window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, unidadInicioJornada.id);
    }
  }, [pestana, unidadInicioJornada, unidadId]);

  const obtenerInfoEnRuta = useCallback(
    (u: UnidadExtendida): InfoUnidadEnRuta | null => {
      const cg = cargas.find((item) => {
        if (!esCargaAbierta(item.estado) || !esCargaEnRuta(item.estado)) return false;
        if (!esFechaDeHoy(item.fechaOperacion || item.fechaIso)) return false;
        const esMio =
          Boolean(choferActual) &&
          ((item.choferId && item.choferId === choferActual?.id) ||
            mismoNombre(choferCarga(item), choferActual?.nombre));
        return !esMio && cargaPerteneceAUnidadExacta(item, u, unidades);
      });
      if (!cg) return null;
      return {
        unidadId: u.id,
        unidadNombre: obtenerTituloUnidad(u),
        choferNombre: choferCarga(cg) || 'Otro chofer',
        estado: cg.estado || 'EN_RUTA',
        destino: cg.destino,
      };
    },
    [cargas, choferActual, unidades]
  );

  const resolverUnidadChofer = useCallback(
    (cId: string): { unidad: UnidadExtendida; origen: 'PATIO' | 'BASE' } | null => {
      const ch = choferes.find((c) => c.id === cId);
      if (!ch) return null;
      const cg = cargas.find(
        (item) =>
          esCargaAbierta(item.estado) &&
          ((item.choferId && item.choferId === ch.id) ||
            mismoNombre(choferCarga(item), ch.nombre)) &&
          Boolean(item.unidadId || unidadCarga(item))
      );
      if (cg) {
        const u =
          (cg.unidadId
            ? unidades.find((x) => x.id === cg.unidadId)
            : undefined) ||
          unidades.find((x) => cargaPerteneceAUnidadExacta(cg, x, unidades));
        if (u) return { unidad: u, origen: 'PATIO' };
      }
      const baseId =
        (perfilActual?.choferId === ch.id ? perfilActual?.unidadId : null) ||
        ch.unidadAsignadaId;
      const uBase =
        unidades.find((x) => x.id === baseId) ||
        unidades.find((x) => x.choferDefaultId === ch.id);
      return uBase ? { unidad: uBase, origen: 'BASE' } : null;
    },
    [choferes, cargas, unidades, perfilActual]
  );

  const resolverChoferUnidad = useCallback(
    (uId: string): Chofer | null => {
      const u = unidades.find((x) => x.id === uId);
      if (!u) return null;
      const cg = cargas.find(
        (item) =>
          esCargaAbierta(item.estado) &&
          cargaPerteneceAUnidadExacta(item, u, unidades) &&
          Boolean(item.choferId || choferCarga(item))
      );
      if (cg) {
        const ch =
          choferes.find((c) => c.id === cg.choferId) ||
          choferes.find((c) => mismoNombre(c.nombre, choferCarga(cg)));
        if (ch) return ch;
      }
      return (
        choferes.find(
          (c) => c.id === u.choferDefaultId || c.unidadAsignadaId === u.id
        ) || null
      );
    },
    [unidades, cargas, choferes]
  );

  useEffect(() => {
    if (bloquearChofer && choferVinculado) {
      if (choferId !== choferVinculado.id) {
        setChoferId(choferVinculado.id);
        window.localStorage.setItem(CLAVE_CHOFER_STORAGE, choferVinculado.id);
      }
      return;
    }
    if (!bloquearChofer && !choferId) {
      const saved = window.localStorage.getItem(CLAVE_CHOFER_STORAGE);
      if (saved) setChoferId(saved);
    }
  }, [bloquearChofer, choferVinculado, choferId]);

  useEffect(() => {
    if (unidadQueryParam) {
      seleccionManualRef.current = true;
      setUnidadId(unidadQueryParam);
      setOrigenAsignacion('QR');
      window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, unidadQueryParam);
    } else if (!bloquearChofer && !unidadId) {
      const saved = window.localStorage.getItem(CLAVE_UNIDAD_STORAGE);
      if (saved) setUnidadId(saved);
    }
  }, [unidadQueryParam, bloquearChofer, unidadId]);

  useEffect(() => {
    if (!choferes.length || !unidades.length) return;
    if (choferId) {
      const res = resolverUnidadChofer(choferId);
      if (res?.origen === 'PATIO' && unidadId !== res.unidad.id) {
        setUnidadId(res.unidad.id);
        setOrigenAsignacion('PATIO');
        setCambiandoUnidad(false);
        window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, res.unidad.id);
        return;
      }
    }
    if (unidadQueryParam) {
      if (!bloquearChofer) {
        const ch = resolverChoferUnidad(unidadQueryParam);
        if (ch && ch.id !== choferId) {
          setChoferId(ch.id);
          window.localStorage.setItem(CLAVE_CHOFER_STORAGE, ch.id);
        }
      }
      return;
    }
    if (choferId && aplicoChoferRef.current !== choferId) {
      aplicoChoferRef.current = choferId;
      if (!seleccionManualRef.current) {
        const res = resolverUnidadChofer(choferId);
        if (res) {
          setUnidadId(res.unidad.id);
          setOrigenAsignacion(res.origen);
          setCambiandoUnidad(false);
          window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, res.unidad.id);
        } else {
          setUnidadId('');
          setOrigenAsignacion(null);
        }
      }
    } else if (!bloquearChofer && unidadId && !choferId) {
      const ch = resolverChoferUnidad(unidadId);
      if (ch) {
        setChoferId(ch.id);
        window.localStorage.setItem(CLAVE_CHOFER_STORAGE, ch.id);
      }
    }
  }, [
    choferes,
    unidades,
    unidadQueryParam,
    choferId,
    unidadId,
    bloquearChofer,
    resolverUnidadChofer,
    resolverChoferUnidad,
  ]);

  const detenerCamaraLavado = useCallback(() => {
    streamLavadoRef.current?.getTracks().forEach((t) => t.stop());
    streamLavadoRef.current = null;
    setCamaraLavadoObjetivo(null);
  }, []);

  useEffect(() => {
    if (pestana !== 'lavado') detenerCamaraLavado();
    return () => detenerCamaraLavado();
  }, [pestana, detenerCamaraLavado]);

  const abrirCamaraLavado = async (obj: TipoCapturaLavado) => {
    setErrorCamaraLavado('');
    try {
      detenerCamaraLavado();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamLavadoRef.current = stream;
      setCamaraLavadoObjetivo(obj);
      window.setTimeout(() => {
        if (videoLavadoRef.current) {
          videoLavadoRef.current.srcObject = stream;
          videoLavadoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setErrorCamaraLavado(
        'No se pudo abrir la cámara en vivo. Revisa los permisos del navegador.'
      );
      setCamaraLavadoObjetivo(null);
    }
  };

  const capturarFotoLavado = () => {
    const v = videoLavadoRef.current;
    if (!v || !camaraLavadoObjetivo) return;
    const w = v.videoWidth || 1280;
    const h = v.videoHeight || 720;
    const escala = Math.min(1, 720 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * escala));
    canvas.height = Math.max(1, Math.round(h * escala));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.55);

    if (camaraLavadoObjetivo === 'interior') setFotoInteriorCamara(dataUrl);
    else if (camaraLavadoObjetivo === 'exterior') setFotoExteriorCamara(dataUrl);
    else {
      setUnidadConCajaMarcada(true);
      setFotoCajaCamara(dataUrl);
    }
    detenerCamaraLavado();
  };

  const handleSeleccionarChofer = (nuevoId: string) => {
    if (bloquearChofer) return;
    setChoferId(nuevoId);
    aplicoChoferRef.current = nuevoId;
    seleccionManualRef.current = false;
    syncKmRef.current = '';
    syncCajaRef.current = '';
    setMensajeEstado(null);
    setErrorBanner(null);
    setJornadaCerradaInfo(null);
    setResumenCierrePdf(null);
    setAvisoCompartir('');
    setForzarRevisionSalida(false);

    if (!nuevoId) {
      window.localStorage.removeItem(CLAVE_CHOFER_STORAGE);
      return;
    }
    window.localStorage.setItem(CLAVE_CHOFER_STORAGE, nuevoId);
    const res = resolverUnidadChofer(nuevoId);
    if (res) {
      setUnidadId(res.unidad.id);
      setOrigenAsignacion(res.origen);
      setCambiandoUnidad(false);
      window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, res.unidad.id);
    } else {
      setUnidadId('');
      setOrigenAsignacion(null);
      window.localStorage.removeItem(CLAVE_UNIDAD_STORAGE);
    }
  };

  const handleSeleccionarUnidad = useCallback(
    (nuevaId: string, origen: 'QR' | 'MANUAL' = 'MANUAL') => {
      if (
        pestana === 'cierre' &&
        unidadInicioJornada &&
        nuevaId !== unidadInicioJornada.id
      ) {
        return;
      }
      if (!nuevaId) {
        seleccionManualRef.current = false;
        syncKmRef.current = '';
        syncCajaRef.current = '';
        setUnidadId('');
        setOrigenAsignacion(null);
        setCambiandoUnidad(false);
        setKilometrajeSalida('');
        setKmInicialHoy(null);
        window.localStorage.removeItem(CLAVE_UNIDAD_STORAGE);
        return;
      }
      const u = unidades.find((x) => x.id === nuevaId);
      if (u) {
        const ocupada = obtenerInfoEnRuta(u);
        if (ocupada) {
          setModalUnidadEnRuta(ocupada);
          return;
        }
      }
      seleccionManualRef.current = true;
      syncKmRef.current = '';
      syncCajaRef.current = '';
      setUnidadId(nuevaId);
      setOrigenAsignacion(origen);
      setCambiandoUnidad(false);
      setForzarRevisionSalida(false);
      window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, nuevaId);

      if (!bloquearChofer) {
        const ch = resolverChoferUnidad(nuevaId);
        if (ch) {
          setChoferId(ch.id);
          aplicoChoferRef.current = ch.id;
          window.localStorage.setItem(CLAVE_CHOFER_STORAGE, ch.id);
        }
      }
    },
    [
      pestana,
      unidadInicioJornada,
      unidades,
      obtenerInfoEnRuta,
      bloquearChofer,
      resolverChoferUnidad,
    ]
  );

  const kmEsperadoSalida = useMemo<number | null>(() => {
    if (!unidadActual) return null;
    const ultimo = historialCierres.find((c) => {
      if (!perteneceUnidad(c, unidadActual)) return false;
      const km =
        typeof c.kilometrajeFinal === 'number'
          ? c.kilometrajeFinal
          : c.kilometraje;
      return typeof km === 'number' && km >= 0;
    });
    if (!ultimo) return null;
    return typeof ultimo.kilometrajeFinal === 'number'
      ? ultimo.kilometrajeFinal
      : ultimo.kilometraje ?? null;
  }, [historialCierres, unidadActual]);

  const unidadActualTieneCaja = unidadTieneCaja(unidadActual);

  useEffect(() => {
    if (!unidadActual || syncCajaRef.current === unidadActual.id) return;
    syncCajaRef.current = unidadActual.id;
    const hoy = hoyLocalIso();
    const tieneCajaHoy = historialLimpieza.some(
      (r) =>
        r.fechaIso === hoy &&
        (r.unidadConCaja || r.incluyeLimpiezaCaja || Boolean(r.fotoCaja)) &&
        perteneceUnidad(r, unidadActual)
    );
    setUnidadConCajaMarcada(unidadActualTieneCaja || tieneCajaHoy);
  }, [unidadActual, unidadActualTieneCaja, historialLimpieza]);

  const estadoLavadoUnidad = useMemo(() => {
    const hoy = hoyLocalIso();
    if (!unidadActual) {
      return {
        ultimoLavadoGeneral: null as RegistroLimpiezaDoc | null,
        fechaProximoLavado: null as string | null,
        diasRestantes: null as number | null,
        requiereLavadoGeneralHoy: false,
      };
    }
    const regs = historialLimpieza.filter((r) => perteneceUnidad(r, unidadActual));
    const ultimoGeneral =
      regs.find(
        (r) =>
          r.incluyeLavadoUnidad ||
          Boolean(r.fotoInterior || r.fotoExterior) ||
          (!r.fotoCaja && Boolean(r.fotoLimpieza))
      ) || null;

    let fechaProximo: string | null = null;
    let diasRestantes: number | null = null;
    let requiereHoy = true;
    if (ultimoGeneral?.fechaIso) {
      fechaProximo =
        ultimoGeneral.fechaProximoLavado || sumarDiasIso(ultimoGeneral.fechaIso, 3);
      diasRestantes = diferenciaDiasIso(hoy, fechaProximo);
      requiereHoy = diasRestantes <= 0;
    }

    return {
      ultimoLavadoGeneral: ultimoGeneral,
      fechaProximoLavado: fechaProximo,
      diasRestantes,
      requiereLavadoGeneralHoy: requiereHoy,
    };
  }, [historialLimpieza, unidadActual]);

  const revisionUnidadActual = useMemo(
    () =>
      unidadActual
        ? revisionesHoy.find((r) => perteneceUnidad(r, unidadActual)) || null
        : null,
    [revisionesHoy, unidadActual]
  );

  const tieneRutaActivaHoy = useMemo(() => {
    return cargas.some((cg) => {
      if (!esCargaAbierta(cg.estado) || !esFechaDeHoy(cg.fechaOperacion || cg.fechaIso))
        return false;
      const porUnidad = unidadActual
        ? cargaPerteneceAUnidadExacta(cg, unidadActual, unidades)
        : false;
      const porChofer =
        Boolean(choferActual) &&
        ((cg.choferId && cg.choferId === choferActual?.id) ||
          mismoNombre(choferCarga(cg), choferActual?.nombre));
      return porUnidad || porChofer;
    });
  }, [cargas, unidadActual, choferActual, unidades]);

  const salidaEnviadaHoy =
    (revisionUnidadActual !== null || tieneRutaActivaHoy) && !forzarRevisionSalida;

  useEffect(() => {
    if (!unidadActual) {
      setKmInicialHoy(null);
      return;
    }
    const kmBase =
      typeof revisionUnidadActual?.kilometraje === 'number'
        ? revisionUnidadActual.kilometraje
        : kmEsperadoSalida;
    setKmInicialHoy(kmBase ?? null);

    const clave = `${unidadActual.id}:${kmBase ?? 'none'}`;
    if (syncKmRef.current !== clave) {
      syncKmRef.current = clave;
      setKilometrajeSalida(
        kmBase !== null && kmBase !== undefined ? String(kmBase) : ''
      );
    }
  }, [unidadActual, revisionUnidadActual, kmEsperadoSalida]);

  useEffect(() => {
    if (!escanerAbierto) return;
    let cancelado = false;
    setErrorEscaner(null);

    (async () => {
      try {
        if (!videoRef.current) return;
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } } },
          videoRef.current,
          (result, err) => {
            if (cancelado || !result) {
              if (err && err.name !== 'NotFoundException') {
                // Frame sin QR
              }
              return;
            }
            const idDetectado = extraerIdQr(result.getText());
            const existe = unidades.find((u) => u.id === idDetectado);
            if (!existe) return;
            controls.stop();
            setEscanerAbierto(false);
            const ocupada = obtenerInfoEnRuta(existe);
            if (ocupada) {
              setModalUnidadEnRuta(ocupada);
              return;
            }
            handleSeleccionarUnidad(existe.id, 'QR');
            mostrarAviso(`QR escaneado: ${obtenerTituloUnidad(existe)}`);
          }
        );
        if (cancelado) controls.stop();
        else controlsRef.current = controls;
      } catch {
        if (!cancelado) {
          setErrorEscaner(
            'No se pudo abrir la cámara. Usa "Leer QR desde foto / cámara".'
          );
        }
      }
    })();

    return () => {
      cancelado = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [
    escanerAbierto,
    unidades,
    obtenerInfoEnRuta,
    handleSeleccionarUnidad,
    mostrarAviso,
  ]);

  const handleLeerQrFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const res = await new BrowserQRCodeReader().decodeFromImageUrl(url);
      const existe = unidades.find((u) => u.id === extraerIdQr(res.getText()));
      if (!existe) {
        setErrorEscaner('El QR no corresponde a una unidad activa.');
        return;
      }
      controlsRef.current?.stop();
      setEscanerAbierto(false);
      const ocupada = obtenerInfoEnRuta(existe);
      if (ocupada) {
        setModalUnidadEnRuta(ocupada);
        return;
      }
      handleSeleccionarUnidad(existe.id, 'QR');
      mostrarAviso(`QR detectado: ${obtenerTituloUnidad(existe)}`);
    } catch {
      setErrorEscaner('No se pudo leer ningún QR en la imagen.');
    } finally {
      URL.revokeObjectURL(url);
      e.target.value = '';
    }
  };

  const cargasActivasVisibles = useMemo(() => {
    const abiertas = cargas.filter(
      (cg) =>
        esCargaAbierta(cg.estado) &&
        esFechaDeHoy(cg.fechaOperacion || cg.fechaIso)
    );
    if (!choferActual && !unidadActual) return [];
    if (unidadActual) {
      return abiertas.filter((cg) => {
        if (!cargaPerteneceAUnidadExacta(cg, unidadActual, unidades)) return false;
        if (!choferActual) return true;
        const nc = choferCarga(cg);
        const mismo = cg.choferId
          ? cg.choferId === choferActual.id
          : mismoNombre(nc, choferActual.nombre);
        return !(cg.choferId || nc) || mismo;
      });
    }
    return abiertas.filter((cg) =>
      cg.choferId
        ? cg.choferId === choferActual?.id
        : mismoNombre(choferCarga(cg), choferActual?.nombre)
    );
  }, [cargas, choferActual, unidadActual, unidades]);

  const procesarFotoSimple = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (v: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setProcesandoFoto(true);
      setter(await comprimirFoto(file, 720, 0.55));
    } catch (err) {
      mostrarError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    } finally {
      setProcesandoFoto(false);
      e.target.value = '';
    }
  };

  const guardarSoloRevision = async () => {
    if (ocupado) return;
    if (!choferActual && !esMoctezuma)
      return mostrarError('Tu usuario aún no tiene un chofer vinculado.');
    if (!unidadActual)
      return mostrarError('Escanea o selecciona la unidad arriba.');

    const kmNum = kilometrajeSalida ? Number(kilometrajeSalida) : null;
    if (kmNum === null || Number.isNaN(kmNum) || kmNum < 0) {
      return mostrarError(
        'Ingresa el kilometraje inicial de la unidad.',
        true
      );
    }
    if (kmEsperadoSalida !== null && kmNum !== kmEsperadoSalida) {
      return mostrarError(
        `El kilometraje inicial (${kmNum}) debe coincidir con ${kmEsperadoSalida} (último cierre de ${tituloUnidadActual}).`,
        true
      );
    }
    if (!fotoTableroSalida) {
      return mostrarError(
        'La foto del tablero es obligatoria para guardar la revisión.',
        true
      );
    }

    try {
      setOcupado(true);
      const hoy = hoyLocalIso();
      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'REVISION_SALIDA',
        tipoReporte: 'REVISION_SALIDA',
        unidadId: unidadActual.id,
        unidadNombre: tituloUnidadActual,
        unidadModelo: detalleModelo(unidadActual),
        unidadAnio: unidadActual.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        nivelCombustible: nivelCombustibleSalida,
        aceite,
        anticongelante,
        llantas,
        limpieza: limpiezaSalida,
        kilometraje: kmNum,
        kilometrajeEsperadoCierre: kmEsperadoSalida,
        observaciones: observacionesSalida.trim(),
        fotoTableroSalida,
        fechaIso: hoy,
        fechaOperacion: hoy,
        horaTexto: horaActualMx(),
        creadoEn: new Date().toISOString(),
      });
      setKmInicialHoy(kmNum);
      setFotoTableroSalida('');
      setForzarRevisionSalida(false);
      setObservacionesSalida('');
      mostrarAviso(`Revisión guardada para ${tituloUnidadActual}.`);
    } catch (err) {
      mostrarError(
        `No se pudo guardar la revisión: ${
          err instanceof Error ? err.message : 'Error'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const iniciarRutaSinRemision = async () => {
    if (ocupado) return;
    if (jornadaCerradaHoy)
      return mostrarError('Ya cerraste tu jornada hoy.');
    if (!choferActual && !esMoctezuma)
      return mostrarError('Tu usuario aún no tiene chofer vinculado.');
    if (!unidadActual)
      return mostrarError('Escanea o selecciona la unidad arriba.');
    const ocupada = obtenerInfoEnRuta(unidadActual);
    if (ocupada) return setModalUnidadEnRuta(ocupada);
    if (!salidaEnviadaHoy) {
      return mostrarError(
        'Guarda primero la revisión de niveles, kilometraje y foto del tablero.',
        true
      );
    }

    try {
      setOcupado(true);
      const hoy = hoyLocalIso();
      const ahora = new Date().toISOString();
      const abierta = cargas.find(
        (cg) =>
          esCargaAbierta(cg.estado) &&
          esFechaDeHoy(cg.fechaOperacion || cg.fechaIso) &&
          cargaPerteneceAUnidadExacta(cg, unidadActual, unidades)
      );

      if (abierta) {
        if (esCargaEnRuta(abierta.estado)) {
          return mostrarError(
            'Patio ya inició esta ruta. Solo debes finalizarla al terminar.'
          );
        }
        await updateDoc(doc(db, coleccion('cargas'), abierta.id), {
          unidadId: unidadActual.id,
          unidadNombre: tituloUnidadActual,
          unidadModelo: detalleModelo(unidadActual),
          unidadAnio: unidadActual.anio ?? null,
          choferId: idOperador,
          choferNombre: nombreOperador,
          chofer: nombreOperador,
          fechaOperacion: hoy,
          estado: 'EN_RUTA',
          horaSalida: ahora,
        });
      } else {
        const vueltas = cargas.filter(
          (cg) =>
            esFechaDeHoy(cg.fechaOperacion || cg.fechaIso) &&
            cargaPerteneceAUnidadExacta(cg, unidadActual, unidades) &&
            normalizar(cg.estado) !== 'cancelada'
        ).length;
        await addDoc(collection(db, coleccion('cargas')), {
          unidadId: unidadActual.id,
          unidadNombre: tituloUnidadActual,
          unidadModelo: detalleModelo(unidadActual),
          unidadAnio: unidadActual.anio ?? null,
          unidad: tituloUnidadActual,
          choferId: idOperador,
          choferNombre: nombreOperador,
          chofer: nombreOperador,
          destino: destinoSinRemision.trim() || 'Ruta sin remisiones',
          remisiones: [],
          vuelta: vueltas + 1,
          estado: 'EN_RUTA',
          fechaOperacion: hoy,
          fechaIso: hoy,
          horaInicio: ahora,
          horaSalida: ahora,
          horaRegreso: null,
        });
      }

      reproducirSonido('SALIDA');
      setDestinoSinRemision('');
      mostrarAviso(`Ruta iniciada para ${tituloUnidadActual}.`);
    } catch (err) {
      mostrarError(
        `No se pudo iniciar la ruta: ${
          err instanceof Error ? err.message : 'Error'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const iniciarRutaExistente = async (cg: CargaDoc) => {
    if (ocupado) return;
    if (jornadaCerradaHoy)
      return mostrarError('Ya cerraste tu jornada hoy.');
    if (
      unidadActual &&
      !cargaPerteneceAUnidadExacta(cg, unidadActual, unidades)
    ) {
      return mostrarError(
        `Esta ruta pertenece a otra unidad (${unidadCarga(cg) || 'unidad'}), no a ${tituloUnidadActual}.`
      );
    }
    if (esCargaEnRuta(cg.estado)) {
      return mostrarError(
        'Patio ya inició esta ruta. Solo corresponde finalizarla.'
      );
    }
    if (unidadActual) {
      const ocupada = obtenerInfoEnRuta(unidadActual);
      if (ocupada) return setModalUnidadEnRuta(ocupada);
    }
    if (!salidaEnviadaHoy) {
      return mostrarError(
        'Guarda primero la revisión de niveles, kilometraje y foto del tablero.',
        true
      );
    }

    try {
      setOcupado(true);
      await updateDoc(doc(db, coleccion('cargas'), cg.id), {
        ...(unidadActual
          ? {
              unidadId: unidadActual.id,
              unidadNombre: tituloUnidadActual,
              unidadModelo: detalleModelo(unidadActual),
              unidadAnio: unidadActual.anio ?? null,
            }
          : {}),
        ...(choferActual ? { choferId: choferActual.id } : {}),
        fechaOperacion: cg.fechaOperacion || hoyLocalIso(),
        estado: 'EN_RUTA',
        horaSalida: cg.horaSalida || new Date().toISOString(),
      });
      reproducirSonido('SALIDA');
      mostrarAviso(`Ruta iniciada para ${unidadCarga(cg) || 'la unidad'}.`);
    } catch (err) {
      mostrarError(
        `No se pudo iniciar la ruta: ${
          err instanceof Error ? err.message : 'Error'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const finalizarRuta = async (cg: CargaDoc) => {
    if (ocupado) return;
    try {
      setOcupado(true);
      await updateDoc(doc(db, coleccion('cargas'), cg.id), {
        estado: 'FINALIZADA',
        horaRegreso: new Date().toISOString(),
      });
      reproducirSonido('FINALIZADA');
      mostrarAviso(
        `Entrega finalizada para ${unidadCarga(cg) || 'la unidad'}.`
      );
    } catch (err) {
      mostrarError(
        `No se pudo finalizar la ruta: ${
          err instanceof Error ? err.message : 'Error'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const handleFotoTicket = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvisoIaTicket('');
    try {
      const img = await comprimirFoto(file, 720, 0.52);
      setFotoTicketGas(img);
      setLeyendoTicketIa(true);
      const resp = await fetch('/api/leer-ticket-gasolina', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagenBase64: img }),
      });
      const data = await resp.json();
      if (resp.ok) {
        if (typeof data.litros === 'number') setLitros(String(data.litros));
        if (typeof data.monto === 'number') setMonto(String(data.monto));
        setAvisoIaTicket(
          data.litros !== null || data.monto !== null
            ? 'Litros y monto detectados. Revisa antes de guardar.'
            : 'No se detectaron números claros; captura litros y monto a mano.'
        );
      } else {
        setAvisoIaTicket(`IA: ${data?.error || 'No disponible'} — captura a mano.`);
      }
    } catch {
      mostrarError('No se pudo procesar la foto del ticket.');
    } finally {
      setLeyendoTicketIa(false);
      e.target.value = '';
    }
  };

  const guardarGasolina = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    if (!choferActual && !esMoctezuma)
      return mostrarError('No se encontró tu perfil de chofer.');
    if (!unidadActual)
      return mostrarError('Escanea o selecciona la unidad arriba.');
    const litrosNum = Number(litros);
    if (!litrosNum || litrosNum <= 0)
      return mostrarError('Ingresa los litros cargados.');

    try {
      setOcupado(true);
      const hoy = hoyLocalIso();
      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'CARGA_GASOLINA',
        tipoReporte: 'GASOLINA',
        unidadId: unidadActual.id,
        unidadNombre: tituloUnidadActual,
        unidadModelo: detalleModelo(unidadActual),
        unidadAnio: unidadActual.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        litros: litrosNum,
        monto: monto ? Number(monto) : null,
        nivelCombustibleDespues: nivelCombustibleGasolina,
        notas: notasGasolina.trim(),
        fotoTicket: fotoTicketGas || '',
        fechaIso: hoy,
        fechaOperacion: hoy,
        horaTexto: horaActualMx(),
        creadoEn: new Date().toISOString(),
      });
      setLitros('');
      setMonto('');
      setNotasGasolina('');
      setFotoTicketGas('');
      setAvisoIaTicket('');
      mostrarAviso(
        `Carga de ${litrosNum} L registrada en ${tituloUnidadActual}.`
      );
    } catch (err) {
      mostrarError(
        `No se pudo guardar la gasolina: ${
          err instanceof Error ? err.message : 'Error'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const guardarEvidenciaLimpieza = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    if (!choferActual && !esMoctezuma)
      return mostrarError('No se encontró tu perfil de chofer.');
    if (!unidadActual)
      return mostrarError('Escanea o selecciona la unidad arriba.');

    const subioAlgoUnidad = Boolean(fotoInteriorCamara || fotoExteriorCamara);
    const subioAmbosUnidad = Boolean(fotoInteriorCamara && fotoExteriorCamara);
    const tieneCaja =
      unidadConCajaMarcada || unidadActualTieneCaja || Boolean(fotoCajaCamara);
    const subioCaja = Boolean(tieneCaja && fotoCajaCamara);

    if (subioAlgoUnidad && !subioAmbosUnidad) {
      return mostrarError(
        'Para el lavado de unidad debes tomar tanto la foto del interior como la del exterior.'
      );
    }
    if (!subioAmbosUnidad && !subioCaja) {
      return mostrarError(
        'Toma las fotos en vivo del interior y exterior, o la foto de la caja.'
      );
    }

    try {
      setOcupado(true);
      const hoy = hoyLocalIso();
      const prox = subioAmbosUnidad ? sumarDiasIso(hoy, 3) : null;
      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'EVIDENCIA_LIMPIEZA',
        tipoReporte: 'EVIDENCIA_LIMPIEZA',
        unidadId: unidadActual.id,
        unidadNombre: tituloUnidadActual,
        unidadModelo: detalleModelo(unidadActual),
        unidadAnio: unidadActual.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        unidadConCaja: tieneCaja,
        incluyeLavadoUnidad: subioAmbosUnidad,
        incluyeLimpiezaCaja: subioCaja,
        fotoInterior: subioAmbosUnidad ? fotoInteriorCamara : '',
        fotoExterior: subioAmbosUnidad ? fotoExteriorCamara : '',
        fotoCaja: subioCaja ? fotoCajaCamara : '',
        fotoLimpieza:
          (subioCaja ? fotoCajaCamara : '') ||
          fotoExteriorCamara ||
          fotoInteriorCamara ||
          '',
        fechaLavado: hoy,
        fechaProximoLavado: prox,
        comentarioLimpieza: comentarioLimpieza.trim(),
        fechaIso: hoy,
        fechaOperacion: hoy,
        horaTexto: horaActualMx(),
        creadoEn: new Date().toISOString(),
      });

      setFotoInteriorCamara('');
      setFotoExteriorCamara('');
      setFotoCajaCamara('');
      setComentarioLimpieza('');
      mostrarAviso(
        subioCaja && !subioAmbosUnidad
          ? `Evidencia de caja guardada para ${tituloUnidadActual}.`
          : `Evidencia guardada (${formatearFechaCortaEs(hoy)}).${
              prox ? ` Próximo lavado: ${formatearFechaCortaEs(prox)}.` : ''
            }`
      );
    } catch (err) {
      mostrarError(
        `No se pudo guardar la evidencia: ${
          err instanceof Error ? err.message : 'Error'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const guardarCierreDia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    if (!choferActual && !esMoctezuma)
      return mostrarError('No se encontró tu perfil de chofer.');
    if (!unidadParaCierre)
      return mostrarError('Escanea o selecciona la unidad que entregas.');

    const kmFinalNum = kilometrajeCierre ? Number(kilometrajeCierre) : null;
    if (
      kmFinalNum !== null &&
      !Number.isNaN(kmFinalNum) &&
      kmInicialHoy !== null &&
      kmFinalNum < kmInicialHoy
    ) {
      return mostrarError(
        `El kilometraje final (${kmFinalNum}) no puede ser menor al inicial (${kmInicialHoy}).`
      );
    }
    if (!fotoTableroCierre)
      return mostrarError('La foto del tablero final es obligatoria.');
    if (tieneGolpeODano && !descripcionDano.trim())
      return mostrarError('Describe el golpe o daño.');

    try {
      setOcupado(true);
      const hoy = hoyLocalIso();
      const hora = horaActualMx();
      const kmRec =
        kmFinalNum !== null &&
        kmInicialHoy !== null &&
        kmFinalNum >= kmInicialHoy
          ? kmFinalNum - kmInicialHoy
          : null;

      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'CIERRE_DIA',
        tipoReporte: 'CIERRE_DIA',
        unidadId: unidadParaCierre.id,
        unidadNombre: tituloUnidadCierre,
        unidadModelo: detalleModelo(unidadParaCierre),
        unidadAnio: unidadParaCierre.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        nivelCombustible: nivelCombustibleCierre,
        kilometrajeFinal: kmFinalNum,
        kilometrajeInicial: kmInicialHoy,
        kmRecorridos: kmRec,
        limpieza: limpiezaEntrega,
        tieneGolpeODano,
        descripcionDano: tieneGolpeODano ? descripcionDano.trim() : '',
        fotoDano: tieneGolpeODano ? fotoDano : '',
        fotoTableroCierre,
        fechaIso: hoy,
        fechaOperacion: hoy,
        horaTexto: hora,
        creadoEn: new Date().toISOString(),
      });

      const pendientes = cargas.filter(
        (cg) =>
          esCargaAbierta(cg.estado) &&
          esFechaDeHoy(cg.fechaOperacion || cg.fechaIso) &&
          cargaPerteneceAUnidadExacta(cg, unidadParaCierre, unidades)
      );
      for (const cg of pendientes) {
        await updateDoc(doc(db, coleccion('cargas'), cg.id), {
          estado: 'FINALIZADA',
          horaRegreso: new Date().toISOString(),
        });
      }

      const cargasGas = gasolinaHoyDocs.filter((g) =>
        perteneceUnidad(g, unidadParaCierre)
      );
      const litrosDia = cargasGas.reduce(
        (s, g) => s + (Number(g.litros) || 0),
        0
      );
      const montoDia = cargasGas.reduce(
        (s, g) => s + (Number(g.monto) || 0),
        0
      );
      const rev = revisionesHoy.find((r) =>
        perteneceUnidad(r, unidadParaCierre)
      );

      reproducirSonido('FINALIZADA');
      setJornadaCerradaInfo({ hora, unidad: tituloUnidadCierre });
      setResumenCierrePdf({
        fechaIso: hoy,
        horaTexto: hora,
        unidadNombre: tituloUnidadCierre,
        choferNombre: nombreOperador,
        kmInicial: kmInicialHoy,
        kmFinal: kmFinalNum,
        kmRecorridos: kmRec,
        nivelCombustible: nivelCombustibleCierre,
        limpieza: limpiezaEntrega,
        tieneGolpeODano,
        descripcionDano: tieneGolpeODano ? descripcionDano.trim() : '',
        litrosDia,
        montoGasolinaDia: montoDia,
        cargasCount: pendientes.length,
        incluyeLavado: true,
        estadoLavadoTexto:
          limpiezaEntrega === 'REQUIERE_LAVADO'
            ? 'Requiere lavado'
            : 'Limpia y lista',
        revisionResumen: rev
          ? `Km inicial: ${rev.kilometraje ?? '---'} | Comb: ${
              rev.nivelCombustible || '---'
            } | Aceite: ${rev.aceite || '---'} | Anticong: ${
              rev.anticongelante || '---'
            } | Llantas: ${rev.llantas || '---'}`
          : kmInicialHoy !== null
          ? `Km inicial: ${kmInicialHoy} km`
          : 'Sin revisión previa registrada hoy',
      });
      setAvisoCompartir('');
      setKilometrajeCierre('');
      setTieneGolpeODano(false);
      setDescripcionDano('');
      setFotoDano('');
      setFotoTableroCierre('');
      setForzarRevisionSalida(false);
      mostrarAviso(`Día cerrado y ${tituloUnidadCierre} entregada.`);
    } catch (err) {
      mostrarError(
        `No se pudo cerrar el día: ${
          err instanceof Error ? err.message : 'Error'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const descargarPdf = useCallback(() => {
    if (!resumenCierrePdf) return;
    const blob = crearPdfCierre(resumenCierrePdf);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cierre-${resumenCierrePdf.unidadNombre
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '-')}-${resumenCierrePdf.fechaIso}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }, [resumenCierrePdf]);

  const compartirWhatsApp = useCallback(async () => {
    if (!resumenCierrePdf) return;
    setAvisoCompartir('');
    const txt = [
      `*Cierre diario — ${resumenCierrePdf.unidadNombre}*`,
      `Fecha: ${resumenCierrePdf.fechaIso} (${resumenCierrePdf.horaTexto})`,
      `Chofer: ${resumenCierrePdf.choferNombre}`,
      `Km: ${resumenCierrePdf.kmInicial ?? '---'} -> ${
        resumenCierrePdf.kmFinal ?? '---'
      }${
        resumenCierrePdf.kmRecorridos !== null
          ? ` (+${resumenCierrePdf.kmRecorridos} km)`
          : ''
      }`,
      `Gasolina: ${resumenCierrePdf.litrosDia.toFixed(
        2
      )} L ($${resumenCierrePdf.montoGasolinaDia.toFixed(2)} MXN)`,
    ].join('\n');

    const blob = crearPdfCierre(resumenCierrePdf);
    const file = new File([blob], `cierre-${resumenCierrePdf.fechaIso}.pdf`, {
      type: 'application/pdf',
    });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          title: `Cierre ${resumenCierrePdf.unidadNombre}`,
          text: txt,
          files: [file],
        });
        return;
      } catch {
        // Fallback a WhatsApp
      }
    }
    window.open(
      `https://wa.me/?text=${encodeURIComponent(txt)}`,
      '_blank',
      'noopener,noreferrer'
    );
    setAvisoCompartir(
      'Se abrió WhatsApp con el resumen. Usa "Descargar PDF" si necesitas adjuntar el archivo.'
    );
  }, [resumenCierrePdf]);

  const cardCls = esOscuro
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const inputCls = esOscuro
    ? 'w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-500'
    : 'w-full rounded-xl bg-slate-50 border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500';

  const renderTanque = (
    val: NivelTanque,
    onChange: (v: NivelTanque) => void,
    activeCls = 'bg-amber-600 text-white border-amber-500'
  ) => (
    <div className="grid grid-cols-5 gap-1.5">
      {NIVELES_TANQUE.map((niv) => (
        <button
          key={niv}
          type="button"
          onClick={() => onChange(niv)}
          className={`py-2 rounded-xl text-xs font-bold border transition ${
            val === niv
              ? activeCls
              : esOscuro
              ? 'bg-slate-950 border-slate-800 text-slate-300'
              : 'bg-slate-50 border-slate-300 text-slate-700'
          }`}
        >
          {niv === 'VACIO' ? 'Vacío' : niv}
        </button>
      ))}
    </div>
  );

  const renderNivel = (
    label: string,
    val: NivelRevision,
    onChange: (v: NivelRevision) => void
  ) => (
    <div className="space-y-1.5">
      <span className="block text-xs font-bold">{label}</span>
      <div className="grid grid-cols-3 gap-1.5">
        {(['OK', 'BAJO', 'ATENCION'] as NivelRevision[]).map((op) => {
          const active = val === op;
          const actStyle =
            op === 'OK'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : op === 'BAJO'
              ? 'bg-amber-600 text-white border-amber-500'
              : 'bg-rose-600 text-white border-rose-500';
          return (
            <button
              key={op}
              type="button"
              onClick={() => onChange(op)}
              className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                active
                  ? actStyle
                  : esOscuro
                  ? 'bg-slate-950 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-300 text-slate-700'
              }`}
            >
              {op === 'OK' ? 'OK' : op === 'BAJO' ? 'Bajo' : 'Atención'}
            </button>
          );
        })}
      </div>
    </div>
  );

  const kmSalNum = kilometrajeSalida ? Number(kilometrajeSalida) : null;
  const kmSalOk =
    kmEsperadoSalida === null ||
    (kmSalNum !== null &&
      !Number.isNaN(kmSalNum) &&
      kmSalNum === kmEsperadoSalida);

  const renderBloqueRevision = () => {
    if (salidaEnviadaHoy) {
      return (
        <div
          ref={bloqueRevisionRef}
          className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap ${
            esOscuro
              ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="text-xs font-bold inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            Revisión lista ({tituloUnidadActual || 'unidad'})
            {kmInicialHoy !== null ? ` • Km inicial: ${kmInicialHoy}` : ''}
          </span>
          <button
            type="button"
            onClick={() => setForzarRevisionSalida(true)}
            className={`text-[11px] font-bold px-2 py-1 rounded-lg border ${
              esOscuro
                ? 'bg-slate-900 border-slate-700 text-slate-200'
                : 'bg-white border-slate-300 text-slate-700'
            }`}
          >
            Rehacer revisión
          </button>
        </div>
      );
    }

    return (
      <div
        ref={bloqueRevisionRef}
        className={`rounded-xl border p-3.5 space-y-4 ${
          esOscuro
            ? 'bg-slate-950/70 border-amber-500/40'
            : 'bg-amber-50/60 border-amber-300'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-500 shrink-0" />
            <div>
              <p className="text-xs font-extrabold uppercase text-amber-500">
                Revisión de salida
              </p>
              <p
                className={`text-[11px] ${
                  esOscuro ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                Niveles, kilometraje inicial y foto del tablero
              </p>
            </div>
          </div>
          {forzarRevisionSalida && (
            <button
              type="button"
              onClick={() => setForzarRevisionSalida(false)}
              className="text-[11px] font-bold text-slate-400"
            >
              Cancelar
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-bold">
            Nivel de combustible *
          </label>
          {renderTanque(nivelCombustibleSalida, setNivelCombustibleSalida)}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {renderNivel('Aceite de motor *', aceite, setAceite)}
          {renderNivel(
            'Anticongelante *',
            anticongelante,
            setAnticongelante
          )}
          {renderNivel('Llantas *', llantas, setLlantas)}
          {renderNivel('Limpieza de unidad *', limpiezaSalida, setLimpiezaSalida)}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold mb-1">
              Kilometraje inicial *
            </label>
            <input
              type="number"
              inputMode="numeric"
              placeholder={
                kmEsperadoSalida !== null
                  ? String(kmEsperadoSalida)
                  : 'Ej. 48250'
              }
              value={kilometrajeSalida}
              onChange={(e) => setKilometrajeSalida(e.target.value)}
              className={`${inputCls} ${
                kmEsperadoSalida !== null && !kmSalOk ? 'border-rose-500' : ''
              }`}
            />
            {kmEsperadoSalida !== null && (
              <p
                className={`text-[11px] font-bold mt-1 ${
                  kmSalOk ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                Debe coincidir con {kmEsperadoSalida}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">
              Observaciones (opcional)
            </label>
            <input
              type="text"
              placeholder="Algún detalle..."
              value={observacionesSalida}
              onChange={(e) => setObservacionesSalida(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div
          className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
            esOscuro
              ? 'bg-slate-900 border-slate-800'
              : 'bg-white border-slate-200'
          }`}
        >
          <label className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer inline-flex items-center gap-1.5">
            <Camera className="w-4 h-4" />
            <span>
              {procesandoFoto
                ? 'Procesando...'
                : fotoTableroSalida
                ? 'Repetir foto tablero'
                : 'Foto del tablero *'}
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => procesarFotoSimple(e, setFotoTableroSalida)}
              disabled={procesandoFoto}
              className="hidden"
            />
          </label>
          {fotoTableroSalida && (
            <div className="relative">
              <img
                src={fotoTableroSalida}
                alt="Tablero"
                onClick={() =>
                  setImagenAmpliada({
                    titulo: 'Tablero — Revisión',
                    src: fotoTableroSalida,
                  })
                }
                className="w-16 h-16 rounded-lg object-cover border border-amber-500 cursor-zoom-in"
              />
              <button
                type="button"
                onClick={() => setFotoTableroSalida('')}
                className="absolute -top-1.5 -right-1.5 bg-slate-900 text-white p-1 rounded-full"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={
            ocupado ||
            !unidadActual ||
            (!choferActual && !esMoctezuma) ||
            !fotoTableroSalida ||
            !kmSalOk
          }
          onClick={guardarSoloRevision}
          className="w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2"
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>
            {ocupado
              ? 'Guardando revisión...'
              : 'Guardar Revisión y Auditoría'}
          </span>
        </button>
      </div>
    );
  };

  const renderFotoLavado = (
    titulo: string,
    subtitulo: string,
    obj: TipoCapturaLavado,
    foto: string,
    limpiar: () => void
  ) => (
    <div
      className={`rounded-xl border p-3.5 space-y-2.5 ${
        esOscuro
          ? 'bg-slate-950/70 border-slate-800'
          : 'bg-slate-50 border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold">{titulo}</p>
          <p
            className={`text-[11px] ${
              esOscuro ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {subtitulo}
          </p>
        </div>
        {foto && (
          <span className="text-[11px] font-bold text-emerald-400">Lista</span>
        )}
      </div>

      {camaraLavadoObjetivo === obj ? (
        <div className="space-y-2">
          <div className="relative rounded-xl overflow-hidden bg-black aspect-video border border-slate-700">
            <video
              ref={videoLavadoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={detenerCamaraLavado}
              className="py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-200"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={capturarFotoLavado}
              className="py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
            >
              <Camera className="w-4 h-4" />
              <span>Capturar foto</span>
            </button>
          </div>
        </div>
      ) : foto ? (
        <div className="space-y-2">
          <img
            src={foto}
            alt={titulo}
            onClick={() => setImagenAmpliada({ titulo, src: foto })}
            className="w-full max-h-44 object-cover rounded-xl border border-slate-700 cursor-zoom-in"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => abrirCamaraLavado(obj)}
              className="py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-200 flex items-center justify-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Repetir</span>
            </button>
            <button
              type="button"
              onClick={limpiar}
              className="py-2 rounded-xl bg-rose-950/60 border border-rose-500/30 text-xs font-bold text-rose-300 flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Quitar</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => abrirCamaraLavado(obj)}
          className="w-full py-3 px-3 rounded-xl border border-dashed border-sky-500/60 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-extrabold text-sky-300 flex items-center justify-center gap-2"
        >
          <Camera className="w-4 h-4 text-sky-400" />
          <span>Tomar foto en vivo</span>
        </button>
      )}
    </div>
  );

  const kmCierreNum = kilometrajeCierre ? Number(kilometrajeCierre) : null;
  const kmCierreMenor =
    kmCierreNum !== null &&
    !Number.isNaN(kmCierreNum) &&
    kmInicialHoy !== null &&
    kmCierreNum < kmInicialHoy;
  const kmRecPreview =
    kmCierreNum !== null &&
    !Number.isNaN(kmCierreNum) &&
    kmInicialHoy !== null &&
    kmCierreNum >= kmInicialHoy
      ? kmCierreNum - kmInicialHoy
      : null;

  const unidadMostrada =
    pestana === 'cierre' ? unidadParaCierre : unidadActual;
  const tituloMostrado = unidadMostrada
    ? obtenerTituloUnidad(unidadMostrada)
    : '';
  const modeloMostrado = unidadMostrada
    ? detalleModelo(unidadMostrada)
    : '';
  const cierreBloqueadoUnidad =
    pestana === 'cierre' && Boolean(unidadInicioJornada);

  const estilosCara =
    nivelCaraChofer?.tipo === 'BIEN'
      ? esOscuro
        ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
        : 'bg-emerald-50 border-emerald-300 text-emerald-900'
      : nivelCaraChofer?.tipo === 'REGULAR'
      ? esOscuro
        ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
        : 'bg-amber-50 border-amber-300 text-amber-900'
      : esOscuro
      ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
      : 'bg-rose-50 border-rose-300 text-rose-900';

  return (
    <div
      className={`min-h-screen pb-14 transition-colors ${
        esOscuro
          ? 'bg-slate-950 text-slate-100'
          : 'bg-slate-100 text-slate-900'
      }`}
    >
      <header
        className={`border-b px-4 py-3.5 sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 ${
          esOscuro
            ? 'bg-slate-900 border-slate-800'
            : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/"
            className={`border p-2 rounded-xl shrink-0 ${
              esOscuro
                ? 'bg-slate-800 border-slate-700 text-slate-200'
                : 'bg-slate-100 border-slate-300 text-slate-800'
            }`}
          >
            <Home className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold truncate">
              Portal del Chofer — Ruta y Jornada
            </h1>
            <p
              className={`text-xs truncate ${
                esOscuro ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Revisión, ruta en vivo, gasolina, lavado y cierre de día
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <BarraSesionModulo />
          <BotonTema />
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 space-y-4">
        {jornadaCerradaHoy && (
          <div className="bg-rose-950/90 border border-rose-500/60 text-rose-200 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-rose-400 shrink-0" />
            <span>
              Ya cerraste tu jornada el día de hoy. El inicio de viajes está
              bloqueado.
            </span>
          </div>
        )}

        {/* Insignia semanal (cara) + Top 2 con corona arriba */}
        <section className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {nivelCaraChofer && estadoActualChoferSemana && (
            <div
              className={`sm:col-span-6 border rounded-2xl p-4 flex items-center gap-3.5 ${estilosCara}`}
            >
              <div
                className={`p-3 rounded-2xl shrink-0 ${
                  esOscuro ? 'bg-slate-950/70' : 'bg-white shadow-xs'
                }`}
              >
                {nivelCaraChofer.tipo === 'BIEN' && (
                  <Smile className="w-9 h-9 text-emerald-500" />
                )}
                {nivelCaraChofer.tipo === 'REGULAR' && (
                  <Meh className="w-9 h-9 text-amber-500" />
                )}
                {nivelCaraChofer.tipo === 'BAJO' && (
                  <Frown className="w-9 h-9 text-rose-500" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
                    Tu semana ({formatearFechaCortaEs(rangoSemana.inicioSemana)} -{' '}
                    {formatearFechaCortaEs(rangoSemana.finSemana)})
                  </span>
                  <span className="text-xs font-extrabold px-2 py-0.5 rounded-full bg-black/15">
                    {estadoActualChoferSemana.porcentaje}%
                  </span>
                </div>
                <p className="text-sm font-extrabold truncate mt-0.5">
                  {nivelCaraChofer.etiqueta}
                </p>
                <p className="text-[11px] opacity-90 mt-0.5 leading-snug">
                  {nivelCaraChofer.detalle}
                </p>
              </div>
            </div>
          )}

          <div
            className={`${
              nivelCaraChofer ? 'sm:col-span-6' : 'sm:col-span-12'
            } border rounded-2xl p-4 flex flex-col justify-between gap-3 ${cardCls}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase text-amber-500">
                Top 2 de la semana
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  esOscuro
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                Cumplimiento semanal
              </span>
            </div>

            {topDosChoferes.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">
                Sin choferes registrados todavía.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {topDosChoferes.map((lider, idx) => (
                  <div
                    key={lider.id}
                    className={`relative rounded-xl border p-2.5 pt-5 flex flex-col items-center text-center ${
                      esOscuro
                        ? 'bg-slate-950/75 border-amber-500/35'
                        : 'bg-amber-50/50 border-amber-200'
                    }`}
                  >
                    <div
                      aria-label={`Corona lugar ${idx + 1}`}
                      className="absolute -top-3 bg-amber-400 text-slate-950 p-1.5 rounded-full shadow border border-amber-200"
                    >
                      <Crown className="w-3.5 h-3.5 fill-amber-200" />
                    </div>

                    {lider.fotoPerfil ? (
                      <img
                        src={lider.fotoPerfil}
                        alt={lider.nombre}
                        className="w-10 h-10 rounded-full object-cover border-2 border-amber-400 mb-1"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-slate-800 text-amber-300 font-extrabold text-xs flex items-center justify-center border-2 border-amber-400 mb-1">
                        {obtenerIniciales(lider.nombre)}
                      </div>
                    )}

                    <span className="text-[10px] font-bold uppercase text-amber-500">
                      #{idx + 1}
                    </span>
                    <p className="text-xs font-extrabold line-clamp-1 w-full">
                      {lider.nombre}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        esOscuro ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {lider.puntosSemana} reportes
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className={`border rounded-2xl p-4 space-y-4 ${cardCls}`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={bloquearChofer ? undefined : 'selector-chofer'}
                className="text-xs font-bold uppercase text-amber-500 flex items-center gap-1.5"
              >
                <UserCheck className="w-4 h-4" />
                Chofer / Auditoría
              </label>
              {(choferActual || bloquearChofer || esMoctezuma) && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {esMoctezuma
                    ? 'Moctezuma • Auditoría'
                    : bloquearChofer
                    ? 'Tu perfil'
                    : 'Identificado'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {choferActual?.fotoPerfil ? (
                <img
                  src={choferActual.fotoPerfil}
                  alt={choferActual.nombre}
                  onClick={() =>
                    setImagenAmpliada({
                      titulo: choferActual.nombre,
                      src: choferActual.fotoPerfil!,
                    })
                  }
                  className="w-11 h-11 rounded-full object-cover border-2 border-amber-500 shrink-0 cursor-zoom-in"
                />
              ) : (
                <div
                  className={`w-11 h-11 rounded-full border flex items-center justify-center shrink-0 ${
                    esOscuro
                      ? 'bg-slate-800 border-slate-700'
                      : 'bg-slate-100 border-slate-300'
                  }`}
                >
                  <UserCheck className="w-5 h-5 text-amber-500" />
                </div>
              )}

              {bloquearChofer ? (
                <div
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-bold ${
                    esOscuro
                      ? 'bg-slate-950/90 border-slate-800 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  {nombreOperador}
                </div>
              ) : (
                <select
                  id="selector-chofer"
                  value={choferId}
                  onChange={(e) => handleSeleccionarChofer(e.target.value)}
                  className={inputCls}
                >
                  <option value="">-- Selecciona tu nombre --</option>
                  {choferesDisponibles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div
            className={`pt-3 border-t space-y-2.5 ${
              esOscuro ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase text-sky-400 flex items-center gap-1.5">
                <Truck className="w-4 h-4" />
                Unidad en operación
              </span>
              <div className="flex items-center gap-2">
                {origenAsignacion && !cierreBloqueadoUnidad && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-sky-500/15 text-sky-300 border-sky-500/30">
                    {origenAsignacion}
                  </span>
                )}
                {!cierreBloqueadoUnidad && (
                  <button
                    type="button"
                    onClick={() => setEscanerAbierto(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Escanear QR</span>
                  </button>
                )}
              </div>
            </div>

            {unidadMostrada && (!cambiandoUnidad || cierreBloqueadoUnidad) ? (
              <div
                className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                  esOscuro
                    ? 'bg-slate-950/80 border-slate-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <p className="font-extrabold text-sm">
                    {tituloMostrado}
                    {modeloMostrado ? ` — ${modeloMostrado}` : ''}
                  </p>
                  <p
                    className={`text-xs ${
                      esOscuro ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {unidadMostrada.placas || 'Sin placas'}
                    {kmEsperadoSalida !== null
                      ? ` • Último cierre: ${kmEsperadoSalida} km`
                      : ''}
                  </p>
                </div>
                {!cierreBloqueadoUnidad && (
                  <button
                    type="button"
                    onClick={() => setCambiandoUnidad(true)}
                    className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1 ${
                      esOscuro
                        ? 'bg-slate-800 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    <RefreshCw className="w-3 h-3" />
                    Cambiar
                  </button>
                )}
              </div>
            ) : (
              <select
                value={unidadId}
                onChange={(e) =>
                  handleSeleccionarUnidad(e.target.value, 'MANUAL')
                }
                className={inputCls}
              >
                <option value="">-- Escanea QR o elige tu unidad --</option>
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {obtenerTituloUnidad(u)}
                    {u.placas ? ` (${u.placas})` : ''}
                    {obtenerInfoEnRuta(u) ? ' — EN RUTA' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        </section>

        {mensajeEstado && (
          <div className="bg-emerald-600 text-white px-4 py-3 rounded-2xl text-sm font-bold flex items-center gap-2 shadow">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{mensajeEstado}</span>
          </div>
        )}

        {errorBanner && (
          <div className="bg-rose-950/95 border border-rose-500/50 text-rose-200 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2 shadow">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
            <span>{errorBanner}</span>
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              ['ruta', 'Mi Ruta', Truck, 'bg-amber-600 border-amber-500'],
              ['gasolina', 'Gasolina', Fuel, 'bg-amber-600 border-amber-500'],
              ['lavado', 'Lavado', Sparkles, 'bg-sky-600 border-sky-500'],
              ['cierre', 'Cerrar Día', Flag, 'bg-rose-600 border-rose-500'],
            ] as const
          ).map(([key, label, Icon, activeCls]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPestana(key)}
              className={`py-2.5 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 transition ${
                pestana === key ? `${activeCls} text-white shadow` : cardCls
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
              {key === 'lavado' &&
                unidadActual &&
                estadoLavadoUnidad.requiereLavadoGeneralHoy && (
                  <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                )}
            </button>
          ))}
        </div>

        {pestana === 'ruta' && (
          <section className="space-y-4">
            {!choferActual && !unidadActual && !esMoctezuma ? (
              <div
                className={`border rounded-2xl p-8 text-center text-sm ${cardCls}`}
              >
                Escanea el QR de tu unidad o selecciona tu vehículo arriba para
                revisar salida e iniciar ruta.
              </div>
            ) : cargasActivasVisibles.length === 0 ? (
              <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${cardCls}`}>
                <div className="flex items-center gap-2">
                  <Route className="w-4 h-4 text-emerald-400 shrink-0" />
                  <p className="font-bold text-sm">
                    Revisión y salida —{' '}
                    {unidadActual
                      ? `${tituloUnidadActual}${
                          modeloMostrado ? ` (${modeloMostrado})` : ''
                        }`
                      : nombreOperador}
                  </p>
                </div>
                {renderBloqueRevision()}
                <div className="pt-2 border-t border-slate-800/40 space-y-2.5">
                  <label className="block text-xs font-bold">
                    Destino o motivo sin remisión (opcional)
                  </label>
                  <input
                    type="text"
                    value={destinoSinRemision}
                    onChange={(e) => setDestinoSinRemision(e.target.value)}
                    placeholder="Ej. Ruta local, recolección..."
                    className={inputCls}
                  />
                  <button
                    type="button"
                    disabled={
                      ocupado ||
                      !unidadActual ||
                      (!choferActual && !esMoctezuma) ||
                      jornadaCerradaHoy
                    }
                    onClick={iniciarRutaSinRemision}
                    className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>
                      {jornadaCerradaHoy
                        ? 'Viajes bloqueados por cierre'
                        : 'Iniciar Ruta sin Remisión'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              cargasActivasVisibles.map((cg) => {
                const enRuta = esCargaEnRuta(cg.estado);
                return (
                  <div
                    key={cg.id}
                    className={`border rounded-2xl p-4 space-y-4 ${cardCls}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border inline-block mb-1 ${
                            enRuta
                              ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                              : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {enRuta
                            ? 'EN RUTA (INICIADA)'
                            : cg.estado || 'CARGANDO'}
                        </span>
                        <h2 className="text-lg font-extrabold">
                          {unidadCarga(cg) || 'Unidad sin nombre'}
                        </h2>
                        {choferCarga(cg) && (
                          <p className="text-xs text-slate-400">
                            Chofer: {choferCarga(cg)}
                          </p>
                        )}
                      </div>
                      {cg.horaSalida && (
                        <span className="text-xs text-slate-400">
                          Salida:{' '}
                          {new Date(cg.horaSalida).toLocaleTimeString('es-MX', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-amber-500 shrink-0" />
                        <span className="font-semibold">Destino:</span>
                        <span>{cg.destino || 'Por confirmar'}</span>
                      </p>
                      <p className="flex items-start gap-1.5">
                        <FileText className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                        <span className="font-semibold shrink-0">
                          Remisiones:
                        </span>
                        <span>
                          {cg.remisiones?.length
                            ? cg.remisiones.join(', ')
                            : 'Sin remisiones capturadas'}
                        </span>
                      </p>
                    </div>

                    {renderBloqueRevision()}

                    {!enRuta ? (
                      <button
                        type="button"
                        disabled={ocupado || jornadaCerradaHoy}
                        onClick={() => iniciarRutaExistente(cg)}
                        className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                      >
                        <Play className="w-5 h-5 fill-current" />
                        <span>
                          {jornadaCerradaHoy
                            ? 'Jornada Cerrada'
                            : 'Iniciar Ruta'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => finalizarRuta(cg)}
                        className="w-full py-3.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                      >
                        <SquareCheck className="w-5 h-5" />
                        <span>
                          {ocupado
                            ? 'Finalizando...'
                            : 'Finalizar Entrega / Ruta'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </section>
        )}

        {pestana === 'gasolina' && (
          <form
            onSubmit={guardarGasolina}
            className={`border rounded-2xl p-4 space-y-4 ${cardCls}`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase text-amber-500">
                Gasolina — {tituloUnidadActual || 'Selecciona una unidad arriba'}
              </p>
              {unidadActual?.placas && (
                <span className="text-xs text-slate-400">
                  Placas: {unidadActual.placas}
                </span>
              )}
            </div>

            <div
              className={`rounded-xl border p-3 space-y-2.5 ${
                esOscuro
                  ? 'bg-slate-950/70 border-emerald-500/40'
                  : 'bg-emerald-50/50 border-emerald-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-400">
                  Foto del ticket (lectura con IA)
                </span>
                {fotoTicketGas && (
                  <button
                    type="button"
                    onClick={() => {
                      setFotoTicketGas('');
                      setAvisoIaTicket('');
                    }}
                    className="text-[11px] font-bold text-rose-400"
                  >
                    Quitar
                  </button>
                )}
              </div>
              <label className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer flex items-center justify-center gap-2">
                {leyendoTicketIa ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                <span>
                  {leyendoTicketIa
                    ? 'Leyendo ticket...'
                    : fotoTicketGas
                    ? 'Tomar otra foto'
                    : 'Tomar foto del ticket'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFotoTicket}
                  disabled={leyendoTicketIa}
                  className="hidden"
                />
              </label>
              {avisoIaTicket && (
                <p className="text-[11px] font-semibold text-emerald-400">
                  {avisoIaTicket}
                </p>
              )}
              {fotoTicketGas && (
                <img
                  src={fotoTicketGas}
                  alt="Ticket"
                  onClick={() =>
                    setImagenAmpliada({
                      titulo: 'Ticket de gasolina',
                      src: fotoTicketGas,
                    })
                  }
                  className="w-full max-h-44 object-cover rounded-xl border border-slate-700 cursor-zoom-in"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">
                  Litros cargados *
                </label>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Ej. 35.5"
                  value={litros}
                  onChange={(e) => setLitros(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">
                  Monto ($ MXN)
                </label>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Ej. 850"
                  value={monto}
                  onChange={(e) => setMonto(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold">
                Nivel después de cargar
              </label>
              {renderTanque(
                nivelCombustibleGasolina,
                setNivelCombustibleGasolina,
                'bg-emerald-600 text-white border-emerald-500'
              )}
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                Notas (gasolinera / ticket)
              </label>
              <input
                type="text"
                placeholder="Ej. Carga completa en ruta"
                value={notasGasolina}
                onChange={(e) => setNotasGasolina(e.target.value)}
                className={inputCls}
              />
            </div>

            <button
              type="submit"
              disabled={ocupado || leyendoTicketIa || !unidadActual}
              className="w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <Fuel className="w-4 h-4" />
              <span>
                {ocupado
                  ? 'Guardando...'
                  : `Registrar Gasolina${
                      tituloUnidadActual ? ` (${tituloUnidadActual})` : ''
                    }`}
              </span>
            </button>
          </form>
        )}

        {pestana === 'lavado' && (
          <form
            onSubmit={guardarEvidenciaLimpieza}
            className={`border rounded-2xl p-4 space-y-4 ${cardCls}`}
          >
            <div>
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-400" />
                <span>
                  Evidencia de Limpieza y Lavado
                  {tituloUnidadActual ? ` — ${tituloUnidadActual}` : ''}
                </span>
              </h2>
              <p
                className={`text-xs mt-0.5 ${
                  esOscuro ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Captura las fotos en vivo con cámara
              </p>
            </div>

            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1 ${
                estadoLavadoUnidad.requiereLavadoGeneralHoy
                  ? 'bg-amber-950/35 border-amber-500/50 text-amber-200'
                  : 'bg-sky-950/30 border-sky-500/40 text-sky-200'
              }`}
            >
              <div className="flex items-start gap-2">
                <CalendarClock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-extrabold">
                    Lavado general (interior y exterior) cada 3 días.
                  </p>
                  {unidadActual &&
                    estadoLavadoUnidad.ultimoLavadoGeneral?.fechaIso && (
                      <p className="text-[11px]">
                        Último:{' '}
                        <strong>
                          {formatearFechaCortaEs(
                            estadoLavadoUnidad.ultimoLavadoGeneral.fechaIso
                          )}
                        </strong>{' '}
                        • Próximo:{' '}
                        <strong>
                          {formatearFechaCortaEs(
                            estadoLavadoUnidad.fechaProximoLavado!
                          )}
                        </strong>
                      </p>
                    )}
                </div>
              </div>
            </div>

            <label
              className={`rounded-xl border p-3.5 flex items-center gap-2.5 cursor-pointer ${
                unidadConCajaMarcada
                  ? 'bg-amber-950/30 border-amber-500/50'
                  : esOscuro
                  ? 'bg-slate-950/70 border-slate-800'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <input
                type="checkbox"
                checked={unidadConCajaMarcada}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setUnidadConCajaMarcada(checked);
                  if (!checked) {
                    setFotoCajaCamara('');
                    if (camaraLavadoObjetivo === 'caja')
                      detenerCamaraLavado();
                  }
                }}
                className="w-4 h-4 accent-amber-500 rounded"
              />
              <div>
                <span className="text-xs font-extrabold flex items-center gap-1.5">
                  <Box className="w-4 h-4 text-amber-400" />
                  <span>Unidad con caja</span>
                </span>
                <span
                  className={`text-[11px] block ${
                    esOscuro ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Opcional: habilita captura de foto de la caja si la unidad
                  cuenta con ella
                </span>
              </div>
            </label>

            {errorCamaraLavado && (
              <p className="text-xs font-semibold text-rose-400">
                {errorCamaraLavado}
              </p>
            )}

            {unidadConCajaMarcada &&
              renderFotoLavado(
                'Foto de la Caja (opcional)',
                'Captura en vivo del interior o batea de la caja.',
                'caja',
                fotoCajaCamara,
                () => setFotoCajaCamara('')
              )}

            <div className="space-y-3">
              <p className="text-xs font-extrabold uppercase text-sky-400">
                Lavado de unidad (cada 3 días)
              </p>
              {renderFotoLavado(
                'Foto del Interior',
                'Cabina, asientos y piso.',
                'interior',
                fotoInteriorCamara,
                () => setFotoInteriorCamara('')
              )}
              {renderFotoLavado(
                'Foto del Exterior',
                'Carrocería y costados.',
                'exterior',
                fotoExteriorCamara,
                () => setFotoExteriorCamara('')
              )}
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                Comentario (opcional)
              </label>
              <input
                type="text"
                placeholder="Ej. Lavado completo de unidad"
                value={comentarioLimpieza}
                onChange={(e) => setComentarioLimpieza(e.target.value)}
                className={inputCls}
              />
            </div>

            <button
              type="submit"
              disabled={
                ocupado ||
                !unidadActual ||
                (!(unidadConCajaMarcada && fotoCajaCamara) &&
                  (!fotoInteriorCamara || !fotoExteriorCamara))
              }
              className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {ocupado
                  ? 'Guardando...'
                  : `Guardar Evidencia (${formatearFechaCortaEs(hoyLocalIso())})`}
              </span>
            </button>
          </form>
        )}

        {pestana === 'cierre' && (
          <section className="space-y-4">
            {jornadaCerradaInfo && (
              <div className="border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                  <div className="text-xs sm:text-sm">
                    <p className="font-extrabold">
                      Jornada cerrada a las {jornadaCerradaInfo.hora}
                    </p>
                    <p className="opacity-90">
                      Entrega de {jornadaCerradaInfo.unidad} guardada.
                    </p>
                  </div>
                </div>
                {resumenCierrePdf && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={descargarPdf}
                      className="py-2.5 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-4 h-4" />
                      <span>Descargar PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={compartirWhatsApp}
                      className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Compartir por WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setJornadaCerradaInfo(null);
                        setResumenCierrePdf(null);
                        setAvisoCompartir('');
                      }}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold ${
                        esOscuro
                          ? 'bg-slate-900 border-slate-700 text-slate-200'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      No hacer nada
                    </button>
                  </div>
                )}
                {avisoCompartir && (
                  <p className="text-[11px] text-emerald-200">
                    {avisoCompartir}
                  </p>
                )}
              </div>
            )}

            <form
              onSubmit={guardarCierreDia}
              className={`border rounded-2xl p-4 space-y-4 ${cardCls}`}
            >
              <div>
                <h2 className="text-base font-extrabold flex items-center gap-2">
                  <Flag className="w-4 h-4 text-rose-500" />
                  <span>Cierre de Día y Entrega de Unidad</span>
                </h2>
                <p
                  className={`text-xs mt-0.5 ${
                    esOscuro ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {tituloUnidadCierre
                    ? `Unidad: ${tituloUnidadCierre}`
                    : 'Reporta gasolina, kilometraje final, tablero y estado'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold">
                  Nivel de gasolina al entregar
                </label>
                {renderTanque(
                  nivelCombustibleCierre,
                  setNivelCombustibleCierre
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-bold">
                    Kilometraje final al regresar
                  </label>
                  {kmRecPreview !== null && (
                    <span className="text-[11px] font-bold text-emerald-400">
                      Recorrido hoy: +{kmRecPreview} km
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder={
                    kmInicialHoy !== null
                      ? `Mayor o igual a ${kmInicialHoy}`
                      : 'Ej. 48410'
                  }
                  value={kilometrajeCierre}
                  onChange={(e) => setKilometrajeCierre(e.target.value)}
                  className={`${inputCls} ${
                    kmCierreMenor ? 'border-rose-500' : ''
                  }`}
                />
                {kmCierreMenor && (
                  <p className="text-[11px] font-bold text-rose-400 mt-1">
                    No puede ser menor al kilometraje inicial ({kmInicialHoy})
                  </p>
                )}
              </div>

              <div
                className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                  esOscuro
                    ? 'bg-slate-950/70 border-rose-500/40'
                    : 'bg-rose-50/40 border-rose-200'
                }`}
              >
                <label className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer inline-flex items-center gap-1.5">
                  <Camera className="w-4 h-4" />
                  <span>
                    {procesandoFoto
                      ? 'Procesando...'
                      : fotoTableroCierre
                      ? 'Repetir foto tablero'
                      : 'Foto del tablero final *'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) =>
                      procesarFotoSimple(e, setFotoTableroCierre)
                    }
                    disabled={procesandoFoto}
                    className="hidden"
                  />
                </label>
                {fotoTableroCierre && (
                  <div className="relative">
                    <img
                      src={fotoTableroCierre}
                      alt="Tablero final"
                      onClick={() =>
                        setImagenAmpliada({
                          titulo: 'Tablero — Cierre',
                          src: fotoTableroCierre,
                        })
                      }
                      className="w-16 h-16 rounded-lg object-cover border border-rose-500 cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() => setFotoTableroCierre('')}
                      className="absolute -top-1.5 -right-1.5 bg-slate-900 text-white p-1 rounded-full"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold">
                  Limpieza de cabina y unidad
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setLimpiezaEntrega('LIMPIA')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${
                      limpiezaEntrega === 'LIMPIA'
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : esOscuro
                        ? 'bg-slate-950 border-slate-800 text-slate-300'
                        : 'bg-slate-50 border-slate-300 text-slate-700'
                    }`}
                  >
                    Limpia y lista
                  </button>
                  <button
                    type="button"
                    onClick={() => setLimpiezaEntrega('REQUIERE_LAVADO')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${
                      limpiezaEntrega === 'REQUIERE_LAVADO'
                        ? 'bg-amber-600 text-white border-amber-500'
                        : esOscuro
                        ? 'bg-slate-950 border-slate-800 text-slate-300'
                        : 'bg-slate-50 border-slate-300 text-slate-700'
                    }`}
                  >
                    Requiere lavado
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold">Estado físico</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTieneGolpeODano(false)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 ${
                      !tieneGolpeODano
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : esOscuro
                        ? 'bg-slate-950 border-slate-800 text-slate-300'
                        : 'bg-slate-50 border-slate-300 text-slate-700'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Sin golpes / Bien</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTieneGolpeODano(true)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 ${
                      tieneGolpeODano
                        ? 'bg-rose-600 text-white border-rose-500'
                        : esOscuro
                        ? 'bg-slate-950 border-slate-800 text-slate-300'
                        : 'bg-slate-50 border-slate-300 text-slate-700'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>Reportar golpe</span>
                  </button>
                </div>

                {tieneGolpeODano && (
                  <div
                    className={`p-3 rounded-xl border space-y-3 ${
                      esOscuro
                        ? 'bg-rose-950/20 border-rose-500/40'
                        : 'bg-rose-50 border-rose-200'
                    }`}
                  >
                    <textarea
                      rows={2}
                      placeholder="Describe el golpe o daño..."
                      value={descripcionDano}
                      onChange={(e) => setDescripcionDano(e.target.value)}
                      className={`${inputCls} resize-none`}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <label className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer inline-flex items-center gap-1.5">
                        <Camera className="w-4 h-4" />
                        <span>
                          {fotoDano ? 'Repetir foto daño' : 'Foto del daño'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={(e) => procesarFotoSimple(e, setFotoDano)}
                          className="hidden"
                        />
                      </label>
                      {fotoDano && (
                        <img
                          src={fotoDano}
                          alt="Daño"
                          onClick={() =>
                            setImagenAmpliada({
                              titulo: 'Evidencia de daño',
                              src: fotoDano,
                            })
                          }
                          className="w-16 h-16 rounded-lg object-cover border border-rose-500 cursor-zoom-in"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={ocupado || !fotoTableroCierre || kmCierreMenor}
                className="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <Flag className="w-4 h-4" />
                <span>
                  {ocupado
                    ? 'Cerrando jornada...'
                    : `Cerrar Día y Entregar${
                        tituloUnidadCierre ? ` (${tituloUnidadCierre})` : ''
                      }`}
                </span>
              </button>
            </form>
          </section>
        )}
      </main>

      {modalUnidadEnRuta && (
        <div
          onClick={() => setModalUnidadEnRuta(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-rose-500/50 rounded-2xl max-w-md w-full overflow-hidden text-white"
          >
            <div className="px-4 py-3.5 bg-rose-950/60 border-b border-rose-500/30 flex items-center justify-between">
              <span className="text-sm font-extrabold text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
                Unidad en ruta
              </span>
              <button
                type="button"
                onClick={() => setModalUnidadEnRuta(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-sm">
              <p>
                <strong>{modalUnidadEnRuta.unidadNombre}</strong> está en ruta
                con <strong>{modalUnidadEnRuta.choferNombre}</strong>.
              </p>
              {modalUnidadEnRuta.destino && (
                <p className="text-xs text-slate-300">
                  Destino: {modalUnidadEnRuta.destino}
                </p>
              )}
              <button
                type="button"
                onClick={() => setModalUnidadEnRuta(null)}
                className="w-full py-2.5 rounded-xl bg-rose-600 font-extrabold text-sm"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {escanerAbierto && (
        <div
          onClick={() => setEscanerAbierto(false)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full overflow-hidden text-white"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-amber-400" />
                Escanear QR
              </span>
              <button
                type="button"
                onClick={() => setEscanerAbierto(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-black aspect-square border border-slate-700">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              </div>
              {errorEscaner && (
                <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                  {errorEscaner}
                </p>
              )}
              <input
                ref={fotoQrInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleLeerQrFoto}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fotoQrInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>Leer QR desde foto / cámara</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {imagenAmpliada && (
        <div
          onClick={() => setImagenAmpliada(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full overflow-hidden text-white"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-sm font-bold">{imagenAmpliada.titulo}</span>
              <button
                type="button"
                onClick={() => setImagenAmpliada(null)}
                className="text-slate-400 hover:text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <span>Cerrar</span>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-black/50 max-h-[75vh] overflow-auto">
              <img
                src={imagenAmpliada.src}
                alt={imagenAmpliada.titulo}
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChoferPage() {
  return (
    <ProteccionModulo moduloRequerido="chofer">
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
            Cargando portal del chofer...
          </div>
        }
      >
        <ContenidoChofer />
      </Suspense>
    </ProteccionModulo>
  );
}