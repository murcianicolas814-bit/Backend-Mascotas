import PDFDocument from 'pdfkit';

const textoSeguro = (valor, alternativo = 'No registrado') =>
    typeof valor === 'string' && valor.trim() ? valor.trim() : alternativo;

const formatearFecha = (valor) => {
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return 'Fecha no registrada';
    return new Intl.DateTimeFormat('es-CO', {
        dateStyle: 'long',
        timeStyle: 'short',
        timeZone: 'America/Bogota'
    }).format(fecha);
};

const formatearFechaDia = (valor) => {
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return 'Fecha no registrada';
    return new Intl.DateTimeFormat('es-CO', {
        dateStyle: 'long',
        timeZone: 'UTC'
    }).format(fecha);
};

const agregarCampo = (documento, etiqueta, valor) => {
    documento.font('Helvetica-Bold').text(`${etiqueta}: `, { continued: true });
    documento.font('Helvetica').text(textoSeguro(valor));
};

export const crearDocumentoHistoriaClinicaPdf = ({ mascota, nombreCliente, consultas }) => {
    const documento = new PDFDocument({
        size: 'A4',
        margins: { top: 48, right: 48, bottom: 48, left: 48 },
        info: {
            Title: `Historia clínica de ${mascota.nombre}`,
            Subject: 'Historia clínica veterinaria'
        }
    });

    documento.font('Helvetica-Bold').fontSize(18).text('Historia clínica veterinaria');
    documento.moveDown(0.8);
    documento.fontSize(11);
    agregarCampo(documento, 'Mascota', mascota.nombre);
    agregarCampo(documento, 'Especie', mascota.especie);
    agregarCampo(documento, 'Raza', mascota.raza);
    agregarCampo(documento, 'Sexo', mascota.sexo);
    agregarCampo(
        documento,
        'Fecha de nacimiento',
        mascota.fechaNacimiento ? formatearFechaDia(mascota.fechaNacimiento) : ''
    );
    agregarCampo(documento, 'Cliente', nombreCliente);
    documento.moveDown();

    documento.font('Helvetica-Bold').fontSize(14).text('Consultas clínicas');
    documento.moveDown(0.5);

    if (consultas.length === 0) {
        documento.font('Helvetica').fontSize(11)
            .text('No hay consultas clínicas registradas para esta mascota.');
        return documento;
    }

    consultas.forEach((consulta, indice) => {
        if (indice > 0) documento.moveDown();
        documento.font('Helvetica-Bold').fontSize(12)
            .text(`Consulta ${indice + 1} - ${formatearFecha(consulta.fecha)}`);
        documento.moveDown(0.3);
        documento.font('Helvetica').fontSize(10);

        const veterinario = [
            consulta.veterinario?.usuario?.nombres,
            consulta.veterinario?.usuario?.apellidos
        ].filter(Boolean).join(' ').trim();
        agregarCampo(documento, 'Veterinario', veterinario);
        agregarCampo(documento, 'Servicio', consulta.cita?.servicio?.nombre);
        agregarCampo(documento, 'Peso (kg)', consulta.peso == null ? '' : String(consulta.peso));
        agregarCampo(documento, 'Temperatura', consulta.temperatura == null ? '' : `${consulta.temperatura} °C`);
        agregarCampo(documento, 'Próximo control', consulta.proximoControl
            ? formatearFechaDia(consulta.proximoControl)
            : '');
        agregarCampo(documento, 'Diagnóstico', consulta.diagnostico);
        agregarCampo(documento, 'Tratamiento', consulta.tratamiento);
        agregarCampo(documento, 'Observaciones', consulta.observaciones);

        if (consulta.medicamentos?.length) {
            documento.moveDown(0.3);
            documento.font('Helvetica-Bold').text('Medicamentos');
            consulta.medicamentos.forEach((medicamento) => {
                documento.font('Helvetica').text(
                    `- ${textoSeguro(medicamento.nombre)} | Dosis: ${textoSeguro(medicamento.dosis)} | ` +
                    `Frecuencia: ${textoSeguro(medicamento.frecuencia)} | ` +
                    `Duración: ${medicamento.duracionDias ?? 'No registrada'} días | ` +
                    `Vía: ${textoSeguro(medicamento.via)}`
                );
                if (medicamento.indicaciones?.trim()) {
                    documento.text(`  Indicaciones: ${medicamento.indicaciones.trim()}`);
                }
            });
        }
    });

    return documento;
};
