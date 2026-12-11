$ErrorActionPreference = 'Stop'

$projectPath = Join-Path $PSScriptRoot 'DulcePimiento_WEB\DulcePimiento_WEB.csproj'
$cloudflaredCommand = Get-Command cloudflared -ErrorAction SilentlyContinue
$cloudflaredPath = if ($cloudflaredCommand) {
	$cloudflaredCommand.Source
} else {
	'C:\Program Files (x86)\cloudflared\cloudflared.exe'
}

if (-not (Test-Path $projectPath)) {
	throw "No se encontró el proyecto web: $projectPath"
}

if (-not (Test-Path $cloudflaredPath)) {
	throw 'No se encontró cloudflared. Cierra y vuelve a abrir PowerShell después de instalarlo.'
}

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
	throw 'No se encontró el SDK de .NET. Instala .NET 10 SDK antes de iniciar la feria.'
}

$securePassword = Read-Host 'Introduce una contraseña fuerte para el panel de empleados' -AsSecureString
if ($securePassword.Length -lt 12) {
	throw 'La contraseña debe tener al menos 12 caracteres.'
}

$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
	$env:Admin__Password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
} finally {
	[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
}

$env:ASPNETCORE_ENVIRONMENT = 'Production'

try {
	$null = Invoke-WebRequest -Uri 'http://localhost/dulce_pimenton_api/obtener_pedidos.php' -TimeoutSec 10 -UseBasicParsing
} catch {
	Remove-Item Env:Admin__Password -ErrorAction SilentlyContinue
	throw 'Laragon no responde. Inicia Apache y MySQL y verifica la API antes de continuar.'
}

$server = $null
try {
	$quotedProjectPath = '"' + $projectPath + '"'
	$server = Start-Process -FilePath 'dotnet' -ArgumentList @(
		'run',
		'--no-launch-profile',
		'--project', $quotedProjectPath,
		'--urls', 'http://localhost:5243'
	) -PassThru -NoNewWindow

	$serverReady = $false
	for ($attempt = 0; $attempt -lt 60; $attempt++) {
		if ($server.HasExited) {
			throw 'La web ASP.NET se cerró antes de iniciar. Revisa los errores de compilación.'
		}

		try {
			$health = Invoke-RestMethod -Uri 'http://localhost:5243/api/health' -TimeoutSec 2
			if ($health.status -eq 'ok') {
				$serverReady = $true
				break
			}
		} catch {
			Start-Sleep -Seconds 1
		}
	}

	if (-not $serverReady) {
		throw 'La web no respondió en http://localhost:5243/api/health.'
	}

	Write-Host 'Web lista. Iniciando el túnel HTTPS; deja esta ventana abierta.'
	& $cloudflaredPath tunnel --url http://localhost:5243
} finally {
	if ($server -and -not $server.HasExited) {
		& taskkill.exe /PID $server.Id /T /F *> $null
	}

	Remove-Item Env:Admin__Password -ErrorAction SilentlyContinue
	Remove-Item Env:ASPNETCORE_ENVIRONMENT -ErrorAction SilentlyContinue
}
