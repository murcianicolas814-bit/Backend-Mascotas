import Cita from '../models/cita.model.js';
import Cliente from '../models/auth/cliente.model.js';
import Empleado from '../models/auth/empleado.model.js';
import Servicio from '../models/servicio.model.js';
import Sede from '../models/sede.model.js';
import { ROLES } from '../config/constant-roles.js';

const ZONA_HORARIA_OFFSET_MS = -5 * 60 * 60 * 1000;
const ANTICIPACION_MINIMA_MS = 2 * 24 * 60 * 60 * 1000;
const ESTADOS_QUE_RESERVAN_HORARIO = ['PROGRAMADA', 'CONFIRMADA', 'LLEGO', 'EN_ATENCION'];
const crearError = (message, status = 400) => Object.assign(new Error(message), { status });
const pad = (valor) => String(valor).padStart(2, '0');
const horaEnMinutos = (hora) => {
    const [horas, minutos] = hora.split(':').map(Number);
    return horas * 60 + minutos;
};

const crearHorarioPredeterminado = () => Object.fromEntries(
    Array.from({ length: 7 }, (_, dia) => [dia, { activo: true, inicio: '08:00', fin: '18:00' }])
);

export const normalizarConfiguracion = (configuracion) => ({
    estadoVet: configuracion?.estadoVet || 'disponible',
    horario: { ...crearHorarioPredeterminado(), ...(configuracion?.horario || {}) },
    almuerzo: configuracion?.almuerzo || null,
    duracion: Number(configuracion?.duracion) || 30,
    aceptaUrgencias: Boolean(configuracion?.aceptaUrgencias),
    bloqueos: Array.isArray(configuracion?.bloqueos) ? configuracion.bloqueos : []
});

const construirFechaBogota = (fecha, minutosDelDia) => {
    const hora = `${pad(Math.floor(minutosDelDia / 60))}:${pad(minutosDelDia % 60)}`;
    return new Date(`${fecha}T${hora}:00-05:00`);
};

const obtenerFechaYMinutosBogota = (valor) => {
    const fechaBogota = new Date(valor.getTime() + ZONA_HORARIA_OFFSET_MS);
    const fecha = [
        fechaBogota.getUTCFullYear(),
        pad(fechaBogota.getUTCMonth() + 1),
        pad(fechaBogota.getUTCDate())
    ].join('-');

    return {
        fecha,
        minutos: fechaBogota.getUTCHours() * 60 + fechaBogota.getUTCMinutes(),
        segundos: fechaBogota.getUTCSeconds(),
        milisegundos: fechaBogota.getUTCMilliseconds()
    };
};

const validarFecha = (fecha) => {
    if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        throw crearError('fecha debe tener el formato YYYY-MM-DD');
    }

    const [anio, mes, dia] = fecha.split('-').map(Number);
    const fechaValidada = new Date(Date.UTC(anio, mes - 1, dia));
    if (
        fechaValidada.getUTCFullYear() !== anio ||
        fechaValidada.getUTCMonth() + 1 !== mes ||
        fechaValidada.getUTCDate() !== dia
    ) {
        throw crearError('fecha no es válida');
    }
};

export const generarHorariosDisponibles = ({
    fecha,
    duracionMinutos,
    citas = [],
    ahora = Date.now(),
    configuracion,
    anticipacionMinimaMs = ANTICIPACION_MINIMA_MS
}) => {
    validarFecha(fecha);
    if (!Number.isInteger(duracionMinutos) || duracionMinutos < 1) {
        throw crearError('El servicio no tiene una duración válida configurada', 409);
    }

    const ahoraMs = ahora instanceof Date ? ahora.getTime() : Number(ahora);
    if (!Number.isFinite(ahoraMs)) {
        throw crearError('ahora debe ser una fecha válida');
    }

    const config = normalizarConfiguracion(configuracion);
    if (config.estadoVet !== 'disponible') return [];
    const dia = new Date(`${fecha}T12:00:00-05:00`).getDay();
    const turno = config.horario[dia];
    if (!turno?.activo || !turno.inicio || !turno.fin) return [];
    const aperturaMinutos = horaEnMinutos(turno.inicio);
    const cierreMinutos = horaEnMinutos(turno.fin);
    const almuerzoInicio = config.almuerzo ? horaEnMinutos(config.almuerzo.inicio) : null;
    const almuerzoFin = config.almuerzo ? horaEnMinutos(config.almuerzo.fin) : null;
    const bloqueos = config.bloqueos.filter((bloqueo) => bloqueo.fecha === fecha);
    const horarios = [];
    for (
        let minutos = aperturaMinutos;
        minutos + duracionMinutos <= cierreMinutos;
        minutos += duracionMinutos
    ) {
        const inicio = construirFechaBogota(fecha, minutos);
        const fin = new Date(inicio.getTime() + duracionMinutos * 60 * 1000);
        if (inicio.getTime() < ahoraMs + anticipacionMinimaMs) continue;
        const finMinutos = minutos + duracionMinutos;
        if (
            almuerzoInicio !== null &&
            minutos < almuerzoFin &&
            finMinutos > almuerzoInicio
        ) continue;
        if (bloqueos.some((bloqueo) =>
            minutos < horaEnMinutos(bloqueo.fin) &&
            finMinutos > horaEnMinutos(bloqueo.inicio)
        )) continue;

        const ocupado = citas.some((cita) => {
            const inicioCita = new Date(cita.fechaInicio).getTime();
            const finCita = new Date(cita.fechaFin).getTime();
            return Number.isFinite(inicioCita) &&
                Number.isFinite(finCita) &&
                inicioCita < fin.getTime() &&
                finCita > inicio.getTime();
        });
        if (!ocupado) {
            horarios.push(`${pad(Math.floor(minutos / 60))}:${pad(minutos % 60)}`);
        }
    }

    return horarios;
};

