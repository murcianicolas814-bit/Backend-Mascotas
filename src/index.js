// const express = require('express');   // CommonJS
import express from 'express';           // ESModule
import cors from 'cors';

import conexion from './config/mongo.config.js';  // Conexion a la base de datos

import usuariosRuta from './routes/usuarios.routes.js';
import empleadosRuta from './routes/empleados.routes.js';
import clientesRuta from './routes/clientes.routes.js';

import categoriasRuta from './routes/categorias.routes.js';
import productosRuta from './routes/productos.routes.js';
import serviciosRuta from './routes/servicios.routes.js';
import mascotasRuta from './routes/mascota.routes.js';

import authRoute from './routes/auth.routes.js';
import sedesRuta from './routes/sedes.routes.js';

import citasRuta from './routes/citas.routes.js';
import consultasRuta from './routes/consultas.routes.js';
import tratamientosRuta from './routes/tratamientos.routes.js';
import pqrsRuta from './routes/pqrs.routes.js';
import disponibilidadRuta from './routes/disponibilidad.routes.js';
import atencionesInternasRuta from './routes/atencionesInternas.routes.js';
import pagosRuta from './routes/pagos.routes.js';

const port = process.env.PORT || 3001;

const app = express();      // Instancia de Express

conexion();     // Ejecuta la conexion a la base de datos

const allowedOrigins = ( process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173' )
    .split(',')
    .map( origin => origin.trim() )
    .filter(Boolean);

app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-Token', 'Authorization']
}));

// Habilita a la aplicacion para interpretar JSON
app.use( express.json() );

// Definiendo 1 endpoint (ruta de entrada)
app.get('/health', (req, res) => {
    res.json({ msg: 'Servidor de ZoloMascotas Funcionando!' }); 
});

// Enlazar todas las rutas de la aplicacion
app.use( '/api/usuarios', usuariosRuta );
app.use( '/api/empleados', empleadosRuta );
app.use( '/api/clientes', clientesRuta );

app.use( '/api/categorias', categoriasRuta );
app.use( '/api/productos', productosRuta );
app.use( '/api/servicios', serviciosRuta );
app.use( '/api/mascotas', mascotasRuta)
app.use( '/api/auth', authRoute );
app.use( '/api/sedes', sedesRuta );

app.use( '/api/citas', citasRuta );
app.use( '/api/disponibilidad', disponibilidadRuta );
app.use( '/api/consultas', consultasRuta );
app.use( '/api/tratamientos', tratamientosRuta );
app.use( '/api/pqrs', pqrsRuta );
app.use( '/api/atenciones-internas', atencionesInternasRuta );
app.use( '/api/pagos', pagosRuta );

// Iniciar el servidor
app.listen(port, () => {
    console.log(`Servidor corriendo en http://localhost:${port}`);
});
