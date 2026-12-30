# What Projectbook.bat runs when there is no recent enough Node: leaves Projectbook's own copy in .node.
$ErrorActionPreference = 'Stop'
# Without this the download is many times slower in Windows PowerShell.
$ProgressPreference = 'SilentlyContinue'

$version = 'v22.24.0'
# From https://nodejs.org/dist/v22.24.0/SHASUMS256.txt
$hashes = @{
	x64 = '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'
	arm64 = '05f458a6f16a9f035b1ee8e007416892b081fc3e3ce89f8f60feba99a8efae61'
}

$target = Join-Path $PSScriptRoot '.node'
# Its own folder, so a download left halfway or a second double click does not get in the way.
$work = Join-Path $PSScriptRoot ".node-$PID"
try {
	Write-Host 'Getting what Projectbook needs to run. This happens only once...'
	$arch = if ("$env:PROCESSOR_ARCHITECTURE $env:PROCESSOR_ARCHITEW6432" -match 'ARM64') { 'arm64' } else { 'x64' }
	$name = "node-$version-win-$arch"
	$zip = Join-Path $work 'node.zip'
	New-Item -ItemType Directory -Force $work | Out-Null
	[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
	Invoke-WebRequest "https://nodejs.org/dist/$version/$name.zip" -OutFile $zip -UseBasicParsing
	if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $hashes[$arch]) { throw 'The downloaded file is not the expected one.' }
	Add-Type -AssemblyName System.IO.Compression.FileSystem
	[IO.Compression.ZipFile]::ExtractToDirectory($zip, $work)
	if (Test-Path $target) { Remove-Item $target -Recurse -Force }
	Move-Item (Join-Path $work $name) $target
} catch {
	Write-Host ''
	Write-Host 'What Projectbook needs could not be downloaded. Check your internet connection and open it again.'
	Write-Host "Detail: $($_.Exception.Message)"
	exit 1
} finally {
	if (Test-Path $work) { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
}
