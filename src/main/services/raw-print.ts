import { spawn } from 'node:child_process'
import { writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

/**
 * Hands raw bytes to a printer, with no driver rendering in between.
 *
 * Windows keeps a path for exactly this: the spooler's RAW datatype, which
 * passes bytes through to the device untouched. It works with whatever driver
 * is already installed, so the shop installs nothing extra.
 *
 * macOS has no such path. Apple removed raw print queues, and there is no
 * driver for these printers anyway, so development machines talk to the USB
 * endpoint directly through libusb.
 */

const POWERSHELL = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Runtime.InteropServices;
public class HaberryRaw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool OpenPrinter(string src, out IntPtr h, IntPtr pd);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool StartDocPrinter(IntPtr h, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr h, IntPtr bytes, int count, out int written);

  public static void Send(string printer, string file) {
    byte[] data = File.ReadAllBytes(file);
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero))
      throw new Exception("Windows could not open the printer '" + printer + "'.");
    try {
      DOCINFO di = new DOCINFO();
      di.pDocName = "Haberry POS receipt";
      di.pDataType = "RAW";
      if (!StartDocPrinter(h, 1, di)) throw new Exception("The printer refused the job.");
      try {
        StartPagePrinter(h);
        IntPtr p = Marshal.AllocHGlobal(data.Length);
        try {
          Marshal.Copy(data, 0, p, data.Length);
          int written;
          if (!WritePrinter(h, p, data.Length, out written))
            throw new Exception("Writing to the printer failed.");
          if (written != data.Length)
            throw new Exception("Only part of the receipt reached the printer.");
        } finally { Marshal.FreeHGlobal(p); }
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
"@
[HaberryRaw]::Send($env:DUKAAN_PRINTER, $env:DUKAAN_FILE)
`

/** libusb through ctypes. Development only; the shops run Windows. */
const PYTHON = `
import ctypes, os, sys
lib = None
for path in ("/usr/local/lib/libusb-1.0.dylib", "/opt/homebrew/lib/libusb-1.0.dylib"):
    if os.path.exists(path):
        lib = ctypes.CDLL(path); break
if lib is None:
    sys.exit("libusb is not installed. Run: brew install libusb")

class H(ctypes.Structure): pass
lib.libusb_open_device_with_vid_pid.restype = ctypes.POINTER(H)
lib.libusb_open_device_with_vid_pid.argtypes = [ctypes.c_void_p, ctypes.c_uint16, ctypes.c_uint16]

data = open(os.environ["DUKAAN_FILE"], "rb").read()
vid, pid = int(os.environ["DUKAAN_VID"], 16), int(os.environ["DUKAAN_PID"], 16)

if lib.libusb_init(None) < 0: sys.exit("could not start libusb")
h = lib.libusb_open_device_with_vid_pid(None, vid, pid)
if not h: sys.exit("printer %04x:%04x not found on USB" % (vid, pid))
lib.libusb_set_auto_detach_kernel_driver(h, 1)
if lib.libusb_claim_interface(h, 0) < 0: sys.exit("could not claim the printer")
for i in range(0, len(data), 4096):
    chunk = data[i:i + 4096]
    n = ctypes.c_int(0)
    rc = lib.libusb_bulk_transfer(h, 0x01, chunk, len(chunk), ctypes.byref(n), 10000)
    if rc < 0: sys.exit("transfer failed at byte %d (libusb error %d)" % (i, rc))
lib.libusb_release_interface(h, 0)
lib.libusb_close(h)
lib.libusb_exit(None)
`

function run(cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, windowsHide: true })
    let stderr = ''
    child.stderr.on('data', (d) => (stderr += String(d)))
    child.on('error', (e) => reject(new Error(`Could not start ${cmd}: ${e.message}`)))
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(stderr.trim().split('\n').pop() || `${cmd} exited with ${code}`))
    })
  })
}

export async function sendRaw(deviceName: string, bytes: Buffer): Promise<void> {
  if (!deviceName && process.platform === 'win32') {
    throw new Error('Pick a receipt printer under Settings → Printer first.')
  }

  // Via a file rather than stdin: PowerShell's pipeline re-encodes bytes as
  // text, which corrupts a raster halfway through.
  const file = join(tmpdir(), `haberry-${Date.now()}.bin`)
  await writeFile(file, bytes)

  try {
    if (process.platform === 'win32') {
      await run(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', POWERSHELL],
        { DUKAAN_PRINTER: deviceName, DUKAAN_FILE: file }
      )
    } else if (process.platform === 'darwin') {
      await run('python3', ['-c', PYTHON], {
        DUKAAN_FILE: file,
        // The chipset in the common 80 mm clones, the Black Copper included.
        DUKAAN_VID: process.env.DUKAAN_VID ?? '0416',
        DUKAAN_PID: process.env.DUKAAN_PID ?? '5011'
      })
    } else {
      throw new Error('Direct printing is only supported on Windows and macOS.')
    }
  } finally {
    await unlink(file).catch(() => undefined)
  }
}
