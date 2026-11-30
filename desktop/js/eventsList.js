/* Liste des derniers événements d'un module Netatmo (caméras et détecteurs), avec vignettes */
if (typeof window.netatmoEvents !== 'object') {
  window.netatmoEvents = (function () {
    var URL = 'plugins/netatmoconnect/core/ajax/netatmoconnect.ajax.php'
    var ICONS = {
      person: 'fas fa-user', movement: 'fas fa-running', outdoor: 'fas fa-paw', human: 'fas fa-walking', animal: 'fas fa-paw', vehicle: 'fas fa-car',
      smoke: 'fas fa-fire', co_detected: 'fas fa-exclamation-triangle', hush: 'fas fa-volume-mute', sound_test: 'fas fa-volume-up',
      battery_status: 'fas fa-battery-quarter', wifi_status: 'fas fa-wifi', tampered: 'fas fa-hand-paper', detection_chamber_status: 'fas fa-tools',
      tag_open: 'fas fa-door-open', tag_big_move: 'fas fa-arrows-alt', tag_small_move: 'fas fa-arrows-alt', on: 'fas fa-video', off: 'fas fa-video-slash',
      incoming_call: 'fas fa-bell', missed_call: 'fas fa-phone-slash', accepted_call: 'fas fa-phone',
      connection: 'fas fa-plug', disconnection: 'fas fa-unlink', boot: 'fas fa-power-off', sd: 'fas fa-sd-card', alim: 'fas fa-bolt'
    }
    var STYLE = [
      // Version mobile : le thème jQuery Mobile ne doit pas restyler les boutons
      '.ne-modal button{text-transform:none;text-shadow:none;box-shadow:none;margin:0;min-height:0;font-family:inherit;letter-spacing:normal}',
      '.ne-list{max-height:200px;overflow-y:auto;margin-top:6px;text-align:left}',
      '.ne-item{display:flex;gap:7px;align-items:center;padding:3px;border-radius:6px}',
      '.ne-item.ne-click{cursor:pointer}',
      '.ne-item.ne-click:hover{background:rgba(128,128,128,.2)}',
      '.ne-thumb{width:64px;height:36px;object-fit:cover;border-radius:4px;background:#222;flex:none}',
      '.ne-icon{width:64px;height:36px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:4px;background:rgba(128,128,128,.15);font-size:1.1em;opacity:.8}',
      '.ne-text{font-size:.8em;line-height:1.25;overflow:hidden;min-width:0}',
      '.ne-text b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ne-text span{opacity:.65}',
      '.ne-info{font-size:.8em;opacity:.7;padding:8px;text-align:center}',
      // Fenêtre par-dessus la page : la taille du widget ne limite pas la liste
      '.ne-modal{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}',
      '.ne-dialog{width:100%;max-width:560px;max-height:100%;display:flex;flex-direction:column;border-radius:10px;overflow:hidden;background:var(--bg-modal-color,#fff);color:var(--txt-color,#333);box-shadow:0 8px 30px rgba(0,0,0,.4);font-size:14px}',
      '.ne-head{display:flex;align-items:center;gap:8px;padding:10px 12px;font-weight:600}',
      '.ne-head span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ne-close{flex:none;border:0;background:none;color:inherit;font-size:1.4em;line-height:1;cursor:pointer;padding:0 4px}',
      '.ne-view{position:relative;background:#000;aspect-ratio:16/9;flex:none}',
      '.ne-view img{width:100%;height:100%;object-fit:contain;display:block}',
      '.ne-caption{position:absolute;left:0;right:0;bottom:0;padding:16px 10px 6px;color:#fff;font-size:.85em;background:linear-gradient(transparent,rgba(0,0,0,.75))}',
      '.ne-body{overflow-y:auto;padding:4px 8px 10px;min-height:60px}',
      '.ne-body .ne-list{max-height:none;margin-top:0}',
      '.ne-item.ne-selected{background:rgba(128,128,128,.28)}',
      '.ne-modal .ne-thumb,.ne-modal .ne-icon{width:80px;height:45px}',
      '.ne-modal .ne-text{font-size:.9em}',
      '@media (max-width:600px){.ne-modal{padding:0}.ne-dialog{max-width:none;height:100%;border-radius:0}}'
    ].join('')

    function css() {
      if (document.getElementById('netatmoEventsStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoEventsStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function escape(text) {
      var div = document.createElement('div')
      div.textContent = text == null ? '' : String(text)
      return div.innerHTML
    }

    function when(time) {
      var date = new Date(time * 1000)
      var hours = ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2)
      var today = new Date()
      if (date.toDateString() == today.toDateString()) return 'aujourd\'hui ' + hours
      var yesterday = new Date(today.getTime() - 86400000)
      if (date.toDateString() == yesterday.toDateString()) return 'hier ' + hours
      return ('0' + date.getDate()).slice(-2) + '/' + ('0' + (date.getMonth() + 1)).slice(-2) + ' ' + hours
    }

    function load(_eqId, _callback) {
      var body = new URLSearchParams()
      body.append('action', 'events')
      body.append('id', _eqId)
      fetch(URL, { method: 'POST', body: body, credentials: 'same-origin' })
        .then(function (response) { return response.json() })
        .then(function (data) { _callback(data.state == 'ok' ? data.result : null) })
        .catch(function () { _callback(null) })
    }

    /* Affiche la liste dans _container ; _onSelect(événement) au clic sur un événement avec image ; _onLoad(liste) une fois chargée */
    function render(_container, _eqId, _onSelect, _onLoad) {
      css()
      _container.innerHTML = '<div class="ne-info"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>'
      load(_eqId, function (list) {
        if (list === null) {
          _container.innerHTML = '<div class="ne-info">Événements indisponibles</div>'
          return
        }
        if (list.length == 0) {
          _container.innerHTML = '<div class="ne-info">Aucun événement récent</div>'
          return
        }
        var html = '<div class="ne-list">'
        list.forEach(function (event, i) {
          var clickable = _onSelect && event.snapshot
          html += '<div class="ne-item' + (clickable ? ' ne-click' : '') + '" data-ne="' + i + '">'
          html += event.vignette
            ? '<img class="ne-thumb" loading="lazy" alt="" src="' + escape(event.vignette) + '">'
            : '<span class="ne-icon"><i class="' + (ICONS[event.type] || 'fas fa-bell') + '"></i></span>'
          html += '<div class="ne-text"><b title="' + escape(event.message) + '">' + escape(event.message) + '</b><span>' + when(event.time) + '</span></div></div>'
        })
        _container.innerHTML = html + '</div>'
        list.forEach(function (event, i) { event.__index = i })
        _container.querySelectorAll('.ne-click').forEach(function (item) {
          item.addEventListener('click', function (e) {
            e.stopPropagation()
            _onSelect(list[parseInt(item.getAttribute('data-ne'))])
          })
        })
        if (_onLoad) _onLoad(list)
      })
    }

    /* Fenêtre des événements : image en grand en haut (si disponible), liste en dessous */
    function popup(_eqId, _title) {
      css()
      var modal = document.createElement('div')
      modal.className = 'ne-modal'
      modal.innerHTML = '<div class="ne-dialog"><div class="ne-head"><i class="fas fa-history"></i><span>' + escape(_title) + '</span>'
        + '<button data-role="none" class="ne-close" title="Fermer">×</button></div><div class="ne-view" style="display:none"></div><div class="ne-body"></div></div>'
      document.body.appendChild(modal)
      var view = modal.querySelector('.ne-view')
      var body = modal.querySelector('.ne-body')

      function close() {
        document.removeEventListener('keydown', onKey)
        modal.remove()
      }
      function onKey(e) {
        if (e.key == 'Escape') close()
      }
      document.addEventListener('keydown', onKey)
      modal.addEventListener('click', function (e) {
        // Clic sur le fond ou sur la croix ; les clics ne remontent pas jusqu'au dashboard
        e.stopPropagation()
        if (e.target == modal || e.target.closest('.ne-close')) close()
      })

      function show(event) {
        view.innerHTML = '<img alt="" src="' + escape(event.snapshot) + '"><div class="ne-caption"><i class="fas fa-bell"></i> ' + escape(event.message) + ' · ' + when(event.time) + '</div>'
        view.style.display = ''
      }
      render(body, _eqId, function (event) {
        show(event)
        body.querySelectorAll('.ne-selected').forEach(function (el) { el.classList.remove('ne-selected') })
        var items = body.querySelectorAll('.ne-item')
        items.forEach(function (el) { if (el.getAttribute('data-ne') == String(event.__index)) el.classList.add('ne-selected') })
      }, function (list) {
        // Ouvre directement sur l'image du dernier événement
        for (var i = 0; i < list.length; i++) {
          if (list[i].snapshot) {
            show(list[i])
            var item = body.querySelector('.ne-item[data-ne="' + i + '"]')
            if (item) item.classList.add('ne-selected')
            break
          }
        }
      })
    }

    return { render: render, popup: popup, when: when, load: load }
  })()
}
