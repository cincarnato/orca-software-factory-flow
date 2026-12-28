# Instalar Software Factory

Usá Orca Desktop 1.4.316 o posterior. Abrí **Settings → Plugins → Add plugin → From a Git URL…** y pegá la URL del repositorio.

```text
https://github.com/cincarnato/orca-software-factory-flow.git
```

Elegí **Continuar**, revisá el acceso al worker y activá Software Factory. Orca descarga el manifiesto de la raíz y el panel compilado desde el mismo commit. [Instalar por Git URL en Orca](https://orca.dev/docs/plugins/overview#from-git)

Volvé a un workspace y hacé clic en el ícono de bloques de **Software Factory** en la barra lateral derecha. Al abrirlo, consulta el entorno local y los servidores ya emparejados. Elegí **Todos los entornos** o un servidor concreto. La conexión al servidor usa el emparejamiento que Orca Desktop ya tiene configurado.

En macOS, también podés abrir el panel de la instalación Git con `orca plugin open cincarnato.software-factory --panel factory`. Orca usa el prefijo `local.` para instalaciones desde carpeta.

## Compilar o instalar desde carpeta

Para generar un paquete desde el código necesitás Node.js 24 y npm en la máquina de desarrollo.

```bash
npm ci
npm run package
```

Descomprimí el resultado `dist/software-factory-orca.tar.gz` y elegí la carpeta `plugin` en **Add plugin → From a folder…**. Para actualizar una instalación por Git URL, usá **Updates** en Orca.

## Actualizar los archivos que se instalan por Git

Después de cambiar el plugin, ejecutá `npm run build:git` y versioná los cambios de `bundle/` junto con el código y el `orca-plugin.json` de la raíz. El paquete para carpeta local usa el mismo manifiesto y archivos compilados. [Publicar un plugin y catálogo](https://orca.dev/docs/plugins/publish)
