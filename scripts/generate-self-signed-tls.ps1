$ErrorActionPreference = 'Stop'

$certDir = Join-Path $PSScriptRoot '..\nginx\certs'
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

$cert = New-SelfSignedCertificate `
  -DnsName 'localhost' `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -KeyAlgorithm RSA `
  -KeyLength 2048 `
  -NotAfter (Get-Date).AddDays(365)

$certPassword = ConvertTo-SecureString -String ([guid]::NewGuid().ToString()) -Force -AsPlainText
$pfxPath = Join-Path $env:TEMP "elite-track-tls.pfx"
Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $certPassword | Out-Null

openssl pkcs12 -in $pfxPath -nocerts -nodes -out (Join-Path $certDir 'tls.key')
openssl pkcs12 -in $pfxPath -clcerts -nokeys -out (Join-Path $certDir 'tls.crt')
Remove-Item $pfxPath -Force

Write-Host "Development self-signed certificate created in nginx/certs."
