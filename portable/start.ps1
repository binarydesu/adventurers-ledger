<#
  Adventurer's Ledger - start script for Windows.

  Double-click start.cmd (this computer only) or start-lan.cmd (other devices in your network may connect).
  Manual call:  powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1 [-Lan] [-Port 8080] [-NoBrowser]

  Uses an installed Node.js 22 or newer. If there is none, it downloads the official portable Node.js
  from nodejs.org into the "runtime" folder next to this script and verifies its SHA-256 checksum.
  Nothing is installed system-wide; delete the folder to remove everything.
  Settings: optional file "ledger.env" next to this script (KEY=VALUE per line, see ledger.env.example).
#>
[CmdletBinding()]
param(
	[switch]$Lan,
	[int]$Port = 0,
	[switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # the progress bar slows downloads down a lot in Windows PowerShell 5.1
$Root = $PSScriptRoot
$NodeMajor = 26      # Node.js line that is downloaded when none is installed
$MinMajor = 22       # oldest Node.js line the app supports

function Get-NodeMajor([string]$Exe) {
	try {
		$v = & $Exe --version 2>$null
		if ($v -match '^v(\d+)\.') { return [int]$Matches[1] }
	} catch { }
	return 0
}

function Install-PortableNode {
	[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
	$arch = 'x64'
	if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { $arch = 'arm64' }

	$pinVersion = Join-Path $Root 'runtime-pins\node-version.txt'
	$pinSums = Join-Path $Root 'runtime-pins\SHASUMS256.txt'
	if ((Test-Path $pinVersion) -and (Test-Path $pinSums)) {
		# Release packages carry the expected version and checksums, so a changed download is detected.
		$version = (Get-Content $pinVersion -Raw).Trim()
		$sums = Get-Content $pinSums
		Write-Host "Node.js $MinMajor or newer was not found. Downloading portable Node.js $version from nodejs.org ..."
	} else {
		Write-Host "Node.js $MinMajor or newer was not found. Downloading the current portable Node.js $NodeMajor LTS from nodejs.org ..."
		$index = Invoke-RestMethod -UseBasicParsing -Uri 'https://nodejs.org/dist/index.json'
		$release = $index | Where-Object { $_.version -like "v$NodeMajor.*" -and $_.lts } | Select-Object -First 1
		if (-not $release) { throw "No Node.js $NodeMajor LTS release found on nodejs.org." }
		$version = $release.version
		$sums = ([string](Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/$version/SHASUMS256.txt").Content) -split "`n"
	}
	if ($version -notmatch '^v\d+\.\d+\.\d+$') { throw "Unexpected Node.js version '$version'." }

	$file = "node-$version-win-$arch.zip"
	$pattern = '^([0-9a-f]{64})\s+' + [regex]::Escape($file) + '\s*$'
	$line = $sums | Where-Object { $_ -match $pattern } | Select-Object -First 1
	if (-not $line) { throw "No checksum for $file." }
	$expected = ([regex]::Match($line, '^[0-9a-f]{64}')).Value

	$runtime = Join-Path $Root 'runtime'
	New-Item -ItemType Directory -Force -Path $runtime | Out-Null
	$zip = Join-Path $runtime $file
	Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/$version/$file" -OutFile $zip
	$actual = (Get-FileHash -Algorithm SHA256 -Path $zip).Hash.ToLowerInvariant()
	if ($actual -ne $expected) {
		Remove-Item $zip -Force
		throw "Checksum mismatch for $file. The download was deleted."
	}
	$extract = Join-Path $runtime 'extract'
	$target = Join-Path $runtime 'node'
	if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
	Expand-Archive -Path $zip -DestinationPath $extract
	if (Test-Path $target) { Remove-Item $target -Recurse -Force }
	Move-Item -Path (Join-Path $extract "node-$version-win-$arch") -Destination $target
	Remove-Item $extract -Recurse -Force
	Remove-Item $zip -Force
	Write-Host "Portable Node.js $version is ready in $target"
	return (Join-Path $target 'node.exe')
}

try {
	# Settings from ledger.env
	$envFile = Join-Path $Root 'ledger.env'
	if (Test-Path $envFile) {
		foreach ($raw in Get-Content $envFile) {
			$t = $raw.Trim()
			if ($t -eq '' -or $t.StartsWith('#')) { continue }
			$i = $t.IndexOf('=')
			if ($i -lt 1) { continue }
			$key = $t.Substring(0, $i).Trim()
			$value = $t.Substring($i + 1).Trim()
			if ($value.Length -ge 2 -and $value.StartsWith('"') -and $value.EndsWith('"')) { $value = $value.Substring(1, $value.Length - 2) }
			if ($key -match '^[A-Z][A-Z0-9_]{0,63}$') { Set-Item -Path "Env:$key" -Value $value }
		}
	}
	if ($Port -gt 0) { $env:PORT = "$Port" }
	if (-not $env:PORT) { $env:PORT = '8080' }
	if ($Lan) { $env:HOST = '0.0.0.0' } elseif (-not $env:HOST) { $env:HOST = '127.0.0.1' }
	if (-not $env:STORAGE_DIR) { $env:STORAGE_DIR = Join-Path $Root 'storage' }
	$env:STATIC_DIR = Join-Path $Root 'client\dist'
	$env:NODE_ENV = 'production'

	# Find Node.js: portable copy first, then an installed one, otherwise download.
	$node = $null
	$portable = Join-Path $Root 'runtime\node\node.exe'
	if ((Test-Path $portable) -and ((Get-NodeMajor $portable) -ge $MinMajor)) { $node = $portable }
	if (-not $node) {
		$cmd = Get-Command node -ErrorAction SilentlyContinue
		if ($cmd -and ((Get-NodeMajor $cmd.Source) -ge $MinMajor)) { $node = $cmd.Source }
	}
	if (-not $node) { $node = Install-PortableNode }

	Write-Host ''
	Write-Host "Adventurer's Ledger"
	Write-Host "  Data folder: $env:STORAGE_DIR"
	$proc = Start-Process -FilePath $node -ArgumentList 'server\index.js' -WorkingDirectory $Root -NoNewWindow -PassThru

	$healthy = $false
	for ($n = 0; $n -lt 60; $n++) {
		Start-Sleep -Milliseconds 500
		if ($proc.HasExited) { break }
		& $node (Join-Path $Root 'server\healthcheck.js')
		if ($LASTEXITCODE -eq 0) { $healthy = $true; break }
	}
	if ($healthy) {
		$scheme = 'http'
		if ($env:TLS_CERT_FILE) { $scheme = 'https' }
		$url = "${scheme}://localhost:$($env:PORT)/"
		Write-Host ''
		Write-Host "  Running at $url"
		if ($Lan) {
			try {
				Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
					Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
					ForEach-Object { Write-Host "  In your network: ${scheme}://$($_.IPAddress):$($env:PORT)/" }
			} catch { }
			Write-Host '  Windows may ask whether Node.js may accept connections: allow it for private networks only.'
		}
		Write-Host '  First start: create the admin account in the browser.'
		Write-Host '  Stop: press Ctrl+C or close this window.'
		Write-Host ''
		if (-not $NoBrowser) { Start-Process $url }
	}
	Wait-Process -Id $proc.Id
} catch {
	Write-Host ''
	Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
	Write-Host 'If the download is blocked, install Node.js 22 or newer from https://nodejs.org and start again.'
	exit 1
}
