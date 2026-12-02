import { dlopen, FFIType } from 'bun:ffi';

import type { BrowserWindow } from 'electrobun/main';

// The window opens with the keyboard focus on itself, not on its webview. So no
// key reaches the page (⌘F, the arrows of the Scan viewer) until the first
// click. Electrobun has no call for this, so on macOS the code asks AppKit
// directly. AppKit needs the main thread, and the JS of this process is not on
// it. Other systems have no AppKit, so the code does nothing there.
//
// objc_msgSend takes the signature of each method, so the code binds it one
// time for each signature that it uses.
function bindObjc() {
  const libobjc = '/usr/lib/libobjc.A.dylib';
  const registerSelector = dlopen(libobjc, {
    sel_registerName: { args: [FFIType.cstring], returns: FFIType.ptr }
  }).symbols.sel_registerName;
  const send = dlopen(libobjc, {
    objc_msgSend: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr }
  }).symbols.objc_msgSend;
  const sendOnMain = dlopen(libobjc, {
    objc_msgSend: {
      args: [FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.bool],
      returns: FFIType.ptr
    }
  }).symbols.objc_msgSend;
  function selector(name: string) {
    return registerSelector(Buffer.from(`${name}\0`));
  }
  return { send, sendOnMain, selector };
}

const objc = process.platform === 'darwin' ? bindObjc() : null;

export function focusWebview(win: BrowserWindow) {
  if (objc === null) return;
  const { send, sendOnMain, selector } = objc;
  const window = win.ptr;
  // The webview pointer of Electrobun is its wrapper object, not an NSView. If
  // the wrapper becomes first responder, AppKit throws on the next click and
  // the app stops. The wrapped WKWebView is its webView property. If an
  // Electrobun version removes that property, the app crashes here on launch.
  // The first dev run after an upgrade shows this.
  const wrapper = win.webview.ptr;
  if (window === null || wrapper === null) return;
  const view = send(wrapper, selector('webView'));
  if (view === null) return;
  sendOnMain(
    window,
    selector('performSelectorOnMainThread:withObject:waitUntilDone:'),
    selector('makeFirstResponder:'),
    view,
    false
  );
}
