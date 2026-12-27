# Asistente autónomo de WhatsApp con LLM local

Bot de WhatsApp construido en Node.js que corre de forma completamente local usando Ollama (Llama 3.1) para la generación de respuestas y PM2 para la gestión de procesos.

Monté este proyecto por una necesidad práctica: iba a estar varias semanas incomunicado en un viaje de voluntariado y quería dejar un ordenador en casa contestando mensajes, tomando recados y resumiendo la actividad, sin depender de APIs de pago ni enviar conversaciones privadas a servidores externos.

## Stack

- **Runtime:** Node.js
- **Cliente de WhatsApp:** `whatsapp-web.js` (con persistencia de sesión mediante `LocalAuth`)
- **Inferencia IA:** Ollama en local ejecutando `llama3.1` a través del endpoint `/api/chat`
- **Gestión de procesos:** PM2 (`ecosystem.config.js`)

## Decisiones técnicas y funcionamiento

Más allá de conectar WhatsApp con un modelo de lenguaje, gran parte del trabajo fue hacer que el sistema aguantara semanas encendido sin intervención humana:

- **Agrupación de mensajes (debouncing):** La gente suele escribir en ráfagas de varios mensajes seguidos. El bot acumula los mensajes entrantes por usuario durante 8 segundos antes de procesarlos en un solo bloque y llamar al modelo.
- **Memoria y roles por contacto:** Mantiene un historial reciente por chat (`perfiles.json`) para no perder el hilo y carga un diccionario externo (`roles.json`) que ajusta el tono y las instrucciones del sistema según quién escriba.
- **Arranque retardado (anti-race condition):** En las pruebas de reinicio tras un corte de luz, PM2 levantaba el script antes de que el Wi-Fi o Ollama estuvieran listos, dejando a Chromium colgado. Se añadió un margen de 30 segundos antes de ejecutar `client.initialize()`.
- **Control de estado persistente:** Los comandos `!pausa` y `!continua` guardan el estado en disco (`estado.json`) en lugar de en RAM. Así, si PM2 reinicia el proceso de madrugada, el bot no se reactiva solo sin permiso.
- **Resúmenes bajo demanda:** El comando `!informe` lee los mensajes acumulados en `bandeja.json`, genera un resumen estructurado con Llama 3.1, lo guarda en `historial_informes.txt` y vacía la bandeja.
- **Estabilidad en producción:** Configurado en PM2 con reinicio automático si supera los 500 MB de RAM y reinicios programados cada 8 horas (`cron_restart`) para evitar fugas de memoria de Chromium.

## Instalación y uso

### Requisitos previos
- Node.js instalado
- [Ollama](https://ollama.com/) instalado y corriendo en local con el modelo descargado:
  ```bash
  ollama pull llama3.1
  ```
- PM2 instalado de forma global (opcional, recomendado para ejecución continua):
  ```bash
  npm install -g pm2
  ```

### Configuración

1. Clona el repositorio e instala las dependencias:
   ```bash
   git clone https://github.com/TU_USUARIO/TU_REPO.git
   cd TU_REPO
   npm install
   ```

2. Crea tu archivo de roles a partir de la plantilla de ejemplo:
   ```bash
   cp roles.example.json roles.json
   ```
   Edita `roles.json` con los nombres de tus contactos y las instrucciones que quieras darle al modelo para cada uno. Este archivo está incluido en `.gitignore` junto con las sesiones y el historial para evitar fugas de datos privados.

3. Arranca el bot con PM2:
   ```bash
   pm2 start ecosystem.config.js
   ```

4. Abre los logs para escanear el código QR con tu móvil (solo la primera vez):
   ```bash
   pm2 logs secretario-whatsapp
   ```

## Comandos disponibles

- `!pausa`: Detiene el envío de respuestas automáticas (sigue permitiendo pedir informes).
- `!continua`: Reactiva el bot.
- `!informe`: Genera un resumen de los mensajes recibidos desde el último informe y limpia la bandeja.

## Notas y limitaciones conocidas

- `whatsapp-web.js` depende de una sesión vinculada de WhatsApp Web. Por política de Meta, el teléfono principal debe conectarse a internet al menos una vez cada 14 días para que la sesión no caduque.
- Si se despliega en Windows para funcionar sin supervisión, hay que desactivar la suspensión del equipo y configurar inicio de sesión automático para que PM2 y Ollama arranquen tras un reinicio.

## Próximos pasos

La versión actual es funcional para uso personal. De cara a evolucionar el proyecto hacia un uso comercial (por ejemplo, atención al cliente y reservas para pequeños negocios), los siguientes pasos previstos son:
- Migrar de `whatsapp-web.js` a la API oficial de WhatsApp Business para evitar bloqueos y la dependencia del móvil.
- Conectar la API de Google Calendar para consultar disponibilidad y agendar citas de forma automática.
- Desplegar el servicio en un VPS con Docker.