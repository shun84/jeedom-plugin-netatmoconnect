/* Widget sonnette Netatmo : image (ou dernière image d'événement), dernier appel, événements */
if (typeof window.netatmoDoorbell !== 'object') {
  window.netatmoDoorbell = (function () {
    var REFRESH = 10000
    /* Un appel reste mis en avant pendant 10 minutes : l'état n'est lu que toutes les 5 minutes */
    var RECENT = 10
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.nb button{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.nb{width:100%;padding:2px 6px 8px;box-sizing:border-box}',
      '.nb-view{position:relative;width:100%;aspect-ratio:4/3;border-radius:8px;overflow:hidden;background:#222;color:#fff}',
      '.nb-view img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
      '.nb-none{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;opacity:.75;font-size:.85em}',
      '.nb-none i{font-size:2.4em}',
      '.nb-overlay{position:absolute;inset:0;font-size:.8em}',
      '.nb-badge{position:absolute;top:6px;left:6px;padding:2px 8px;border-radius:10px;background:rgba(0,0,0,.55)}',
      '.nb-call{position:absolute;top:6px;right:6px;padding:2px 9px;border-radius:10px;background:#E74C3C;font-weight:600}',
      '.nb-event{position:absolute;left:0;right:0;bottom:0;padding:16px 8px 5px;text-align:left;background:linear-gradient(transparent,rgba(0,0,0,.75));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.nb-offline{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-size:1.2em}',
      '.nb-last{font-size:.85em;margin-top:6px;text-align:center}',
      '.nb-actions{display:flex;gap:4px;margin-top:6px}',
      '.nb .nb-btn{flex:1 1 0;border:0;border-radius:8px;padding:7px 4px;cursor:pointer;font-size:.85em;color:inherit;background:rgba(128,128,128,.18)}',
      '.nb .nb-btn:hover{background:rgba(128,128,128,.32)}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoDoorbellStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoDoorbellStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function info(w, key) {
      var cmd = w.data.info[key]
      return (cmd && cmd.value !== null && cmd.value !== '') ? cmd.value : null
    }

    function escape(text) {
      var div = document.createElement('div')
      div.textContent = text == null ? '' : String(text)
      return div.innerHTML.replace(/"/g, '&quot;')
    }

    function minutesSince(date) {
      var time = date ? new Date(String(date).replace(' ', 'T')).getTime() : NaN
      return isNaN(time) ? null : Math.max(0, Math.round((Date.now() - time) / 60000))
    }

    function ago(date) {
      var minutes = minutesSince(date)
      if (minutes === null) return ''
      if (minutes < 1) return 'à l\'instant'
      if (minutes < 60) return 'il y a ' + minutes + ' min'
      if (minutes < 1440) return 'il y a ' + Math.round(minutes / 60) + ' h'
      return 'il y a ' + Math.round(minutes / 1440) + ' j'
    }

    function render(w) {
      var html = ''
      var call = info(w, 'last_call_date')
      var minutes = minutesSince(call)
      var event = info(w, 'last_event')
      if (w.source == 'event') html += '<span class="nb-badge"><i class="fas fa-image"></i> Dernier événement</span>'
      if (minutes !== null && minutes <= RECENT) html += '<span class="nb-call"><i class="fas fa-bell"></i> Appel récent</span>'
      if (event !== null) html += '<div class="nb-event" title="' + escape(event) + '"><i class="fas fa-bell"></i> ' + escape(event) + ' · ' + ago(info(w, 'last_event_date')) + '</div>'
      if (parseInt(info(w, 'reachable')) === 0) html += '<div class="nb-offline"><i class="fas fa-unlink"></i>&nbsp;Injoignable</div>'
      w.overlay.innerHTML = html
      w.none.style.visibility = parseInt(info(w, 'reachable')) === 0 ? 'hidden' : ''
      w.last.textContent = call === null ? 'Aucun appel reçu' : (info(w, 'last_call') || 'Appel') + ' ' + ago(call)
    }

    function show(w, source) {
      w.source = source
      w.img.style.display = (source == 'none') ? 'none' : ''
      w.none.style.display = (source == 'none') ? '' : 'none'
      render(w)
    }

    /* Image de la sonnette, sinon dernière image d'événement, sinon rien */
    function refresh(w) {
      if (info(w, 'snapshot_url') !== null) {
        w.trying = 'camera'
        w.img.src = 'plugins/netatmoconnect/core/php/stream.php?eq=' + w.data.eqId + '&file=live%2Fsnapshot_720.jpg&t=' + Date.now()
      } else {
        fallback(w)
      }
    }

    function fallback(w) {
      if (!w.eventImage) return show(w, 'none')
      w.trying = 'event'
      if (w.img.getAttribute('src') != w.eventImage) w.img.src = w.eventImage
    }

    function loadEvents(w) {
      netatmoEvents.load(w.data.eqId, function (list) {
        var event = (list || []).filter(function (e) { return e.snapshot })[0]
        w.eventImage = event ? event.snapshot : ''
        if (w.source != 'camera') refresh(w)
      })
    }

    function onUpdate(_options) {
      (index[_options.cmd_id] || []).forEach(function (ref) {
        var w = widgets[ref[0]]
        if (!w || !document.body.contains(w.root)) {
          delete widgets[ref[0]]
          return
        }
        w.data.info[ref[1]].value = _options.value
        render(w)
        if (ref[1] == 'last_event') loadEvents(w)
      })
    }

    function init(_id, _data) {
      css()
      var root = document.getElementById(_id)
      if (!root) return
      root.innerHTML = '<div class="nb-view"><div class="nb-none"><i class="fas fa-bell"></i>Aucune image</div><img alt="" style="display:none"><div class="nb-overlay"></div></div>'
        + '<div class="nb-last"></div><div class="nb-actions"><button data-role="none" class="nb-btn" data-nb="events"><i class="fas fa-history"></i> Événements</button></div>'
      var w = {
        id: _id, root: root, data: _data, source: 'none', trying: '', eventImage: '',
        img: root.querySelector('img'), none: root.querySelector('.nb-none'), overlay: root.querySelector('.nb-overlay'), last: root.querySelector('.nb-last')
      }
      widgets[_id] = w
      w.img.addEventListener('load', function () { show(w, w.trying) })
      w.img.addEventListener('error', function () {
        if (w.trying == 'camera') return fallback(w)
        w.eventImage = ''
        show(w, 'none')
      })
      root.addEventListener('click', function (event) {
        if (!event.target.closest('[data-nb="events"]')) return
        event.stopPropagation()
        netatmoEvents.popup(w.data.eqId, w.data.name)
      })
      Object.keys(_data.info).forEach(function (key) {
        var cmdId = _data.info[key].id
        index[cmdId] = (index[cmdId] || []).filter(function (ref) { return widgets[ref[0]] })
        index[cmdId].push([_id, key])
        if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) jeedom.cmd.addUpdateFunction(cmdId, onUpdate)
      })
      render(w)
      refresh(w)
      loadEvents(w)
      var ticks = 0
      var timer = setInterval(function () {
        if (!document.body.contains(root)) return clearInterval(timer)
        if (document.hidden) return
        // Sans image de la sonnette, inutile d'insister à chaque fois
        if (w.source == 'camera' || ++ticks % 6 == 0) refresh(w)
        render(w)
      }, REFRESH)
    }

    return { init: init }
  })()
}
