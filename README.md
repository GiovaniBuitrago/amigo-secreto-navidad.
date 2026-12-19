# Amigo secreto navideño – Ruleta

Aplicación web con servidor Node.js, sala compartida y sorteos únicos.

## Requisitos
- Node.js 18 o superior.
- Visual Studio Code (o cualquier editor).

## Ejecutar en tu computador
1. Descomprime la carpeta.
2. Abre esa carpeta en VS Code.
3. Abre Terminal > New Terminal.
4. Ejecuta: `npm install`
5. Ejecuta: `npm start`
6. Abre `http://localhost:3000` en tu navegador.
7. Escribe el nombre del sorteo y un participante por línea. Pulsa **Crear mi ruleta**.

## Compartir con WhatsApp
El enlace que aparece en el panel de administrador funciona públicamente solo después de publicar la aplicación en un servicio de hosting. `localhost` es tu propio computador y no sirve para los teléfonos del grupo.

### Publicación sencilla en Render
1. Crea una cuenta en https://render.com
2. Sube esta carpeta a un repositorio privado o público de GitHub.
3. En Render elige **New > Web Service** y conecta el repositorio.
4. Build Command: `npm install`
5. Start Command: `npm start`
6. Crea el servicio. Render te dará una dirección `https://....onrender.com`.
7. Abre esa dirección, crea el sorteo y comparte el enlace generado por la página.

**Importante:** configura un disco persistente en Render para conservar `data.json` después de reinicios. Monta el disco en `/opt/render/project/src` (o en la ruta raíz que Render indique para tu servicio). Sin disco persistente, los datos pueden perderse al reiniciar o desplegar.

## Cómo funciona
- El administrador registra los participantes y recibe un enlace privado de administración.
- El enlace para participantes contiene el código de la sala, no la clave de administrador.
- El servidor prepara una asignación aleatoria en ciclo: cada persona recibe a otra persona, sin repetidos y sin autoasignaciones.
- Al entrar, cada participante elige su nombre y gira la ruleta. El resultado se muestra en su pantalla.
- El servidor registra cada participación y rechaza intentos duplicados.
- El panel del administrador muestra quién ya participó, pero no revela los destinatarios.
- El botón de reinicio genera una nueva distribución y borra los sorteos anteriores.

## Nota de privacidad
El resultado se muestra en pantalla y se guarda en el navegador de ese dispositivo para bloquear un segundo sorteo desde el mismo dispositivo. El control real contra duplicados está en el servidor. Para mayor privacidad, cada persona debe usar su propio teléfono y no compartir capturas del resultado.
