'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  db,
  coleccion,
  Unidad,
  Chofer,
  obtenerTituloUnidad,
} from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import BarraSesionModulo from '@/components/BarraSesionModulo';
import {
  Home,
  Wrench,
  Fuel,
  Flag,
  Sparkles,
  Calendar,
  Truck,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  Camera,
  X,
  Download,
  ShieldAlert,
  Image as ImageIcon,
} from 'lucide-react';

interface ReporteFlotaDoc {
  id: string;
  tipo?: string;
  tipoReporte?: string;
  unidadId?: string;
  unidadNombre?: string;
  unidadModelo?: string;
  unidadAnio?: string | number | null;
  choferId?: string;
  choferNombre?: string;
  fechaIso?: string;
  fechaOperacion?: string;
  horaTexto?: string;
  creadoEn?: string;

  // Revisión salida
  nivelCombustible?: string;
  aceite?: string;
  anticongelante?: string;
  llantas?: string;
  limpieza?: string;
  kilometraje?: number | null;
  observaciones?: string;
  fotoTableroSalida?: string;

  // Gasolina
  litros?: number | null;
  monto?: number | null;
  nivelCombustibleDespues?: string;
  notas?: string;
  fotoTicket?: string;
  ticketImagen?: string;

  // Cierre día
  kilometrajeFinal?: number | null;
  kilometrajeInicial?: number | null;
  kmRecorridos?: number | null;
  tieneGolpeODano?: boolean;
  descripcionDano?: string;
  fotoDano?: string;
  fotoTableroCierre?: string;

  // Evidencia de limpieza / lavado
  fotoLimpieza?: string;
  comentarioLimpieza?: string;
  estadoLavado?: string;
}

type PestanaAuditoria = 'revisiones' | 'gasolina' | 'cierres' | 'limpieza';

function obtenerFechaHoyIso(): string {
  return new Date().toLocaleDateString('en-CA');
}

function normalizarTipo(r: ReporteFlotaDoc): string {
  return (r.tipo || r.tipoReporte || '').trim().toUpperCase();
}

