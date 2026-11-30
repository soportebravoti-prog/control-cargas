'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  db,
  coleccion,
  coleccionUsuarios,
  Unidad,
  Chofer,
  obtenerTituloUnidad,
} from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { BotonTema, useTemaApp } from '@/components/BotonTema';
import { IndicadorEstadoUnidad } from '@/components/IndicadorEstadoUnidad';
import { IndicadorEstadoChofer } from '@/components/IndicadorEstadoChofer';
import ProteccionModulo from '@/components/ProteccionModulo';
import BarraSesionModulo from '@/components/BarraSesionModulo';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  Home,
  Truck,
  Users,
  AlertTriangle,
  QrCode,
  X,
  Camera,
  Shield,
  FileText,
  Download,
  Search,
  Lock,
} from 'lucide-react';

interface FotosUnidadExt {
  frente?: string;
  trasera?: string;
  costadoIzq?: string;
  costadoDer?: string;
  tarjetaCirculacion?: string;
  polizaSeguro?: string;
}

type UnidadExt = Unidad & {
  tipo?: string;
  serie?: string;
  poliza?: string;
  seguroVence?: string | null;
  tarjetaFolio?: string;
  tarjetaVence?: string | null;
  fotos?: FotosUnidadExt;
};

type ChoferExt = Chofer & {
  correo?: string;
  licenciaNumero?: string;
  licenciaTipo?: string;
  licenciaVence?: string | null;
  ineFolio?: string;
};

interface CargaEstadoDoc {
  id: string;
  unidadId?: string;
  unidadNombre?: string;
  unidad?: string;
  unidadAnio?: string | number | null;
  choferId?: string;
  choferNombre?: string;
  chofer?: string;
  destino?: string;
  estado?: string;
  fechaOperacion?: string;
  fechaIso?: string;
}

