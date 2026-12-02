import mongoose from 'mongoose';

const medicamentoSchema = new mongoose.Schema({
    nombre: { type: String, required: true, trim: true, maxlength: 120 },
    dosis: { type: String, trim: true, maxlength: 120 },
    frecuencia: { type: String, trim: true, maxlength: 120 },
    duracionDias: { type: Number, required: true, min: 1, max: 3650 },
    via: {
        type: String,
        enum: ['Oral', 'Oftálmica', 'Ótica', 'Tópica', 'Inyectable', 'Subcutánea'],
        default: 'Oral'
    },
    indicaciones: { type: String, trim: true, maxlength: 1000 }
}, { _id: false });

const consultaSchema = new mongoose.Schema({
    cita: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Cita',
        required: true,
        unique: true,
        index: true
    },
    mascota: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Mascota',
        required: true,
        index: true
    },
    cliente: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Cliente',
        required: true,
        index: true
    },
    veterinario: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Empleado',
        required: true,
        index: true
    },
    fecha: { type: Date, required: true },
    peso: { type: Number, required: true, min: 0.01 },
    temperatura: { type: Number, min: 0 },
    proximoControl: { type: Date },
    diagnostico: { type: String, required: true, trim: true, maxlength: 5000 },
    tratamiento: { type: String, trim: true, maxlength: 5000 },
    observaciones: { type: String, trim: true, maxlength: 5000 },
    medicamentos: { type: [medicamentoSchema], default: [] }
}, { timestamps: true, collection: 'consultas' });

consultaSchema.index({ veterinario: 1, fecha: -1 });
consultaSchema.index({ cliente: 1, fecha: -1 });
consultaSchema.index({ mascota: 1, fecha: -1 });

export default mongoose.model('Consulta', consultaSchema);
