/* Widget caméra Netatmo : image rafraîchie toutes les 5 s, direct vidéo (HLS) au clic */
if (typeof window.netatmoCamera !== 'function') {
  window.netatmoCamera = function (_id, _eqId, _cmdId, _url, _text) {
    var REFRESH = 5000
    // Copie locale et relais Jeedom : la CSP de Jeedom bloque les scripts et flux externes
    var HLS_JS = 'plugins/netatmoconnect/3rdparty/hls.js/hls.min.js?v=1.5.17'
    var LIVE = 'plugins/netatmoconnect/core/php/stream.php?eq=' + _eqId + '&file=live%2Findex.m3u8'
    var root = document.getElementById(_id)
    if (!root) return
    var img = root.querySelector('.netatmoSnapshot')
    var video = root.querySelector('.netatmoLive')
    var message = root.querySelector('.netatmoMessage')
    var hls = null
    root.setAttribute('data-cmd_id', _cmdId)
    root.setAttribute('data-url', _url || '')

    function showMessage(_message) {
      message.textContent = _message || ''
    }

    function refresh() {
      var url = root.getAttribute('data-url')
      if (url == '') {
        img.style.display = 'none'
        showMessage(_text.unavailable)
        return
      }
      // L'image passe par le relais Jeedom : l'adresse de la caméra reste sur le serveur
      img.src = 'plugins/netatmoconnect/core/php/stream.php?eq=' + _eqId + '&file=live%2Fsnapshot_720.jpg&t=' + Date.now()
    }

    img.addEventListener('load', function () {
      if (video.style.display == 'none') img.style.display = 'block'
      showMessage('')
    })
    img.addEventListener('error', function () {
      img.style.display = 'none'
      showMessage(_text.unavailable)
    })

    function stopLive(_message) {
      if (hls) {
        hls.destroy()
        hls = null
      }
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.style.display = 'none'
      showMessage(_message)
      refresh()
    }

    function startLive() {
      var live = LIVE + '&t=' + Date.now()
      img.style.display = 'none'
      video.style.display = 'block'
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = live
        return
      }
      loadHls(function () {
        if (!window.Hls || !Hls.isSupported()) {
          stopLive(_text.noLive)
          return
        }
        hls = new Hls()
        hls.on(Hls.Events.ERROR, function (_event, _data) {
          if (_data.fatal) stopLive(_text.noLive)
        })
        hls.loadSource(live)
        hls.attachMedia(video)
      })
    }

    function loadHls(_callback) {
      if (window.Hls) return _callback()
      var script = document.createElement('script')
      script.src = HLS_JS
      script.onload = _callback
      script.onerror = _callback
      document.head.appendChild(script)
    }

    img.addEventListener('click', startLive)
    video.addEventListener('error', function () { stopLive(_text.noLive) })
    // Pause ou fin du direct : retour aux images
    video.addEventListener('pause', function () {
      if (video.style.display != 'none') stopLive('')
    })

    // Nouvelle adresse (caméra redémarrée) : tous les widgets de cette commande la reprennent
    if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) {
      jeedom.cmd.addUpdateFunction(_cmdId, function (_options) {
        document.querySelectorAll('.netatmoCamera[data-cmd_id="' + _options.cmd_id + '"]').forEach(function (_camera) {
          _camera.setAttribute('data-url', _options.display_value || _options.value || '')
        })
      })
    }

    refresh()
    var timer = setInterval(function () {
      // Widget retiré de la page : on arrête
      if (!document.body.contains(root)) {
        clearInterval(timer)
        if (hls) hls.destroy()
        return
      }
      if (!document.hidden && video.style.display == 'none') refresh()
    }, REFRESH)
  }
}
