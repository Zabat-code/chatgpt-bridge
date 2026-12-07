# chatgpt-bridge

Una API HTTP local compatible con OpenAI que controla la interfaz web real de ChatGPT en una ventana Electron visible, incluida la generación de imágenes DALL-E. Sin API key. Sin recargas de crédito. Solo tu cuenta de ChatGPT y una ventana Electron.

Expone `127.0.0.1:11437/v1` para que cualquier cliente compatible con OpenAI (OpenCode, Claude Code, cualquier herramienta que hable `/v1/chat/completions` o `/v1/images/generations`) pueda usar ChatGPT gratis.

## Por qué existe

La API de ChatGPT cuesta dinero. La interfaz web es gratuita. Este bridge escribe tus prompts en la página real de chatgpt.com, hace clic en enviar, lee la respuesta en streaming de las propias llamadas XHR de la página y la devuelve en formato SSE estándar de OpenAI. Desde la perspectiva de tu agente de codificación, parece exactamente un endpoint de OpenAI.

Las llamadas a herramientas vuelven al mismo hilo de conversación para que el modelo vea su propia salida, como haría un usuario real.

## Generación de imágenes DALL-E

El bridge expone `POST /v1/images/generations` que escribe tu prompt en ChatGPT, detecta la generación de imágenes DALL-E y devuelve la URL de la imagen en formato estándar de OpenAI:

```json
{
  "created": 1710000000,
  "data": [{ "url": "https://..." }]
}
```

Parámetros aceptados: `prompt`, `size` (por defecto `1024x1024`), `quality`, `n`.

## Descargo de responsabilidad

Este proyecto no está afiliado, respaldado ni patrocinado por OpenAI ni ninguna de sus filiales. Los nombres "ChatGPT" y "DALL-E" se usan únicamente para describir los servicios con los que interopera esta herramienta.

Este software no:

- Distribuye, reempaqueta o redistribuye propiedad intelectual de OpenAI
- Saltea ningún mecanismo de autenticación, pago o control de acceso
- Modifica, hace ingeniería inversa ni manipula los servicios backend de OpenAI
- Escanea, rastrea o extrae datos de ChatGPT más allá de lo que un usuario al escribir manualmente en la web recibiría

Es una herramienta de automatización de navegador. Abre una ventana de navegador real en chatgpt.com y escribe los prompts en tu nombre, exactamente como harías manualmente. Debes usar tu propia cuenta de ChatGPT y cumplir con los Términos de Servicio de OpenAI. Eres responsable de cómo usas esta herramienta.

EL SOFTWARE SE PROPORCIONA "TAL CUAL", SIN GARANTÍA DE NINGÚN TIPO.

Este proyecto depende de la interfaz web de chatgpt.com, que OpenAI puede cambiar, restringir o descontinuar en cualquier momento sin previo aviso. No hay garantía de que este bridge siga funcionando. Los límites de tasa, la detección de bots u otras restricciones podrían introducirse en cualquier momento. Es una herramienta de mejor esfuerzo mantenida por la comunidad: úsalo mientras funcione, pero no construyas infraestructura crítica sobre él.

## Lo que obtienes

- Acceso gratuito a ChatGPT a través de la interfaz web (no se requiere API key)
- Soporte completo de streaming con fragmentos delta SSE adecuados
- Generación de imágenes DALL-E vía `POST /v1/images/generations`
- Bucle de llamadas a herramientas: los resultados se devuelven al mismo hilo de conversación
- Filtrado de herramientas a nivel de solicitud mediante el array `tools` de OpenAI
- Ícono de bandeja del sistema, se oculta en segundo plano, reutiliza la sesión de inicio de sesión
- Endpoint de monitoreo de cuota: `GET /v1/quota`

## Inicio rápido

```bash
git clone https://github.com/Zabat-code/chatgpt-bridge.git
cd chatgpt-bridge
npm install
npm run build
npm start
```

