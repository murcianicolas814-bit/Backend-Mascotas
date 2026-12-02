import assert from 'node:assert/strict';
import test from 'node:test';
import disponibilidadService, {
    generarHorariosDisponibles
} from '../src/services/disponibilidadService.js';

const ahora = Date.parse('2030-01-01T12:00:00.000Z');

test('genera turnos de 30 minutos dentro del horario de Bogota y excluye solapamientos', () => {
    const horarios = generarHorariosDisponibles({
        fecha: '2030-01-04',
        duracionMinutos: 30,
        ahora,
        citas: [
            {
                fechaInicio: '2030-01-04T13:00:00.000Z',
                fechaFin: '2030-01-04T13:30:00.000Z'
            },
            {
                fechaInicio: '2030-01-04T13:30:00.000Z',
                fechaFin: '2030-01-04T14:00:00.000Z'
            }
        ]
    });

    assert.equal(horarios[0], '09:00');
    assert.equal(horarios[1], '09:30');
    assert.equal(horarios[horarios.length - 1], '17:30');
    assert.equal(horarios.includes('08:00'), false);
    assert.equal(horarios.includes('08:30'), false);
    assert.equal(horarios.includes('09:00'), true);
});

test('no genera turnos antes de la anticipacion minima ni fuera del horario', () => {
    const horarios = generarHorariosDisponibles({
        fecha: '2030-01-02',
        duracionMinutos: 60,
        ahora
    });

    assert.deepEqual(horarios, []);
});

test('valida el horario, la duración y la alineación con el turno al crear una cita', async () => {
    const inicioValido = new Date('2030-01-04T13:00:00.000Z');
    const finValido = new Date('2030-01-04T13:30:00.000Z');
    const inicioFueraDeTurno = new Date('2030-01-04T12:59:00.000Z');
    const finFueraDeTurno = new Date('2030-01-04T13:29:00.000Z');

    assert.equal(
        (await disponibilidadService.estaDisponible('empleado', 'sede', inicioValido, finValido, 30))
            .disponible,
        true
    );
    assert.equal(
        (await disponibilidadService.estaDisponible('empleado', 'sede', inicioFueraDeTurno, finFueraDeTurno, 30))
            .disponible,
        false
    );
});

test('rechaza fechas inexistentes y duraciones inválidas', () => {
    assert.throws(() => generarHorariosDisponibles({
        fecha: '2030-02-30',
        duracionMinutos: 30,
        ahora
    }));
    assert.throws(() => generarHorariosDisponibles({
        fecha: '2030-01-04',
        duracionMinutos: 0,
        ahora
    }));
});
