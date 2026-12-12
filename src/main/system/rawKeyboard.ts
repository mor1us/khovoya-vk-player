import type { BrowserWindow } from 'electron'
import { createRequire } from 'node:module'

const WM_INPUT = 0x00ff
const WM_INPUT_DEVICE_CHANGE = 0x00fe
const RID_INPUT = 0x10000003
const DEVICE_FLAGS = 0x0100 | 0x2000 // RIDEV_INPUTSINK | RIDEV_DEVNOTIFY
const RIDEV_REMOVE = 0x0001

export function readRawKey(packet: Buffer, headerSize: number, bytes: number) {
  if (bytes < headerSize + 16 || bytes > packet.length || packet.readUInt32LE(0) !== 1) return
  const makeCode = packet.readUInt16LE(headerSize)
  const key = packet.readUInt16LE(headerSize + 6)
  if (makeCode === 0xff || !key || key >= 0xff) return
  return { key, released: !!(packet.readUInt16LE(headerSize + 2) & 1) }
}

type Listener = {
  key(key: number, released: boolean): void
  clear(): void
}

/** Windows доставляет события в фоне и сохраняет обычный ввод для активного приложения. */
export function connectRawKeyboard(w: BrowserWindow, createListener: (modifiers: () => number) => Listener) {
  if (process.platform !== 'win32') throw new Error('Пары обычных клавиш доступны в Windows')
  // Нативный модуль загружается только при наличии хотя бы одной пары в настройках.
  const koffi = createRequire(__filename)('koffi') as typeof import('koffi')
  const user32 = koffi.load('user32.dll')
  const register = user32.func('int __stdcall RegisterRawInputDevices(void *, uint32_t, uint32_t)')
  const getInput = user32.func('uint32_t __stdcall GetRawInputData(uintptr_t, uint32_t, void *, void *, uint32_t)')
  const getKey = user32.func('int16_t __stdcall GetAsyncKeyState(int)')
  const down = (key: number) => (getKey(key) & 0x8000) !== 0
  const listener = createListener(() =>
    Number(down(0x11)) | (Number(down(0x12)) << 1) | (Number(down(0x10)) << 2) | (Number(down(0x5b) || down(0x5c)) << 3))

  const hwnd = w.getNativeWindowHandle()
  const device = Buffer.alloc(8 + hwnd.length)
  device.writeUInt16LE(1, 0) // Generic Desktop
  device.writeUInt16LE(6, 2) // Keyboard
  device.writeUInt32LE(DEVICE_FLAGS, 4)
  hwnd.copy(device, 8)

  const headerSize = 8 + 2 * hwnd.length
  const packet = Buffer.alloc(headerSize + 32)
  const size = Buffer.alloc(4)
  const input = (_wParam: Buffer, lParam: Buffer) => {
    size.writeUInt32LE(packet.length)
    const handle = hwnd.length === 8 ? lParam.readBigUInt64LE() : lParam.readUInt32LE()
    const event = readRawKey(packet, headerSize, getInput(handle, RID_INPUT, packet, size, headerSize))
    if (event) listener.key(event.key, event.released)
  }
  w.hookWindowMessage(WM_INPUT, input)
  w.hookWindowMessage(WM_INPUT_DEVICE_CHANGE, listener.clear)
  const stop = () => {
    if (!w.isDestroyed()) {
      w.unhookWindowMessage(WM_INPUT)
      w.unhookWindowMessage(WM_INPUT_DEVICE_CHANGE)
    }
    device.writeUInt32LE(RIDEV_REMOVE, 4)
    device.fill(0, 8)
    register(device, 1, device.length)
    listener.clear()
    user32.unload()
  }
  if (!register(device, 1, device.length)) {
    stop()
    throw new Error('Windows не приняла регистрацию клавиатуры')
  }
  return stop
}
