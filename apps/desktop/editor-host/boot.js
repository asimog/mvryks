(function () {
  'use strict'

  var params = new URLSearchParams(window.location.search)
  var docToken = params.get('doc') || ''
  var statusEl = document.getElementById('status')
  var log = window._mvryksEoLog || function () {}

  var state = {
    info: null,
    editorWindow: null,
    dirty: false,
    seq: 0,
    saves: {}
  }

  function nextId(prefix) {
    state.seq += 1
    return prefix + '-' + Date.now().toString(36) + '-' + state.seq
  }

  function show(message) {
    if (!statusEl) return
    statusEl.textContent = message
    statusEl.classList.add('active')
  }

  function hide() {
    if (!statusEl) return
    statusEl.textContent = ''
    statusEl.classList.remove('active')
  }

  function post(payload, transfer) {
    try {
      if (transfer) window.parent.postMessage(payload, '*', transfer)
      else window.parent.postMessage(payload, '*')
    } catch {
      try { window.parent.postMessage(payload, '*') } catch {}
    }
  }

  function reportState(stateName, detail) {
    post({ type: 'mvryks-eo/state', doc: docToken, state: stateName, detail: detail || '' })
  }

  function commandResult(requestId, ok, result, error) {
    post({
      type: 'mvryks-eo/command-result',
      doc: docToken,
      requestId: requestId,
      ok: ok === true,
      result: result === undefined ? null : result,
      error: error || undefined
    })
  }

  window.addEventListener('error', function (ev) {
    log('page error: ' + (ev && ev.message ? ev.message : 'unknown'))
  })
  window.addEventListener('unhandledrejection', function (ev) {
    log('unhandled rejection: ' + (ev && ev.reason ? ev.reason : 'unknown'))
  })

  function findEditorWindow() {
    var frames = document.querySelectorAll('iframe')
    for (var i = 0; i < frames.length; i += 1) {
      try {
        var ew = frames[i].contentWindow
        if (ew && ew.AscCommon) return ew
      } catch {}
    }
    return null
  }

  function editorWindow() {
    var ew = state.editorWindow || (window.AscDesktopEditor && window.AscDesktopEditor._editorWindow)
    if (ew) state.editorWindow = ew
    return ew
  }

  function ascEditor() {
    var ew = editorWindow()
    return ew && ew.Asc && ew.Asc.editor ? ew.Asc.editor : null
  }

  function fontUrl(id) {
    id = String(id).replace(/^[/\\]\?[/\\]?/, '')
    if (/^[A-Za-z]:[\\/]/.test(id) || id.charAt(0) === '/') return '/font?path=' + encodeURIComponent(id)
    return '/fonts/' + encodeURIComponent(id)
  }

  function patchFonts(win) {
    var fonts = win.AscFonts
    if (!fonts || !fonts.CFontFileLoader) return false
    var proto = fonts.CFontFileLoader.prototype
    proto.LoadFontAsync = function (_basePath, callback) {
      this.callback = callback
      if (this.Status !== -1) return true
      this.Status = 2
      var xhr = new win.XMLHttpRequest()
      xhr.fontFile = this
      xhr.open('GET', fontUrl(this.Id), true)
      xhr.responseType = 'arraybuffer'
      xhr.onload = function () {
        if (this.status !== 200) {
          this.fontFile.Status = 1
          return
        }
        this.fontFile.Status = 0
        var data = new Uint8Array(this.response)
        var streams = fonts.g_fonts_streams
        var index = streams.length
        streams[index] = new fonts.FontStream(data, data.length)
        this.fontFile.SetStreamIndex(index)
        if (this.fontFile.callback != null) this.fontFile.callback()
        if (this.fontFile.externalCallback) this.fontFile.externalCallback()
      }
      xhr.send(null)
      return false
    }
    return true
  }

  function mapProtocolUrl(url) {
    if (url.indexOf('ascdesktop://') !== 0) return url
    var rest = url.slice('ascdesktop://'.length)
    if (rest.indexOf('fonts/') === 0) return fontUrl(rest.slice('fonts/'.length))
    if (rest.indexOf('abs/') === 0) return '/font?path=' + encodeURIComponent(rest.slice(4))
    return url
  }

  function patchProtocol(win) {
    try {
      var proto = win.XMLHttpRequest && win.XMLHttpRequest.prototype
      if (!proto || proto.__mvryksPatched) return
      var open = proto.open
      proto.open = function () {
        var args = Array.prototype.slice.call(arguments)
        args[1] = mapProtocolUrl(String(args[1]))
        return open.apply(this, args)
      }
      proto.__mvryksPatched = true
    } catch {}
  }

  function injectInto(win) {
    try {
      if (win && !win.AscDesktopEditor) win.AscDesktopEditor = window.AscDesktopEditor
      if (win && !win.RendererProcessVariable) win.RendererProcessVariable = window.RendererProcessVariable
      patchProtocol(win)
    } catch {}
    var frames = []
    try { frames = win.frames } catch { return }
    for (var i = 0; i < frames.length; i += 1) {
      try { injectInto(frames[i]) } catch {}
    }
  }

  function watchFrame(element) {
    var timer = setInterval(function () {
      try {
        if (element.contentWindow) injectInto(element.contentWindow)
        if (element.contentDocument && element.contentDocument.readyState === 'complete') clearInterval(timer)
      } catch {
        clearInterval(timer)
      }
    }, 10)
    setTimeout(function () { clearInterval(timer) }, 60000)
    element.addEventListener('load', function () {
      try { injectInto(element.contentWindow) } catch {}
    })
  }

  function installFrameBridge() {
    var create = document.createElement.bind(document)
    document.createElement = function (tag) {
      var element = create(tag)
      if (String(tag).toLowerCase() === 'iframe') watchFrame(element)
      return element
    }
    var timer = setInterval(function () { injectInto(window) }, 250)
    setTimeout(function () { clearInterval(timer) }, 30000)
  }

  function waitForEditor(deadline) {
    return new Promise(function (resolve, reject) {
      var started = Date.now()
      var timer = setInterval(function () {
        var ew = findEditorWindow()
        if (ew && ew.Asc && ew.Asc.editor && ew.AscCommon && ew.AscCommon.g_oDocumentUrls) {
          clearInterval(timer)
          resolve(ew)
          return
        }
        if (Date.now() - started > deadline) {
          clearInterval(timer)
          reject(new Error('editor frame did not become ready'))
        }
      }, 100)
    })
  }

  function reportDirty(modified) {
    if (typeof modified !== 'boolean') return
    state.dirty = modified
    post({ type: 'mvryks-eo/dirty', doc: docToken, modified: state.dirty })
  }

  var dirtyTimer = null
  function currentChanges() {
    try {
      var ew = editorWindow()
      if (ew && ew.AscCommon && ew.AscCommon.History && typeof ew.AscCommon.History.Have_Changes === 'function') {
        return !!ew.AscCommon.History.Have_Changes()
      }
    } catch {}
    return state.dirty
  }

  function startDirtyWatch() {
    if (dirtyTimer !== null || (state.info && state.info.readOnly)) return
    dirtyTimer = setInterval(function () {
      var changed = currentChanges()
      if (changed !== state.dirty) reportDirty(changed)
    }, 500)
  }

  function markSaved() {
    try {
      var ew = editorWindow()
      if (ew && ew.AscCommon && ew.AscCommon.History && typeof ew.AscCommon.History.Reset_SavedIndex === 'function') {
        ew.AscCommon.History.Reset_SavedIndex(true)
      }
    } catch {}
    reportDirty(false)
  }

  function applyEditorDefaults() {
    var editor = ascEditor()
    var ew = editorWindow()
    if (!editor || !ew || !ew.Asc) return
    try {
      if (editor.asc_SetTrackRevisions) editor.asc_SetTrackRevisions(false)
      if (!state.info?.readOnly && editor.asc_SetDisplayModeInReview && ew.Asc.c_oAscDisplayModeInReview) {
        editor.asc_SetDisplayModeInReview(ew.Asc.c_oAscDisplayModeInReview.Edit)
      }
      if (editor.asc_SetGlobalContentControlShowHighlight) {
        editor.asc_SetGlobalContentControlShowHighlight(false)
      }
    } catch (e) {
      log('could not apply defaults: ' + e.message)
    }
  }

  function suppressFirstRunTips() {
    try {
      var storage = window.localStorage
      if (!storage) return
      storage.setItem('de-help-tip-multipage-view-statusbar', 'true')
      storage.setItem('de-help-tip-header-footer-tab', 'true')
      storage.setItem('de-help-tip-fill-status', 'true')
      storage.setItem('de-help-tip-signature', 'true')
    } catch {}
  }

  function stringToBytes(text) {
    var bytes = new Uint8Array(text.length)
    for (var i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff
    return bytes
  }

  function base64ToBytes(base64) {
    var binary = window.atob(base64)
    var bytes = new Uint8Array(binary.length)
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i) & 0xff
    return bytes
  }

  function toOwnedUint8Array(val) {
    if (!val) return null
    if (ArrayBuffer.isView(val) && val.byteLength > 0) {
      return new Uint8Array(val.buffer.slice(val.byteOffset, val.byteOffset + val.byteLength))
    }
    if (typeof val.byteLength === 'number' && val.byteLength > 0) {
      return new Uint8Array(val.slice(0))
    }
    return null
  }

  function nativePackage() {
    var editor = ascEditor()
    if (!editor) {
      log('nativePackage: ascEditor() is null')
      return null
    }
    try {
      if (typeof editor.asc_nativeGetFile3 === 'function') {
        var three = editor.asc_nativeGetFile3()
        if (three && three.data) {
          var threeBytes = toOwnedUint8Array(three.data)
          if (threeBytes) return { bytes: threeBytes }
          if (typeof three.data === 'string' && three.data.length > 0) return { base64: three.data }
        }
        log('nativePackage: asc_nativeGetFile3 returned ' + (three ? typeof three.data : String(three)))
      }
      if (typeof editor.asc_nativeGetFile === 'function') {
        var legacy = editor.asc_nativeGetFile()
        var legacyBytes = toOwnedUint8Array(legacy)
        if (legacyBytes) return { bytes: legacyBytes }
        if (typeof legacy === 'string' && legacy.length > 0) {
          var parts = legacy.split(';')
          if (parts.length >= 4 && parts[0] === 'DOCY') return { base64: parts.slice(3).join(';') }
          return { binary: legacy }
        }
      }
      if (typeof editor.asc_nativeGetFileData === 'function') {
        var raw = editor.asc_nativeGetFileData()
        var rawBytes = toOwnedUint8Array(raw)
        if (rawBytes) return { bytes: rawBytes }
      }
    } catch (e) {
      log('failed reading native package: ' + e.message)
    }
    return null
  }

  function endEditorSave(errorCode) {
    var ew = editorWindow()
    if (ew && typeof ew.DesktopOfflineAppDocumentEndSave === 'function') {
      try { ew.DesktopOfflineAppDocumentEndSave(errorCode, null, undefined) } catch {}
    }
  }

  function startSave(options) {
    if (state.info && state.info.readOnly) {
      if (options.fromEditor) endEditorSave(2)
      if (options.commandRequestId) commandResult(options.commandRequestId, false, null, 'Document is opened in read-only mode')
      return
    }
    var pkg = nativePackage()
    if (!pkg) {
      if (options.fromEditor) endEditorSave(2)
      if (options.commandRequestId) commandResult(options.commandRequestId, false, null, 'Editor returned no document bytes')
      return
    }
    var requestId = nextId('save')
    state.saves[requestId] = options
    var bytes =
      pkg.bytes !== undefined
        ? pkg.bytes
        : pkg.base64 !== undefined
          ? base64ToBytes(pkg.base64)
          : stringToBytes(pkg.binary)
    post({ type: 'mvryks-eo/save-request', doc: docToken, requestId: requestId, bytes: bytes.buffer }, [bytes.buffer])
  }

  function onSaveResult(data) {
    var options = state.saves[data.requestId]
    if (!options) return
    delete state.saves[data.requestId]
    if (data.ok === true) {
      if (options.fromEditor) endEditorSave(0)
      if (options.commandRequestId) commandResult(options.commandRequestId, true, data.result || null)
      markSaved()
    } else {
      if (options.fromEditor) endEditorSave(2)
      if (options.commandRequestId) commandResult(options.commandRequestId, false, null, data.error || 'Save failed')
    }
  }

  window.addEventListener('message', function (event) {
    var data = event.data
    if (!data || typeof data !== 'object') return
    if (event.source !== window.parent) return
    if (data.doc && data.doc !== docToken) return
    if (data.type === 'mvryks-eo/command') {
      if (data.command === 'save') {
        startSave({ fromEditor: false, commandRequestId: data.requestId })
      } else {
        commandResult(data.requestId, false, null, 'Unknown command: ' + String(data.command))
      }
    } else if (data.type === 'mvryks-eo/save-result') {
      onSaveResult(data)
    }
  })

  window._mvryksDirty = reportDirty
  window._mvryksSaveFromEditor = function (isSaveAs) {
    if (isSaveAs) {
      endEditorSave(2)
      return
    }
    startSave({ fromEditor: true })
  }

  installFrameBridge()

  async function openDocument(info) {
    show('Opening ' + info.name + '…')
    var bytesResponse = await fetch('/api/bin?doc=' + encodeURIComponent(docToken))
    if (!bytesResponse.ok) throw new Error('Failed to load document bytes (' + bytesResponse.status + ')')
    var bytes = new Uint8Array(await bytesResponse.arrayBuffer())
    var ew = await waitForEditor(30000)
    window.AscDesktopEditor._editorWindow = ew
    state.editorWindow = ew
    window.AscDesktopEditor._currentDocType = info.kind
    patchFonts(ew)
    var file = new ew.AscCommon.OpenFileResult()
    file.data = bytes
    file.bSerFormat = info.kind !== 'pdf'
    var attempt = 0
    for (;;) {
      try {
        ew.Asc.editor.openDocument(file)
        break
      } catch (err) {
        attempt += 1
        if (attempt > 20) throw err
        await new Promise(function (resolve) { setTimeout(resolve, 150) })
      }
    }
    log('opened ' + info.name + ' (' + bytes.length + ' bytes, kind=' + info.kind + ', readOnly=' + info.readOnly + ')')
  }

  async function start() {
    try {
      suppressFirstRunTips()
      var infoResponse = await fetch('/api/info?doc=' + encodeURIComponent(docToken))
      if (!infoResponse.ok) throw new Error('Document token not found (' + infoResponse.status + ')')
      var info = await infoResponse.json()
      state.info = info
      window.AscDesktopEditor._currentDocType = info.kind
      document.title = info.name
      show('Starting Euro-Office ' + info.kind + ' engine…')

      new DocsAPI.DocEditor('placeholder', {
        type: 'desktop',
        width: '100%',
        height: '100%',
        documentType: info.kind,
        document: {
          title: info.name,
          url: '_offline_',
          fileType: info.fileType,
          key: 'mvryks-' + docToken,
          permissions: {
            edit: !info.readOnly,
            download: false,
            print: false,
            review: !info.readOnly,
            comment: !info.readOnly
          }
        },
        editorConfig: {
          mode: info.readOnly ? 'view' : 'edit',
          lang: 'en',
          targetApp: 'desktop',
          user: { id: info.actorHandle || 'owner', name: info.actorName || 'mvryks User' },
          coEditing: { mode: 'fast', change: false },
          customization: {
            about: false,
            feedback: false,
            macros: false,
            plugins: false,
            chat: false,
            layout: {
              toolbar: { file: false, plugins: false, protect: false },
              header: { users: false, editMode: false }
            }
          }
        },
        events: {
          onAppReady: function () {
            openDocument(info).catch(function (err) {
              log('open failed: ' + err.message)
              show('Cannot open document: ' + err.message)
              reportState('failed', err.message)
            })
          },
          onDocumentReady: function () {
            hide()
            setTimeout(applyEditorDefaults, 0)
            setTimeout(applyEditorDefaults, 500)
            setTimeout(markSaved, 600)
            setTimeout(startDirtyWatch, 900)
            reportState('opened', info.name)
          },
          onError: function (ev) {
            var detail = JSON.stringify(ev && ev.data ? ev.data : {})
            log('editor error: ' + detail)
            reportState('error', detail)
          },
          onWarning: function (ev) {
            log('editor warning: ' + JSON.stringify(ev && ev.data ? ev.data : {}))
          }
        }
      })
    } catch (err) {
      log('boot failed: ' + err.message)
      show('Cannot start Euro-Office: ' + err.message)
      reportState('failed', err.message)
    }
  }

  void start()
})()