Se abre una ventana de ChatGPT. Inicia sesión una vez, manténla visible. El bridge se ejecuta en segundo plano. Prueba `http://127.0.0.1:11437/health` para confirmar que está listo.

## Probado con

**[OpenCode](https://github.com/anthropics/opencode)** y otros clientes compatibles con OpenAI. Si pruebas uno y funciona (o no), abre un issue.

## Configuración para OpenCode

Agrega a `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "provider": {
    "chatgpt": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "ChatGPT (puente local)",
      "options": { "baseURL": "http://127.0.0.1:11437/v1" },
      "models": {
        "gpt-4o": {
          "max_tokens": 4096,
          "context_length": 128000
        }
      }
    }
  },
  "model": "chatgpt/gpt-4o"
}
```

No se necesita API key. OpenCode envía una de todas formas; el bridge la ignora.

## Cómo funciona

```
POST /v1/chat/completions  -->  Cola Express (serial, una a la vez)
                                         |
                                  Ventana Electron BrowserWindow
                                  (chatgpt.com, visible, maximizada)
                                         |
                                  Preload escribe el prompt, presiona Enter
                                  Parchea XMLHttpRequest para interceptar
                                  la respuesta SSE en streaming de ChatGPT
                                         |
                                  Extrae texto de los fragmentos streaming
                                  Envía los fragmentos de vuelta vía IPC
                                         |
                                  El proceso principal da forma a OpenAI
                                  formato SSE (delta.content,
                                  finish_reason: stop | tool_calls | error)
Tú  <--  SSE stream  <--  finish_reason: stop | tool_calls | error

POST /v1/images/generations  -->  Mismo flujo, detecta la URL de imagen DALL-E
                                         en la respuesta de la página, devuelve
                                         respuesta estándar de OpenAI para imágenes
```

## Características

### Generación de imágenes DALL-E

Envía un prompt a `POST /v1/images/generations` y recibe una respuesta estándar de OpenAI para imágenes con la URL de la imagen generada.

### Llamadas a herramientas

El modelo puede invocar herramientas a través de etiquetas estilo XML. Los resultados de las herramientas se devuelven al mismo hilo de conversación con retrasos aleatorios para que los turnos de seguimiento se vean naturales.

### Lista de permitidos de herramientas

Solo los nombres de herramientas reconocidos se analizan. Las etiquetas HTML y los corchetes angulares de markdown se dejan intactos en el texto. Se admite el filtrado de herramientas a nivel de solicitud mediante el array `tools` de OpenAI.

### Monitoreo de cuota

- `GET /health` — estado (`ready`/`loading`) + longitud de la cola
- `GET /v1/quota` — estado del servicio, cola, ciclo de reseteo (5 horas) y horas restantes estimadas

## Endpoints

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/health` | Estado + longitud de la cola |
| GET | `/v1/quota` | Estado de cuota + tiempo estimado restante |
| GET | `/v1/models` | Retorna el modelo `gpt-4o` |
| POST | `/v1/chat/completions` | Completados de chat (streaming y no streaming) |
| POST | `/v1/images/generations` | Generación de imágenes DALL-E |

## Construcción

```bash
npm run build
```

Dos compilaciones de TypeScript:

- **Main** (`tsconfig.main.json`) — Node.js, sin DOM. App, ChatGPT, Servidor, Compartido, Scripts.
- **Preload** (`tsconfig.preload.json`) — Renderizador con DOM. Preload, Compartido.

La salida queda en `dist/` (ignorada por git). Punto de entrada: `dist/Main/App/Main.js`.

## Distribución de fuentes

```
src/
  Main/
    App/                Ciclo de vida + estado compartido
      Main.ts             Punto de entrada
      State.ts            Todo el estado mutable en un objeto
      Constants.ts        Puerto, URLs, lista de permitidos de herramientas
      TrayManager.ts      Ícono de bandeja y menú del sistema
    ChatGPT/            Interacción con el modelo
      ChatGPTWindow.ts    BrowserWindow + manejadores IPC
      PromptBuilder.ts    Mensajes de OpenAI a string de prompt
      StreamHandler.ts    Escritura SSE, vaciado, finalización, manejadores de imagen
      ToolParser.ts       Análisis de etiquetas XML y tool_call
    Server/             Enfrentamiento HTTP
      ApiServer.ts        Rutas de Express (incl. /v1/images/generations)
      RequestQueue.ts     Cola serializada con retrasos, sondeo de imagen
  Preload/             Preload del renderizador (nodeIntegration: true)
    PreloadEntry.ts       Punto de entrada
    ChatGPTUi.ts          Escritura en textarea, presionar Enter, sondeo de URL de imagen
    XhrPatch.ts           Parche de mono de XMLHttpRequest
  Shared/              Compartido entre principal y preload
    Types.ts              Todas las interfaces
  Scripts/             Utilidades independientes
    GenCerts.ts           Generador de certificados RSA (opcional)
```

## Crédito e inspiración

Este bridge sigue el patrón del proyecto [deepseek-bridge](https://github.com/kusoidev/deepseek-bridge) de kusoidev: una app Electron que expone una API Express compatible con OpenAI, usa preload con `nodeIntegration: true` y `contextIsolation: false`, y hace monkey-patch de `XMLHttpRequest` para leer respuestas en streaming desde la interfaz web.

Gracias al autor original por publicar la arquitectura que hizo posible este bridge.

---

## ¿Qué pasa si Claude o ChatGPT actualizan su web?

Este bridge es **frágil ante actualizaciones de la interfaz web**. Depende de selectores de DOM concretos (por ejemplo, `textarea[data-testid="prompt-textarea"]` para escribir, botones de envío, y la estructura de las respuestas SSE/XHR que intercala la página). Si Anthropic o OpenAI cambian sus clases CSS, IDs, la forma de empaquetar el streaming o cualquier parte del flujo de red, el preload y el `XhrPatch` dejarán de funcionar y habrá que actualizar los selectores y el parser manualmente. No hay adaptación automática: cada cambio en la web de Claude o ChatGPT puede romper el bridge hasta que alguien revise y parchee el código.

---

## Problemas conocidos con Cloudflare

La automatización de claude.ai y chatgpt.com se topa frecuentemente con Cloudflare. Se han observado timeouts (60s), respuestas HTML en lugar de JSON, y bloqueos de requests automatizados incluso con perfil real de Brave y ventana visible (head). Actualmente se requiere **inicio de sesión manual** dentro de la ventana Electron; el puente abre la sesión pero no puede eludir la verificación de Cloudflare por sí solo. Si Cloudflare cambia sus reglas de detección de bots, el bridge puede dejar de responder hasta que se encuentre una nueva forma de sortearlo.

---

## Visibilidad

Estos repositorios son **públicos**. Cualquiera puede clonarlos, hacerles fork y usarlos. No contienen credenciales, tokens, cookies ni información personal.

---

## Requisitos

- Node.js 20+
- npm
- Una cuenta de ChatGPT

## Limitaciones

- Un solo hilo de conversación: cambiar de proyectos sin iniciar un nuevo chat en el lado de ChatGPT filtra contexto entre ellos
- Los prompts se escriben en un elemento contenteditable real carácter por carácter; los prompts muy largos tardan un momento en enviarse
- Una solicitud a la vez: la cola es estrictamente serial
- Solo probado en Linux. Electron es multiplataforma pero macOS y Windows no están verificados
- Requiere inicio de sesión manual dentro de la ventana Electron (chatgpt.com)
- La generación de imágenes DALL-E depende del comportamiento de la interfaz web de ChatGPT

## Licencia

MIT — ve [LICENSE](./LICENSE) para el texto completo.

Este proyecto es una herramienta de automatización de navegador. No es una obra derivada de OpenAI. No contiene, agrupa ni redistribuye ningún código, activos o materiales propietarios de OpenAI. La ventana del navegador que controla se conecta al sitio web públicamente accesible de chatgpt.com usando tus propias credenciales, exactamente como lo haría un humano.
