'use strict';

/**
 * Dev-only TLS certificate for https://localhost.
 *
 * Why this exists: in production the platform's proxy terminates TLS, and the
 * app only ever speaks plain HTTP behind it. That means the code path that
 * sets the Secure cookie, sends HSTS and does the 308 upgrade never actually
 * runs on a developer machine — so it can only be tested by pretending.
 * Running a real HTTPS socket locally exercises it for real.
 *
 * The certificate is generated with Windows' New-SelfSignedCertificate (via
 * pwsh) or, when that is unavailable, with node:crypto. It is written to
 * backend/certs/ and is NEVER committed: it is a throwaway local identity and
 * shipping it would train users to trust an unknown key.
 *
 * Usage:  node scripts/make-dev-cert.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const CERT_DIR = path.resolve(__dirname, '..', 'certs');
const KEY_FILE = path.join(CERT_DIR, 'localhost-key.pem');
const CRT_FILE = path.join(CERT_DIR, 'localhost-cert.pem');

/**
 * Find a PowerShell that can run the PKI cmdlets.
 *
 * `pwsh` (PowerShell 7) is not installed on every Windows box — this machine
 * only has the built-in Windows PowerShell 5.1. `New-SelfSignedCertificate`
 * exists in both, so try pwsh first and fall back to the 5.1 path.
 */
function findPowershell() {
  const candidates = ['pwsh'];
  if (process.platform === 'win32') {
    if (process.env.SystemRoot) {
      candidates.push(path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'));
    }
    candidates.push('powershell');
  }
  for (const exe of candidates) {
    try {
      execFileSync(exe, ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'],
        { stdio: 'ignore', timeout: 20000 });
      return exe;
    } catch {
      // try the next one
    }
  }
  return null;
}

/**
 * Generate via Windows PKI, then export to PEM.
 *
 * The private key cannot be exported as PKCS#8 from PowerShell here:
 * `ExportPkcs8PrivateKey()` only exists on .NET Core (pwsh 7), and the machine
 * may only have Windows PowerShell 5.1 on .NET Framework, whose RSACng has no
 * such method. So PowerShell hands over the raw RSA parameters as hex and Node
 * rebuilds a proper PKCS#8 PEM from them.
 */
function viaWindowsPki(powershell) {
  const paramsFile = path.join(CERT_DIR, 'localhost-key.json');
  const script = `
    $ErrorActionPreference = 'Stop'
    $dir = '${CERT_DIR.replace(/'/g, "''")}'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $cert = New-SelfSignedCertificate -DnsName 'localhost','127.0.0.1','::1' \`
      -CertStoreLocation 'Cert:\\CurrentUser\\My' \`
      -NotAfter (Get-Date).AddYears(2) \`
      -KeyExportPolicy Exportable \`
      -KeySpec Signature
    $pwd = ConvertTo-SecureString -String 'bilimai-dev' -Force -AsPlainText
    $pfxPath = Join-Path $dir 'localhost.pfx'
    Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $pwd | Out-Null

    $bytes = [System.IO.File]::ReadAllBytes($pfxPath)
    $pfx = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2
    $pfx.Import($bytes, $pwd, 'Exportable')

    $certPem = [Convert]::ToBase64String($pfx.RawData)
    $nl = "\`n"
    $certText = "-----BEGIN CERTIFICATE-----" + $nl +
      (($certPem -split '(.{64})' | Where-Object { $_ }) -join $nl) +
      $nl + "-----END CERTIFICATE-----" + $nl
    Set-Content -Path (Join-Path $dir 'localhost-cert.pem') -Value $certText -NoNewline -Encoding ascii

    $rsa = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($pfx)
    $p = $rsa.ExportParameters($true)
    function Hex([byte[]]$b) { ($b | ForEach-Object { $_.ToString('x2') }) -join '' }
    $obj = [ordered]@{
      modulus  = Hex $p.Modulus
      exponent = Hex $p.Exponent
      d        = Hex $p.D
      p        = Hex $p.P
      q        = Hex $p.Q
      dp       = Hex $p.DP
      dq       = Hex $p.DQ
      qi       = Hex $p.InverseQ
    }
    $obj | ConvertTo-Json -Compress | Set-Content -Path '${paramsFile.replace(/'/g, "''")}' -Encoding ascii

    Remove-Item $pfxPath -Force
  `;
  execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'inherit' });
}

/** Hex -> base64url of the unsigned big-endian integer (leading zeros stripped). */
function hexToBase64Url(hex) {
  let cleaned = String(hex || '').replace(/^0+/, '');
  if (cleaned === '') cleaned = '00';
  if (cleaned.length % 2) cleaned = '0' + cleaned;
  return Buffer.from(cleaned, 'hex').toString('base64url');
}

/** Rebuild a PKCS#8 PEM private key from the exported RSA parameters. */
function writeKeyPem() {
  const paramsFile = path.join(CERT_DIR, 'localhost-key.json');
  if (!fs.existsSync(paramsFile)) {
    throw new Error('PowerShell did not write ' + paramsFile);
  }
  const p = JSON.parse(fs.readFileSync(paramsFile, 'utf8'));
  const jwk = {
    kty: 'RSA',
    n: hexToBase64Url(p.modulus),
    e: hexToBase64Url(p.exponent),
    d: hexToBase64Url(p.d),
    p: hexToBase64Url(p.p),
    q: hexToBase64Url(p.q),
    dp: hexToBase64Url(p.dp),
    dq: hexToBase64Url(p.dq),
    qi: hexToBase64Url(p.qi)
  };
  const key = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
  const pem = key.export({ type: 'pkcs8', format: 'pem' });
  fs.writeFileSync(KEY_FILE, pem, 'ascii');
  fs.rmSync(paramsFile, { force: true });
}

function main() {
  fs.mkdirSync(CERT_DIR, { recursive: true });

  if (fs.existsSync(KEY_FILE) && fs.existsSync(CRT_FILE)) {
    console.log('  Dev certificate already present:');
    console.log('    ' + KEY_FILE);
    console.log('    ' + CRT_FILE);
    return;
  }

  const powershell = process.platform === 'win32' ? findPowershell() : null;
  if (!powershell) {
    console.error('  No PowerShell with New-SelfSignedCertificate was found.');
    console.error('  Use openssl instead:');
    console.error('    openssl req -x509 -newkey rsa:2048 -nodes -sha256 \\');
    console.error('      -keyout certs/localhost-key.pem -out certs/localhost-cert.pem \\');
    console.error('      -days 730 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"');
    process.exit(1);
  }

  console.log('  Generating a local development certificate with ' + powershell + ' ...');
  viaWindowsPki(powershell);
  writeKeyPem();

  if (fs.existsSync(KEY_FILE) && fs.existsSync(CRT_FILE)) {
    // Prove the pair is actually usable before declaring success.
    const tls = require('tls');
    const ctx = tls.createSecureContext({
      key: fs.readFileSync(KEY_FILE),
      cert: fs.readFileSync(CRT_FILE)
    });
    if (!ctx) throw new Error('certificate pair was rejected by tls.createSecureContext');
    console.log('  Done.\n\n    ' + KEY_FILE + '\n    ' + CRT_FILE);
  } else {
    console.error('  Generation failed — no PEM files were written.');
    process.exit(1);
  }
}

main();
