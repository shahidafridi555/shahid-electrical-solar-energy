export interface ZipDownloadResult {
  ok: boolean;
  message: string;
  sizeKb?: number;
}

/**
 * Fetches my-solar-designer-source.zip, verifies that the response is a real
 * binary ZIP archive (checking PK\x03\x04 header and PK\x05\x06 End-of-Central-Directory
 * signature, rejecting any HTML login/fallback page), and triggers a clean Blob download.
 */
export async function downloadVerifiedSourceZip(): Promise<ZipDownloadResult> {
  const filename = 'my-solar-designer-source.zip';
  try {
    const res = await fetch(`./${filename}?t=${Date.now()}`, {
      cache: 'no-store',
      credentials: 'same-origin',
    });

    if (!res.ok) {
      return {
        ok: false,
        message: `Download failed (HTTP ${res.status}). Please refresh the app preview and try again.`,
      };
    }

    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    // Reject empty or HTML fallback responses
    if (bytes.length < 1024) {
      return {
        ok: false,
        message: 'Downloaded file is too small to be a valid project ZIP.',
      };
    }

    // Verify local file header magic bytes: PK\x03\x04 (0x50 0x4B 0x03 0x04)
    const hasLocalHeader =
      bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    if (!hasLocalHeader) {
      return {
        ok: false,
        message:
          'Server returned a non-ZIP page (likely HTML/auth redirect). Please download from inside the live app preview button.',
      };
    }

    // Verify End-of-Central-Directory signature PK\x05\x06 exists in trailing bytes
    let hasEocd = false;
    const searchStart = Math.max(0, bytes.length - 65558);
    for (let i = bytes.length - 22; i >= searchStart; i--) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x05 &&
        bytes[i + 3] === 0x06
      ) {
        hasEocd = true;
        break;
      }
    }
    if (!hasEocd) {
      return {
        ok: false,
        message: 'ZIP archive appears incomplete (missing central directory). Please retry.',
      };
    }

    const blob = new Blob([buffer], {type: 'application/zip'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);

    const sizeKb = Math.round(bytes.length / 1024);
    return {
      ok: true,
      sizeKb,
      message: `Verified ZIP downloaded (${sizeKb} KB). Extract with Windows Explorer, 7-Zip, or WinRAR.`,
    };
  } catch {
    return {
      ok: false,
      message: 'Could not download the ZIP file. Check your connection and try again.',
    };
  }
}