function normalizarTexto(txt?: string | number | null): string {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function coincideChoferEstricto(cg: CargaEstadoDoc, ch: ChoferExt): boolean {
  if (cg.choferId) return cg.choferId === ch.id;
  const nombreCarga = normalizarTexto(cg.choferNombre || cg.chofer);
  const nombreChofer = normalizarTexto(ch.nombre);
  return Boolean(nombreCarga && nombreChofer && nombreCarga === nombreChofer);
}

function cargaCorrespondeAUnidad(
  cg: CargaEstadoDoc,
  u: UnidadExt,
  todasLasUnidades: UnidadExt[]
): boolean {
  if (cg.unidadId) return cg.unidadId === u.id;

  const nombreCarga = normalizarTexto(cg.unidadNombre || cg.unidad);
  if (!nombreCarga) return false;

  const tituloUnidad = normalizarTexto(obtenerTituloUnidad(u));
  const nombreUnidad = normalizarTexto(u.nombre);
  const coincideTexto = nombreCarga === tituloUnidad || nombreCarga === nombreUnidad;
  if (!coincideTexto) return false;

  if (
    cg.unidadAnio !== undefined &&
    cg.unidadAnio !== null &&
    String(cg.unidadAnio).trim() !== '' &&
    u.anio !== undefined &&
    u.anio !== null &&
    String(u.anio).trim() !== '' &&
    String(cg.unidadAnio).trim() !== String(u.anio).trim()
  ) {
    return false;
  }

  const duplicados = todasLasUnidades.filter((item) => {
    const tItem = normalizarTexto(obtenerTituloUnidad(item));
    const nItem = normalizarTexto(item.nombre);
    return tItem === nombreCarga || nItem === nombreCarga;
  }).length;

  return duplicados <= 1;
}

function esEstadoEnRuta(estado?: string): boolean {
  const limpio = normalizarTexto(estado).replace(/\s+/g, '_');
  return limpio.includes('ruta') || limpio.includes('salio') || limpio.includes('transito');
}

function esEstadoCargando(estado?: string): boolean {
  const limpio = normalizarTexto(estado).replace(/\s+/g, '_');
  return limpio.includes('carg');
}

function esEstadoActivoOperativo(estado?: string): boolean {
  return esEstadoEnRuta(estado) || esEstadoCargando(estado);
}

function estadoVigenciaFecha(fechaIso?: string | null): {
  etiqueta: string;
  clase: string;
} {
  if (!fechaIso) {
    return {
      etiqueta: 'Sin fecha',
      clase: 'bg-slate-800/80 text-slate-400 border-slate-700',
    };
  }
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(`${fechaIso}T00:00:00`);
  const diffDias = Math.ceil((target.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDias < 0) {
    return {
      etiqueta: `Vencido (${fechaIso})`,
      clase: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    };
  }
  if (diffDias <= 30) {
    return {
      etiqueta: `Vence en ${diffDias}d (${fechaIso})`,
      clase: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    };
  }
  return {
    etiqueta: fechaIso,
    clase: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  };
}

function escaparCsv(valor: unknown): string {
  const txt = String(valor ?? '');
  if (/[",\n\r]/.test(txt)) {
    return `"${txt.replace(/"/g, '""')}"`;
  }
  return txt;
}

function MonitorFlotaContenido() {
  const tema = useTemaApp();
  const esOscuro = tema === 'dark';
  const { perfil } = useAuth();

  const [unidades, setUnidades] = useState<UnidadExt[]>([]);
  const [choferes, setChoferes] = useState<ChoferExt[]>([]);
  const [correosPorChoferId, setCorreosPorChoferId] = useState<Record<string, string>>({});
  const [cargasOperativas, setCargasOperativas] = useState<CargaEstadoDoc[]>([]);
  const [hoyIso, setHoyIso] = useState<string>('');
  const [tab, setTab] = useState<'unidades' | 'choferes'>('unidades');
  const [busqueda, setBusqueda] = useState<string>('');
  const [originUrl, setOriginUrl] = useState<string>('');
  const [unidadQr, setUnidadQr] = useState<UnidadExt | null>(null);
  const [imagenAmpliada, setImagenAmpliada] = useState<{
    titulo: string;
    src: string;
  } | null>(null);

  const puedeDescargar = useMemo(() => {
    if (!perfil) return false;
    if (perfil.rolBase === 'sistemas' || perfil.rolBase === 'admin') return true;
    const pExt = perfil as typeof perfil & {
      puedeDescargar?: boolean;
      descargas?: string[];
    };
    if (pExt.puedeDescargar === true) return true;
    if (Array.isArray(pExt.descargas) && pExt.descargas.includes('monitor_flota')) {
      return true;
    }
    return false;
  }, [perfil]);

  useEffect(() => {
    if (!imagenAmpliada) return;
    const alPresionarTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setImagenAmpliada(null);
    };
    window.addEventListener('keydown', alPresionarTecla);
    return () => window.removeEventListener('keydown', alPresionarTecla);
  }, [imagenAmpliada]);

  useEffect(() => {
    setOriginUrl(window.location.origin);
    setHoyIso(new Date().toLocaleDateString('en-CA'));

    const qU = query(collection(db, coleccion('unidades')), where('activo', '==', true));
    const qC = query(collection(db, coleccion('choferes')), where('activo', '==', true));
    const qCr = collection(db, coleccion('cargas'));
    const qUsr = collection(db, coleccionUsuarios());

    const unsubU = onSnapshot(qU, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as UnidadExt));
      list.sort((a, b) => obtenerTituloUnidad(a).localeCompare(obtenerTituloUnidad(b)));
      setUnidades(list);
    });

    const unsubC = onSnapshot(qC, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChoferExt));
      list.sort((a, b) => a.nombre.localeCompare(b.nombre));
      setChoferes(list);
    });

    const unsubCr = onSnapshot(qCr, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as CargaEstadoDoc));
      setCargasOperativas(list);
    });

    const unsubUsr = onSnapshot(qUsr, (snap) => {
      const mapa: Record<string, string> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as { choferId?: string | null; correo?: string };
        if (data.choferId && data.correo) {
          mapa[data.choferId] = data.correo.trim().toLowerCase();
        }
      });
      setCorreosPorChoferId(mapa);
    });

    return () => {
      unsubU();
      unsubC();
      unsubCr();
      unsubUsr();
    };
  }, []);

  const cargasHoyActivas = useMemo(() => {
    return cargasOperativas.filter((cg) => {
      const fechaDoc = cg.fechaOperacion || cg.fechaIso;
      if (hoyIso && fechaDoc && fechaDoc !== hoyIso) return false;
      return esEstadoActivoOperativo(cg.estado);
    });
  }, [cargasOperativas, hoyIso]);

  const estadoOperativoPorUnidad = useMemo(() => {
    const mapa = new Map<
      string,
      { enRuta: boolean; cargando: boolean; chofer?: string; destino?: string }
    >();

    unidades.forEach((u) => {
      const cargaActiva = cargasHoyActivas.find((cg) => cargaCorrespondeAUnidad(cg, u, unidades));
      if (!cargaActiva) {
        mapa.set(u.id, { enRuta: false, cargando: false });
        return;
      }
      const enRuta = esEstadoEnRuta(cargaActiva.estado);
      const cargando = !enRuta && esEstadoCargando(cargaActiva.estado);
      mapa.set(u.id, {
        enRuta,
        cargando,
        chofer: cargaActiva.choferNombre || cargaActiva.chofer,
        destino: cargaActiva.destino,
      });
    });

    return mapa;
  }, [unidades, cargasHoyActivas]);

  const estadoOperativoPorChofer = useMemo(() => {
    const mapa = new Map<
      string,
      { ocupado: boolean; tipo: 'En ruta' | 'Cargando'; detalle?: string }
    >();

    choferes.forEach((ch) => {
      const cargasDelChofer = cargasHoyActivas.filter((cg) => coincideChoferEstricto(cg, ch));
      if (cargasDelChofer.length === 0) return;

      const cargaPrincipal =
        cargasDelChofer.find((cg) => esEstadoEnRuta(cg.estado)) || cargasDelChofer[0];
      const enRuta = esEstadoEnRuta(cargaPrincipal.estado);
      const unidadObj = cargaPrincipal.unidadId
        ? unidades.find((u) => u.id === cargaPrincipal.unidadId)
        : undefined;
      const unidadTxt = unidadObj
        ? obtenerTituloUnidad(unidadObj)
        : cargaPrincipal.unidadNombre || cargaPrincipal.unidad;
      const destinoTxt = cargaPrincipal.destino;
      const avisoDoble =
        cargasDelChofer.length > 1 ? ` (${cargasDelChofer.length} rutas activas)` : '';

      mapa.set(ch.id, {
        ocupado: true,
        tipo: enRuta ? 'En ruta' : 'Cargando',
        detalle:
          [unidadTxt, destinoTxt ? `Destino: ${destinoTxt}` : ''].filter(Boolean).join(' • ') +
          avisoDoble,
      });
    });

    return mapa;
  }, [choferes, cargasHoyActivas, unidades]);

  const unidadesFiltradas = useMemo(() => {
    const q = normalizarTexto(busqueda);
    if (!q) return unidades;
    return unidades.filter((u) => {
      const choferBase = choferes.find((c) => c.id === u.choferDefaultId)?.nombre || '';
      const op = estadoOperativoPorUnidad.get(u.id);
      return normalizarTexto(
        [
          obtenerTituloUnidad(u),
          u.nombre,
          u.marca,
          u.modelo,
          u.anio,
          u.placas,
          u.marcaModelo,
          u.tipo,
          u.serie,
          u.aseguradora,
          choferBase,
          op?.chofer,
          op?.destino,
        ].join(' ')
      ).includes(q);
    });
  }, [unidades, choferes, estadoOperativoPorUnidad, busqueda]);

  const choferesFiltrados = useMemo(() => {
    const q = normalizarTexto(busqueda);
    if (!q) return choferes;
    return choferes.filter((c) => {
      const unidadObjBase = unidades.find((u) => u.id === c.unidadAsignadaId);
      const unidadBase = unidadObjBase ? obtenerTituloUnidad(unidadObjBase) : '';
      const op = estadoOperativoPorChofer.get(c.id);
      const correo = c.correo || correosPorChoferId[c.id] || '';
      return normalizarTexto(
        [
          c.nombre,
          c.telefono,
          correo,
          c.licenciaNumero,
          c.ineFolio,
          unidadBase,
          op?.detalle,
        ].join(' ')
      ).includes(q);
    });
  }, [choferes, unidades, estadoOperativoPorChofer, correosPorChoferId, busqueda]);

  const unidadesEnRutaCount = useMemo(
    () => unidades.filter((u) => estadoOperativoPorUnidad.get(u.id)?.enRuta).length,
    [unidades, estadoOperativoPorUnidad]
  );

  const choferesOcupadosCount = useMemo(
    () => choferes.filter((c) => estadoOperativoPorChofer.get(c.id)?.ocupado).length,
    [choferes, estadoOperativoPorChofer]
  );

  const handleDescargarCsv = () => {
    if (!puedeDescargar) return;

    const fecha = hoyIso || new Date().toLocaleDateString('en-CA');
    let filas: string[][] = [];
    const nombreArchivo = `monitor-${tab}-${fecha}.csv`;

    if (tab === 'unidades') {
      filas = [
        [
          'Unidad',
          'Año',
          'Tipo / Modelo',
          'Placas',
          'Serie / VIN',
          'Estado Operativo',
          'Chofer en Ruta',
          'Destino',
          'Chofer Base',
          'Aseguradora',
          'Poliza',
          'Vence Seguro',
          'Folio Tarjeta',
          'Vence Tarjeta',
        ],
        ...unidadesFiltradas.map((u) => {
          const op = estadoOperativoPorUnidad.get(u.id);
          const estadoTxt = op?.enRuta ? 'EN RUTA' : op?.cargando ? 'CARGANDO' : 'DISPONIBLE';
          const choferBase = choferes.find((c) => c.id === u.choferDefaultId)?.nombre || '';
          return [
            obtenerTituloUnidad(u),
            u.anio ? String(u.anio) : '',
            u.tipo || u.marcaModelo || '',
            u.placas || '',
            u.serie || '',
            estadoTxt,
            op?.chofer || '',
            op?.destino || '',
            choferBase,
            u.aseguradora || '',
            u.poliza || '',
            u.seguroVence || '',
            u.tarjetaFolio || '',
            u.tarjetaVence || '',
          ];
        }),
      ];
    } else {
      filas = [
        [
          'Chofer',
          'Estado Operativo',
          'Detalle Operativo',
          'Telefono',
          'Correo',
          'Unidad Base',
          'Licencia',
          'Tipo Licencia',
          'Vence Licencia',
          'Folio INE',
        ],
        ...choferesFiltrados.map((c) => {
          const op = estadoOperativoPorChofer.get(c.id);
          const unidadObjBase = unidades.find((u) => u.id === c.unidadAsignadaId);
          const unidadBase = unidadObjBase ? obtenerTituloUnidad(unidadObjBase) : '';
          const correo = c.correo || correosPorChoferId[c.id] || '';
          return [
            c.nombre,
            op?.ocupado ? op.tipo.toUpperCase() : 'DISPONIBLE',
            op?.detalle || '',
            c.telefono || '',
            correo,
            unidadBase,
            c.licenciaNumero || '',
            c.licenciaTipo || '',
            c.licenciaVence || '',
            c.ineFolio || '',
          ];
        }),
      ];
    }

    const csv = '\uFEFF' + filas.map((r) => r.map(escaparCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nombreArchivo;
    link.click();
    URL.revokeObjectURL(url);
  };

  const claseTarjeta = esOscuro
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900 shadow-sm';

  const claseCampo = esOscuro
    ? 'w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white outline-none focus:border-amber-500'
    : 'w-full rounded-xl bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500';

  const tituloUnidadQr = unidadQr ? obtenerTituloUnidad(unidadQr) : '';
  const urlQrUnidad = unidadQr ? `${originUrl}/chofer?unidad=${unidadQr.id}` : '';
  const imgQrApi = urlQrUnidad
    ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=10&data=${encodeURIComponent(
        urlQrUnidad
      )}`
    : '';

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
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold truncate">
                Monitor de Unidades y Choferes
              </h1>
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/30">
                Solo consulta
              </span>
            </div>
            <p className={`text-xs truncate ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
              Seguimiento operativo en tiempo real sin edición de registros
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {puedeDescargar ? (
            <button
              type="button"
              onClick={handleDescargarCsv}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-2 rounded-xl inline-flex items-center gap-1.5 shadow transition"
            >
              <Download className="w-4 h-4" />
              <span>Descargar {tab === 'unidades' ? 'Unidades' : 'Choferes'}</span>
            </button>
          ) : (
            <span
              title="Tu perfil no tiene permiso para descargar registros"
              className={`font-bold text-xs px-3 py-2 rounded-xl border inline-flex items-center gap-1.5 opacity-65 ${
                esOscuro
                  ? 'bg-slate-900 border-slate-800 text-slate-400'
                  : 'bg-slate-100 border-slate-300 text-slate-500'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Sin permiso de descarga</span>
            </span>
          )}
          <BarraSesionModulo />
          <BotonTema />
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 space-y-5">
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className={`border rounded-2xl p-4 flex items-center justify-between ${claseTarjeta}`}>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Unidades Activas
              </p>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className="text-2xl font-extrabold">{unidades.length}</span>
                <span className="text-xs font-bold text-emerald-400">
                  ({unidadesEnRutaCount} en ruta)
                </span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <Truck className="w-5 h-5" />
            </div>
          </div>

          <div className={`border rounded-2xl p-4 flex items-center justify-between ${claseTarjeta}`}>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Choferes en Operación
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-extrabold text-emerald-400">
                  {choferesOcupadosCount}
                </span>
                <span className="text-xs text-slate-400">de {choferes.length} activos</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400">
              <Users className="w-5 h-5" />
            </div>
          </div>

          <div className={`border rounded-2xl p-4 flex items-center justify-between ${claseTarjeta}`}>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Modo de Acceso
              </p>
              <p className="text-sm font-extrabold text-sky-400 mt-1">
                Consulta en vivo • {puedeDescargar ? 'Descarga habilitada' : 'Solo lectura'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('unidades')}
              className={`px-4 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-2 transition ${
                tab === 'unidades'
                  ? 'bg-amber-600 text-white border-amber-500 shadow'
                  : claseTarjeta
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>Unidades ({unidadesFiltradas.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('choferes')}
              className={`px-4 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-2 transition ${
                tab === 'choferes'
                  ? 'bg-amber-600 text-white border-amber-500 shadow'
                  : claseTarjeta
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Choferes ({choferesFiltrados.length})</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder={
                tab === 'unidades'
                  ? 'Buscar unidad, año, placa, chofer o destino...'
                  : 'Buscar chofer, licencia o unidad...'
              }
              className={`${claseCampo} pl-9`}
            />
          </div>
        </div>

        {tab === 'unidades' && (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {unidadesFiltradas.map((u) => {
              const tituloUnidad = obtenerTituloUnidad(u);
              const infoOperativa = estadoOperativoPorUnidad.get(u.id);
              const estaEnRuta = Boolean(infoOperativa?.enRuta);
              const estaCargando = Boolean(infoOperativa?.cargando);
              const choferBase = choferes.find((c) => c.id === u.choferDefaultId);
              const vigSeguro = estadoVigenciaFecha(u.seguroVence);
              const vigTarjeta = estadoVigenciaFecha(u.tarjetaVence);

              const fotosGaleria = [
                u.fotos?.frente,
                u.fotos?.trasera,
                u.fotos?.costadoIzq,
                u.fotos?.costadoDer,
              ].filter(Boolean) as string[];

              return (
                <div
                  key={u.id}
                  className={`border rounded-2xl p-4 flex flex-col justify-between space-y-3.5 transition ${
                    estaEnRuta
                      ? esOscuro
                        ? 'bg-slate-900/95 border-emerald-500/45 shadow-[0_0_20px_rgba(16,185,129,0.08)]'
                        : 'bg-white border-emerald-400 shadow-sm'
                      : claseTarjeta
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-base font-extrabold truncate">{tituloUnidad}</h2>
                          <IndicadorEstadoUnidad enRuta={estaEnRuta} cargando={estaCargando} />
                        </div>
                        <p
                          className={`text-xs mt-0.5 ${
                            esOscuro ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {u.tipo || 'Tipo sin especificar'}
                          {u.anio ? ` • Año ${u.anio}` : ''}
                        </p>
                        {(estaEnRuta || estaCargando) && infoOperativa && (
                          <p className="text-[11px] font-semibold text-emerald-400 mt-1 truncate">
                            {infoOperativa.chofer ? `Operador: ${infoOperativa.chofer}` : ''}
                            {infoOperativa.destino ? ` • Destino: ${infoOperativa.destino}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    {fotosGaleria.length > 0 ? (
                      <div className="grid grid-cols-4 gap-1.5">
                        {fotosGaleria.slice(0, 4).map((src, idx) => (
                          <img
                            key={idx}
                            src={src}
                            alt={`${tituloUnidad} vista ${idx + 1}`}
                            onClick={() =>
                              setImagenAmpliada({
                                titulo: `${tituloUnidad} — Vista ${idx + 1}`,
                                src,
                              })
                            }
                            className="w-full h-14 object-cover rounded-lg border border-slate-700/60 cursor-zoom-in hover:opacity-90 transition"
                          />
                        ))}
                      </div>
                    ) : (
                      <div
                        className={`rounded-xl border border-dashed px-3 py-2 text-center text-xs flex items-center justify-center gap-1.5 ${
                          esOscuro
                            ? 'border-slate-800 bg-slate-950/50 text-slate-400'
                            : 'border-slate-300 bg-slate-50 text-slate-500'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        <span>Sin fotos registradas</span>
                      </div>
                    )}

                    <div
                      className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                        esOscuro
                          ? 'bg-slate-950/80 border-slate-800'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex justify-between gap-2">
                        <span className={esOscuro ? 'text-slate-400' : 'text-slate-500'}>
                          Placas:
                        </span>
                        <span className="font-bold">{u.placas || 'Sin registrar'}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className={esOscuro ? 'text-slate-400' : 'text-slate-500'}>
                          Serie / VIN:
                        </span>
                        <span className="font-bold truncate max-w-[170px]">
                          {u.serie || 'Sin registrar'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className={esOscuro ? 'text-slate-400' : 'text-slate-500'}>
                          Chofer base:
                        </span>
                        <span className="font-bold">
                          {choferBase ? choferBase.nombre : 'Sin asignar'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sky-400 font-semibold truncate">
                          <Shield className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Seguro ({u.aseguradora || 'Sin aseguradora'}):
                          </span>
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${vigSeguro.clase}`}
                        >
                          {vigSeguro.etiqueta}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-slate-300 font-semibold truncate">
                          <FileText className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                          <span className="truncate">
                            Tarjeta ({u.tarjetaFolio || 'Sin folio'}):
                          </span>
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${vigTarjeta.clase}`}
                        >
                          {vigTarjeta.etiqueta}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setUnidadQr(u)}
                      className="py-2 px-3 rounded-xl text-xs font-bold border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 inline-flex items-center gap-1.5 transition"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>Ver QR</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {tab === 'choferes' && (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {choferesFiltrados.map((c) => {
              const infoOcupado = estadoOperativoPorChofer.get(c.id);
              const estaOcupado = Boolean(infoOcupado?.ocupado);
              const unidadBase = unidades.find((u) => u.id === c.unidadAsignadaId);
              const vigLicencia = estadoVigenciaFecha(c.licenciaVence);
              const correoMostrado = c.correo || correosPorChoferId[c.id] || '';

              return (
                <div
                  key={c.id}
                  className={`border rounded-2xl p-4 flex flex-col justify-between space-y-3.5 transition ${
                    estaOcupado
                      ? esOscuro
                        ? 'bg-slate-900/95 border-emerald-500/45 shadow-[0_0_20px_rgba(16,185,129,0.08)]'
                        : 'bg-white border-emerald-400 shadow-sm'
                      : claseTarjeta
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {c.fotoPerfil ? (
                          <img
                            src={c.fotoPerfil}
                            alt={c.nombre}
                            onClick={() =>
                              setImagenAmpliada({
                                titulo: `Foto perfil — ${c.nombre}`,
                                src: c.fotoPerfil!,
                              })
                            }
                            className="w-11 h-11 rounded-full object-cover border-2 border-amber-500 shrink-0 cursor-zoom-in hover:opacity-90 transition"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-sm text-amber-400 shrink-0">
                            {c.nombre.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base font-extrabold truncate">{c.nombre}</h2>
                            <IndicadorEstadoChofer
                              ocupado={estaOcupado}
                              etiquetaOcupado={infoOcupado?.tipo || 'Ocupado'}
                            />
                          </div>
                          <p className="text-xs text-slate-400 truncate mt-0.5">
                            {correoMostrado || c.telefono || 'Sin correo ni teléfono'}
                          </p>
                          {estaOcupado && infoOcupado?.detalle && (
                            <p className="text-[11px] font-semibold text-emerald-400 mt-1 truncate">
                              {infoOcupado.detalle}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                        esOscuro
                          ? 'bg-slate-950/80 border-slate-800'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Unidad base:</span>
                        <span className="font-bold">
                          {unidadBase ? obtenerTituloUnidad(unidadBase) : 'Sin asignar'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Licencia:</span>
                        <span className="font-bold">
                          {c.licenciaNumero || 'Sin registrar'}{' '}
                          {c.licenciaTipo ? `(${c.licenciaTipo})` : ''}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">INE:</span>
                        <span className="font-bold">{c.ineFolio || 'Sin registrar'}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400 font-semibold">Vigencia licencia:</span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${vigLicencia.clase}`}
                      >
                        {vigLicencia.etiqueta}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </main>

      {unidadQr && (
        <div
          onClick={() => setUnidadQr(null)}
          className="fixed inset-0 z-40 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-sm w-full overflow-hidden shadow-2xl text-slate-100"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">QR de Unidad</h3>
                <p className="text-xs text-amber-400 font-semibold">{tituloUnidadQr}</p>
              </div>
              <button
                type="button"
                onClick={() => setUnidadQr(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 flex flex-col items-center text-center space-y-4">
              <div className="bg-white p-3 rounded-2xl shadow">
                <img
                  src={imgQrApi}
                  alt={`QR ${tituloUnidadQr}`}
                  className="w-56 h-56 object-contain"
                />
              </div>
              <p className="text-xs text-slate-400">
                Enlace de acceso: <span className="text-slate-200 break-all">{urlQrUnidad}</span>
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

export default function MonitorFlotaPage() {
  return (
    <ProteccionModulo moduloRequerido="monitor_flota">
      <MonitorFlotaContenido />
    </ProteccionModulo>
  );
}