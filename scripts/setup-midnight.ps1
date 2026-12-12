$ErrorActionPreference = 'Stop'
function Invoke-CheckedDocker {
  docker @args
  if ($LASTEXITCODE -ne 0) { throw 'Docker command failed.' }
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  Invoke-CheckedDocker info --format '{{.ServerVersion}}'
  $managed = Join-Path $PWD 'contracts/managed'
  New-Item -ItemType Directory -Force -Path $managed | Out-Null
  $archive = Join-Path $managed 'compiler.zip'
  $checksum = '883166d4f9aff4eca22173728335d6697dc5ff00ca447892905b57d903391f27'
  if (!(Test-Path $archive) -or (Get-FileHash $archive).Hash -ne $checksum) {
    $release = 'https://github.com/midnightntwrk/compact/releases/download/compactc-v0.37.0'
    Invoke-WebRequest "$release/compactc_v0.37.0_x86_64-unknown-linux-musl.zip" -OutFile $archive
  }
  if ((Get-FileHash $archive).Hash -ne $checksum) { throw 'Compact compiler checksum mismatch.' }
  Invoke-CheckedDocker run --rm --platform linux/amd64 -v "${PWD}/contracts:/work" -w /work alpine:3.20 sh -c 'unzip -oq managed/compiler.zip -d managed/compiler && export PATH=/work/managed/compiler:$PATH && compactc.bin bidora.compact managed/bidora'
  Set-Content -LiteralPath (Join-Path $managed 'bidora/package.json') '{"type":"module"}'

  $containers = docker ps -a --format '{{.Names}}'
  if ($containers -contains 'bidora-proof-v9') {
    Invoke-CheckedDocker start bidora-proof-v9
  } else {
    Invoke-CheckedDocker run -d --name bidora-proof-v9 -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
  }
  if ($containers -contains 'bidora-verifier-builder') {
    Invoke-CheckedDocker start bidora-verifier-builder
  } else {
    Invoke-CheckedDocker run -d --name bidora-verifier-builder -v "${PWD}/scripts/midnight-verifier:/project" -v bidora-rust-cache:/usr/local/cargo/registry -v bidora-rust-build:/target -w /project -e CARGO_TARGET_DIR=/target -e CARGO_PROFILE_DEV_DEBUG=0 rust:1.93-slim-bookworm sleep infinity
  }
  Invoke-CheckedDocker exec bidora-verifier-builder rustup toolchain install 1.95.0 --profile minimal
  Invoke-CheckedDocker exec bidora-verifier-builder cargo +1.95.0 build --locked -j 6
} finally { Pop-Location }