const disponibilidadService = {
    async estaDisponible(empleadoId, sedeId, fechaInicio, fechaFin, duracionMinutos, configuracionEntrada) {
        if (
            !(fechaInicio instanceof Date) ||
            !(fechaFin instanceof Date) ||
            Number.isNaN(fechaInicio.getTime()) ||
            Number.isNaN(fechaFin.getTime()) ||
            fechaFin <= fechaInicio
        ) {
            return { disponible: false, motivo: 'El horario solicitado no es válido' };
        }

        const inicio = obtenerFechaYMinutosBogota(fechaInicio);
        const fin = obtenerFechaYMinutosBogota(fechaFin);
        const duracion = Number(duracionMinutos);
        const configuracion = normalizarConfiguracion(configuracionEntrada);
        const turno = configuracion.horario[
            new Date(`${inicio.fecha}T12:00:00-05:00`).getDay()
        ];
        if (
            configuracion.estadoVet !== 'disponible' ||
            !turno?.activo ||
            inicio.fecha !== fin.fecha ||
            inicio.minutos < horaEnMinutos(turno.inicio) ||
            fin.minutos > horaEnMinutos(turno.fin) ||
            !Number.isInteger(duracion) ||
            duracion < 1 ||
            (inicio.minutos - horaEnMinutos(turno.inicio)) % duracion !== 0 ||
            inicio.segundos !== 0 ||
            inicio.milisegundos !== 0 ||
            fin.segundos !== 0 ||
            fin.milisegundos !== 0 ||
            fechaFin.getTime() - fechaInicio.getTime() !== duracion * 60 * 1000
        ) {
            return {
                disponible: false,
                motivo: 'El horario solicitado no coincide con el turno disponible'
            };
        }
        if (
            configuracion.almuerzo &&
            inicio.minutos < horaEnMinutos(configuracion.almuerzo.fin) &&
            fin.minutos > horaEnMinutos(configuracion.almuerzo.inicio)
        ) {
            return { disponible: false, motivo: 'El veterinario no está disponible durante el almuerzo' };
        }
        const bloqueado = configuracion.bloqueos.some((bloqueo) =>
            bloqueo.fecha === inicio.fecha &&
            inicio.minutos < horaEnMinutos(bloqueo.fin) &&
            fin.minutos > horaEnMinutos(bloqueo.inicio)
        );
        if (bloqueado) {
            return { disponible: false, motivo: 'El horario se encuentra bloqueado' };
        }

        return { disponible: true };
    },

    async obtenerHorariosDisponibles({
        fecha,
        empleadoId,
        sedeId,
        servicioId,
        usuarioId,
        rol,
        ahora = Date.now()
    }) {
        validarFecha(fecha);

        const [cliente, empleado, sede, servicio] = await Promise.all([
            rol === ROLES.CLIENTE
                ? Cliente.findOne({ usuario: usuarioId }).select('_id activo')
                : Promise.resolve(null),
            Empleado.findById(empleadoId).populate('usuario', 'activo'),
            Sede.findOne({ _id: sedeId, activa: true }),
            Servicio.findOne({ _id: servicioId, estado: 'Activo' })
        ]);

        if (rol === ROLES.CLIENTE && !cliente) throw crearError('No se encontró un perfil de cliente', 404);
        if (cliente && !cliente.activo) throw crearError('El perfil de cliente está inactivo', 403);
        if (
            !empleado ||
            !empleado.activo ||
            !empleado.roles?.includes(ROLES.VETERINARIO) ||
            !empleado.usuario?.activo
        ) {
            throw crearError('No se encontró un veterinario activo', 404);
        }
        if (!sede) throw crearError('No se encontró una sede activa', 404);
        if (!servicio) throw crearError('No se encontró un servicio activo', 404);
        if (
            servicio.requiereVeterinario &&
            (
                !empleado.sedes.some((id) => String(id) === String(sede._id)) ||
                !empleado.servicios.some((id) => String(id) === String(servicio._id))
            )
        ) {
            throw crearError('El veterinario no atiende en la sede o no realiza el servicio seleccionado');
        }

        const configuracion = normalizarConfiguracion(empleado.disponibilidad);
        const duracionMinutos = Number(servicio.duracionMinutos) || configuracion.duracion || 30;
        if (!Number.isInteger(duracionMinutos) || duracionMinutos < 1) {
            throw crearError('El servicio no tiene una duración válida configurada', 409);
        }

        const inicioDia = construirFechaBogota(fecha, APERTURA_MINUTOS);
        const finDia = construirFechaBogota(fecha, CIERRE_MINUTOS);
        const filtroCitas = {
            estado: { $in: ESTADOS_QUE_RESERVAN_HORARIO },
            fechaInicio: { $lt: finDia },
            fechaFin: { $gt: inicioDia }
        };
        if (cliente) {
            filtroCitas.$or = [
                { empleado: empleado._id },
                { cliente: cliente._id }
            ];
        } else {
            filtroCitas.empleado = empleado._id;
        }
        const citas = await Cita.find(filtroCitas)
            .select('fechaInicio fechaFin')
            .lean();

        return {
            fecha,
            duracionMinutos,
            horarios: generarHorariosDisponibles({
                fecha,
                duracionMinutos,
                citas,
                ahora,
                configuracion,
                anticipacionMinimaMs: rol === ROLES.CLIENTE ? ANTICIPACION_MINIMA_MS : 0
            })
        };
    }
};

disponibilidadService.normalizarConfiguracion = normalizarConfiguracion;
export default disponibilidadService;
