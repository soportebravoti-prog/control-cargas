'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BrowserQRCodeReader } from '@zxing/browser';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  db,
  coleccion,
  coleccionUsuarios,
  Chofer,
  Unidad,
  NivelRevision,
  PerfilUsuario,
  obtenerTituloUnidad,
} from '@/lib/firebase';
import { BotonTema, useTemaApp } from '@/components/BotonTema';
import ProteccionModulo from '@/components/ProteccionModulo';
import BarraSesionModulo from '@/components/BarraSesionModulo';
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
  Home,
  Truck,
  Play,
  SquareCheck,
  Fuel,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  MapPin,
  FileText,
  QrCode,
  X,
  RefreshCw,
  Flag,
  Camera,
  Trash2,
  ShieldCheck,
  Wrench,
  Route,
  Sparkles,
  Loader2,
  Lock,
  CalendarClock,
  Box,
  ClipboardCheck,
  Download,
  Share2,
} from 'lucide-react';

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

type NivelTanque = 'VACIO' | '1/4' | '1/2' | '3/4' | 'LLENO';
type TipoCapturaLavado = 'interior' | 'exterior' | 'caja';

const CLAVE_CHOFER_STORAGE = 'chofer-seleccionado-bravo';
const CLAVE_UNIDAD_STORAGE = 'unidad-seleccionada-bravo';

function obtenerFechaHoyIso(): string {
  return new Date().toLocaleDateString('en-CA');
}

function sumarDiasIso(fechaIso: string, dias: number): string {
  const [y, m, d] = fechaIso.split('-').map(Number);
  if (!y || !m || !d) return fechaIso;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + dias);
  return dt.toLocaleDateString('en-CA');
}

