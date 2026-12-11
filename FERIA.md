# Demo de Dulce Pimentón desde redes externas

Esta configuración mantiene PHP/MySQL en Laragon y publica temporalmente la web ASP.NET y su proxy mediante un túnel HTTPS. No publiques el puerto 80 de Laragon.

## Requisitos

- Laragon iniciado con Apache y la API disponible localmente en `http://localhost/dulce_pimenton_api/`.
- .NET 10 SDK.
- `cloudflared` instalado en el PC.
- Una contraseña fuerte para el panel de empleados.

## Arranque

Inicia Laragon con Apache y MySQL. Después, abre PowerShell en la raíz del repositorio y ejecuta:

```powershell
.\Iniciar-Feria.ps1
```

El script comprueba la API local, solicita la contraseña del panel sin mostrarla y arranca la web y el túnel. Mantén la ventana abierta durante la feria. Si PowerShell bloquea el script, ejecútalo con `powershell -ExecutionPolicy Bypass -File .\Iniciar-Feria.ps1`.

Cloudflare mostrará una URL HTTPS temporal, por ejemplo `https://nombre-aleatorio.trycloudflare.com`. Comparte esa URL con empleados y clientes. Al reiniciar el túnel puede cambiar.

## Panel de empleados

Abre la URL HTTPS del túnel en el navegador e inicia sesión con la contraseña introducida al arrancar ASP.NET. La consulta de pedidos y el cambio de estado requieren esa sesión.

## App móvil

En cada teléfono, abre la pestaña **Historial** y pulsa **Configurar conexión para la feria**. Pega la URL HTTPS del túnel y confirma que la comprobación de conexión sea correcta. El dispositivo guarda esa URL; si el túnel cambia, actualízala en cada teléfono.

## Límites de exposición

- El túnel debe apuntar únicamente a `http://localhost:5243`.
- No crees un túnel para el puerto 80 ni publiques directamente la carpeta `dulce_pimenton_api`.
- Laragon debe permanecer iniciado durante la feria, ya que el proxy ASP.NET reenvía las peticiones a PHP local.
- El endpoint de creación de pedidos es público para permitir compras desde la app; está validado y limitado por IP. No uses este túnel temporal como alojamiento de producción.
