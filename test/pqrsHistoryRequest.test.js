import assert from 'node:assert/strict';
import test from 'node:test';
import { esSolicitudHistoriaClinica } from '../src/services/pqrs.services.js';

test('detects requests for medical history with or without accents', () => {
    assert.equal(esSolicitudHistoriaClinica({
        asunto: 'Solicitud',
        descripcion: 'Por favor envíen la historia clínica de Luna.'
    }), true);
    assert.equal(esSolicitudHistoriaClinica({
        asunto: 'Historial medico',
        descripcion: 'Lo necesito para una cita.'
    }), true);
});

test('does not classify unrelated PQRS as a clinical history request', () => {
    assert.equal(esSolicitudHistoriaClinica({
        asunto: 'Problema con una cita',
        descripcion: 'Necesito cambiar el horario de atención.'
    }), false);
    assert.equal(esSolicitudHistoriaClinica({
        asunto: 'Consulta',
        descripcion: 'No necesito que me envíen la historia clínica.'
    }), false);
});