function badgeNivel(valor?: string) {
  const v = (valor || '').toUpperCase();
  if (v === 'OK') {
    return (
      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
        OK
      </span>
    );
  }
  if (v === 'BAJO') {
    return (
      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
        BAJO
      </span>
    );
  }
  if (v === 'ATENCION') {
    return (
      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
        ATENCIÓN
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-800 text-slate-300">
      {valor || '---'}
    </span>
  );
}

export default function ReportesFlotaPage() {
  const { user, perfil, cargando, tieneAcceso } = useAuth();

  const [fechaHoy, setFechaHoy] = useState<string>('');
  const [fechaConsulta, setFechaConsulta] = useState<string>('');
  const [unidadFiltro, setUnidadFiltro] = useState<string>('');
  const [choferFiltro, setChoferFiltro] = useState<string>('');
  const [pestana, setPestana] = useState<PestanaAuditoria>('revisiones');

  const [reportes, setReportes] = useState<ReporteFlotaDoc[]>([]);
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [choferes, setChoferes] = useState<Chofer[]>([]);

  const [fotoModal, setFotoModal] = useState<{
    titulo: string;
    subtitulo: string;
    src: string;
  } | null>(null);

  useEffect(() => {
    const hoy = obtenerFechaHoyIso();
    setFechaHoy(hoy);
    setFechaConsulta(hoy);
  }, []);

  const autorizado = useMemo(() => {
    if (!perfil || !perfil.activo) return false;
    return (
      perfil.rolBase === 'sistemas' ||
      perfil.rolBase === 'admin' ||
      tieneAcceso('reportes_flota') ||
      tieneAcceso('flota')
    );
  }, [perfil, tieneAcceso]);

  useEffect(() => {
    const unsubU = onSnapshot(collection(db, coleccion('unidades')), (snap) => {
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Unidad));
      lista.sort((a, b) => obtenerTituloUnidad(a).localeCompare(obtenerTituloUnidad(b)));
      setUnidades(lista);
    });

    const unsubC = onSnapshot(collection(db, coleccion('choferes')), (snap) => {
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Chofer));
      lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
      setChoferes(lista);
    });

    return () => {
      unsubU();
      unsubC();
    };
  }, []);

  useEffect(() => {
    if (!fechaConsulta || !autorizado) return;

    const q = query(
      collection(db, coleccion('reportes_flota')),
      where('fechaIso', '==', fechaConsulta)
    );

    const unsub = onSnapshot(q, (snap) => {
      const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ReporteFlotaDoc));
      lista.sort((a, b) => (b.creadoEn || '').localeCompare(a.creadoEn || ''));
      setReportes(lista);
    });

    return () => unsub();
  }, [fechaConsulta, autorizado]);

  useEffect(() => {
    if (!fotoModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFotoModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fotoModal]);

  const reportesFiltrados = useMemo(() => {
    return reportes.filter((r) => {
      if (unidadFiltro && r.unidadId !== unidadFiltro) return false;
      if (choferFiltro && r.choferId !== choferFiltro) return false;
      return true;
    });
  }, [reportes, unidadFiltro, choferFiltro]);

  const revisiones = useMemo(
    () => reportesFiltrados.filter((r) => normalizarTipo(r) === 'REVISION_SALIDA'),
    [reportesFiltrados]
  );

  const cargasGasolina = useMemo(
    () =>
      reportesFiltrados.filter((r) =>
        ['CARGA_GASOLINA', 'GASOLINA'].includes(normalizarTipo(r))
      ),
    [reportesFiltrados]
  );

  const cierresDia = useMemo(
    () => reportesFiltrados.filter((r) => normalizarTipo(r) === 'CIERRE_DIA'),
    [reportesFiltrados]
  );

  const evidenciasLimpieza = useMemo(
    () =>
      reportesFiltrados.filter((r) =>
        ['EVIDENCIA_LIMPIEZA', 'LIMPIEZA_UNIDAD'].includes(normalizarTipo(r))
      ),
    [reportesFiltrados]
  );

  const totalLitrosDia = useMemo(
    () => cargasGasolina.reduce((acc, item) => acc + (Number(item.litros) || 0), 0),
    [cargasGasolina]
  );

  const totalMontoGasolinaDia = useMemo(
    () => cargasGasolina.reduce((acc, item) => acc + (Number(item.monto) || 0), 0),
    [cargasGasolina]
  );

  const descargarCsvDia = () => {
    const encabezados = [
      'Fecha',
      'Hora',
      'Tipo',
      'Unidad',
      'Chofer',
      'Combustible',
      'Aceite',
      'Anticongelante',
      'Llantas',
      'Limpieza',
      'Km Inicial',
      'Km Final',
      'Km Recorridos',
      'Litros',
      'Monto MXN',
      'Nivel Despues Carga',
      'Golpe o Dano',
      'Observaciones / Notas',
    ];

    const escapar = (v: unknown) => {
      const txt = String(v ?? '').replace(/"/g, '""');
      return `"${txt}"`;
    };

    const filas = reportesFiltrados.map((r) => [
      r.fechaIso || fechaConsulta,
      r.horaTexto || '',
      normalizarTipo(r),
      r.unidadNombre || '',
      r.choferNombre || '',
      r.nivelCombustible || '',
      r.aceite || '',
      r.anticongelante || '',
      r.llantas || '',
      r.limpieza || r.estadoLavado || '',
      r.kilometraje ?? r.kilometrajeInicial ?? '',
      r.kilometrajeFinal ?? '',
      r.kmRecorridos ?? '',
      r.litros ?? '',
      r.monto ?? '',
      r.nivelCombustibleDespues || '',
      r.tieneGolpeODano ? `SI: ${r.descripcionDano || ''}` : 'NO',
      r.observaciones || r.notas || r.comentarioLimpieza || '',
    ]);

    const contenido =
      '\uFEFF' +
      [encabezados.map(escapar).join(','), ...filas.map((f) => f.map(escapar).join(','))].join(
        '\n'
      );

    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditoria-flota-${fechaConsulta}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (cargando) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
        Verificando permisos de auditoría...
      </div>
    );
  }

  if (!user || !autorizado) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="text-lg font-bold">Acceso restringido</h1>
          <p className="text-xs text-slate-400">
            Este módulo está habilitado únicamente para Administración de Vehículos y Sistemas.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold"
          >
            <Home className="w-4 h-4" />
            Volver al inicio
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-12">
      <header className="bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-4 sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            title="Volver al menú principal"
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 p-2.5 rounded-xl text-slate-200 transition shrink-0"
          >
            <Home className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-extrabold tracking-tight truncate">
              Auditoría Diaria de Unidades y Choferes
            </h1>
            <p className="text-xs text-slate-400 truncate">
              Niveles de salida, tickets de gasolina, cierres de jornada y evidencia de limpieza
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={descargarCsvDia}
            disabled={reportesFiltrados.length === 0}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition"
          >
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>
          <BarraSesionModulo />
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Filtros */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              Fecha de revisión
            </label>
            <div className="flex gap-1.5">
              <input
                type="date"
                value={fechaConsulta}
                onChange={(e) => setFechaConsulta(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
              />
              {fechaHoy && fechaConsulta && fechaConsulta !== fechaHoy && (
                <button
                  type="button"
                  onClick={() => setFechaConsulta(fechaHoy)}
                  className="px-2.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shrink-0"
                >
                  Hoy
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1">
              <Truck className="w-3.5 h-3.5 text-sky-400" />
              Filtrar por Unidad
            </label>
            <select
              value={unidadFiltro}
              onChange={(e) => setUnidadFiltro(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
            >
              <option value="">Todas las unidades ({unidades.length})</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {obtenerTituloUnidad(u)} {u.placas ? `(${u.placas})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              Filtrar por Chofer
            </label>
            <select
              value={choferFiltro}
              onChange={(e) => setChoferFiltro(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
            >
              <option value="">Todos los choferes ({choferes.length})</option>
              {choferes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2 text-xs flex items-center justify-between">
            <div>
              <p className="text-slate-400 text-[11px]">Gasolina del día</p>
              <p className="font-extrabold text-amber-400">
                {totalLitrosDia.toFixed(2)} L • ${totalMontoGasolinaDia.toFixed(2)}
              </p>
            </div>
            {(unidadFiltro || choferFiltro) && (
              <button
                type="button"
                onClick={() => {
                  setUnidadFiltro('');
                  setChoferFiltro('');
                }}
                className="text-[11px] font-bold text-slate-400 hover:text-white underline"
              >
                Limpiar
              </button>
            )}
          </div>
        </section>

        {/* Navegación por categorías */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setPestana('revisiones')}
            className={`p-3.5 rounded-2xl border text-left transition flex items-center justify-between gap-2 ${
              pestana === 'revisiones'
                ? 'bg-amber-600/20 border-amber-500 text-white'
                : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Wrench className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">Salidas y Niveles</p>
                <p className="text-[11px] text-slate-400 truncate">Aceite, km y tablero</p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {revisiones.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPestana('gasolina')}
            className={`p-3.5 rounded-2xl border text-left transition flex items-center justify-between gap-2 ${
              pestana === 'gasolina'
                ? 'bg-emerald-600/20 border-emerald-500 text-white'
                : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Fuel className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">Gasolina y Tickets</p>
                <p className="text-[11px] text-slate-400 truncate">Litros, monto y nivel</p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              {cargasGasolina.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPestana('cierres')}
            className={`p-3.5 rounded-2xl border text-left transition flex items-center justify-between gap-2 ${
              pestana === 'cierres'
                ? 'bg-rose-600/20 border-rose-500 text-white'
                : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Flag className="w-5 h-5 text-rose-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">Cierres de Día</p>
                <p className="text-[11px] text-slate-400 truncate">Entrega, daños y tablero</p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/30">
              {cierresDia.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPestana('limpieza')}
            className={`p-3.5 rounded-2xl border text-left transition flex items-center justify-between gap-2 ${
              pestana === 'limpieza'
                ? 'bg-sky-600/20 border-sky-500 text-white'
                : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-5 h-5 text-sky-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">Evidencia Lavado</p>
                <p className="text-[11px] text-slate-400 truncate">Fotos en vivo de limpieza</p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-sky-500/20 text-sky-300 border border-sky-500/30">
              {evidenciasLimpieza.length}
            </span>
          </button>
        </section>

        {/* PESTAÑA 1: REVISIONES DE SALIDA Y NIVELES */}
        {pestana === 'revisiones' && (
          <section className="space-y-3">
            {revisiones.length === 0 ? (
              <div className="bg-slate-900/70 border border-dashed border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
                No hay revisiones de niveles registradas en esta fecha.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {revisiones.map((rev) => {
                  const tieneAlerta =
                    rev.aceite === 'BAJO' ||
                    rev.aceite === 'ATENCION' ||
                    rev.anticongelante === 'BAJO' ||
                    rev.anticongelante === 'ATENCION' ||
                    rev.llantas === 'BAJO' ||
                    rev.llantas === 'ATENCION';

                  return (
                    <div
                      key={rev.id}
                      className={`bg-slate-900 border rounded-2xl p-4 space-y-3.5 ${
                        tieneAlerta ? 'border-amber-500/50' : 'border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-extrabold text-base text-white">
                              {rev.unidadNombre || 'Unidad'}
                            </h3>
                            {tieneAlerta && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                <AlertTriangle className="w-3 h-3" /> Revisar nivel
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400">
                            Chofer: <strong className="text-slate-200">{rev.choferNombre}</strong> •
                            Hora: <strong className="text-slate-200">{rev.horaTexto || '--:--'}</strong>
                          </p>
                        </div>

                        <div className="text-right text-xs shrink-0">
                          <span className="block text-[11px] text-slate-400">Km inicial</span>
                          <span className="font-extrabold text-amber-400">
                            {rev.kilometraje !== null && rev.kilometraje !== undefined
                              ? `${rev.kilometraje.toLocaleString('es-MX')} km`
                              : '---'}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-xs">
                        <div>
                          <span className="block text-[10px] text-slate-400">Combustible</span>
                          <strong className="text-white">{rev.nivelCombustible || '---'}</strong>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-400">Aceite</span>
                          {badgeNivel(rev.aceite)}
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-400">Anticongelante</span>
                          {badgeNivel(rev.anticongelante)}
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-400">Llantas</span>
                          {badgeNivel(rev.llantas)}
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-400">Limpieza</span>
                          {badgeNivel(rev.limpieza)}
                        </div>
                      </div>

                      {rev.observaciones && (
                        <p className="text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-300">
                          <span className="text-slate-400 font-semibold">Obs:</span> {rev.observaciones}
                        </p>
                      )}

                      <div className="pt-1">
                        {rev.fotoTableroSalida ? (
                          <button
                            type="button"
                            onClick={() =>
                              setFotoModal({
                                titulo: `Tablero de Salida — ${rev.unidadNombre || 'Unidad'}`,
                                subtitulo: `${rev.choferNombre || ''} • ${rev.horaTexto || ''} • Km: ${rev.kilometraje ?? '---'}`,
                                src: rev.fotoTableroSalida!,
                              })
                            }
                            className="w-full flex items-center justify-between gap-3 bg-slate-950 hover:bg-slate-800/80 border border-slate-700 rounded-xl p-2.5 transition text-left"
                          >
                            <div className="flex items-center gap-2.5">
                              <img
                                src={rev.fotoTableroSalida}
                                alt="Tablero salida"
                                className="w-12 h-12 rounded-lg object-cover border border-slate-700"
                              />
                              <div>
                                <p className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                                  <Camera className="w-3.5 h-3.5" /> Foto de tablero al salir
                                </p>
                                <p className="text-[11px] text-slate-400">Clic para ampliar evidencia</p>
                              </div>
                            </div>
                            <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        ) : (
                          <div className="text-[11px] text-slate-500 italic flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5" /> Sin foto de tablero adjunta
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* PESTAÑA 2: CARGAS DE GASOLINA Y TICKETS */}
        {pestana === 'gasolina' && (
          <section className="space-y-3">
            {cargasGasolina.length === 0 ? (
              <div className="bg-slate-900/70 border border-dashed border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
                No hay cargas de gasolina registradas en esta fecha.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cargasGasolina.map((gas) => {
                  const imgTicket = gas.fotoTicket || gas.ticketImagen;
                  return (
                    <div
                      key={gas.id}
                      className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-extrabold text-base text-white">
                            {gas.unidadNombre || 'Unidad'}
                          </h3>
                          <p className="text-xs text-slate-400">
                            Chofer: <strong className="text-slate-200">{gas.choferNombre}</strong> •
                            Hora: <strong className="text-slate-200">{gas.horaTexto || '--:--'}</strong>
                          </p>
                        </div>

                        <span className="px-2.5 py-1 rounded-xl text-xs font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {gas.litros ? `${Number(gas.litros).toFixed(2)} L` : '---'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-xs">
                        <div>
                          <span className="block text-[10px] text-slate-400">Litros</span>
                          <strong className="text-white">
                            {gas.litros !== null && gas.litros !== undefined
                              ? `${Number(gas.litros).toFixed(2)} L`
                              : '---'}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-400">Monto pagado</span>
                          <strong className="text-emerald-400">
                            {gas.monto !== null && gas.monto !== undefined
                              ? `$${Number(gas.monto).toFixed(2)}`
                              : '---'}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-400">Nivel tras carga</span>
                          <strong className="text-amber-300">
                            {gas.nivelCombustibleDespues || '---'}
                          </strong>
                        </div>
                      </div>

                      {gas.notas && (
                        <p className="text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-300">
                          <span className="text-slate-400 font-semibold">Notas:</span> {gas.notas}
                        </p>
                      )}

                      {imgTicket ? (
                        <button
                          type="button"
                          onClick={() =>
                            setFotoModal({
                              titulo: `Ticket de Gasolina — ${gas.unidadNombre || 'Unidad'}`,
                              subtitulo: `${gas.choferNombre || ''} • ${gas.litros ?? 0} L • $${gas.monto ?? 0}`,
                              src: imgTicket,
                            })
                          }
                          className="w-full flex items-center justify-between gap-3 bg-slate-950 hover:bg-slate-800/80 border border-slate-700 rounded-xl p-2.5 transition text-left"
                        >
                          <div className="flex items-center gap-2.5">
                            <img
                              src={imgTicket}
                              alt="Ticket gasolina"
                              className="w-12 h-12 rounded-lg object-cover border border-slate-700"
                            />
                            <div>
                              <p className="text-xs font-bold text-amber-400 flex items-center gap-1">
                                <Camera className="w-3.5 h-3.5" /> Ticket de carga adjunto
                              </p>
                              <p className="text-[11px] text-slate-400">Clic para verificar ticket</p>
                            </div>
                          </div>
                          <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      ) : (
                        <div className="text-[11px] text-slate-500 italic flex items-center gap-1.5">
                          <Camera className="w-3.5 h-3.5" /> Sin foto de ticket
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* PESTAÑA 3: CIERRES DE DÍA */}
        {pestana === 'cierres' && (
          <section className="space-y-3">
            {cierresDia.length === 0 ? (
              <div className="bg-slate-900/70 border border-dashed border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
                Aún no hay cierres de día registrados en esta fecha.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cierresDia.map((cierre) => (
                  <div
                    key={cierre.id}
                    className={`bg-slate-900 border rounded-2xl p-4 space-y-3.5 ${
                      cierre.tieneGolpeODano ? 'border-rose-500/60' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-extrabold text-base text-white">
                            {cierre.unidadNombre || 'Unidad'}
                          </h3>
                          {cierre.tieneGolpeODano ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">
                              <AlertTriangle className="w-3 h-3" /> Reporte de daño
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3" /> Sin daños
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400">
                          Chofer: <strong className="text-slate-200">{cierre.choferNombre}</strong> •
                          Cierre: <strong className="text-slate-200">{cierre.horaTexto || '--:--'}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-xs">
                      <div>
                        <span className="block text-[10px] text-slate-400">Gasolina entrega</span>
                        <strong className="text-white">{cierre.nivelCombustible || '---'}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400">Km final</span>
                        <strong className="text-white">
                          {cierre.kilometrajeFinal !== null && cierre.kilometrajeFinal !== undefined
                            ? `${cierre.kilometrajeFinal.toLocaleString('es-MX')} km`
                            : '---'}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400">Limpieza</span>
                        <strong
                          className={
                            cierre.limpieza === 'REQUIERE_LAVADO'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }
                        >
                          {cierre.limpieza === 'REQUIERE_LAVADO' ? 'Requiere lavado' : 'Limpia'}
                        </strong>
                      </div>
                    </div>

                    {cierre.tieneGolpeODano && (
                      <div className="bg-rose-950/30 border border-rose-500/40 rounded-xl p-3 space-y-2 text-xs">
                        <p className="text-rose-200 font-semibold">
                          Daño reportado: {cierre.descripcionDano || 'Sin descripción'}
                        </p>
                        {cierre.fotoDano && (
                          <button
                            type="button"
                            onClick={() =>
                              setFotoModal({
                                titulo: `Evidencia de Daño — ${cierre.unidadNombre || 'Unidad'}`,
                                subtitulo: cierre.descripcionDano || '',
                                src: cierre.fotoDano!,
                              })
                            }
                            className="inline-flex items-center gap-2 text-rose-300 hover:text-white font-bold underline"
                          >
                            <Camera className="w-3.5 h-3.5" /> Ver foto del golpe / daño
                          </button>
                        )}
                      </div>
                    )}

                    {cierre.fotoTableroCierre ? (
                      <button
                        type="button"
                        onClick={() =>
                          setFotoModal({
                            titulo: `Tablero de Cierre — ${cierre.unidadNombre || 'Unidad'}`,
                            subtitulo: `${cierre.choferNombre || ''} • ${cierre.horaTexto || ''} • Km final: ${cierre.kilometrajeFinal ?? '---'}`,
                            src: cierre.fotoTableroCierre!,
                          })
                        }
                        className="w-full flex items-center justify-between gap-3 bg-slate-950 hover:bg-slate-800/80 border border-slate-700 rounded-xl p-2.5 transition text-left"
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={cierre.fotoTableroCierre}
                            alt="Tablero cierre"
                            className="w-12 h-12 rounded-lg object-cover border border-slate-700"
                          />
                          <div>
                            <p className="text-xs font-bold text-rose-400 flex items-center gap-1">
                              <Camera className="w-3.5 h-3.5" /> Foto de tablero al cerrar día
                            </p>
                            <p className="text-[11px] text-slate-400">Clic para ampliar evidencia</p>
                          </div>
                        </div>
                        <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    ) : (
                      <div className="text-[11px] text-slate-500 italic flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5" /> Sin foto de tablero de cierre
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* PESTAÑA 4: EVIDENCIA DE LIMPIEZA / LAVADO */}
        {pestana === 'limpieza' && (
          <section className="space-y-3">
            {evidenciasLimpieza.length === 0 ? (
              <div className="bg-slate-900/70 border border-dashed border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
                No hay evidencias fotográficas de lavado o limpieza registradas en esta fecha.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {evidenciasLimpieza.map((ev) => (
                  <div
                    key={ev.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between"
                  >
                    {ev.fotoLimpieza ? (
                      <button
                        type="button"
                        onClick={() =>
                          setFotoModal({
                            titulo: `Evidencia de Limpieza — ${ev.unidadNombre || 'Unidad'}`,
                            subtitulo: `${ev.choferNombre || ''} • ${ev.horaTexto || ''}`,
                            src: ev.fotoLimpieza!,
                          })
                        }
                        className="relative group block w-full aspect-video bg-black overflow-hidden"
                      >
                        <img
                          src={ev.fotoLimpieza}
                          alt={`Limpieza ${ev.unidadNombre || ''}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                        <span className="absolute bottom-2 right-2 bg-slate-950/85 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg border border-slate-700 inline-flex items-center gap-1">
                          <Camera className="w-3 h-3 text-sky-400" /> Cámara en vivo
                        </span>
                      </button>
                    ) : (
                      <div className="aspect-video bg-slate-950 flex items-center justify-center text-xs text-slate-500">
                        Sin imagen
                      </div>
                    )}

                    <div className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-extrabold text-sm text-white truncate">
                          {ev.unidadNombre || 'Unidad'}
                        </h3>
                        <span className="text-[11px] font-semibold text-sky-400 shrink-0">
                          {ev.horaTexto || '--:--'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        Chofer: <strong className="text-slate-200">{ev.choferNombre}</strong>
                      </p>
                      {ev.estadoLavado && (
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                          {ev.estadoLavado === 'LAVANDO' ? 'En proceso de lavado' : 'Unidad limpia'}
                        </span>
                      )}
                      {ev.comentarioLimpieza && (
                        <p className="text-xs text-slate-300 pt-1">{ev.comentarioLimpieza}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Visor de fotografía ampliada */}
      {fotoModal && (
        <div
          onClick={() => setFotoModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl text-white"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold">{fotoModal.titulo}</h3>
                {fotoModal.subtitulo && (
                  <p className="text-xs text-slate-400">{fotoModal.subtitulo}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFotoModal(null)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg inline-flex items-center gap-1 text-xs font-bold"
              >
                <span>Cerrar</span>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-black/60 flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={fotoModal.src}
                alt={fotoModal.titulo}
                className="max-w-full max-h-[72vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}