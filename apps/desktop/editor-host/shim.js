(function () {
  'use strict'

  var params = new URLSearchParams(window.location.search)
  var docId = params.get('doc') || ''

  function log(message) {
    try { console.log('[mvryks-eo] ' + message) } catch {}
    try { void fetch('/api/log', { method: 'POST', body: String(message), keepalive: true }) } catch {}
  }
  window._mvryksEoLog = log

  window.RendererProcessVariable = {
    theme: { system: 'light' },
    localthemes: [],
    defaultPrinterName: '',
    isRtl: false
  }

  function findEditorWindow(win) {
    try { if (win.AscCommon) return win } catch {}
    for (var i = 0; i < win.frames.length; i += 1) {
      var found = findEditorWindow(win.frames[i])
      if (found) return found
    }
    return null
  }

  var shim = {
    _editorWindow: null,
    _currentDocType: 'word',
    _isModified: false,
    _docId: docId,

    IsLocalFile: function () { return true },
    LocalFileGetSourcePath: function () { return '' },
    CheckUserId: function () { return 'mvryks-user' },
    getViewportSettings: function () { return { widgetType: 'window' } },
    isSupportBinaryFontsSprite: false,

    CreateEditorApi: function () {
      var ew = findEditorWindow(window)
      if (ew) window.AscDesktopEditor._editorWindow = ew
    },

    LocalStartOpen: function () {},
    LocalFileOpen: function () { log('open from inside editor frame is disabled') },

    LocalFileSave: function (param) {
      var isSaveAs = typeof param === 'string' && param.indexOf('saveas=true') !== -1
      if (typeof window._mvryksSaveFromEditor === 'function') window._mvryksSaveFromEditor(isSaveAs)
      else log('save refused: host bridge missing')
    },
    LocalFileGetSaved: function () { return true },
    LocalFileGetModified: function () { return window.AscDesktopEditor._isModified },
    LocalFileSetModified: function (modified) {
      window.AscDesktopEditor._isModified = !!modified
      if (typeof window._mvryksDirty === 'function') window._mvryksDirty(!!modified)
    },
    LocalFileGetOpenChangesCount: function () { return 0 },
    LocalFileSaveChanges: function () {},
    LocalFileGetImageUrl: function (url) { return url },
    onDocumentModifiedChanged: function (modified) {
      if (typeof modified !== 'boolean') return
      window.AscDesktopEditor._isModified = modified
      if (typeof window._mvryksDirty === 'function') window._mvryksDirty(modified)
    },
    SetDocumentName: function () {},
    execCommand: function () {},
    getDocumentModified: function () { return window.AscDesktopEditor._isModified },

    GetInstallPlugins: function () {
      return JSON.stringify([{ url: '', pluginsData: [] }, { url: '', pluginsData: [] }])
    },
    IsSignaturesSupport: function () { return false },
    IsProtectionSupport: function () { return false },
    IsSupportNativePrint: function () { return false },
    GetSupportedScaleValues: function () { return [] },
    isBlockchainSupport: function () { return false },
    PreloadCryptoImage: function () { return '' },
    LoadFontBase64: function () { return null },
    Print: function () {}
  }

  window.AscDesktopEditor = new Proxy(shim, {
    get: function (target, property) {
      if (property in target) return target[property]
      if (typeof property === 'symbol') return undefined
      return function () { return Promise.resolve(undefined) }
    }
  })
})()
