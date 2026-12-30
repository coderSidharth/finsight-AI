const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { ReceiptError, pdfError } = require('./receiptInput');

// Authenticode-verified OpenAI Codex Primary Runtime, Poppler 26.11.0 x64.
// Other installations need an explicit trusted directory and published file hashes.
const bundled = {
  pdfinfo: '41cfa2a880d1cac135ea9789294e881e0083c88bc7426c38c563381727f85fa9',
  pdftoppm: 'fa183bec738000a1d9848e1b2799441e0588b40c1a983b17b610b0439411a441',
};

function popplerConfig() {
  const directory = process.env.POPPLER_BIN || (process.platform === 'win32' &&
    process.env.PATH?.split(path.delimiter).find(dir =>
      /[\\/]WindowsApps[\\/]OpenAI\.CodexPrimaryRuntime\.[^\\/]+[\\/]dependencies[\\/]native[\\/]poppler[\\/]Library[\\/]bin[\\/]?$/i.test(dir)));
  return {
    directory,
    pdfinfo: process.env.POPPLER_PDFINFO_SHA256 || bundled.pdfinfo,
    pdftoppm: process.env.POPPLER_PDFTOPPM_SHA256 || bundled.pdftoppm,
  };
}

async function verifiedTools(config = popplerConfig()) {
  if (!config.directory || !path.isAbsolute(config.directory)) throw pdfError();
  const tools = {};
  for (const name of ['pdfinfo', 'pdftoppm']) {
    const file = path.join(config.directory, name + (process.platform === 'win32' ? '.exe' : ''));
    const hash = createHash('sha256').update(await readFile(file)).digest('hex');
    if (hash !== config[name]?.toLowerCase()) throw pdfError();
    tools[name] = file;
  }
  return tools;
}

// No shell, original filenames, credentials or page images on disk.
function run(executable, args, pdf, signal) {
  return new Promise((resolve, reject) => {
    const child = execFile(executable, args, {
      signal, timeout: 2500, killSignal: 'SIGKILL', windowsHide: true,
      cwd: path.dirname(executable), encoding: 'buffer', maxBuffer: 3 * 1024 * 1024,
      env: { LC_ALL: 'C', SystemRoot: process.env.SystemRoot },
    }, (error, output) => error ? reject(error) : resolve(output));
    child.stdin.on('error', reject);
    child.stdin.end(pdf);
  });
}

async function renderPdf(pdf, signal, config) {
  try {
    const { pdfinfo, pdftoppm } = await verifiedTools(config);
    const info = await run(pdfinfo, ['-'], pdf, signal);
    const counts = [...info.toString().matchAll(/^Pages:\s*(\d+)\s*$/gm)];
    if (counts.length !== 1 || Number(counts[0][1]) < 1) throw pdfError();
    const count = Number(counts[0][1]);
    // The configured vision model accepts at most three images per request.
    if (count > 3) {
      throw new ReceiptError(422, 'PDF_PAGE_LIMIT', 'Please upload one receipt with at most three pages.');
    }
    const images = [];
    for (let i = 1; i <= count; i++) {
      const jpeg = await run(pdftoppm, [
        '-f', String(i), '-l', String(i), '-singlefile', '-scale-to', '1600',
        '-jpeg', '-jpegopt', 'quality=90', '-',
      ], pdf, signal);
      if (jpeg.subarray(0, 3).toString('hex') !== 'ffd8ff' ||
          jpeg.subarray(-2).toString('hex') !== 'ffd9') throw pdfError();
      images.push(jpeg);
    }
    return images;
  } catch (error) {
    if (error instanceof ReceiptError) throw error;
    throw pdfError();
  }
}

module.exports = { renderPdf, verifiedTools };
