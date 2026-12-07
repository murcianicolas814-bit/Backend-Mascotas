import assert from 'node:assert/strict';
import test from 'node:test';
import { crearDocumentoHistoriaClinicaPdf } from '../src/services/historiaClinicaPdf.services.js';

const generarPdf = (datos) => new Promise((resolve, reject) => {
    const documento = crearDocumentoHistoriaClinicaPdf(datos);
    const partes = [];
    documento.on('data', (parte) => partes.push(parte));
    documento.on('end', () => resolve(Buffer.concat(partes)));
    documento.on('error', reject);
    documento.end();
});

test('genera un PDF descargable con una historia clínica sin consultas', async () => {
    const pdf = await generarPdf({
        mascota: { nombre: 'Luna', especie: 'GATO' },
        nombreCliente: 'Cliente de prueba',
        consultas: []
    });

    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.equal(pdf.subarray(-6).toString(), '%%EOF\n');
});

test('genera el PDF cuando existen consultas y medicamentos', async () => {
    const pdf = await generarPdf({
        mascota: { nombre: 'Max', especie: 'PERRO' },
        nombreCliente: 'Cliente de prueba',
        consultas: [{
            fecha: '2026-12-01T15:00:00.000Z',
            peso: 12.5,
            diagnostico: 'Control veterinario',
            medicamentos: [{
                nombre: 'Medicamento de prueba',
                duracionDias: 5,
                via: 'Oral'
            }]
        }]
    });

    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.length > 1000);
});
