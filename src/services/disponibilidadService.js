import Cita from '../models/cita.model.js';
import Cliente from '../models/auth/cliente.model.js';
import Empleado from '../models/auth/empleado.model.js';
import Servicio from '../models/servicio.model.js';
import Sede from '../models/sede.model.js';
import { ROLES } from '../config/constant-roles.js';

const ZONA_HORARIA_OFFSET_MS = -5 * 60 * 60 * 1000;
const APERTURA_MINUTOS = 8 * 60;
const CIERRE_MINUTOS = 18 * 60;
const ANTICIPACION_MINIMA_MS = 2 * 24 * 60 * 60 * 1000;
const ESTADOS_QUE_RESERVAN_HORARIO = ['PROGRAMADA', 'CONFIRMADA'];
const crearError = (message, status = 400) => Object.assign(new Error(message), { status });
const pad = (valor) => String(valor).padStart(2, '0');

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
    ahora = Date.now()
}) => {
    validarFecha(fecha);
    if (!Number.isInteger(duracionMinutos) || duracionMinutos < 1) {
        throw crearError('El servicio no tiene una duración válida configurada', 409);
    }

    const ahoraMs = ahora instanceof Date ? ahora.getTime() : Number(ahora);
    if (!Number.isFinite(ahoraMs)) {
        throw crearError('ahora debe ser una fecha válida');
    }

    const horarios = [];
    for (
        let minutos = APERTURA_MINUTOS;
        minutos + duracionMinutos <= CIERRE_MINUTOS;
        minutos += duracionMinutos
    ) {
        const inicio = construirFechaBogota(fecha, minutos);
        const fin = new Date(inicio.getTime() + duracionMinutos * 60 * 1000);
        if (inicio.getTime() < ahoraMs + ANTICIPACION_MINIMA_MS) continue;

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
    async estaDisponible(empleadoId, sedeId, fechaInicio, fechaFin, duracionMinutos) {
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
        if (
            inicio.fecha !== fin.fecha ||
            inicio.minutos < APERTURA_MINUTOS ||
            fin.minutos > CIERRE_MINUTOS ||
            !Number.isInteger(duracion) ||
            duracion < 1 ||
            (inicio.minutos - APERTURA_MINUTOS) % duracion !== 0 ||
            inicio.segundos !== 0 ||
            inicio.milisegundos !== 0 ||
            fin.segundos !== 0 ||
            fin.milisegundos !== 0 ||
            fechaFin.getTime() - fechaInicio.getTime() !== duracion * 60 * 1000
        ) {
            return {
                disponible: false,
                motivo: 'El horario solicitado no coincide con los turnos disponibles de 08:00 a 18:00'
            };
        }

        return { disponible: true };
    },

    async obtenerHorariosDisponibles({
        fecha,
        empleadoId,
        sedeId,
        servicioId,
        usuarioId,
        ahora = Date.now()
    }) {
        validarFecha(fecha);

        const [cliente, empleado, sede, servicio] = await Promise.all([
            Cliente.findOne({ usuario: usuarioId }).select('_id activo'),
            Empleado.findById(empleadoId).populate('usuario', 'activo'),
            Sede.findOne({ _id: sedeId, activa: true }),
            Servicio.findOne({ _id: servicioId, estado: 'Activo' })
        ]);

        if (!cliente) throw crearError('No se encontró un perfil de cliente', 404);
        if (!cliente.activo) throw crearError('El perfil de cliente está inactivo', 403);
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

        const duracionMinutos = Number(servicio.duracionMinutos);
        if (!Number.isInteger(duracionMinutos) || duracionMinutos < 1) {
            throw crearError('El servicio no tiene una duración válida configurada', 409);
        }

        const inicioDia = construirFechaBogota(fecha, APERTURA_MINUTOS);
        const finDia = construirFechaBogota(fecha, CIERRE_MINUTOS);
        const citas = await Cita.find({
            $or: [
                { empleado: empleado._id },
                { cliente: cliente._id }
            ],
            estado: { $in: ESTADOS_QUE_RESERVAN_HORARIO },
            fechaInicio: { $lt: finDia },
            fechaFin: { $gt: inicioDia }
        })
            .select('fechaInicio fechaFin')
            .lean();

        return {
            fecha,
            duracionMinutos,
            horarios: generarHorariosDisponibles({
                fecha,
                duracionMinutos,
                citas,
                ahora
            })
        };
    }
};

export default disponibilidadService;
