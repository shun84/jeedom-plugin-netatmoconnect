/* Widget Personnes Netatmo : photo de chaque personne reconnue, présente ou absente */
if (typeof window.netatmoPersons !== 'object') {
  window.netatmoPersons = (function () {
    var STYLE = [
      '.np{width:100%;padding:6px 8px 10px;box-sizing:border-box;display:flex;flex-wrap:wrap;justify-content:center;gap:10px 14px}',
      '.np-person{width:88px;text-align:center}',
      '.np-face{position:relative;width:76px;height:76px;margin:0 auto 4px;border-radius:50%;border:3px solid #95A5A6;box-sizing:border-box;background:#7F8C8D;color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.9em}',
      '.np-face img{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;object-fit:cover}',
      '.np-person.away .np-face img{filter:grayscale(1);opacity:.55}',
      '.np-person.here .np-face{border-color:#27AE60}',
      '.np-dot{position:absolute;right:0;bottom:0;width:16px;height:16px;border-radius:50%;border:2px solid #fff;box-sizing:border-box;background:#95A5A6}',
      '.np-person.here .np-dot{background:#27AE60}',
      '.np-name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.np-state{font-size:.8em;opacity:.85}',
      '.np-person.here .np-state{color:#27AE60;opacity:1}',
      '.np-seen{font-size:.72em;opacity:.65}',
      '.np-empty{opacity:.7;padding:12px}'
    ].join('')
    var widgets = {}
    var index = {}

    function css() {
      if (document.getElementById('netatmoPersonsStyle')) return
      var style = document.createElement('style')
      style.id = 'netatmoPersonsStyle'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    function escape(text) {
      var div = document.createElement('div')
      div.textContent = text == null ? '' : String(text)
      return div.innerHTML.replace(/"/g, '&quot;')
    }

    function ago(date) {
      var time = date ? new Date(String(date).replace(' ', 'T')).getTime() : NaN
      if (isNaN(time)) return ''
      var minutes = Math.round((Date.now() - time) / 60000)
      if (minutes < 1) return 'à l\'instant'
      if (minutes < 60) return 'il y a ' + minutes + ' min'
      if (minutes < 1440) return 'il y a ' + Math.round(minutes / 60) + ' h'
      return 'il y a ' + Math.round(minutes / 1440) + ' j'
    }

    /* Construit une fois : les mises à jour ne rechargent pas les photos */
    function build(w) {
      if (w.data.persons.length == 0) {
        w.root.innerHTML = '<div class="np-empty">Aucune personne reconnue</div>'
        return
      }
      w.root.innerHTML = w.data.persons.map(function (person, i) {
        var cmd = w.data.info[person.key]
        return '<div class="np-person' + (cmd.history ? ' history cursor' + (w.data.mobile ? ' cmd' : '') : '') + '" data-np="' + i + '" data-type="info" data-cmd_id="' + cmd.id + '"' + (cmd.history ? ' title="Historique"' : '') + '>'
          + '<div class="np-face"><span>' + escape(person.name.charAt(0).toUpperCase()) + '</span>' + (person.image ? '<img alt="" src="' + escape(person.image) + '">' : '') + '<i class="np-dot"></i></div>'
          + '<div class="np-name">' + escape(person.name) + '</div><div class="np-state"></div><div class="np-seen"></div></div>'
      }).join('')
      // Photo indisponible : il reste l'initiale
      w.root.querySelectorAll('.np-face img').forEach(function (img) {
        img.addEventListener('load', function () { img.parentNode.querySelector('span').style.visibility = 'hidden' })
        img.addEventListener('error', function () { img.remove() })
      })
    }

    function render(w) {
      w.data.persons.forEach(function (person, i) {
        var el = w.root.querySelector('[data-np="' + i + '"]')
        var value = w.data.info[person.key].value
        var known = value !== null && value !== ''
        var here = known && parseInt(value) === 1
        var seen = w.data.info[person.seen]
        el.classList.toggle('here', here)
        el.classList.toggle('away', !here)
        el.querySelector('.np-state').textContent = !known ? 'Inconnu' : (here ? 'Présent(e)' : 'Absent(e)')
        el.querySelector('.np-seen').textContent = (seen && seen.value) ? 'vu(e) ' + ago(seen.value) : ''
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
      })
    }

    function init(_id, _data) {
      css()
      var root = document.getElementById(_id)
      if (!root) return
      var w = { id: _id, root: root, data: _data }
      widgets[_id] = w
      build(w)
      Object.keys(_data.info).forEach(function (key) {
        var cmdId = _data.info[key].id
        index[cmdId] = (index[cmdId] || []).filter(function (ref) { return widgets[ref[0]] })
        index[cmdId].push([_id, key])
        if (window.jeedom && jeedom.cmd && jeedom.cmd.addUpdateFunction) jeedom.cmd.addUpdateFunction(cmdId, onUpdate)
      })
      render(w)
      var timer = setInterval(function () {
        if (!document.body.contains(root)) return clearInterval(timer)
        render(w)
      }, 60000)
    }

    return { init: init }
  })()
}
