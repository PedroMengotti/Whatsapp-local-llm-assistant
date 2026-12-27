# Asistente local de WhatsApp con Ollama y Node.js

Este proyecto nació de una necesidad bastante concreta: me iba tres semanas de voluntariado a Perú sin conexión estable y quería dejar un bot corriendo en casa que respondiera a mis contactos de WhatsApp, tomara recados y me hiciera resúmenes sin depender de APIs de pago ni subir mis conversaciones a servidores externos, además de ser una buena oportunidad para aprender al respecto.

Todo corre en local usando **Node.js**, **whatsapp-web.js** y **Ollama** (con Llama 3.1), gestionado con **PM2** para que aguante semanas encendido sin intervención humana. El modelo de lenguaje elegido era el que mi humilde ordenador podía correr sin complicaciónes, pero cambiarlo es bastante sencillo.

## Qué hace

* **Respuestas en local:** Usa el endpoint `/api/chat` de Ollama para mantener conversaciones naturales y con contexto, sin costes por token.
* **Agrupación de mensajes (Buffer):** Si alguien manda cuatro mensajes seguidos en lugar de uno solo, el bot espera 8 segundos antes de procesarlos todos juntos como un único bloque.
* **Roles personalizados:** Lee un archivo `roles.json` local para adaptar el tono según quién escriba (familia, amigos, contactos generales).
* **Memoria por contacto:** Guarda las últimas interacciones de cada chat en `perfiles.json` para no perder el hilo.
* **Comandos de control:**
  * `!informe`: Lee la bandeja de mensajes acumulados (`bandeja.json`), genera un resumen estructurado con la IA y lo guarda en un log.
  * `!pausa` / `!continua`: Máquina de estados persistente en disco (`estado.json`) para silenciar o reactivar las respuestas del bot incluso si el servidor se reinicia.

## Decisiones técnicas (para que no se caiga)

Dejar un bot corriendo en un ordenador doméstico durante semanas da problemas que no se ven en pruebas de cinco minutos. Para evitarlos, añadí varias capas de control:

* **Arranque retardado (30s):** Evita condiciones de carrera (*race conditions*) tras un reinicio o corte de luz, dando margen a que el Wi-Fi y Ollama levanten antes de inicializar Chromium.
* **Gestión de procesos con PM2:** El archivo `ecosystem.config.js` reinicia el bot automáticamente si supera los 500 MB de RAM (típico de Chromium) y programa reinicios preventivos tres veces al día.
* **Watchdog:** Si la sesión de WhatsApp muere o hay una excepción no controlada, el proceso fuerza su propia salida (`process.exit(1)`) para que PM2 lo levante limpio al instante.
* **Privacidad:** Tanto la sesión criptográfica (`.wwebjs_auth`) como los historiales y el `roles.json` están bloqueados en el `.gitignore`.

## Requisitos

* Node.js (v18 o superior)
* [Ollama](https://ollama.com/) instalado en local con el modelo descargado:
  ```bash
  ollama pull llama3.1