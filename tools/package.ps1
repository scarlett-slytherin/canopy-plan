param(
  [Parameter(Mandatory)]
  [string]$OutputPath
)

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$dist = Join-Path $project 'dist'
$destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
$distPrefix = $dist + [System.IO.Path]::DirectorySeparatorChar
if ($destination.StartsWith($distPrefix, [StringComparison]::OrdinalIgnoreCase) -or
    -not $destination.EndsWith('.zip', [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Choose a .zip output path outside the dist directory.'
}
if (Test-Path -LiteralPath $destination) {
  throw 'The destination already exists. Choose another output path.'
}

Push-Location -LiteralPath $project
try {
  node --test
  if ($LASTEXITCODE -ne 0) { throw 'Canopy Plan tests failed.' }
  node tools/build.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Canopy Plan build failed.' }

  [System.IO.Compression.ZipFile]::CreateFromDirectory(
    $dist, $destination, [System.IO.Compression.CompressionLevel]::Optimal, $false
  )
  $archive = [System.IO.Compression.ZipFile]::OpenRead($destination)
  try {
    $index = $archive.GetEntry('index.html')
    if ($null -eq $index -or $index.Length -eq 0) {
      throw 'Packaged build is missing index.html at the ZIP root.'
    }
  } finally {
    $archive.Dispose()
  }
  Get-FileHash -Algorithm SHA256 -LiteralPath $destination
} finally {
  Pop-Location
}
