# Instalar y abrir Software Factory en Orca

En **Orca Desktop para macOS**, instalá Software Factory desde **Settings → Plugins → Add plugin → From a folder…**. Cuando lo apruebes, abrí un workspace y hacé clic en **Software Factory**, el ícono de bloques de la barra lateral derecha. Ese botón abre el panel dentro de Orca. [Instalar plugins en Orca](https://orca.dev/docs/plugins/overview#from-a-folder) · [Captura del panel](screenshots/orca-native-live.png)

El paquete de esta entrega se distribuye como archivo descargable. Para que Software Factory aparezca en el buscador de Plugins antes de instalarlo, hace falta listar el paquete compilado en un catálogo Git. Ese catálogo puede ser privado. [Catálogos de Orca](https://orca.dev/docs/plugins/catalogs)

## Para qué sirve el proceso en Linux

Orca carga la interfaz desde el paquete instalado en la Mac. El proceso en Linux recibe y conserva los eventos del Orchestrator y de los agentes. Orca aporta el estado de sus agentes y las sesiones disponibles. Software Factory necesita además saber a qué ticket e intento corresponde cada intervención, qué resultado produjo y si requiere correcciones o una respuesta humana. El panel lee esos datos del proceso en Linux a través del túnel SSH sobre Tailscale.

Podés instalar y abrir el panel antes de iniciar el proceso. La vista mostrará **Sin conexión** hasta tener una fuente de datos. El proceso escucha en `127.0.0.1:4319` del servidor y el túnel lo hace accesible en `127.0.0.1:4319` de tu Mac. La UI, el historial y la API pueden mantenerse privados. `npm start` alcanza para ponerlo en marcha. Systemd es opcional y ejecuta el mismo servicio en segundo plano y lo reinicia si falla. [Arquitectura y recorrido de un evento](architecture.md)

## 1. Instalar la interfaz en la Mac

Usá Orca Desktop 1.4.316 o posterior. Copiá `dist/software-factory-orca.tar.gz` a la Mac y descomprimilo. Si necesitás generar el archivo, ejecutá `npm ci` y luego `npm run package` en una copia del repositorio con Node.js 24.

Si el archivo está en el checkout del servidor, podés copiarlo y descomprimirlo así. Cambiá `servidor-tailnet` por el hostname Tailscale del servidor.

```bash
mkdir -p "$HOME/Library/Application Support/SoftwareFactory"
scp orca@servidor-tailnet:~/software-factory/dist/software-factory-orca.tar.gz /tmp/software-factory-orca.tar.gz
tar -xzf /tmp/software-factory-orca.tar.gz -C "$HOME/Library/Application Support/SoftwareFactory"
```

1. En Orca, entrá a **Settings → Plugins** y activá el sistema de plugins si aparece **Turn on plugins**.
2. Elegí **Add plugin → From a folder…** y seleccioná la carpeta `plugin` descomprimida, que contiene `orca-plugin.json`.
3. Revisá los permisos, instalá y verificá que **Software Factory** esté habilitado en **Installed**.
4. Volvé al workspace, desplegá la barra lateral derecha y elegí **Software Factory**.

Podés abrirlo por CLI desde la Mac con `orca plugin open local.software-factory --panel factory` después de instalarlo desde la carpeta local.

### Probar el panel con datos de ejemplo

Con el repositorio y Node.js 24 en la Mac, ejecutá `npm ci` y después `SF_PORT=4319 npm run demo`. Abrí **Software Factory** en Orca. Vas a ver **Modo demo** y los tickets de ejemplo. El panel usa esa fuente local mientras esté corriendo. Elegí esta prueba o el túnel del paso 3 para el puerto 4319.

## 2. Iniciar el servicio en Linux para ver ejecuciones reales

Copiá el repositorio a `~/software-factory` en el servidor. Con Node.js 24, ejecutá los comandos siguientes.

```bash
cd ~/software-factory
npm ci
npm run build

umask 077
mkdir -p .factory
cp -n .env.example .env
cp -n examples/projects.json .factory/projects.json
cp -n examples/emitter.env .factory/emitter.env
chmod 600 .env .factory/projects.json .factory/emitter.env
```

Editá `.factory/projects.json`. Elegí el ID, la raíz autorizada del proyecto y dos tokens aleatorios independientes. Podés generar cada token con `openssl rand -hex 32`. Configurá `.factory/emitter.env` con el mismo ID y el token de escritura. Editá `.env` si la ruta a `ai-skills` difiere del ejemplo.

```bash
npm start
```

Desde otra terminal Linux, `curl -fsS http://127.0.0.1:4319/health` debe devolver `{"mode":"live"}`.

## 3. Conectar la Mac al servicio

Abrí el túnel en una terminal Mac y mantenelo activo.

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:4319:127.0.0.1:4319 orca@servidor-tailnet
```

En el panel **Software Factory**, ingresá el token de lectura de `.factory/projects.json`. Si usás otro puerto local para el túnel, actualizá **Puerto de Software Factory** en los ajustes del plugin. Con el túnel abierto, también podés ver el dashboard en el navegador en `http://127.0.0.1:4319`.

Conservá el emparejamiento habitual en **Settings → Remote Orca Servers** para acceder a las sesiones de Orca. El túnel conecta específicamente con el historial de Software Factory.

## 4. Emitir los primeros eventos

En Linux, configurá `SF_EVENTS_ENV` con una ruta absoluta al archivo de escritura y usá `~/software-factory/src/cli.ts` como comando o invocalo con Node desde el Orchestrator. El tablero se llena a partir de esos eventos. Probá con un ticket de prueba siguiendo los ejemplos de [eventos](events.md), y luego incorporá el bloque propuesto a [traceability](traceability-integration.md).

## Opcional. Mantener el servicio activo con systemd

Después de verificar `npm start`, podés dejar que systemd inicie el servicio con la sesión del usuario y lo reinicie si falla. Detené el proceso manual antes de activar la unidad, para liberar el puerto. El ejemplo toma la ruta del Node activo en NVM.

```bash
cd ~/software-factory
printf 'PATH=%s:/usr/local/bin:/usr/bin:/bin\n' "$(dirname "$(command -v node)")" > .factory/node.env
install -Dm644 deploy/software-factory.service ~/.config/systemd/user/software-factory.service
systemctl --user daemon-reload
systemctl --user enable --now software-factory.service
systemctl --user status software-factory.service
```

Si el servicio debe seguir activo tras cerrar sesión, configurá el inicio persistente del gestor de usuario según la administración del host.

## Desarrollo local

Después de compilar, ejecutá `node src/runtime/main.ts --demo` y `npm run dev` en terminales separadas para tener recarga de Vite. `orca plugin dev watch /ruta/al/repositorio/dist/plugin --json` observa el directorio empaquetado en el Desktop. Ejecutá `npm run build` después de editar el código fuente del panel o el worker.

## Opcional. Distribuir el plugin por catálogo privado

El catálogo ofrece el paquete del panel para que los usuarios lo encuentren y lo instalen desde Plugins. Para armarlo, copiá `dist/plugin` a una ruta versionada del repositorio de distribución, validalo y creá un commit. La CLI calcula el release sobre el commit.

```bash
orca plugin validate plugins/software-factory --json
orca plugin release-entry plugins/software-factory --json
orca plugin validate orca-catalog.json --json
```

Usá el release real para la entrada `<owner>.software-factory`. Orca deriva el dueño de la fuente Git. [Publicar un plugin y un catálogo](https://orca.dev/docs/plugins/publish)
