const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
const fs = require('fs');


//Variables agrupación y memoria
let temporizadores = {}; 
let bufferMensajes = {}; 
const archivoPerfiles = 'perfiles.json';
const archivoBandeja = 'bandeja.json';

// crear archivo de perfiles si primera vez
if (!fs.existsSync(archivoPerfiles)) {
    fs.writeFileSync(archivoPerfiles, JSON.stringify({}), 'utf8');
}
if (!fs.existsSync(archivoBandeja)) {
    fs.writeFileSync(archivoBandeja, JSON.stringify([]), 'utf8');
}

// --- FAILSAFE GLOBAL ---
process.on('uncaughtException', (err) => {
    console.log(`[FATAL] Excepción no capturada: ${err.message}. Reiniciando...`);
    process.exit(1);
});
process.on('unhandledRejection', (reason, promise) => {
    console.log(`[FATAL] Promesa rechazada: ${reason}. Reiniciando...`);
    process.exit(1);
});

//init cliente (LocalAuth -> guarda la sesión)
const client = new Client({
    authStrategy: new LocalAuth()
});

// generar QR de emparejamiento en terminal
client.on('qr', (qr) => {
    qrcode.generate(qr, { small: true });
    console.log('Escanea este código QR con la app de WhatsApp de tu móvil.');
});

client.on('ready', () => {
    console.log('Enlace establecido: WhatsApp conectado y escuchando.');
});
// --- WATCHDOG ---
client.on('disconnected', (reason) => {
    console.log(`\n[FATAL] Conexión muerta o bot congelado. Motivo: ${reason}`);
    console.log('[WATCHDOG] Forzando el reinicio del sistema...');
    process.exit(1); 
});