function diferenciaDiasIso(desdeIso: string, hastaIso: string): number {
  const [y1, m1, d1] = desdeIso.split('-').map(Number);
  const [y2, m2, d2] = hastaIso.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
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

function obtenerHoraActualTexto(): string {
  return new Date().toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizarTexto(txt?: string | number | null): string {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function coincideNombre(a?: string, b?: string): boolean {
  const na = normalizarTexto(a);
  const nb = normalizarTexto(b);
  if (!na || !nb) return false;
  return na === nb;
}

function esUsuarioMoctezuma(nombre?: string | null, correo?: string | null): boolean {
  const n = normalizarTexto(nombre);
  const c = normalizarTexto(correo);
  return n.includes('moctezuma') || c.includes('moctezuma');
}

function aplicaCicloLavadoCada3Dias(fechaIso: string): boolean {
  const partes = fechaIso.split('-').map(Number);
  if (partes.length === 3 && !partes.some(Number.isNaN)) {
    const fechaUtc = new Date(Date.UTC(partes[0], partes[1] - 1, partes[2]));
    const diaEpoch = Math.floor(fechaUtc.getTime() / (1000 * 60 * 60 * 24));
    return diaEpoch % 3 === 0;
  }
  return false;
}

function escaparTextoPdf(texto: string): string {
  const sinAcentos = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ');
  return sinAcentos.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function envolverLineasPdf(texto: string, maxChars = 88): string[] {
  if (!texto) return [''];
  const palabras = texto.split(/\s+/);
  const resultado: string[] = [];
  let actual = '';
  for (const p of palabras) {
    const candidata = actual ? `${actual} ${p}` : p;
    if (candidata.length <= maxChars) {
      actual = candidata;
    } else {
      if (actual) resultado.push(actual);
      actual = p.length > maxChars ? p.slice(0, maxChars) : p;
    }
  }
  if (actual) resultado.push(actual);
  return resultado;
}

function crearBlobPdfDesdeLineas(lineas: string[]): Blob {
  const lineasPorPagina = 48;
  const paginas: string[][] = [];
  for (let i = 0; i < lineas.length; i += lineasPorPagina) {
    paginas.push(lineas.slice(i, i + lineasPorPagina));
  }
  if (paginas.length === 0) paginas.push(['']);

  const objetos: string[] = [];
  objetos.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const fontObjId = 3;
  const primerPageId = 4;
  const pageObjIds: number[] = [];
  const contentObjIds: number[] = [];

  paginas.forEach((_, idx) => {
    const pageId = primerPageId + idx * 2;
    const contentId = pageId + 1;
    pageObjIds.push(pageId);
    contentObjIds.push(contentId);
  });

  objetos.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`
  );

  objetos.push(
    `${fontObjId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
  );

  paginas.forEach((lineasPagina, idx) => {
    const pageId = pageObjIds[idx];
    const contentId = contentObjIds[idx];

    const comandos: string[] = ['BT', '/F1 10 Tf', '42 790 Td', '15 TL'];
    lineasPagina.forEach((linea, lIdx) => {
      const segura = escaparTextoPdf(linea);
      if (lIdx === 0) {
        comandos.push(`(${segura}) Tj`);
      } else {
        comandos.push(`T* (${segura}) Tj`);
      }
    });
    comandos.push('ET');
    const streamData = comandos.join('\n');
    const byteLength = new TextEncoder().encode(streamData).length;

    objetos.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objetos.push(
      `${contentId} 0 obj\n<< /Length ${byteLength} >>\nstream\n${streamData}\nendstream\nendobj\n`
    );
  });

  let pdfStr = '%PDF-1.4\n';
  const offsets: number[] = [0];
  const encoder = new TextEncoder();

  for (const obj of objetos) {
    offsets.push(encoder.encode(pdfStr).length);
    pdfStr += obj;
  }

  const xrefStart = encoder.encode(pdfStr).length;
  pdfStr += `xref\n0 ${objetos.length + 1}\n`;
  pdfStr += '0000000000 65535 f \n';
  for (let i = 1; i <= objetos.length; i++) {
    pdfStr += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdfStr += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([encoder.encode(pdfStr)], { type: 'application/pdf' });
}

function construirLineasPdfJornada(info: ResumenCierreJornada): string[] {
  const lineas: string[] = [];
  const pushWrap = (txt: string) => {
    lineas.push(...envolverLineasPdf(txt));
  };

  pushWrap('CIERRE DIARIO DE UNIDAD Y CHOFER');
  pushWrap(`Fecha: ${info.fechaIso} | Hora cierre: ${info.horaTexto}`);
  pushWrap(`Unidad: ${info.unidadNombre} | Chofer: ${info.choferNombre}`);
  lineas.push('');

  pushWrap('=== 1. REVISION DE LA MANANA ===');
  pushWrap(info.revisionResumen || 'Sin registro de revision vinculado.');
  lineas.push('');

  pushWrap('=== 2. GASOLINA ===');
  pushWrap(
    `Cargas: ${info.cargasCount} | Total litros: ${info.litrosDia.toFixed(
      2
    )} L | Total monto: $${info.montoGasolinaDia.toFixed(2)} MXN`
  );
  lineas.push('');

  pushWrap('=== 3. CIERRE DEL DIA ===');
  pushWrap(
    `Km inicial: ${
      info.kmInicial !== null ? `${info.kmInicial.toLocaleString('es-MX')} km` : '---'
    } | Km final: ${
      info.kmFinal !== null ? `${info.kmFinal.toLocaleString('es-MX')} km` : '---'
    } | Km recorridos: ${
      info.kmRecorridos !== null ? `${info.kmRecorridos.toLocaleString('es-MX')} km` : '---'
    }`
  );
  pushWrap(
    `Gasolina entrega: ${info.nivelCombustible} | Danos: ${
      info.tieneGolpeODano ? `SI (${info.descripcionDano || 'Sin detalle'})` : 'NO'
    }`
  );

  if (info.incluyeLavado) {
    lineas.push('');
    pushWrap('=== 4. LAVADO (CICLO CADA 3 DIAS) ===');
    pushWrap(`Estatus: ${info.estadoLavadoTexto}`);
  }

  lineas.push('');
  pushWrap('=== 5. CAJA (CONTROL DIARIO) ===');
  pushWrap('Registro diario incluido para control y conciliacion de caja.');

  return lineas;
}

function unidadTieneCajaOBatea(u?: UnidadExtendida | null): boolean {
  if (!u) return false;
  if (typeof u.tieneCaja === 'boolean') return u.tieneCaja;
  const texto = normalizarTexto(
    [
      obtenerTituloUnidad(u),
      u.nombre,
      u.tipo,
      u.modelo,
      u.submarca,
      u.version,
      u.descripcion,
    ]
      .filter(Boolean)
      .join(' ')
  );
  if (!texto) return false;
  if (
    texto.includes('sedan') ||
    texto.includes('aveo') ||
    texto.includes('tsuru') ||
    texto.includes('march')
  ) {
    return false;
  }
  const palabrasCaja = [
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
  ];
  return palabrasCaja.some((p) => texto.includes(p));
}

function obtenerUnidadDeCarga(cg: CargaDoc): string {
  return (cg.unidadNombre || cg.unidad || '').trim();
}

function obtenerChoferDeCarga(cg: CargaDoc): string {
  return (cg.choferNombre || cg.chofer || '').trim();
}

function obtenerDetalleModeloUnidad(u: UnidadExtendida): string {
  const tituloNorm = normalizarTexto(obtenerTituloUnidad(u));
  const candidatos = [
    u.marca,
    u.modelo,
    u.anio ? String(u.anio) : '',
    u.tipo,
    u.color,
  ]
    .map((v) => (v || '').trim())
    .filter(Boolean);

  const unicos: string[] = [];
  for (const item of candidatos) {
    const itemNorm = normalizarTexto(item);
    if (!itemNorm || itemNorm === tituloNorm) continue;
    if (!unicos.some((existente) => normalizarTexto(existente) === itemNorm)) {
      unicos.push(item);
    }
  }
  return unicos.join(' • ');
}

function perteneceAUnidad(
  registro: { unidadId?: string; unidadNombre?: string },
  unidad?: UnidadExtendida | null
): boolean {
  if (!unidad) return false;
  if (registro.unidadId) {
    return registro.unidadId === unidad.id;
  }
  const nomReg = normalizarTexto(registro.unidadNombre);
  if (!nomReg) return false;
  return (
    nomReg === normalizarTexto(obtenerTituloUnidad(unidad)) ||
    nomReg === normalizarTexto(unidad.nombre)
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

  const nombreCarga = normalizarTexto(obtenerUnidadDeCarga(cg));
  if (!nombreCarga) return false;

  const tituloUnidad = normalizarTexto(obtenerTituloUnidad(unidad));
  const nombreUnidad = normalizarTexto(unidad.nombre);
  const coincideTexto = nombreCarga === tituloUnidad || nombreCarga === nombreUnidad;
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

  const modeloCarga = normalizarTexto(cg.unidadModelo);
  const modeloUnidad = normalizarTexto(obtenerDetalleModeloUnidad(unidad));
  if (modeloCarga && modeloUnidad && modeloCarga !== modeloUnidad) {
    const anioCarga = normalizarTexto(cg.unidadAnio);
    const anioUnidad = normalizarTexto(unidad.anio);
    if (anioCarga && anioUnidad && anioCarga !== anioUnidad) {
      return false;
    }
  }

  if (todasLasUnidades && todasLasUnidades.length > 0) {
    const candidatas = todasLasUnidades.filter((item) => {
      const tItem = normalizarTexto(obtenerTituloUnidad(item));
      const nItem = normalizarTexto(item.nombre);
      return tItem === nombreCarga || nItem === nombreCarga;
    });
    if (candidatas.length > 1) {
      return false;
    }
  }

  return true;
}

function esCargaAbierta(estado?: string): boolean {
  const e = normalizarTexto(estado).replace(/\s+/g, '_');
  if (!e) return false;
  return ![
    'finalizada',
    'finalizado',
    'completada',
    'completado',
    'cancelada',
    'cancelado',
  ].includes(e);
}

function esCargaEnRuta(estado?: string): boolean {
  const e = normalizarTexto(estado).replace(/\s+/g, '_');
  return e.includes('ruta') || e.includes('salio') || e.includes('transito');
}

function extraerIdUnidadDeQr(textoCrudo: string): string {
  const limpio = textoCrudo.trim();
  try {
    const url = new URL(limpio);
    const param = url.searchParams.get('unidad');
    if (param) return param.trim();
  } catch {
    // No es URL completa
  }
  if (limpio.startsWith('unidad:')) {
    return limpio.replace('unidad:', '').trim();
  }
  return limpio;
}

function comprimirImagen(file: File, maxDim = 900, calidad = 0.68): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la foto'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', calidad));
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Error al leer archivo'));
    reader.readAsDataURL(file);
  });
}

function ContenidoChofer() {
  const tema = useTemaApp();
  const esOscuro = tema === 'dark';
  const searchParams = useSearchParams();
  const unidadQueryParam = searchParams.get('unidad') || '';

  const [choferes, setChoferes] = useState<Chofer[]>([]);
  const [unidades, setUnidades] = useState<UnidadExtendida[]>([]);
  const [cargas, setCargas] = useState<CargaDoc[]>([]);
  const [perfilesUsuario, setPerfilesUsuario] = useState<PerfilUsuario[]>([]);
  const [usuarioAuth, setUsuarioAuth] = useState<{ uid: string; email: string } | null>(null);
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
      creadoEn?: string;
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

  const [choferId, setChoferId] = useState<string>('');
  const [unidadId, setUnidadId] = useState<string>('');
  const [cambiandoUnidad, setCambiandoUnidad] = useState<boolean>(false);
  const [origenAsignacion, setOrigenAsignacion] = useState<
    'QR' | 'PATIO' | 'BASE' | 'MANUAL' | null
  >(null);

  const [modalUnidadEnRuta, setModalUnidadEnRuta] = useState<InfoUnidadEnRuta | null>(null);

  const aplicoPredeterminadoChoferRef = useRef<string>('');
  const seleccionManualUnidadRef = useRef<boolean>(false);
  const bloqueRevisionRef = useRef<HTMLDivElement | null>(null);
  const sincronizoCasillaCajaRef = useRef<string>('');
  const sincronizoKmUnidadRef = useRef<string>('');

  const [pestana, setPestana] = useState<'ruta' | 'gasolina' | 'lavado' | 'cierre'>('ruta');
  const [mensajeEstado, setMensajeEstado] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const audioSalidaRef = useRef<HTMLAudioElement | null>(null);
  const audioFinalizadoRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    audioSalidaRef.current = new Audio('/sonido-salida.mp3');
    audioFinalizadoRef.current = new Audio('/sonido-finalizado.mp3');
  }, []);

  const reproducirSonidoChofer = useCallback((tipo: 'SALIDA' | 'FINALIZADA') => {
    const src = tipo === 'SALIDA' ? '/sonido-salida.mp3' : '/sonido-finalizado.mp3';
    const refActual = tipo === 'SALIDA' ? audioSalidaRef.current : audioFinalizadoRef.current;
    try {
      const audio = refActual || new Audio(src);
      audio.volume = 1;
      audio.currentTime = 0;
      audio.play().catch(() => {
        const respaldo = new Audio(src);
        respaldo.volume = 1;
        respaldo.play().catch(() => {});
      });
    } catch {
      // Ignorar si el navegador restringe audio
    }
  }, []);

  const [escanerAbierto, setEscanerAbierto] = useState(false);
  const [errorEscaner, setErrorEscaner] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const fotoQrInputRef = useRef<HTMLInputElement | null>(null);

  const [imagenAmpliada, setImagenAmpliada] = useState<{
    titulo: string;
    src: string;
  } | null>(null);

  const [destinoSinRemision, setDestinoSinRemision] = useState<string>('');

  // Revisión inicial / salida
  const [forzarRevisionSalida, setForzarRevisionSalida] = useState<boolean>(false);
  const [kmInicialHoy, setKmInicialHoy] = useState<number | null>(null);
  const [nivelCombustibleSalida, setNivelCombustibleSalida] = useState<NivelTanque>('3/4');
  const [aceite, setAceite] = useState<NivelRevision>('OK');
  const [anticongelante, setAnticongelante] = useState<NivelRevision>('OK');
  const [llantas, setLlantas] = useState<NivelRevision>('OK');
  const [limpiezaSalida, setLimpiezaSalida] = useState<NivelRevision>('OK');
  const [kilometrajeSalida, setKilometrajeSalida] = useState<string>('');
  const [observacionesSalida, setObservacionesSalida] = useState<string>('');
  const [fotoTableroSalida, setFotoTableroSalida] = useState<string>('');
  const [procesandoFotoTableroSalida, setProcesandoFotoTableroSalida] = useState<boolean>(false);

  // Gasolina
  const [litros, setLitros] = useState<string>('');
  const [monto, setMonto] = useState<string>('');
  const [nivelCombustibleGasolina, setNivelCombustibleGasolina] = useState<NivelTanque>('LLENO');
  const [notasGasolina, setNotasGasolina] = useState<string>('');
  const [fotoTicketGas, setFotoTicketGas] = useState<string>('');
  const [leyendoTicketIa, setLeyendoTicketIa] = useState<boolean>(false);
  const [avisoIaTicket, setAvisoIaTicket] = useState<string>('');

  // Lavado / limpieza
  const [unidadConCajaMarcada, setUnidadConCajaMarcada] = useState<boolean>(false);
  const [fotoInteriorCamara, setFotoInteriorCamara] = useState<string>('');
  const [fotoExteriorCamara, setFotoExteriorCamara] = useState<string>('');
  const [fotoCajaCamara, setFotoCajaCamara] = useState<string>('');
  const [comentarioLimpieza, setComentarioLimpieza] = useState<string>('');
  const [camaraLavadoObjetivo, setCamaraLavadoObjetivo] = useState<TipoCapturaLavado | null>(
    null
  );
  const [errorCamaraLavado, setErrorCamaraLavado] = useState<string>('');
  const videoLavadoRef = useRef<HTMLVideoElement | null>(null);
  const streamLavadoRef = useRef<MediaStream | null>(null);

  // Cierre de día
  const [nivelCombustibleCierre, setNivelCombustibleCierre] = useState<NivelTanque>('1/2');
  const [kilometrajeCierre, setKilometrajeCierre] = useState<string>('');
  const [limpiezaEntrega, setLimpiezaEntrega] = useState<'LIMPIA' | 'REQUIERE_LAVADO'>('LIMPIA');
  const [tieneGolpeODano, setTieneGolpeODano] = useState<boolean>(false);
  const [descripcionDano, setDescripcionDano] = useState<string>('');
  const [fotoDano, setFotoDano] = useState<string>('');
  const [procesandoFotoDano, setProcesandoFotoDano] = useState<boolean>(false);
  const [fotoTableroCierre, setFotoTableroCierre] = useState<string>('');
  const [procesandoFotoTableroCierre, setProcesandoFotoTableroCierre] = useState<boolean>(false);
  const [jornadaCerradaInfo, setJornadaCerradaInfo] = useState<{
    hora: string;
    unidad: string;
  } | null>(null);
  const [resumenCierrePdf, setResumenCierrePdf] = useState<ResumenCierreJornada | null>(null);
  const [avisoCompartir, setAvisoCompartir] = useState<string>('');

  const mostrarAviso = useCallback((texto: string) => {
    setErrorBanner(null);
    setMensajeEstado(texto);
    window.setTimeout(() => {
      setMensajeEstado((prev) => (prev === texto ? null : prev));
    }, 4500);
  }, []);

  const mostrarError = useCallback((texto: string, enfocarNiveles = false) => {
    setMensajeEstado(null);
    setErrorBanner(texto);
    if (enfocarNiveles) {
      setForzarRevisionSalida(true);
      window.requestAnimationFrame(() => {
        bloqueRevisionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
    window.setTimeout(() => {
      setErrorBanner((prev) => (prev ? null : prev));
    }, 6000);
  }, []);

  useEffect(() => {
    if (!imagenAmpliada) return;
    const alPresionarTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setImagenAmpliada(null);
    };
    window.addEventListener('keydown', alPresionarTecla);
    return () => window.removeEventListener('keydown', alPresionarTecla);
  }, [imagenAmpliada]);

  useEffect(() => {
    if (!modalUnidadEnRuta) return;
    const alPresionarTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalUnidadEnRuta(null);
    };
    window.addEventListener('keydown', alPresionarTecla);
    return () => window.removeEventListener('keydown', alPresionarTecla);
  }, [modalUnidadEnRuta]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUsuarioAuth({
          uid: user.uid,
          email: (user.email || '').trim().toLowerCase(),
        });
      } else {
        setUsuarioAuth(null);
      }
    });

    const hoyIso = obtenerFechaHoyIso();
    const qChoferes = query(collection(db, coleccion('choferes')), where('activo', '==', true));
    const qUnidades = query(collection(db, coleccion('unidades')), where('activo', '==', true));
    const qCargas = collection(db, coleccion('cargas'));
    const qUsuarios = collection(db, coleccionUsuarios());
    const qReportesHoy = query(
      collection(db, coleccion('reportes_flota')),
      where('fechaIso', '==', hoyIso)
    );
    const qLimpiezas = query(
      collection(db, coleccion('reportes_flota')),
      where('tipo', '==', 'EVIDENCIA_LIMPIEZA')
    );
    const qCierres = query(
      collection(db, coleccion('reportes_flota')),
      where('tipo', '==', 'CIERRE_DIA')
    );

    const unsubC = onSnapshot(qChoferes, (snap) => {
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Chofer));
      lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
      setChoferes(lista);
    });

    const unsubU = onSnapshot(qUnidades, (snap) => {
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() } as UnidadExtendida));
      lista.sort((a, b) => obtenerTituloUnidad(a).localeCompare(obtenerTituloUnidad(b)));
      setUnidades(lista);
    });

    const unsubCr = onSnapshot(qCargas, (snap) => {
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() } as CargaDoc));
      setCargas(lista);
    });

    const unsubUsr = onSnapshot(qUsuarios, (snap) => {
      const lista = snap.docs.map((d) => {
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
      });
      setPerfilesUsuario(lista);
    });

    const unsubRep = onSnapshot(qReportesHoy, (snap) => {
      const allHoy = snap.docs.map((d) => d.data() as Record<string, unknown>);
      const revs = allHoy
        .filter((r) => (r.tipo || r.tipoReporte) === 'REVISION_SALIDA')
        .map((r) => ({
          unidadId: r.unidadId as string | undefined,
          unidadNombre: r.unidadNombre as string | undefined,
          choferId: r.choferId as string | undefined,
          choferNombre: r.choferNombre as string | undefined,
          kilometraje: typeof r.kilometraje === 'number' ? r.kilometraje : null,
          nivelCombustible: r.nivelCombustible as string | undefined,
          aceite: r.aceite as string | undefined,
          anticongelante: r.anticongelante as string | undefined,
          llantas: r.llantas as string | undefined,
          creadoEn: typeof r.creadoEn === 'string' ? r.creadoEn : '',
        }));
      setRevisionesHoy(revs);

      const gasHoy = allHoy
        .filter((r) =>
          ['CARGA_GASOLINA', 'GASOLINA'].includes(
            String(r.tipo || r.tipoReporte || '').toUpperCase()
          )
        )
        .map((r) => ({
          unidadId: r.unidadId as string | undefined,
          unidadNombre: r.unidadNombre as string | undefined,
          litros: typeof r.litros === 'number' ? r.litros : Number(r.litros) || null,
          monto: typeof r.monto === 'number' ? r.monto : Number(r.monto) || null,
        }));
      setGasolinaHoyDocs(gasHoy);

      const cierresHoy = allHoy.filter(
        (r) => String(r.tipo || r.tipoReporte || '').toUpperCase() === 'CIERRE_DIA'
      );
      setCierresHoyDocs(cierresHoy);
    });

    const unsubLim = onSnapshot(qLimpiezas, (snap) => {
      const lista = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RegistroLimpiezaDoc, 'id'>),
      }));
      lista.sort((a, b) => String(b.creadoEn || '').localeCompare(String(a.creadoEn || '')));
      setHistorialLimpieza(lista);
    });

    const unsubCierres = onSnapshot(qCierres, (snap) => {
      const lista = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CierreUnidadDoc, 'id'>),
      }));
      lista.sort((a, b) => String(b.creadoEn || '').localeCompare(String(a.creadoEn || '')));
      setHistorialCierres(lista);
    });

    return () => {
      unsubAuth();
      unsubC();
      unsubU();
      unsubCr();
      unsubUsr();
      unsubRep();
      unsubLim();
      unsubCierres();
    };
  }, []);

  const perfilActual = useMemo<PerfilUsuario | null>(() => {
    if (!usuarioAuth) return null;
    const porUid = perfilesUsuario.find((p) => p.uid === usuarioAuth.uid);
    if (porUid) return porUid;
    if (usuarioAuth.email) {
      return perfilesUsuario.find((p) => p.correo === usuarioAuth.email) || null;
    }
    return null;
  }, [usuarioAuth, perfilesUsuario]);

  const choferVinculadoSesion = useMemo<Chofer | null>(() => {
    if (choferes.length === 0) return null;
    if (perfilActual?.choferId) {
      const porId = choferes.find((c) => c.id === perfilActual.choferId);
      if (porId) return porId;
    }
    if (usuarioAuth?.email) {
      const porCorreo = choferes.find(
        (c) => normalizarTexto((c as Chofer & { correo?: string }).correo) === usuarioAuth.email
      );
      if (porCorreo) return porCorreo;
    }
    if (perfilActual?.nombre) {
      const porNombre = choferes.find((c) => coincideNombre(c.nombre, perfilActual.nombre));
      if (porNombre) return porNombre;
    }
    return null;
  }, [choferes, perfilActual, usuarioAuth]);

  const bloquearNombreChofer = useMemo(() => {
    if (!perfilActual) return false;
    return perfilActual.rolBase === 'chofer' || Boolean(choferVinculadoSesion);
  }, [perfilActual, choferVinculadoSesion]);

  const choferesDisponibles = useMemo(() => {
    if (!bloquearNombreChofer) return choferes;
    if (choferVinculadoSesion) return [choferVinculadoSesion];
    return [];
  }, [bloquearNombreChofer, choferes, choferVinculadoSesion]);

  const choferActual = useMemo(
    () => choferes.find((c) => c.id === choferId) || null,
    [choferes, choferId]
  );

  const esMoctezuma = useMemo(
    () =>
      esUsuarioMoctezuma(choferActual?.nombre, null) ||
      esUsuarioMoctezuma(perfilActual?.nombre, perfilActual?.correo || usuarioAuth?.email),
    [choferActual, perfilActual, usuarioAuth]
  );

  const jornadaCerradaHoy = useMemo(() => {
    const nombreReferencia = choferActual?.nombre || perfilActual?.nombre || '';
    const idReferencia = choferActual?.id || perfilActual?.choferId || '';
    if (!nombreReferencia && !idReferencia) return false;

    return cierresHoyDocs.some((r) => {
      if (idReferencia && r.choferId && String(r.choferId) === idReferencia) {
        return true;
      }
      return coincideNombre(String(r.choferNombre || ''), nombreReferencia);
    });
  }, [cierresHoyDocs, choferActual, perfilActual]);

  const unidadInicioJornada = useMemo<UnidadExtendida | null>(() => {
    const nombreRef = choferActual?.nombre || perfilActual?.nombre || '';
    const idRef = choferActual?.id || perfilActual?.choferId || '';
    if (!nombreRef && !idRef) return null;

    const revChofer = revisionesHoy.find((r) => {
      if (idRef && r.choferId) return r.choferId === idRef;
      return coincideNombre(r.choferNombre, nombreRef);
    });

    if (revChofer) {
      const uRev =
        (revChofer.unidadId
          ? unidades.find((u) => u.id === revChofer.unidadId)
          : undefined) ||
        unidades.find(
          (u) =>
            normalizarTexto(obtenerTituloUnidad(u)) ===
              normalizarTexto(revChofer.unidadNombre) ||
            normalizarTexto(u.nombre) === normalizarTexto(revChofer.unidadNombre)
        );
      if (uRev) return uRev;
    }

    const hoyIso = obtenerFechaHoyIso();
    const cargaChoferHoy = cargas.find((cg) => {
      const fechaDoc = cg.fechaOperacion || cg.fechaIso;
      if (fechaDoc && fechaDoc !== hoyIso) return false;
      if (normalizarTexto(cg.estado) === 'cancelada') return false;
      const nombreCh = obtenerChoferDeCarga(cg);
      const esDelChofer =
        (idRef && cg.choferId === idRef) || coincideNombre(nombreCh, nombreRef);
      return esDelChofer && Boolean(cg.unidadId || obtenerUnidadDeCarga(cg));
    });

    if (cargaChoferHoy) {
      const uCarga =
        (cargaChoferHoy.unidadId
          ? unidades.find((u) => u.id === cargaChoferHoy.unidadId)
          : undefined) ||
        unidades.find((u) =>
          cargaPerteneceAUnidadExacta(cargaChoferHoy, u, unidades)
        );
      if (uCarga) return uCarga;
    }

    return null;
  }, [revisionesHoy, cargas, unidades, choferActual, perfilActual]);

  useEffect(() => {
    if (pestana === 'cierre' && unidadInicioJornada) {
      setCambiandoUnidad(false);
      if (unidadId !== unidadInicioJornada.id) {
        setUnidadId(unidadInicioJornada.id);
        window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, unidadInicioJornada.id);
      }
    }
  }, [pestana, unidadInicioJornada, unidadId]);

  const mapaUnidadesEnRutaOtroChofer = useMemo(() => {
    const mapa = new Map<string, InfoUnidadEnRuta>();
    const hoyIso = obtenerFechaHoyIso();

    for (const cg of cargas) {
      if (!esCargaAbierta(cg.estado) || !esCargaEnRuta(cg.estado)) continue;

      const fechaDoc = cg.fechaOperacion || cg.fechaIso;
      if (fechaDoc && fechaDoc !== hoyIso) continue;

      const nombreChCarga = obtenerChoferDeCarga(cg);
      const esDelChoferActual =
        Boolean(choferActual) &&
        (cg.choferId === choferActual?.id ||
          coincideNombre(nombreChCarga, choferActual?.nombre));

      if (esDelChoferActual) continue;

      const unidadCoincidente = unidades.find((u) =>
        cargaPerteneceAUnidadExacta(cg, u, unidades)
      );

      if (cg.unidadId && !unidadCoincidente) {
        const infoPorId: InfoUnidadEnRuta = {
          unidadId: cg.unidadId,
          unidadNombre: obtenerUnidadDeCarga(cg) || 'Unidad',
          choferNombre: nombreChCarga || 'Otro chofer',
          estado: cg.estado || 'EN_RUTA',
          destino: cg.destino,
        };
        mapa.set(cg.unidadId, infoPorId);
        continue;
      }

      if (!unidadCoincidente) continue;

      const info: InfoUnidadEnRuta = {
        unidadId: unidadCoincidente.id,
        unidadNombre: obtenerTituloUnidad(unidadCoincidente),
        choferNombre: nombreChCarga || 'Otro chofer',
        estado: cg.estado || 'EN_RUTA',
        destino: cg.destino,
      };

      mapa.set(unidadCoincidente.id, info);
      if (!cg.unidadId) {
        const nombreNorm = normalizarTexto(obtenerUnidadDeCarga(cg));
        if (nombreNorm) {
          const candidatasMismoNombre = unidades.filter((item) => {
            const tItem = normalizarTexto(obtenerTituloUnidad(item));
            const nItem = normalizarTexto(item.nombre);
            return tItem === nombreNorm || nItem === nombreNorm;
          });
          if (candidatasMismoNombre.length <= 1) {
            mapa.set(nombreNorm, info);
          }
        }
      }
    }

    return mapa;
  }, [cargas, unidades, choferActual]);

  const obtenerInfoUnidadEnRuta = useCallback(
    (unidadObj: UnidadExtendida): InfoUnidadEnRuta | null => {
      if (mapaUnidadesEnRutaOtroChofer.has(unidadObj.id)) {
        return mapaUnidadesEnRutaOtroChofer.get(unidadObj.id) || null;
      }
      const tituloNorm = normalizarTexto(obtenerTituloUnidad(unidadObj));
      if (tituloNorm && mapaUnidadesEnRutaOtroChofer.has(tituloNorm)) {
        return mapaUnidadesEnRutaOtroChofer.get(tituloNorm) || null;
      }
      return null;
    },
    [mapaUnidadesEnRutaOtroChofer]
  );

  const resolverUnidadParaChofer = useCallback(
    (
      cId: string,
      listaChoferes: Chofer[],
      listaUnidades: UnidadExtendida[],
      listaCargas: CargaDoc[]
    ): { unidad: UnidadExtendida; origen: 'PATIO' | 'BASE' } | null => {
      const choferObj = listaChoferes.find((c) => c.id === cId);
      if (!choferObj) return null;

      const cargaActiva = listaCargas.find(
        (cg) =>
          esCargaAbierta(cg.estado) &&
          (cg.choferId === choferObj.id ||
            coincideNombre(obtenerChoferDeCarga(cg), choferObj.nombre)) &&
          Boolean(obtenerUnidadDeCarga(cg) || cg.unidadId)
      );

      if (cargaActiva) {
        const unPatio =
          (cargaActiva.unidadId
            ? listaUnidades.find((u) => u.id === cargaActiva.unidadId)
            : undefined) ||
          listaUnidades.find((u) =>
            cargaPerteneceAUnidadExacta(cargaActiva, u, listaUnidades)
          );
        if (unPatio) return { unidad: unPatio, origen: 'PATIO' };
      }

      const unidadPerfilId =
        perfilActual?.choferId === choferObj.id ? perfilActual?.unidadId : null;

      const unBase =
        (unidadPerfilId ? listaUnidades.find((u) => u.id === unidadPerfilId) : undefined) ||
        listaUnidades.find((u) => u.id === choferObj.unidadAsignadaId) ||
        listaUnidades.find((u) => u.choferDefaultId === choferObj.id);

      if (unBase) return { unidad: unBase, origen: 'BASE' };
      return null;
    },
    [perfilActual]
  );

  const resolverChoferParaUnidad = useCallback(
    (
      uId: string,
      listaChoferes: Chofer[],
      listaUnidades: UnidadExtendida[],
      listaCargas: CargaDoc[]
    ): Chofer | null => {
      const unidadObj = listaUnidades.find((u) => u.id === uId);
      if (!unidadObj) return null;

      const cargaActiva = listaCargas.find(
        (cg) =>
          esCargaAbierta(cg.estado) &&
          cargaPerteneceAUnidadExacta(cg, unidadObj, listaUnidades) &&
          Boolean(obtenerChoferDeCarga(cg) || cg.choferId)
      );

      if (cargaActiva) {
        const nombreCh = obtenerChoferDeCarga(cargaActiva);
        const chPatio =
          listaChoferes.find((c) => c.id === cargaActiva.choferId) ||
          listaChoferes.find((c) => coincideNombre(c.nombre, nombreCh));
        if (chPatio) return chPatio;
      }

      const chBase =
        listaChoferes.find((c) => c.id === unidadObj.choferDefaultId) ||
        listaChoferes.find((c) => c.unidadAsignadaId === unidadObj.id);

      return chBase || null;
    },
    []
  );

  useEffect(() => {
    if (bloquearNombreChofer && choferVinculadoSesion) {
      if (choferId !== choferVinculadoSesion.id) {
        setChoferId(choferVinculadoSesion.id);
        window.localStorage.setItem(CLAVE_CHOFER_STORAGE, choferVinculadoSesion.id);
      }
      return;
    }

    if (!bloquearNombreChofer && !choferId) {
      const choferGuardado = window.localStorage.getItem(CLAVE_CHOFER_STORAGE);
      if (choferGuardado) {
        setChoferId(choferGuardado);
      }
    }
  }, [bloquearNombreChofer, choferVinculadoSesion, choferId]);

  useEffect(() => {
    if (unidadQueryParam) {
      seleccionManualUnidadRef.current = true;
      setUnidadId(unidadQueryParam);
      setOrigenAsignacion('QR');
      window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, unidadQueryParam);
    } else if (!bloquearNombreChofer) {
      const unidadGuardada = window.localStorage.getItem(CLAVE_UNIDAD_STORAGE);
      if (unidadGuardada && !unidadId) {
        setUnidadId(unidadGuardada);
      }
    }
  }, [unidadQueryParam, bloquearNombreChofer, unidadId]);

  useEffect(() => {
    if (choferes.length === 0 || unidades.length === 0) return;

    if (choferId) {
      const res = resolverUnidadParaChofer(choferId, choferes, unidades, cargas);
      if (res?.origen === 'PATIO' && unidadId !== res.unidad.id) {
        setUnidadId(res.unidad.id);
        setOrigenAsignacion('PATIO');
        setCambiandoUnidad(false);
        window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, res.unidad.id);
        return;
      }
    }

    if (unidadQueryParam) {
      if (!bloquearNombreChofer) {
        const chDetectado = resolverChoferParaUnidad(
          unidadQueryParam,
          choferes,
          unidades,
          cargas
        );
        if (chDetectado && chDetectado.id !== choferId) {
          setChoferId(chDetectado.id);
          window.localStorage.setItem(CLAVE_CHOFER_STORAGE, chDetectado.id);
        }
      }
      return;
    }

    if (choferId && aplicoPredeterminadoChoferRef.current !== choferId) {
      aplicoPredeterminadoChoferRef.current = choferId;
      if (!seleccionManualUnidadRef.current) {
        const res = resolverUnidadParaChofer(choferId, choferes, unidades, cargas);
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
    } else if (!bloquearNombreChofer && unidadId && !choferId) {
      const chDetectado = resolverChoferParaUnidad(unidadId, choferes, unidades, cargas);
      if (chDetectado) {
        setChoferId(chDetectado.id);
        window.localStorage.setItem(CLAVE_CHOFER_STORAGE, chDetectado.id);
      }
    }
  }, [
    choferes,
    unidades,
    cargas,
    unidadQueryParam,
    choferId,
    unidadId,
    bloquearNombreChofer,
    resolverChoferParaUnidad,
    resolverUnidadParaChofer,
  ]);

  const detenerCamaraLavado = useCallback(() => {
    if (streamLavadoRef.current) {
      streamLavadoRef.current.getTracks().forEach((track) => track.stop());
      streamLavadoRef.current = null;
    }
    setCamaraLavadoObjetivo(null);
  }, []);

  useEffect(() => {
    if (pestana !== 'lavado') {
      detenerCamaraLavado();
    }
    return () => detenerCamaraLavado();
  }, [pestana, detenerCamaraLavado]);

  const abrirCamaraLavadoEnVivo = async (objetivo: TipoCapturaLavado) => {
    setErrorCamaraLavado('');
    try {
      detenerCamaraLavado();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamLavadoRef.current = stream;
      setCamaraLavadoObjetivo(objetivo);
      window.setTimeout(() => {
        if (videoLavadoRef.current) {
          videoLavadoRef.current.srcObject = stream;
          videoLavadoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setErrorCamaraLavado(
        'No se pudo abrir la cámara en vivo. Revisa los permisos del navegador para tomar la foto en tiempo real.'
      );
      setCamaraLavadoObjetivo(null);
    }
  };

  const capturarFotoLavadoEnVivo = () => {
    const video = videoLavadoRef.current;
    if (!video || !camaraLavadoObjetivo) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const maxDim = 900;
    const escala = Math.min(1, maxDim / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * escala);
    canvas.height = Math.round(h * escala);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.68);

    if (camaraLavadoObjetivo === 'interior') {
      setFotoInteriorCamara(dataUrl);
    } else if (camaraLavadoObjetivo === 'exterior') {
      setFotoExteriorCamara(dataUrl);
    } else if (camaraLavadoObjetivo === 'caja') {
      setFotoCajaCamara(dataUrl);
    }
    detenerCamaraLavado();
  };

  const handleSeleccionarChofer = (nuevoChoferId: string) => {
    if (bloquearNombreChofer) return;

    setChoferId(nuevoChoferId);
    aplicoPredeterminadoChoferRef.current = nuevoChoferId;
    seleccionManualUnidadRef.current = false;
    sincronizoKmUnidadRef.current = '';
    sincronizoCasillaCajaRef.current = '';
    setMensajeEstado(null);
    setErrorBanner(null);
    setJornadaCerradaInfo(null);
    setResumenCierrePdf(null);
    setAvisoCompartir('');
    setForzarRevisionSalida(false);

    if (!nuevoChoferId) {
      window.localStorage.removeItem(CLAVE_CHOFER_STORAGE);
      return;
    }

    window.localStorage.setItem(CLAVE_CHOFER_STORAGE, nuevoChoferId);

    const res = resolverUnidadParaChofer(nuevoChoferId, choferes, unidades, cargas);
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
    (nuevaUnidadId: string, origen: 'QR' | 'MANUAL' = 'MANUAL') => {
      if (pestana === 'cierre' && unidadInicioJornada && nuevaUnidadId !== unidadInicioJornada.id) {
        return;
      }

      if (!nuevaUnidadId) {
        seleccionManualUnidadRef.current = false;
        sincronizoKmUnidadRef.current = '';
        sincronizoCasillaCajaRef.current = '';
        setUnidadId('');
        setOrigenAsignacion(null);
        setCambiandoUnidad(false);
        setJornadaCerradaInfo(null);
        setResumenCierrePdf(null);
        setAvisoCompartir('');
        setForzarRevisionSalida(false);
        setKilometrajeSalida('');
        setKmInicialHoy(null);
        window.localStorage.removeItem(CLAVE_UNIDAD_STORAGE);
        return;
      }

      const unidadObj = unidades.find((u) => u.id === nuevaUnidadId);
      if (unidadObj) {
        const ocupadaEnRuta = obtenerInfoUnidadEnRuta(unidadObj);
        if (ocupadaEnRuta) {
          setModalUnidadEnRuta(ocupadaEnRuta);
          return;
        }
      }

      seleccionManualUnidadRef.current = true;
      sincronizoKmUnidadRef.current = '';
      sincronizoCasillaCajaRef.current = '';
      setUnidadId(nuevaUnidadId);
      setOrigenAsignacion(origen);
      setCambiandoUnidad(false);
      setJornadaCerradaInfo(null);
      setResumenCierrePdf(null);
      setAvisoCompartir('');
      setForzarRevisionSalida(false);

      window.localStorage.setItem(CLAVE_UNIDAD_STORAGE, nuevaUnidadId);

      if (!bloquearNombreChofer) {
        const chDetectado = resolverChoferParaUnidad(
          nuevaUnidadId,
          choferes,
          unidades,
          cargas
        );
        if (chDetectado) {
          setChoferId(chDetectado.id);
          aplicoPredeterminadoChoferRef.current = chDetectado.id;
          window.localStorage.setItem(CLAVE_CHOFER_STORAGE, chDetectado.id);
        }
      }
    },
    [
      pestana,
      unidadInicioJornada,
      unidades,
      obtenerInfoUnidadEnRuta,
      choferes,
      cargas,
      bloquearNombreChofer,
      resolverChoferParaUnidad,
    ]
  );

  const unidadActual = useMemo(
    () => unidades.find((u) => u.id === unidadId) || null,
    [unidades, unidadId]
  );

  const unidadParaCierre = useMemo(
    () => unidadInicioJornada || unidadActual,
    [unidadInicioJornada, unidadActual]
  );

  const tituloUnidadActual = useMemo(
    () => (unidadActual ? obtenerTituloUnidad(unidadActual) : ''),
    [unidadActual]
  );

  const tituloUnidadCierre = useMemo(
    () => (unidadParaCierre ? obtenerTituloUnidad(unidadParaCierre) : ''),
    [unidadParaCierre]
  );

  const ultimoCierreUnidadActual = useMemo<CierreUnidadDoc | null>(() => {
    if (!unidadActual) return null;
    const cierresUnidad = historialCierres.filter((c) => {
      if (!perteneceAUnidad(c, unidadActual)) return false;
      const kmVal =
        typeof c.kilometrajeFinal === 'number'
          ? c.kilometrajeFinal
          : typeof c.kilometraje === 'number'
          ? c.kilometraje
          : null;
      return kmVal !== null && kmVal >= 0;
    });
    return cierresUnidad[0] || null;
  }, [historialCierres, unidadActual]);

  const kmEsperadoSalidaUnidadActual = useMemo<number | null>(() => {
    if (!ultimoCierreUnidadActual) return null;
    if (typeof ultimoCierreUnidadActual.kilometrajeFinal === 'number') {
      return ultimoCierreUnidadActual.kilometrajeFinal;
    }
    if (typeof ultimoCierreUnidadActual.kilometraje === 'number') {
      return ultimoCierreUnidadActual.kilometraje;
    }
    return null;
  }, [ultimoCierreUnidadActual]);

  const unidadActualTieneCaja = useMemo(
    () => unidadTieneCajaOBatea(unidadActual),
    [unidadActual]
  );

  const unidadCierreTieneCaja = useMemo(
    () => unidadTieneCajaOBatea(unidadParaCierre),
    [unidadParaCierre]
  );

  useEffect(() => {
    if (!unidadActual) return;
    if (sincronizoCasillaCajaRef.current === unidadActual.id) return;
    sincronizoCasillaCajaRef.current = unidadActual.id;

    const hoyIso = obtenerFechaHoyIso();
    const tieneRegistroCajaHoy = historialLimpieza.some(
      (r) =>
        r.fechaIso === hoyIso &&
        (r.unidadConCaja === true ||
          r.incluyeLimpiezaCaja === true ||
          Boolean(r.fotoCaja)) &&
        perteneceAUnidad(r, unidadActual)
    );

    setUnidadConCajaMarcada(unidadActualTieneCaja || tieneRegistroCajaHoy);
  }, [unidadActual, unidadActualTieneCaja, historialLimpieza]);

  const exigeCajaEnActual = unidadConCajaMarcada || unidadActualTieneCaja;
  const exigeCajaEnCierre = unidadCierreTieneCaja || unidadConCajaMarcada;

  const estadoLavadoUnidad = useMemo(() => {
    const hoyIso = obtenerFechaHoyIso();
    if (!unidadActual) {
      return {
        ultimoLavadoGeneral: null as RegistroLimpiezaDoc | null,
        fechaProximoLavado: null as string | null,
        diasRestantes: null as number | null,
        requiereLavadoGeneralHoy: false,
        cajaLimpiaHoy: false,
      };
    }

    const registrosUnidad = historialLimpieza.filter((reg) =>
      perteneceAUnidad(reg, unidadActual)
    );

    const ultimoGeneral =
      registrosUnidad.find(
        (r) =>
          r.incluyeLavadoUnidad === true ||
          Boolean(r.fotoInterior || r.fotoExterior) ||
          (!r.fotoCaja && Boolean(r.fotoLimpieza))
      ) || null;

    let fechaProximo: string | null = null;
    let diasRestantes: number | null = null;
    let requiereHoy = true;

    if (ultimoGeneral?.fechaIso) {
      fechaProximo =
        ultimoGeneral.fechaProximoLavado || sumarDiasIso(ultimoGeneral.fechaIso, 3);
      diasRestantes = diferenciaDiasIso(hoyIso, fechaProximo);
      requiereHoy = diasRestantes <= 0;
    }

    const cajaLimpiaHoy = registrosUnidad.some(
      (r) =>
        r.fechaIso === hoyIso &&
        (r.incluyeLimpiezaCaja === true || Boolean(r.fotoCaja))
    );

    return {
      ultimoLavadoGeneral: ultimoGeneral,
      fechaProximoLavado: fechaProximo,
      diasRestantes,
      requiereLavadoGeneralHoy: requiereHoy,
      cajaLimpiaHoy,
    };
  }, [historialLimpieza, unidadActual]);

  const cajaCierreLimpiaHoy = useMemo(() => {
    if (!unidadParaCierre) return false;
    if (!exigeCajaEnCierre) return true;
    const hoyIso = obtenerFechaHoyIso();

    return historialLimpieza.some(
      (r) =>
        r.fechaIso === hoyIso &&
        (r.incluyeLimpiezaCaja === true || Boolean(r.fotoCaja)) &&
        perteneceAUnidad(r, unidadParaCierre)
    );
  }, [historialLimpieza, unidadParaCierre, exigeCajaEnCierre]);

  const revisionUnidadActual = useMemo(() => {
    if (!unidadActual) return null;
    return (
      revisionesHoy.find((r) => perteneceAUnidad(r, unidadActual)) || null
    );
  }, [revisionesHoy, unidadActual]);

  const salidaEnviadaHoy = revisionUnidadActual !== null && !forzarRevisionSalida;

  useEffect(() => {
    if (!unidadActual) {
      setKmInicialHoy(null);
      return;
    }

    if (typeof revisionUnidadActual?.kilometraje === 'number') {
      setKmInicialHoy(revisionUnidadActual.kilometraje);
    } else if (kmEsperadoSalidaUnidadActual !== null) {
      setKmInicialHoy(kmEsperadoSalidaUnidadActual);
    } else {
      setKmInicialHoy(null);
    }

    const claveSincronia = `${unidadActual.id}:${kmEsperadoSalidaUnidadActual ?? 'none'}:${
      revisionUnidadActual?.kilometraje ?? 'none'
    }`;
    if (sincronizoKmUnidadRef.current !== claveSincronia) {
      sincronizoKmUnidadRef.current = claveSincronia;
      if (typeof revisionUnidadActual?.kilometraje === 'number') {
        setKilometrajeSalida(String(revisionUnidadActual.kilometraje));
      } else if (kmEsperadoSalidaUnidadActual !== null) {
        setKilometrajeSalida(String(kmEsperadoSalidaUnidadActual));
      } else {
        setKilometrajeSalida('');
      }
    }
  }, [unidadActual, revisionUnidadActual, kmEsperadoSalidaUnidadActual]);

  useEffect(() => {
    if (!escanerAbierto) return;
    let cancelado = false;
    setErrorEscaner(null);

    const iniciarCamara = async () => {
      try {
        if (!videoRef.current) return;
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints(
          {
            video: { facingMode: { ideal: 'environment' } },
          },
          videoRef.current,
          (result, err) => {
            if (cancelado) return;
            if (result) {
              const idDetectado = extraerIdUnidadDeQr(result.getText());
              const existe = unidades.find((u) => u.id === idDetectado);
              if (existe) {
                controls.stop();
                setEscanerAbierto(false);
                const ocupada = obtenerInfoUnidadEnRuta(existe);
                if (ocupada) {
                  setModalUnidadEnRuta(ocupada);
                  return;
                }
                handleSeleccionarUnidad(existe.id, 'QR');
                mostrarAviso(`QR escaneado: ${obtenerTituloUnidad(existe)}`);
              }
            }
            if (err && err.name !== 'NotFoundException') {
              // Cuadros sin QR son normales
            }
          }
        );

        if (cancelado) {
          controls.stop();
        } else {
          controlsRef.current = controls;
        }
      } catch {
        if (!cancelado) {
          setErrorEscaner(
            'No se pudo abrir la cámara en vivo. Revisa permisos del navegador o usa "Leer QR desde foto / cámara".'
          );
        }
      }
    };

    iniciarCamara();

    return () => {
      cancelado = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [
    escanerAbierto,
    unidades,
    obtenerInfoUnidadEnRuta,
    handleSeleccionarUnidad,
    mostrarAviso,
  ]);

  const handleLeerQrDesdeFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const urlTemporal = URL.createObjectURL(file);
    try {
      const reader = new BrowserQRCodeReader();
      const res = await reader.decodeFromImageUrl(urlTemporal);
      const idDetectado = extraerIdUnidadDeQr(res.getText());
      const existe = unidades.find((u) => u.id === idDetectado);
      if (existe) {
        controlsRef.current?.stop();
        setEscanerAbierto(false);
        const ocupada = obtenerInfoUnidadEnRuta(existe);
        if (ocupada) {
          setModalUnidadEnRuta(ocupada);
          return;
        }
        handleSeleccionarUnidad(existe.id, 'QR');
        mostrarAviso(`QR detectado: ${obtenerTituloUnidad(existe)}`);
      } else {
        setErrorEscaner('El QR leído no corresponde a una unidad activa.');
      }
    } catch {
      setErrorEscaner('No se pudo leer ningún QR en la imagen.');
    } finally {
      URL.revokeObjectURL(urlTemporal);
      e.target.value = '';
    }
  };

  // Aislamiento estricto por unidadActual (y choferActual cuando la carga ya tiene chofer asignado)
  const cargasActivasVisibles = useMemo(() => {
    const hoyIso = obtenerFechaHoyIso();
    const abiertasHoy = cargas.filter((cg) => {
      if (!esCargaAbierta(cg.estado)) return false;
      const fechaDoc = cg.fechaOperacion || cg.fechaIso;
      return !fechaDoc || fechaDoc === hoyIso;
    });

    if (!choferActual && !unidadActual) return [];

    if (unidadActual) {
      return abiertasHoy.filter((cg) => {
        if (!cargaPerteneceAUnidadExacta(cg, unidadActual, unidades)) return false;
        if (!choferActual) return true;

        const nombreCh = obtenerChoferDeCarga(cg);
        const mismoChofer = cg.choferId
          ? cg.choferId === choferActual.id
          : coincideNombre(nombreCh, choferActual.nombre);

        if ((cg.choferId || nombreCh) && !mismoChofer) {
          return false;
        }
        return true;
      });
    }

    if (choferActual) {
      return abiertasHoy.filter((cg) => {
        const nombreCh = obtenerChoferDeCarga(cg);
        return cg.choferId
          ? cg.choferId === choferActual.id
          : coincideNombre(nombreCh, choferActual.nombre);
      });
    }

    return [];
  }, [cargas, choferActual, unidadActual, unidades]);

  const handleFotoTableroSalida = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setProcesandoFotoTableroSalida(true);
      const comprimida = await comprimirImagen(file, 900, 0.68);
      setFotoTableroSalida(comprimida);
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo procesar la foto del tablero.');
    } finally {
      setProcesandoFotoTableroSalida(false);
      e.target.value = '';
    }
  };

  const guardarSoloRevision = async () => {
    if (ocupado) return;
    if (!choferActual && !esMoctezuma) {
      mostrarError('Tu usuario aún no tiene un chofer vinculado.');
      return;
    }
    if (!unidadActual) {
      mostrarError('Escanea o selecciona la unidad arriba.');
      return;
    }

    const kmNum = kilometrajeSalida ? Number(kilometrajeSalida) : null;
    if (kmNum === null || Number.isNaN(kmNum) || kmNum < 0) {
      mostrarError('Ingresa el kilometraje inicial de la unidad para guardar la revisión.', true);
      return;
    }

    if (kmEsperadoSalidaUnidadActual !== null && kmNum !== kmEsperadoSalidaUnidadActual) {
      mostrarError(
        `El kilometraje inicial (${kmNum}) debe coincidir con ${kmEsperadoSalidaUnidadActual} (último cierre de ${tituloUnidadActual}).`,
        true
      );
      return;
    }

    if (!fotoTableroSalida) {
      mostrarError(
        'La foto del tablero es obligatoria para guardar la revisión de niveles.',
        true
      );
      return;
    }

    const nombreOperador = choferActual?.nombre || perfilActual?.nombre || 'Moctezuma';
    const idOperador = choferActual?.id || perfilActual?.choferId || usuarioAuth?.uid || '';

    try {
      setOcupado(true);
      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'REVISION_SALIDA',
        tipoReporte: 'REVISION_SALIDA',
        unidadId: unidadActual.id,
        unidadNombre: tituloUnidadActual,
        unidadModelo: obtenerDetalleModeloUnidad(unidadActual),
        unidadAnio: unidadActual.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        nivelCombustible: nivelCombustibleSalida,
        aceite,
        anticongelante,
        llantas,
        limpieza: limpiezaSalida,
        kilometraje: kmNum,
        kilometrajeEsperadoCierre: kmEsperadoSalidaUnidadActual,
        observaciones: observacionesSalida.trim(),
        fotoTableroSalida,
        fechaIso: obtenerFechaHoyIso(),
        fechaOperacion: obtenerFechaHoyIso(),
        horaTexto: obtenerHoraActualTexto(),
        creadoEn: new Date().toISOString(),
      });

      setKmInicialHoy(kmNum);
      setFotoTableroSalida('');
      setForzarRevisionSalida(false);
      setObservacionesSalida('');
      mostrarAviso(`Revisión y foto de tablero guardadas para ${tituloUnidadActual}.`);
    } catch (err) {
      mostrarError(
        `No se pudo guardar la revisión: ${err instanceof Error ? err.message : 'Error desconocido'}`
      );
    } finally {
      setOcupado(false);
    }
  };

  const iniciarRutaSinRemision = async () => {
    if (ocupado) return;
    if (jornadaCerradaHoy) {
      mostrarError(
        'Ya cerraste tu jornada el día de hoy. No puedes iniciar viajes en ninguna unidad.'
      );
      return;
    }
    if (!choferActual && !esMoctezuma) {
      mostrarError('Tu usuario aún no tiene un chofer vinculado.');
      return;
    }
    if (!unidadActual) {
      mostrarError('Escanea o selecciona la unidad arriba.');
      return;
    }

    const ocupada = obtenerInfoUnidadEnRuta(unidadActual);
    if (ocupada) {
      setModalUnidadEnRuta(ocupada);
      return;
    }

    if (!salidaEnviadaHoy) {
      mostrarError(
        'Completa y guarda primero la revisión de niveles, kilometraje y foto del tablero antes de iniciar ruta.',
        true
      );
      return;
    }

    const nombreOperador = choferActual?.nombre || perfilActual?.nombre || 'Moctezuma';
    const idOperador = choferActual?.id || perfilActual?.choferId || usuarioAuth?.uid || '';

    try {
      setOcupado(true);
      const fechaHoy = obtenerFechaHoyIso();
      const ahoraIso = new Date().toISOString();
      const modeloUnidad = obtenerDetalleModeloUnidad(unidadActual);

      const cargaAbiertaUnidad = cargas.find((cg) => {
        if (!esCargaAbierta(cg.estado)) return false;
        const fechaDoc = cg.fechaOperacion || cg.fechaIso;
        if (fechaDoc && fechaDoc !== fechaHoy) return false;
        return cargaPerteneceAUnidadExacta(cg, unidadActual, unidades);
      });

      if (cargaAbiertaUnidad) {
        if (esCargaEnRuta(cargaAbiertaUnidad.estado)) {
          mostrarError(
            `Patio ya inició esta ruta para ${
              obtenerUnidadDeCarga(cargaAbiertaUnidad) || tituloUnidadActual
            }. Solo debes finalizarla cuando termines.`
          );
          return;
        }
        await updateDoc(doc(db, coleccion('cargas'), cargaAbiertaUnidad.id), {
          unidadId: unidadActual.id,
          unidadNombre: tituloUnidadActual,
          unidadModelo: modeloUnidad,
          unidadAnio: unidadActual.anio ?? null,
          choferId: idOperador,
          choferNombre: nombreOperador,
          chofer: nombreOperador,
          fechaOperacion: fechaHoy,
          estado: 'EN_RUTA',
          horaSalida: ahoraIso,
        });
        reproducirSonidoChofer('SALIDA');
        mostrarAviso(`Ruta iniciada para ${tituloUnidadActual}.`);
        return;
      }

      const vueltasHoyUnidad = cargas.filter(
        (cg) =>
          (cg.fechaOperacion || cg.fechaIso) === fechaHoy &&
          cargaPerteneceAUnidadExacta(cg, unidadActual, unidades) &&
          normalizarTexto(cg.estado) !== 'cancelada'
      ).length;

      await addDoc(collection(db, coleccion('cargas')), {
        unidadId: unidadActual.id,
        unidadNombre: tituloUnidadActual,
        unidadModelo: modeloUnidad,
        unidadAnio: unidadActual.anio ?? null,
        unidad: tituloUnidadActual,
        choferId: idOperador,
        choferNombre: nombreOperador,
        chofer: nombreOperador,
        destino: destinoSinRemision.trim() || 'Ruta sin remisiones',
        remisiones: [],
        vuelta: vueltasHoyUnidad + 1,
        estado: 'EN_RUTA',
        fechaOperacion: fechaHoy,
        fechaIso: fechaHoy,
        horaInicio: ahoraIso,
        horaSalida: ahoraIso,
        horaRegreso: null,
      });

      reproducirSonidoChofer('SALIDA');
      setDestinoSinRemision('');
      mostrarAviso(`Ruta iniciada para ${tituloUnidadActual} (sin remisiones).`);
    } catch (err) {
      mostrarError(
        `No se pudo iniciar la ruta: ${err instanceof Error ? err.message : 'Error desconocido'}`
      );
    } finally {
      setOcupado(false);
    }
  };

  const iniciarRutaExistente = async (carga: CargaDoc) => {
    if (ocupado) return;
    if (jornadaCerradaHoy) {
      mostrarError(
        'Ya cerraste tu jornada el día de hoy. No puedes iniciar viajes en ninguna unidad.'
      );
      return;
    }

    if (unidadActual && !cargaPerteneceAUnidadExacta(carga, unidadActual, unidades)) {
      mostrarError(
        `Esta ruta pertenece a otra unidad (${obtenerUnidadDeCarga(carga) || 'unidad'}), no a ${tituloUnidadActual}.`
      );
      return;
    }

    if (esCargaEnRuta(carga.estado)) {
      mostrarError(
        `Patio ya inició esta ruta para ${
          obtenerUnidadDeCarga(carga) || 'la unidad'
        }. Solo corresponde finalizarla.`
      );
      return;
    }

    if (unidadActual) {
      const ocupada = obtenerInfoUnidadEnRuta(unidadActual);
      if (ocupada) {
        setModalUnidadEnRuta(ocupada);
        return;
      }
    }

    if (!salidaEnviadaHoy) {
      mostrarError(
        'Completa y guarda primero la revisión de niveles, kilometraje y foto del tablero antes de iniciar ruta.',
        true
      );
      return;
    }

    try {
      setOcupado(true);
      await updateDoc(doc(db, coleccion('cargas'), carga.id), {
        ...(unidadActual
          ? {
              unidadId: unidadActual.id,
              unidadNombre: tituloUnidadActual,
              unidadModelo: obtenerDetalleModeloUnidad(unidadActual),
              unidadAnio: unidadActual.anio ?? null,
            }
          : {}),
        ...(choferActual ? { choferId: choferActual.id } : {}),
        fechaOperacion: carga.fechaOperacion || obtenerFechaHoyIso(),
        estado: 'EN_RUTA',
        horaSalida: carga.horaSalida || new Date().toISOString(),
      });
      reproducirSonidoChofer('SALIDA');
      mostrarAviso(
        `Ruta iniciada para ${obtenerUnidadDeCarga(carga) || 'la unidad'}.`
      );
    } catch (err) {
      mostrarError(
        `No se pudo iniciar la ruta: ${err instanceof Error ? err.message : 'Error desconocido'}`
      );
    } finally {
      setOcupado(false);
    }
  };

  const finalizarRuta = async (carga: CargaDoc) => {
    if (ocupado) return;

    if (unidadActual && !cargaPerteneceAUnidadExacta(carga, unidadActual, unidades)) {
      mostrarError(
        `Esta ruta pertenece a otra unidad (${obtenerUnidadDeCarga(carga) || 'unidad'}), no a ${tituloUnidadActual}.`
      );
      return;
    }

    if (!salidaEnviadaHoy) {
      mostrarError(
        'No puedes finalizar la ruta todavía: primero revisa y guarda los niveles y kilometraje de la unidad.',
        true
      );
      return;
    }

    try {
      setOcupado(true);
      await updateDoc(doc(db, coleccion('cargas'), carga.id), {
        estado: 'FINALIZADA',
        horaRegreso: new Date().toISOString(),
      });
      reproducirSonidoChofer('FINALIZADA');
      mostrarAviso(`Entrega finalizada para ${obtenerUnidadDeCarga(carga) || 'la unidad'}.`);
    } catch (err) {
      mostrarError(
        `No se pudo finalizar la ruta: ${err instanceof Error ? err.message : 'Error desconocido'}`
      );
    } finally {
      setOcupado(false);
    }
  };

  const handleFotoTicketGasolina = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvisoIaTicket('');
    try {
      const comprimida = await comprimirImagen(file, 720, 0.52);
      setFotoTicketGas(comprimida);

      setLeyendoTicketIa(true);
      const resp = await fetch('/api/leer-ticket-gasolina', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagenBase64: comprimida }),
      });
      const data = await resp.json();

      if (resp.ok) {
        if (typeof data.litros === 'number') setLitros(String(data.litros));
        if (typeof data.monto === 'number') setMonto(String(data.monto));
        if (data.litros !== null || data.monto !== null) {
          setAvisoIaTicket('Litros y monto detectados del ticket. Revisa antes de guardar.');
        } else {
          setAvisoIaTicket('No se detectaron números claros; captura litros y monto a mano.');
        }
      } else {
        setAvisoIaTicket(
          `IA: ${data?.error || 'No disponible'} — captura litros y monto manualmente.`
        );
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
    if (!choferActual && !esMoctezuma) {
      mostrarError('No se encontró tu perfil de chofer.');
      return;
    }
    if (!unidadActual) {
      mostrarError('Escanea o selecciona la unidad arriba.');
      return;
    }
    const litrosNum = Number(litros);
    if (!litrosNum || litrosNum <= 0) {
      mostrarError('Ingresa los litros cargados.');
      return;
    }

    const nombreOperador = choferActual?.nombre || perfilActual?.nombre || 'Moctezuma';
    const idOperador = choferActual?.id || perfilActual?.choferId || usuarioAuth?.uid || '';

    try {
      setOcupado(true);
      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'CARGA_GASOLINA',
        tipoReporte: 'GASOLINA',
        unidadId: unidadActual.id,
        unidadNombre: tituloUnidadActual,
        unidadModelo: obtenerDetalleModeloUnidad(unidadActual),
        unidadAnio: unidadActual.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        litros: litrosNum,
        monto: monto ? Number(monto) : null,
        nivelCombustibleDespues: nivelCombustibleGasolina,
        notas: notasGasolina.trim(),
        fotoTicket: fotoTicketGas || '',
        fechaIso: obtenerFechaHoyIso(),
        fechaOperacion: obtenerFechaHoyIso(),
        horaTexto: obtenerHoraActualTexto(),
        creadoEn: new Date().toISOString(),
      });
      setLitros('');
      setMonto('');
      setNotasGasolina('');
      setFotoTicketGas('');
      setAvisoIaTicket('');
      mostrarAviso(`Carga de ${litrosNum} L registrada en ${tituloUnidadActual}.`);
    } catch (err) {
      mostrarError(
        `No se pudo guardar la gasolina: ${err instanceof Error ? err.message : 'Error desconocido'}`
      );
    } finally {
      setOcupado(false);
    }
  };

  const guardarEvidenciaLimpieza = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    if (!choferActual && !esMoctezuma) {
      mostrarError('No se encontró tu perfil de chofer.');
      return;
    }
    if (!unidadActual) {
      mostrarError('Escanea o selecciona la unidad arriba.');
      return;
    }

    const subioInteriorOExterior = Boolean(fotoInteriorCamara || fotoExteriorCamara);
    const subioAmbosUnidad = Boolean(fotoInteriorCamara && fotoExteriorCamara);
    const subioCaja = Boolean(unidadConCajaMarcada && fotoCajaCamara);

    if (subioInteriorOExterior && !subioAmbosUnidad) {
      mostrarError(
        'Para registrar el lavado de la unidad debes tomar tanto la foto del interior como la del exterior.'
      );
      return;
    }

    if (!subioAmbosUnidad && !subioCaja) {
      mostrarError(
        unidadConCajaMarcada
          ? 'Toma la foto en vivo de la caja (diaria) y/o las fotos de interior y exterior.'
          : 'Toma las fotos en vivo del interior y exterior de la unidad antes de guardar.'
      );
      return;
    }

    const hoyIso = obtenerFechaHoyIso();
    const proximoLavado = subioAmbosUnidad ? sumarDiasIso(hoyIso, 3) : null;
    const nombreOperador = choferActual?.nombre || perfilActual?.nombre || 'Moctezuma';
    const idOperador = choferActual?.id || perfilActual?.choferId || usuarioAuth?.uid || '';

    try {
      setOcupado(true);
      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'EVIDENCIA_LIMPIEZA',
        tipoReporte: 'EVIDENCIA_LIMPIEZA',
        unidadId: unidadActual.id,
        unidadNombre: tituloUnidadActual,
        unidadModelo: obtenerDetalleModeloUnidad(unidadActual),
        unidadAnio: unidadActual.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        unidadConCaja: unidadConCajaMarcada,
        incluyeLavadoUnidad: subioAmbosUnidad,
        incluyeLimpiezaCaja: subioCaja,
        fotoInterior: fotoInteriorCamara || '',
        fotoExterior: fotoExteriorCamara || '',
        fotoCaja: subioCaja ? fotoCajaCamara : '',
        fotoLimpieza:
          (subioCaja ? fotoCajaCamara : '') || fotoExteriorCamara || fotoInteriorCamara || '',
        fechaLavado: hoyIso,
        fechaProximoLavado: proximoLavado,
        comentarioLimpieza: comentarioLimpieza.trim(),
        fechaIso: hoyIso,
        fechaOperacion: hoyIso,
        horaTexto: obtenerHoraActualTexto(),
        creadoEn: new Date().toISOString(),
      });

      setFotoInteriorCamara('');
      setFotoExteriorCamara('');
      setFotoCajaCamara('');
      setComentarioLimpieza('');
      mostrarAviso(
        subioAmbosUnidad
          ? `Evidencia guardada (${formatearFechaCortaEs(
              hoyIso
            )}). Próximo lavado de unidad: ${formatearFechaCortaEs(proximoLavado!)}.`
          : `Evidencia de limpieza diaria de caja guardada para ${tituloUnidadActual}.`
      );
    } catch (err) {
      mostrarError(
        `No se pudo guardar la evidencia de lavado: ${
          err instanceof Error ? err.message : 'Error desconocido'
        }`
      );
    } finally {
      setOcupado(false);
    }
  };

  const handleFotoTableroCierre = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setProcesandoFotoTableroCierre(true);
      const comprimida = await comprimirImagen(file, 900, 0.68);
      setFotoTableroCierre(comprimida);
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo procesar la foto del tablero.');
    } finally {
      setProcesandoFotoTableroCierre(false);
      e.target.value = '';
    }
  };

  const handleFotoDano = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setProcesandoFotoDano(true);
      const comprimida = await comprimirImagen(file, 800, 0.65);
      setFotoDano(comprimida);
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo procesar la foto.');
    } finally {
      setProcesandoFotoDano(false);
      e.target.value = '';
    }
  };

  const guardarCierreDia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    if (!choferActual && !esMoctezuma) {
      mostrarError('No se encontró tu perfil de chofer.');
      return;
    }
    if (!unidadParaCierre) {
      mostrarError('Escanea o selecciona la unidad que estás entregando.');
      return;
    }
    if (exigeCajaEnCierre && !cajaCierreLimpiaHoy) {
      mostrarError(
        'Esta unidad tiene caja: debes subir primero la foto en vivo de la caja limpia en la pestaña "Lavado" antes de cerrar el día.'
      );
      return;
    }

    const kmFinalNum = kilometrajeCierre ? Number(kilometrajeCierre) : null;
    if (
      kmFinalNum !== null &&
      !Number.isNaN(kmFinalNum) &&
      kmInicialHoy !== null &&
      kmFinalNum < kmInicialHoy
    ) {
      mostrarError(
        `El kilometraje final (${kmFinalNum}) no puede ser menor al kilometraje inicial de hoy (${kmInicialHoy}).`
      );
      return;
    }

    if (!fotoTableroCierre) {
      mostrarError('La foto del tablero final es obligatoria para cerrar el día.');
      return;
    }
    if (tieneGolpeODano && !descripcionDano.trim()) {
      mostrarError('Describe brevemente el golpe o daño que presenta la unidad.');
      return;
    }

    const fechaHoy = obtenerFechaHoyIso();
    const horaCierre = obtenerHoraActualTexto();
    const kmRecorridos =
      kmFinalNum !== null && kmInicialHoy !== null && kmFinalNum >= kmInicialHoy
        ? kmFinalNum - kmInicialHoy
        : null;
    const nombreOperador = choferActual?.nombre || perfilActual?.nombre || 'Moctezuma';
    const idOperador = choferActual?.id || perfilActual?.choferId || usuarioAuth?.uid || '';

    const cargasUnidadHoy = gasolinaHoyDocs.filter((g) =>
      perteneceAUnidad(g, unidadParaCierre)
    );
    const litrosDia = cargasUnidadHoy.reduce((s, g) => s + (Number(g.litros) || 0), 0);
    const montoGasolinaDia = cargasUnidadHoy.reduce((s, g) => s + (Number(g.monto) || 0), 0);

    const revUnidadHoy = revisionesHoy.find((r) => perteneceAUnidad(r, unidadParaCierre));
    const revisionResumen = revUnidadHoy
      ? `Km inicial: ${
          revUnidadHoy.kilometraje !== null && revUnidadHoy.kilometraje !== undefined
            ? `${revUnidadHoy.kilometraje} km`
            : '---'
        } | Comb: ${revUnidadHoy.nivelCombustible || '---'} | Aceite: ${
          revUnidadHoy.aceite || '---'
        } | Anticong: ${revUnidadHoy.anticongelante || '---'} | Llantas: ${
          revUnidadHoy.llantas || '---'
        }`
      : kmInicialHoy !== null
      ? `Km inicial: ${kmInicialHoy} km`
      : 'Sin revisión previa registrada hoy';

    const incluyeLavado = aplicaCicloLavadoCada3Dias(fechaHoy);
    const estadoLavadoTexto =
      limpiezaEntrega === 'REQUIERE_LAVADO' ? 'Requiere lavado' : 'Limpia y lista';

    try {
      setOcupado(true);

      await addDoc(collection(db, coleccion('reportes_flota')), {
        tipo: 'CIERRE_DIA',
        tipoReporte: 'CIERRE_DIA',
        unidadId: unidadParaCierre.id,
        unidadNombre: tituloUnidadCierre,
        unidadModelo: obtenerDetalleModeloUnidad(unidadParaCierre),
        unidadAnio: unidadParaCierre.anio ?? null,
        choferId: idOperador,
        choferNombre: nombreOperador,
        nivelCombustible: nivelCombustibleCierre,
        kilometrajeFinal: kmFinalNum,
        kilometrajeInicial: kmInicialHoy,
        kmRecorridos,
        limpieza: limpiezaEntrega,
        tieneGolpeODano,
        descripcionDano: tieneGolpeODano ? descripcionDano.trim() : '',
        fotoDano: tieneGolpeODano ? fotoDano : '',
        fotoTableroCierre,
        fechaIso: fechaHoy,
        fechaOperacion: fechaHoy,
        horaTexto: horaCierre,
        creadoEn: new Date().toISOString(),
      });

      const cargasDeUnidadCierre = cargas.filter((cg) => {
        if (!esCargaAbierta(cg.estado)) return false;
        const fechaDoc = cg.fechaOperacion || cg.fechaIso;
        if (fechaDoc && fechaDoc !== fechaHoy) return false;
        if (!cargaPerteneceAUnidadExacta(cg, unidadParaCierre, unidades)) return false;

        const nombreCh = obtenerChoferDeCarga(cg);
        const mismoChofer = cg.choferId
          ? cg.choferId === idOperador
          : coincideNombre(nombreCh, nombreOperador);
        if ((cg.choferId || nombreCh) && !mismoChofer) {
          return false;
        }
        return true;
      });

      for (const cg of cargasDeUnidadCierre) {
        await updateDoc(doc(db, coleccion('cargas'), cg.id), {
          estado: 'FINALIZADA',
          horaRegreso: new Date().toISOString(),
        });
      }

      reproducirSonidoChofer('FINALIZADA');
      setJornadaCerradaInfo({ hora: horaCierre, unidad: tituloUnidadCierre });
      setResumenCierrePdf({
        fechaIso: fechaHoy,
        horaTexto: horaCierre,
        unidadNombre: tituloUnidadCierre,
        choferNombre: nombreOperador,
        kmInicial: kmInicialHoy,
        kmFinal: kmFinalNum,
        kmRecorridos,
        nivelCombustible: nivelCombustibleCierre,
        limpieza: limpiezaEntrega,
        tieneGolpeODano,
        descripcionDano: tieneGolpeODano ? descripcionDano.trim() : '',
        litrosDia,
        montoGasolinaDia,
        cargasCount: cargasDeUnidadCierre.length,
        incluyeLavado,
        estadoLavadoTexto,
        revisionResumen,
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
        `No se pudo cerrar el día: ${err instanceof Error ? err.message : 'Error desconocido'}`
      );
    } finally {
      setOcupado(false);
    }
  };

  const descargarPdfJornada = useCallback(() => {
    if (!resumenCierrePdf) return;
    const blob = crearBlobPdfDesdeLineas(construirLineasPdfJornada(resumenCierrePdf));
    const url = URL.createObjectURL(blob);
    const nombreSeguro = resumenCierrePdf.unidadNombre
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `cierre-diario-${nombreSeguro}-${resumenCierrePdf.fechaIso}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }, [resumenCierrePdf]);

  const compartirPorWhatsAppJornada = useCallback(async () => {
    if (!resumenCierrePdf) return;
    setAvisoCompartir('');

    const resumenTexto = [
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
      `Caja diaria: registrada`,
    ].join('\n');

    const nombreSeguro = resumenCierrePdf.unidadNombre
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '-');
    const nombreArchivo = `cierre-diario-${nombreSeguro}-${resumenCierrePdf.fechaIso}.pdf`;
    const blob = crearBlobPdfDesdeLineas(construirLineasPdfJornada(resumenCierrePdf));
    const archivoPdf = new File([blob], nombreArchivo, { type: 'application/pdf' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [archivoPdf] })
    ) {
      try {
        await navigator.share({
          title: `Cierre diario ${resumenCierrePdf.unidadNombre}`,
          text: resumenTexto,
          files: [archivoPdf],
        });
        return;
      } catch {
        // Si el usuario cancela o falla share de archivo, abrir WhatsApp con texto
      }
    }

    const urlWa = `https://wa.me/?text=${encodeURIComponent(resumenTexto)}`;
    window.open(urlWa, '_blank', 'noopener,noreferrer');
    setAvisoCompartir(
      'Se abrió WhatsApp con el resumen del cierre. Si necesitas adjuntar el PDF, descárgalo con "Descargar PDF".'
    );
  }, [resumenCierrePdf]);

  const claseTarjeta = esOscuro
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900 shadow-sm';

  const claseCampo = esOscuro
    ? 'w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-500'
    : 'w-full rounded-xl bg-slate-50 border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500';

  const renderSelectorNivel = (
    etiqueta: string,
    valor: NivelRevision,
    onChange: (v: NivelRevision) => void
  ) => (
    <div className="space-y-1.5">
      <span className="block text-xs font-bold">{etiqueta}</span>
      <div className="grid grid-cols-3 gap-1.5">
        {(['OK', 'BAJO', 'ATENCION'] as NivelRevision[]).map((op) => {
          const activo = valor === op;
          const etiquetaOp = op === 'OK' ? 'OK' : op === 'BAJO' ? 'Bajo' : 'Atención';
          const estiloActivo =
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
                activo
                  ? estiloActivo
                  : esOscuro
                  ? 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                  : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {etiquetaOp}
            </button>
          );
        })}
      </div>
    </div>
  );

  const kmSalidaNum = kilometrajeSalida ? Number(kilometrajeSalida) : null;
  const kmSalidaCoincideConCierre =
    kmEsperadoSalidaUnidadActual === null ||
    (kmSalidaNum !== null &&
      !Number.isNaN(kmSalidaNum) &&
      kmSalidaNum === kmEsperadoSalidaUnidadActual);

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
            Revisión de niveles de hoy completada ({tituloUnidadActual})
            {kmInicialHoy !== null ? ` • Km inicial: ${kmInicialHoy}` : ''}
          </span>
          <button
            type="button"
            onClick={() => setForzarRevisionSalida(true)}
            className={`text-[11px] font-bold px-2 py-1 rounded-lg border transition ${
              esOscuro
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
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
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-500 shrink-0" />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide text-amber-500 flex items-center gap-1.5">
                <span>Auditoría y revisión de salida</span>
                {esMoctezuma && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    Moctezuma
                  </span>
                )}
              </p>
              <p className={`text-[11px] ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                {unidadActual
                  ? `Unidad: ${tituloUnidadActual} • Kilometraje inicial, niveles y foto del tablero`
                  : 'Revisa combustible, niveles, llantas, kilometraje y foto obligatoria del tablero'}
              </p>
            </div>
          </div>

          {forzarRevisionSalida && revisionUnidadActual && (
            <button
              type="button"
              onClick={() => setForzarRevisionSalida(false)}
              className="text-[11px] font-bold text-slate-400 hover:text-white"
            >
              Cancelar
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-bold">Nivel de combustible *</label>
          <div className="grid grid-cols-5 gap-1.5">
            {(['VACIO', '1/4', '1/2', '3/4', 'LLENO'] as const).map((niv) => (
              <button
                key={niv}
                type="button"
                onClick={() => setNivelCombustibleSalida(niv)}
                className={`py-2 rounded-xl text-xs font-bold border transition ${
                  nivelCombustibleSalida === niv
                    ? 'bg-amber-600 text-white border-amber-500'
                    : esOscuro
                    ? 'bg-slate-900 border-slate-800 text-slate-300'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                {niv === 'VACIO' ? 'Vacío' : niv}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {renderSelectorNivel('Aceite de motor *', aceite, setAceite)}
          {renderSelectorNivel('Anticongelante *', anticongelante, setAnticongelante)}
          {renderSelectorNivel('Llantas *', llantas, setLlantas)}
          {renderSelectorNivel('Limpieza de unidad *', limpiezaSalida, setLimpiezaSalida)}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold mb-1">
              Kilometraje inicial ({tituloUnidadActual || 'unidad'}) *
            </label>
            <input
              type="number"
              inputMode="numeric"
              required
              placeholder={
                kmEsperadoSalidaUnidadActual !== null
                  ? String(kmEsperadoSalidaUnidadActual)
                  : 'Ej. 48250'
              }
              value={kilometrajeSalida}
              onChange={(e) => setKilometrajeSalida(e.target.value)}
              className={`${claseCampo} ${
                kmEsperadoSalidaUnidadActual !== null && !kmSalidaCoincideConCierre
                  ? 'border-rose-500 focus:border-rose-500'
                  : ''
              }`}
            />
            {kmEsperadoSalidaUnidadActual !== null ? (
              <p
                className={`text-[11px] font-bold mt-1 ${
                  kmSalidaCoincideConCierre ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                Debe coincidir con {kmEsperadoSalidaUnidadActual}
              </p>
            ) : (
              <p className={`text-[11px] mt-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                {unidadActual
                  ? `Sin cierre previo registrado para ${tituloUnidadActual}`
                  : 'Selecciona una unidad para ver su kilometraje de cierre'}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Observaciones (opcional)</label>
            <input
              type="text"
              placeholder="Algún detalle de la unidad..."
              value={observacionesSalida}
              onChange={(e) => setObservacionesSalida(e.target.value)}
              className={claseCampo}
            />
          </div>
        </div>

        <div
          className={`rounded-xl border p-3 space-y-2.5 ${
            esOscuro ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-400">
              Foto del tablero (Obligatoria) *
            </span>
            {fotoTableroSalida && (
              <span className="text-[11px] font-bold text-emerald-400">Foto lista</span>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer inline-flex items-center gap-1.5">
              <Camera className="w-4 h-4" />
              <span>
                {procesandoFotoTableroSalida
                  ? 'Procesando...'
                  : fotoTableroSalida
                  ? 'Volver a tomar foto del tablero'
                  : 'Tomar foto del tablero'}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFotoTableroSalida}
                disabled={procesandoFotoTableroSalida}
                className="hidden"
              />
            </label>

            {fotoTableroSalida && (
              <div className="relative">
                <img
                  src={fotoTableroSalida}
                  alt="Foto del tablero"
                  onClick={() =>
                    setImagenAmpliada({
                      titulo: 'Foto del tablero — Revisión',
                      src: fotoTableroSalida,
                    })
                  }
                  className="w-16 h-16 rounded-lg object-cover border border-amber-500 cursor-zoom-in"
                />
                <button
                  type="button"
                  onClick={() => setFotoTableroSalida('')}
                  className="absolute -top-1.5 -right-1.5 bg-slate-900 text-white p-1 rounded-full border border-slate-700"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={
            ocupado ||
            !unidadActual ||
            (!choferActual && !esMoctezuma) ||
            !fotoTableroSalida ||
            !kmSalidaCoincideConCierre
          }
          onClick={guardarSoloRevision}
          className="w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow transition"
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>{ocupado ? 'Guardando revisión...' : 'Guardar Revisión y Auditoría'}</span>
        </button>
      </div>
    );
  };

  const kmCierreNum = kilometrajeCierre ? Number(kilometrajeCierre) : null;
  const kmCierreMenorQueInicial =
    kmCierreNum !== null &&
    !Number.isNaN(kmCierreNum) &&
    kmInicialHoy !== null &&
    kmCierreNum < kmInicialHoy;

  const kmCalculadosPreview =
    kmCierreNum !== null &&
    !Number.isNaN(kmCierreNum) &&
    kmInicialHoy !== null &&
    kmCierreNum >= kmInicialHoy
      ? kmCierreNum - kmInicialHoy
      : null;

  const unidadMostrada = pestana === 'cierre' ? unidadParaCierre : unidadActual;
  const tituloUnidadMostrada = unidadMostrada ? obtenerTituloUnidad(unidadMostrada) : '';
  const detalleModeloMostrado = unidadMostrada
    ? obtenerDetalleModeloUnidad(unidadMostrada)
    : '';
  const nombreChoferFijo =
    choferActual?.nombre || perfilActual?.nombre || (esMoctezuma ? 'Moctezuma' : 'Chofer');
  const cierreBloqueadoAotraUnidad = pestana === 'cierre' && Boolean(unidadInicioJornada);

  const renderTarjetaFotoLavado = (
    titulo: string,
    subtitulo: string,
    objetivo: TipoCapturaLavado,
    fotoActual: string,
    onLimpiar: () => void,
    obligatoriaHoy = false
  ) => {
    const camaraAbiertaAqui = camaraLavadoObjetivo === objetivo;

    return (
      <div
        className={`rounded-xl border p-3.5 space-y-2.5 ${
          esOscuro ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold flex items-center gap-1.5 flex-wrap">
              <span>{titulo}</span>
              {obligatoriaHoy && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">
                  Obligatoria hoy
                </span>
              )}
            </p>
            <p className={`text-[11px] ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
              {subtitulo}
            </p>
          </div>
          {fotoActual && (
            <span className="text-[11px] font-bold text-emerald-400 shrink-0">Lista</span>
          )}
        </div>

        {camaraAbiertaAqui ? (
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
                className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={capturarFotoLavadoEnVivo}
                className="py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                <span>Capturar foto</span>
              </button>
            </div>
          </div>
        ) : fotoActual ? (
          <div className="space-y-2">
            <img
              src={fotoActual}
              alt={titulo}
              onClick={() =>
                setImagenAmpliada({
                  titulo,
                  src: fotoActual,
                })
              }
              className="w-full max-h-44 object-cover rounded-xl border border-slate-700 cursor-zoom-in"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => abrirCamaraLavadoEnVivo(objetivo)}
                className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center justify-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Repetir foto</span>
              </button>
              <button
                type="button"
                onClick={onLimpiar}
                className="py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/30 text-xs font-bold text-rose-300 flex items-center justify-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Quitar</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => abrirCamaraLavadoEnVivo(objetivo)}
            className="w-full py-3 px-3 rounded-xl border border-dashed border-sky-500/60 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-extrabold text-sky-300 flex items-center justify-center gap-2 transition"
          >
            <Camera className="w-4 h-4 text-sky-400" />
            <span>Tomar foto en vivo</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className={`min-h-screen pb-14 transition-colors ${
        esOscuro ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'
      }`}
    >
      <header
        className={`border-b px-4 py-3.5 sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 ${
          esOscuro ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/"
            title="Volver al menú principal"
            className={`border p-2 rounded-xl transition shrink-0 ${
              esOscuro
                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
            }`}
          >
            <Home className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold truncate">
              Portal del Chofer — Ruta y Jornada
            </h1>
            <p className={`text-xs truncate ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
              Revisión de niveles, ruta en vivo, gasolina, lavado y cierre de día
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BarraSesionModulo />
          <BotonTema />
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 space-y-4">
        {jornadaCerradaHoy && (
          <div className="bg-rose-950/90 border border-rose-500/60 text-rose-200 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5 shadow">
            <Lock className="w-5 h-5 text-rose-400 shrink-0" />
            <span>
              Ya cerraste tu jornada el día de hoy. El inicio de viajes en cualquier unidad está bloqueado.
            </span>
          </div>
        )}

        <section className={`border rounded-2xl p-4 space-y-4 ${claseTarjeta}`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={bloquearNombreChofer ? undefined : 'selector-chofer'}
                className="text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 text-amber-500"
              >
                <UserCheck className="w-4 h-4" />
                Chofer / Auditoría
              </label>
              {(choferActual || bloquearNombreChofer || esMoctezuma) && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {esMoctezuma
                    ? 'Moctezuma • Auditoría'
                    : bloquearNombreChofer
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
                      titulo: `Foto perfil — ${choferActual.nombre}`,
                      src: choferActual.fotoPerfil!,
                    })
                  }
                  className="w-11 h-11 rounded-full object-cover border-2 border-amber-500 shrink-0 cursor-zoom-in hover:opacity-90 transition"
                />
              ) : (
                <div
                  className={`w-11 h-11 rounded-full border flex items-center justify-center font-bold text-sm shrink-0 ${
                    esOscuro ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-300'
                  }`}
                >
                  <UserCheck className="w-5 h-5 text-amber-500" />
                </div>
              )}

              {bloquearNombreChofer ? (
                <div
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-bold ${
                    esOscuro
                      ? 'bg-slate-950/90 border-slate-800 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  {nombreChoferFijo}
                </div>
              ) : (
                <select
                  id="selector-chofer"
                  value={choferId}
                  onChange={(e) => handleSeleccionarChofer(e.target.value)}
                  className={claseCampo}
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

            {bloquearNombreChofer && !choferVinculadoSesion && !esMoctezuma && (
              <p className="text-[11px] text-amber-400">
                Tu cuenta aún no tiene un chofer vinculado en Catálogos (Usuarios y Módulos).
              </p>
            )}
          </div>

          <div
            className={`pt-3 border-t space-y-2.5 ${
              esOscuro ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 text-sky-400">
                <Truck className="w-4 h-4" />
                Unidad en operación
              </span>

              <div className="flex items-center gap-2">
                {cierreBloqueadoAotraUnidad ? (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-rose-500/15 text-rose-300 border-rose-500/30">
                    Unidad de inicio de jornada
                  </span>
                ) : (
                  origenAsignacion && (
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                        origenAsignacion === 'QR'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : origenAsignacion === 'PATIO'
                          ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                          : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                      }`}
                    >
                      {origenAsignacion === 'QR'
                        ? 'Vía QR'
                        : origenAsignacion === 'PATIO'
                        ? 'Asignada por Patio'
                        : origenAsignacion === 'BASE'
                        ? 'Predeterminada'
                        : 'Seleccionada'}
                    </span>
                  )
                )}

                {!cierreBloqueadoAotraUnidad && (
                  <button
                    type="button"
                    onClick={() => setEscanerAbierto(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-sm transition"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Escanear QR</span>
                  </button>
                )}
              </div>
            </div>

            {unidadMostrada && (!cambiandoUnidad || cierreBloqueadoAotraUnidad) ? (
              <div
                className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                  esOscuro
                    ? 'bg-slate-950/80 border-slate-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <p className="font-extrabold text-sm">
                    {tituloUnidadMostrada}
                    {detalleModeloMostrado ? ` — ${detalleModeloMostrado}` : ''}
                  </p>
                  <p className={`text-xs ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                    {unidadMostrada.placas || 'Sin placas'}
                    {detalleModeloMostrado ? ` • ${detalleModeloMostrado}` : ''}
                    {kmEsperadoSalidaUnidadActual !== null
                      ? ` • Último cierre: ${kmEsperadoSalidaUnidadActual} km`
                      : ''}
                  </p>
                </div>

                {!cierreBloqueadoAotraUnidad && (
                  <button
                    type="button"
                    onClick={() => setCambiandoUnidad(true)}
                    className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1 ${
                      esOscuro
                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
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
                onChange={(e) => handleSeleccionarUnidad(e.target.value, 'MANUAL')}
                className={claseCampo}
              >
                <option value="">-- Escanea QR o elige tu unidad --</option>
                {unidades.map((u) => {
                  const titulo = obtenerTituloUnidad(u);
                  const ocupada = Boolean(obtenerInfoUnidadEnRuta(u));
                  return (
                    <option key={u.id} value={u.id}>
                      {titulo}
                      {u.placas ? ` (${u.placas})` : ''}
                      {ocupada ? ' — EN RUTA' : ''}
                    </option>
                  );
                })}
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
          <button
            type="button"
            onClick={() => setPestana('ruta')}
            className={`py-2.5 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 transition ${
              pestana === 'ruta'
                ? 'bg-amber-600 text-white border-amber-500 shadow'
                : claseTarjeta
            }`}
          >
            <Truck className="w-4 h-4 shrink-0" />
            <span>Mi Ruta</span>
          </button>

          <button
            type="button"
            onClick={() => setPestana('gasolina')}
            className={`py-2.5 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 transition ${
              pestana === 'gasolina'
                ? 'bg-amber-600 text-white border-amber-500 shadow'
                : claseTarjeta
            }`}
          >
            <Fuel className="w-4 h-4 shrink-0" />
            <span>Gasolina</span>
          </button>

          <button
            type="button"
            onClick={() => setPestana('lavado')}
            className={`py-2.5 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 transition relative ${
              pestana === 'lavado'
                ? 'bg-sky-600 text-white border-sky-500 shadow'
                : claseTarjeta
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Lavado</span>
            {unidadActual &&
              (estadoLavadoUnidad.requiereLavadoGeneralHoy ||
                (exigeCajaEnActual && !estadoLavadoUnidad.cajaLimpiaHoy)) && (
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              )}
          </button>

          <button
            type="button"
            onClick={() => setPestana('cierre')}
            className={`py-2.5 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 transition ${
              pestana === 'cierre'
                ? 'bg-rose-600 text-white border-rose-500 shadow'
                : claseTarjeta
            }`}
          >
            <Flag className="w-4 h-4 shrink-0" />
            <span>Cerrar Día</span>
          </button>
        </div>

        {pestana === 'ruta' && (
          <section className="space-y-4">
            {!choferActual && !unidadActual && !esMoctezuma ? (
              <div className={`border rounded-2xl p-8 text-center text-sm ${claseTarjeta}`}>
                Escanea el QR de tu unidad o selecciona tu vehículo arriba para revisar salida e
                iniciar ruta.
              </div>
            ) : cargasActivasVisibles.length === 0 ? (
              <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${claseTarjeta}`}>
                <div className="flex items-center gap-2">
                  <Route className="w-4 h-4 text-emerald-400 shrink-0" />
                  <p className="font-bold text-sm">
                    Revisión y salida —{' '}
                    {unidadActual
                      ? `${tituloUnidadActual}${
                          detalleModeloMostrado ? ` (${detalleModeloMostrado})` : ''
                        }`
                      : nombreChoferFijo}
                  </p>
                </div>

                {renderBloqueRevision()}

                <div className="pt-2 border-t border-slate-800/40 space-y-2.5">
                  <label className="block text-xs font-bold">
                    Destino o motivo de salida sin remisión (opcional)
                  </label>
                  <input
                    type="text"
                    value={destinoSinRemision}
                    onChange={(e) => setDestinoSinRemision(e.target.value)}
                    placeholder="Ej. Ruta local, recolección, apoyo..."
                    className={claseCampo}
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
                    className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow transition"
                  >
                    {jornadaCerradaHoy ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Viajes bloqueados por cierre de día</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-5 h-5 fill-current" />
                        <span>Iniciar Ruta sin Remisión</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              cargasActivasVisibles.map((cg) => {
                const enRuta = esCargaEnRuta(cg.estado);
                const nombreUn = obtenerUnidadDeCarga(cg);
                const nombreCh = obtenerChoferDeCarga(cg);
                const unidadObjCarga = unidades.find(
                  (u) =>
                    (cg.unidadId && u.id === cg.unidadId) ||
                    (!cg.unidadId &&
                      (normalizarTexto(obtenerTituloUnidad(u)) === normalizarTexto(nombreUn) ||
                        normalizarTexto(u.nombre) === normalizarTexto(nombreUn)))
                );
                const modeloCarga =
                  (cg.unidadModelo || '').trim() ||
                  (unidadObjCarga ? obtenerDetalleModeloUnidad(unidadObjCarga) : '');

                return (
                  <div key={cg.id} className={`border rounded-2xl p-4 space-y-4 ${claseTarjeta}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border inline-block mb-1 ${
                            enRuta
                              ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                              : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {enRuta ? 'EN RUTA (INICIADA)' : cg.estado || 'CARGANDO'}
                        </span>
                        <h2 className="text-lg font-extrabold">
                          {nombreUn || 'Unidad sin nombre'}
                          {modeloCarga ? ` — ${modeloCarga}` : ''}
                        </h2>
                        {nombreCh && (
                          <p
                            className={`text-xs ${
                              esOscuro ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            Chofer: {nombreCh}
                          </p>
                        )}
                      </div>
                      {cg.horaSalida && (
                        <span
                          className={`text-xs font-semibold ${
                            esOscuro ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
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
                        <span className="font-semibold shrink-0">Remisiones:</span>
                        <span>
                          {cg.remisiones && cg.remisiones.length > 0
                            ? cg.remisiones.join(', ')
                            : 'Sin remisiones capturadas'}
                        </span>
                      </p>
                    </div>

                    {renderBloqueRevision()}

                    <div className="pt-1">
                      {!enRuta ? (
                        <button
                          type="button"
                          disabled={ocupado || jornadaCerradaHoy}
                          onClick={() => iniciarRutaExistente(cg)}
                          className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow transition"
                        >
                          {jornadaCerradaHoy ? (
                            <>
                              <Lock className="w-4 h-4" />
                              <span>Jornada Cerrada</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-5 h-5 fill-current" />
                              <span>Iniciar Ruta</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => finalizarRuta(cg)}
                          className="w-full py-3.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow transition"
                        >
                          <SquareCheck className="w-5 h-5" />
                          <span>Finalizar Entrega / Ruta</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}

        {pestana === 'gasolina' && (
          <form onSubmit={guardarGasolina} className={`border rounded-2xl p-4 space-y-4 ${claseTarjeta}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-extrabold uppercase tracking-wide text-amber-500">
                Gasolina — {tituloUnidadActual || 'Selecciona una unidad arriba'}
              </p>
              {unidadActual?.placas && (
                <span className={`text-xs ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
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
                  Foto del ticket de gasolina (lectura automática con IA)
                </span>
                {fotoTicketGas && (
                  <button
                    type="button"
                    onClick={() => {
                      setFotoTicketGas('');
                      setAvisoIaTicket('');
                    }}
                    className="text-[11px] font-bold text-rose-400 hover:underline"
                  >
                    Quitar
                  </button>
                )}
              </div>

              <label className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer flex items-center justify-center gap-2 transition">
                {leyendoTicketIa ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Leyendo litros y monto del ticket...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    <span>
                      {fotoTicketGas ? 'Tomar otra foto del ticket' : 'Tomar foto del ticket'}
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFotoTicketGasolina}
                  disabled={leyendoTicketIa}
                  className="hidden"
                />
              </label>

              {avisoIaTicket && (
                <p className="text-[11px] font-semibold text-emerald-400">{avisoIaTicket}</p>
              )}

              {fotoTicketGas && (
                <img
                  src={fotoTicketGas}
                  alt="Ticket de gasolina"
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
                <label className="block text-xs font-bold mb-1">Litros cargados *</label>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Ej. 35.5"
                  value={litros}
                  onChange={(e) => setLitros(e.target.value)}
                  className={claseCampo}
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Monto ($ MXN)</label>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Ej. 850"
                  value={monto}
                  onChange={(e) => setMonto(e.target.value)}
                  className={claseCampo}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold">
                ¿En qué nivel quedó la gasolina después de cargar?
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {(['VACIO', '1/4', '1/2', '3/4', 'LLENO'] as const).map((niv) => (
                  <button
                    key={niv}
                    type="button"
                    onClick={() => setNivelCombustibleGasolina(niv)}
                    className={`py-2 rounded-xl text-xs font-bold border transition ${
                      nivelCombustibleGasolina === niv
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : esOscuro
                        ? 'bg-slate-950 border-slate-800 text-slate-300'
                        : 'bg-slate-50 border-slate-300 text-slate-700'
                    }`}
                  >
                    {niv === 'VACIO' ? 'Vacío' : niv}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Notas (gasolinera / ticket)</label>
              <input
                type="text"
                placeholder="Ej. Carga completa en ruta"
                value={notasGasolina}
                onChange={(e) => setNotasGasolina(e.target.value)}
                className={claseCampo}
              />
            </div>

            <button
              type="submit"
              disabled={ocupado || leyendoTicketIa || !unidadActual}
              className="w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow transition"
            >
              <Fuel className="w-4 h-4" />
              <span>
                {ocupado
                  ? 'Guardando...'
                  : `Registrar Gasolina${tituloUnidadActual ? ` (${tituloUnidadActual})` : ''}`}
              </span>
            </button>
          </form>
        )}

        {pestana === 'lavado' && (
          <form
            onSubmit={guardarEvidenciaLimpieza}
            className={`border rounded-2xl p-4 space-y-4 ${claseTarjeta}`}
          >
            <div>
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-400" />
                <span>
                  Evidencia de Limpieza y Lavado
                  {tituloUnidadActual ? ` — ${tituloUnidadActual}` : ''}
                </span>
              </h2>
              <p className={`text-xs mt-0.5 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                Captura las fotos en vivo con cámara (no se permite subir fotos de galería)
              </p>
            </div>

            <div
              className={`rounded-xl border p-3.5 space-y-2 ${
                estadoLavadoUnidad.requiereLavadoGeneralHoy
                  ? 'bg-amber-950/35 border-amber-500/50 text-amber-200'
                  : 'bg-sky-950/30 border-sky-500/40 text-sky-200'
              }`}
            >
              <div className="flex items-start gap-2">
                <CalendarClock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-extrabold">
                    Recordatorio de lavado: la unidad (interior y exterior) debe lavarse cada 3
                    días
                    {exigeCajaEnActual
                      ? ', y la caja debe limpiarse todos los días (obligatorio para cerrar el día)'
                      : ''}
                    .
                  </p>

                  {unidadActual && (
                    <div className="pt-1 text-[11px] space-y-0.5">
                      {estadoLavadoUnidad.ultimoLavadoGeneral?.fechaIso ? (
                        <>
                          <p>
                            Último lavado de unidad:{' '}
                            <strong>
                              {formatearFechaCortaEs(
                                estadoLavadoUnidad.ultimoLavadoGeneral.fechaIso
                              )}
                            </strong>{' '}
                            • Próximo lavado:{' '}
                            <strong>
                              {formatearFechaCortaEs(
                                estadoLavadoUnidad.fechaProximoLavado!
                              )}
                            </strong>
                          </p>
                          <p className="font-bold">
                            {estadoLavadoUnidad.diasRestantes !== null &&
                            estadoLavadoUnidad.diasRestantes > 0
                              ? `Faltan ${estadoLavadoUnidad.diasRestantes} día(s) para el próximo lavado general de unidad.`
                              : 'Hoy ya corresponde subir el lavado general (interior y exterior) de la unidad.'}
                          </p>
                        </>
                      ) : (
                        <p className="font-bold text-amber-300">
                          Aún no hay lavado general registrado para {tituloUnidadActual}. Sube
                          interior y exterior para iniciar el conteo automático de 3 días.
                        </p>
                      )}

                      {exigeCajaEnActual && (
                        <p className="font-bold pt-0.5">
                          Limpieza diaria de caja hoy:{' '}
                          <span
                            className={
                              estadoLavadoUnidad.cajaLimpiaHoy
                                ? 'text-emerald-400'
                                : 'text-rose-300'
                            }
                          >
                            {estadoLavadoUnidad.cajaLimpiaHoy
                              ? 'Completada hoy'
                              : 'Pendiente hoy (obligatoria para cerrar día)'}
                          </span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <label
              className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                unidadConCajaMarcada
                  ? esOscuro
                    ? 'bg-amber-950/30 border-amber-500/50'
                    : 'bg-amber-50 border-amber-300'
                  : esOscuro
                  ? 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  : 'bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={unidadConCajaMarcada}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUnidadConCajaMarcada(checked);
                    if (!checked) {
                      setFotoCajaCamara('');
                      if (camaraLavadoObjetivo === 'caja') {
                        detenerCamaraLavado();
                      }
                    }
                  }}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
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
                    Activa esta casilla si tu unidad tiene caja para habilitar la foto diaria de la
                    caja
                  </span>
                </div>
              </div>
            </label>

            {errorCamaraLavado && (
              <p className="text-xs font-semibold text-rose-400">{errorCamaraLavado}</p>
            )}

            {unidadConCajaMarcada &&
              renderTarjetaFotoLavado(
                'Foto de la Caja limpia',
                'Limpieza diaria obligatoria cuando la unidad tiene caja.',
                'caja',
                fotoCajaCamara,
                () => setFotoCajaCamara(''),
                !estadoLavadoUnidad.cajaLimpiaHoy
              )}

            <div className="space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-wide text-sky-400">
                Lavado de unidad (cada 3 días — Interior y Exterior)
              </p>

              {renderTarjetaFotoLavado(
                'Foto del Interior de la unidad',
                'Cabina, tablero, asientos y piso limpios.',
                'interior',
                fotoInteriorCamara,
                () => setFotoInteriorCamara('')
              )}

              {renderTarjetaFotoLavado(
                'Foto del Exterior de la unidad',
                'Carrocería, frente y costados limpios.',
                'exterior',
                fotoExteriorCamara,
                () => setFotoExteriorCamara('')
              )}
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Comentario (opcional)</label>
              <input
                type="text"
                placeholder="Ej. Lavado completo y caja desinfectada"
                value={comentarioLimpieza}
                onChange={(e) => setComentarioLimpieza(e.target.value)}
                className={claseCampo}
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
              className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {ocupado
                  ? 'Guardando evidencia...'
                  : `Guardar Evidencia (${formatearFechaCortaEs(obtenerFechaHoyIso())})`}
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
                      Entrega de {jornadaCerradaInfo.unidad} guardada en auditoría. Puedes
                      descargar el PDF, compartirlo por WhatsApp o no hacer nada.
                    </p>
                  </div>
                </div>

                {resumenCierrePdf && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={descargarPdfJornada}
                      className="py-2.5 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <Download className="w-4 h-4" />
                      <span>Descargar PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={compartirPorWhatsAppJornada}
                      className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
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
                      className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                        esOscuro
                          ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                      }`}
                    >
                      <span>No hacer nada</span>
                    </button>
                  </div>
                )}

                {avisoCompartir && (
                  <p className="text-[11px] text-emerald-200">{avisoCompartir}</p>
                )}
              </div>
            )}

            {exigeCajaEnCierre && !cajaCierreLimpiaHoy && (
              <div className="bg-rose-950/90 border border-rose-500/60 text-rose-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm font-bold">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <p>Falta la evidencia diaria de limpieza de caja</p>
                    <p className="text-xs font-normal opacity-90 mt-0.5">
                      Como {tituloUnidadCierre || 'esta unidad'} tiene caja, debes marcar{' '}
                      <strong>Unidad con caja</strong> y tomar la foto en vivo de la caja limpia en
                      la pestaña <strong>Lavado</strong> antes de cerrar el día.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUnidadConCajaMarcada(true);
                    setPestana('lavado');
                  }}
                  className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" />
                  <span>Ir a tomar foto de la caja</span>
                </button>
              </div>
            )}

            <form
              onSubmit={guardarCierreDia}
              className={`border rounded-2xl p-4 space-y-4 ${claseTarjeta}`}
            >
              <div>
                <h2 className="text-base font-extrabold flex items-center gap-2">
                  <Flag className="w-4 h-4 text-rose-500" />
                  <span>Cierre de Día y Entrega de Unidad</span>
                </h2>
                <p className={`text-xs mt-0.5 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                  {tituloUnidadCierre
                    ? `Sincronizado con la unidad: ${tituloUnidadCierre} • Captura el kilometraje acumulado al regresar`
                    : 'Reporta gasolina, kilometraje final, foto del tablero, limpieza y estado físico al regresar'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold">Nivel de gasolina al entregar</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['VACIO', '1/4', '1/2', '3/4', 'LLENO'] as const).map((niv) => (
                    <button
                      key={niv}
                      type="button"
                      onClick={() => setNivelCombustibleCierre(niv)}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        nivelCombustibleCierre === niv
                          ? 'bg-amber-600 text-white border-amber-500'
                          : esOscuro
                          ? 'bg-slate-950 border-slate-800 text-slate-300'
                          : 'bg-slate-50 border-slate-300 text-slate-700'
                      }`}
                    >
                      {niv === 'VACIO' ? 'Vacío' : niv}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-bold">
                    Kilometraje final al regresar (acumulado)
                  </label>
                  {kmCalculadosPreview !== null && (
                    <span className="text-[11px] font-bold text-emerald-400">
                      Recorrido hoy: +{kmCalculadosPreview} km
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder={
                    kmInicialHoy !== null ? `Mayor o igual a ${kmInicialHoy}` : 'Ej. 48410'
                  }
                  value={kilometrajeCierre}
                  onChange={(e) => setKilometrajeCierre(e.target.value)}
                  className={`${claseCampo} ${
                    kmCierreMenorQueInicial ? 'border-rose-500 focus:border-rose-500' : ''
                  }`}
                />
                {kmCierreMenorQueInicial ? (
                  <p className="text-[11px] font-bold text-rose-400 mt-1">
                    No puede ser menor al kilometraje inicial de hoy ({kmInicialHoy})
                  </p>
                ) : (
                  <p className={`text-[11px] mt-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                    Libre avance según lo recorrido en la jornada
                    {kmInicialHoy !== null ? ` (Km inicial hoy: ${kmInicialHoy})` : ''}
                  </p>
                )}
              </div>

              <div
                className={`rounded-xl border p-3 space-y-2.5 ${
                  esOscuro
                    ? 'bg-slate-950/70 border-rose-500/40'
                    : 'bg-rose-50/40 border-rose-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-rose-400">
                    Foto del tablero al finalizar (Obligatoria) *
                  </span>
                  {fotoTableroCierre && (
                    <span className="text-[11px] font-bold text-emerald-400">Foto lista</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer inline-flex items-center gap-1.5">
                    <Camera className="w-4 h-4" />
                    <span>
                      {procesandoFotoTableroCierre
                        ? 'Procesando...'
                        : fotoTableroCierre
                        ? 'Volver a tomar foto del tablero'
                        : 'Tomar foto del tablero final'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFotoTableroCierre}
                      disabled={procesandoFotoTableroCierre}
                      className="hidden"
                    />
                  </label>

                  {fotoTableroCierre && (
                    <div className="relative">
                      <img
                        src={fotoTableroCierre}
                        alt="Tablero al cierre"
                        onClick={() =>
                          setImagenAmpliada({
                            titulo: 'Foto del tablero — Cierre de día',
                            src: fotoTableroCierre,
                          })
                        }
                        className="w-16 h-16 rounded-lg object-cover border border-rose-500 cursor-zoom-in"
                      />
                      <button
                        type="button"
                        onClick={() => setFotoTableroCierre('')}
                        className="absolute -top-1.5 -right-1.5 bg-slate-900 text-white p-1 rounded-full border border-slate-700"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold">Limpieza de cabina y caja</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setLimpiezaEntrega('LIMPIA')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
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
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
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
                <label className="block text-xs font-bold">Estado físico de la unidad</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTieneGolpeODano(false)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition ${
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
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition ${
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
                    className={`p-3 rounded-xl border space-y-3 mt-2 ${
                      esOscuro
                        ? 'bg-rose-950/20 border-rose-500/40'
                        : 'bg-rose-50 border-rose-200'
                    }`}
                  >
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        ¿Qué golpe, raspón o daño tiene? *
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Ej. Raspón en defensa trasera derecha..."
                        value={descripcionDano}
                        onChange={(e) => setDescripcionDano(e.target.value)}
                        className={`${claseCampo} resize-none`}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <label className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer inline-flex items-center gap-1.5">
                        <Camera className="w-4 h-4" />
                        <span>{procesandoFotoDano ? 'Procesando...' : 'Tomar foto del daño'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleFotoDano}
                          disabled={procesandoFotoDano}
                          className="hidden"
                        />
                      </label>

                      {fotoDano && (
                        <div className="relative">
                          <img
                            src={fotoDano}
                            alt="Evidencia de daño"
                            onClick={() =>
                              setImagenAmpliada({
                                titulo: 'Evidencia de daño',
                                src: fotoDano,
                              })
                            }
                            className="w-16 h-16 rounded-lg object-cover border border-rose-500 cursor-zoom-in hover:opacity-90 transition"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFotoDano('');
                            }}
                            className="absolute -top-1.5 -right-1.5 bg-slate-900 text-white p-1 rounded-full border border-slate-700"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {cargasActivasVisibles.length > 0 && (
                <p className="text-[11px] text-amber-400 font-semibold">
                  Nota: Al cerrar el día se finalizará automáticamente la ruta activa pendiente.
                </p>
              )}

              <button
                type="submit"
                disabled={
                  ocupado ||
                  !fotoTableroCierre ||
                  kmCierreMenorQueInicial ||
                  (exigeCajaEnCierre && !cajaCierreLimpiaHoy)
                }
                className="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow transition"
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
            className="bg-slate-900 border border-rose-500/50 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-white"
          >
            <div className="px-4 py-3.5 bg-rose-950/60 border-b border-rose-500/30 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                <span className="text-sm font-extrabold text-rose-200">
                  Unidad no disponible — En ruta
                </span>
              </div>
              <button
                type="button"
                onClick={() => setModalUnidadEnRuta(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-sm">
              <p className="text-slate-200 leading-relaxed">
                No puedes seleccionar{' '}
                <strong className="text-white">{modalUnidadEnRuta.unidadNombre}</strong> porque
                actualmente <strong className="text-rose-300">está en ruta</strong>.
              </p>

              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1 text-xs text-slate-300">
                <p>
                  <span className="text-slate-400">Operador actual:</span>{' '}
                  <strong className="text-white">{modalUnidadEnRuta.choferNombre}</strong>
                </p>
                <p>
                  <span className="text-slate-400">Estado:</span>{' '}
                  <strong className="text-amber-300">{modalUnidadEnRuta.estado}</strong>
                </p>
                {modalUnidadEnRuta.destino && (
                  <p>
                    <span className="text-slate-400">Destino:</span>{' '}
                    <strong className="text-white">{modalUnidadEnRuta.destino}</strong>
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setModalUnidadEnRuta(null)}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm transition"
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
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-white"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-amber-400" />
                Escanear QR de la Unidad
              </span>
              <button
                type="button"
                onClick={() => setEscanerAbierto(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-black aspect-square border border-slate-700">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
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
                onChange={handleLeerQrDesdeFoto}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fotoQrInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 inline-flex items-center justify-center gap-2 transition"
              >
                <Camera className="w-4 h-4" />
                <span>Leer QR desde foto / cámara</span>
              </button>

              <p className="text-[11px] text-slate-400 text-center">
                Apunta la cámara al QR de la unidad o usa la opción de foto en iPhone, Android o
                PC.
              </p>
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
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl text-white"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-sm font-bold">{imagenAmpliada.titulo}</span>
              <button
                type="button"
                onClick={() => setImagenAmpliada(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg text-xs font-bold inline-flex items-center gap-1"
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