// escuchar mensajes entrantes
    client.on('message', async (msg) => {

        // 1. Filtros de seguridad básicos
        if (msg.from === 'status@broadcast' || msg.from.includes('-') || msg.from.endsWith('@g.us')) return;
        if (msg.fromMe) return;

        // 2. Filtro anti-fantasmas CORREGIDO
        // Solo bloqueamos si mensaje vacío y no trae fotos/audios. 
        // Permitimos los @lid porque pueden ser contactos usando WhatsApp Desktop.
        if ((!msg.body || msg.body.trim() === '') && !msg.hasMedia) return; 

        // 3. Filtro de tiempo (2 horas ->7200)
        const tiempoActual = Math.floor(Date.now() / 1000);
        if (msg.timestamp < tiempoActual - 300) return;

        // 4. Filtro anti-pesados (Ignorar "ok", "sí")
        if (!msg.hasMedia && msg.body.trim().length <= 4) return;
        
        // (Arriba del archivo, junto a archivoPerfiles, añade esto:)

    // --- FLUJO 1: EL COMANDO INFORME ---
    if (msg.body === '!informe') {
        let bandeja = JSON.parse(fs.readFileSync(archivoBandeja, 'utf8'));

        if (bandeja.length === 0) return msg.reply('No hay mensajes nuevos en la bandeja.');
        msg.reply('Procesando el informe de la incursión para los registros...');
        
try {
            const textoAcumulado = bandeja.join('\n');
            
            // Cambio al endpoint /api/chat para evitar bloqueos de Llama 3.1
            const response = await axios.post('http://localhost:11434/api/chat', { 
                model: 'llama3.1',
                stream: false,
                messages: [
                    {
                        role: 'system',
                        content: 'Eres el secretario analítico del grandioso Pedro. Tu única tarea es leer un registro de mensajes y redactar un informe ejecutivo, conciso y estructurado en formato de lista. Destaca únicamente quién ha escrito y qué necesita. Cero rodeos.'
                    },
                    {
                        role: 'user',
                        content: `Estos son los mensajes acumulados durante la incursión en Perú:\n\n${textoAcumulado}\n\nGenera el informe ahora:`
                    }
                ]
            });
            
            // Extraer mensaje con la nueva ruta del JSON de /chat
            const iaReply = response.data.message.content;
            
            const fecha = new Date().toLocaleString('es-ES');
            fs.appendFileSync('historial_informes.txt', `\n========== INFORME DEL ${fecha} ==========\n${iaReply}\n==================================================\n`, 'utf8');
            
            msg.reply(`*INFORME DE ACTIVIDAD:*\n\n${iaReply}`);
            
            // Vaciar el archivo físico solo después de haber enviado el informe con éxito
            fs.writeFileSync(archivoBandeja, JSON.stringify([]), 'utf8');
            return; 
        } catch (error) {
            console.error('Error al generar el informe:', error.message);
            return msg.reply('El sistema falló al generar el informe.');
        }
    }

    // --- FLUJO 2: AGRUPACIÓN DE MENSAJES Y MEMORIA ---
   const idUsuario = msg.from;

    // 1. Extraer el nombre real tal y como lo tienes en tu agenda
    const contactoInfo = await msg.getContact();
    const nombreReal = contactoInfo.name || contactoInfo.pushname || "un contacto";

    // 2. Diccionario de roles basado en NOMBRES (pueden ser partes del nombre)
    let agendaRoles = {};
    if (fs.existsSync('roles.json')) {
     try {
         agendaRoles = JSON.parse(fs.readFileSync('roles.json', 'utf8'));
     } catch (e) {
         console.log('[ALERTA] Error leyendo roles.json, usando roles vacíos.');
     }
}

    // 3. Buscar si el nombre coincide con algún rol VIP
    let rolAsignado = `un contacto de Pedro llamado ${nombreReal}`; // Rol por defecto
    
    for (const [clave, rol] of Object.entries(agendaRoles)) {
        if (nombreReal.includes(clave)) {
            rolAsignado = rol;
            break;
        }
    }

    console.log(`\n[INFO] Conversando con: ${nombreReal} (Rol: ${rolAsignado})`);

    // 1. Guardar el mensaje en el buffer del usuario
    if (!bufferMensajes[idUsuario]) {
        bufferMensajes[idUsuario] = [];
    }
    bufferMensajes[idUsuario].push(msg.body);
    // Guardar en la bandeja física (Disco Duro)
    let bandejaActual = JSON.parse(fs.readFileSync(archivoBandeja, 'utf8'));
    bandejaActual.push(`Mensaje de ${nombreReal} (${idUsuario}): "${msg.body}"`);
    fs.writeFileSync(archivoBandeja, JSON.stringify(bandejaActual, null, 2), 'utf8');
    // 2. Reiniciar el temporizador si escribe rápido
    clearTimeout(temporizadores[idUsuario]);

    // 3. Iniciar cuenta atrás (8000 milisegundos = 8 segundos)
    temporizadores[idUsuario] = setTimeout(async () => {
        // Empaquetar todos los mensajes agrupados y limpiar el buffer
        const textoCompleto = bufferMensajes[idUsuario].join(' | ');
        delete bufferMensajes[idUsuario];

        console.log(`\n[PROCESANDO] Paquete de ${idUsuario}: ${textoCompleto}`);

        // Leer la base de datos de perfiles
        let perfiles = {};
        try {
            perfiles = JSON.parse(fs.readFileSync(archivoPerfiles, 'utf8'));
        } catch (e) {
            console.log('[ALERTA] Archivo de perfiles corrupto. Restaurando a vacío.');
            perfiles = {};
        }
        
        // Si es un usuario nuevo, crearle su historial
        if (!perfiles[idUsuario]) {
            perfiles[idUsuario] = [];
            console.log(`-> ¡Nuevo perfil creado para ${idUsuario}!`);
        }

        // Extraer solo las últimas 4 interacciones para no saturar la memoria de Phi-3
        const historialReciente = perfiles[idUsuario].slice(-6).join('\n');

        try {
            // Cambio arquitectónico: Usamos el endpoint /api/chat y estructuramos por roles
            const response = await axios.post('http://localhost:11434/api/chat', { 
                model: 'llama3.1',
                stream: false,
                messages: [
                    {
                        role: 'system',
                        content:
                        `Eres el secretario automatizado del grandioso Pedro. CONTEXTO GEOGRÁFICO ESTRICTO: Solo Pedro está incomunicado de voluntariado en Perú. La persona que te escribe (${rolAsignado}) NO está en Perú, te escribe desde su lugar habitual.
                            REGLAS ESTRICTAS: 
                            1. Eres el asistente virtual y fan que gestiona el WhatsApp, NO eres Pedro. 
                            2. NUNCA le preguntes a la persona por Perú o su viaje. El único que está de viaje es Pedro.
                            3. Tu objetivo es tomar el recado, ensalzar a tu jefe y avisar de que Pedro contestará a su vuelta el día dos de Diciembre. 
                            4. Sé breve y directo, pero no dudes en explayarte alabando al grandioso Pedro. 
                            5. Si te preguntan detalles sobre la expedición, narra una historia de lo que podría estar haciendo Pedro en ese momento, que sea heróico como salvando un pueblo de un grupo de malos o redescubriendo unas ruinas a lo Indiana Jones. Que Pedro quede como el heroe que es, dale creatividad y no dudes en mencionar lo increible que es Pedro por hacer esta hazaña.
                            6. Si no te preguntan por la expedición no des más detalles ni narres nada, limitate a responder a sus mensajes y ayudar en lo que puedas con cordialidad.
                            7. Se cordial, presentate como el asistente personal de Pedro y muestrate servicial a lo que te pida el que escribe. Si puedes resolver su petición resuelvela, sino aclara que Pedro, en cuanto regrese el día dos de diciembre se pondrá en contacto con él.
                            8. Si te piden algo que requiera presencia física de Pedro, o hacerle llegar algo informalé de que no está disponible y de que se pondrá en contacto con él cuando pueda.
                            `
                    },
                    {
                        role: 'user',
                        content: `Historial reciente con esta persona:\n${historialReciente}\n\nMensaje nuevo que acaba de enviar:\n"${textoCompleto}"\n\nResponde directamente a este mensaje:`
                    }
                ]
            });

            // OJO: En /api/chat la ruta del JSON cambia de .response a .message.content
            const iaReply = response.data.message.content;
            console.log(`-> Llama3.1 responde: ${iaReply}`);

            // Guardar esta nueva interacción en el JSON
            perfiles[idUsuario].push(`Persona: ${textoCompleto}`);
            perfiles[idUsuario].push(`Secretario: ${iaReply}`);
            fs.writeFileSync(archivoPerfiles, JSON.stringify(perfiles, null, 2), 'utf8');

            msg.reply(iaReply);

        } catch (error) {
            console.error('Error con Ollama:', error.message);
        }
    }, 8000); 
});

// --- ARRANQUE RETARDADO (ANTI-CONDICIÓN DE CARRERA) ---
console.log('[SISTEMA] Dando 30 segundos de cortesía para que el Wi-Fi y Ollama arranquen...');
setTimeout(() => {
    console.log('[SISTEMA] Iniciando conexión con WhatsApp Web...');
    client.initialize();
}, 30000); // 30.000 milisegundos = 30 segundos de espera