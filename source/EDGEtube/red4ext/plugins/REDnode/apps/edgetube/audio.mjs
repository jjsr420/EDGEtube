// Keep one detached Chromium audio element alive for the lifetime of a stream.
// Rendering, focus, the HUD pin and the roll-up animation never own playback.
export function createOutput(refresh) {
  let current

  function close() {
    if (!current) return
    const {audio, events} = current
    current = null
    events.abort()
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }

  function apply(item, config) {
    const a = item.audio
    if (!a.readyState || item.error || a.error) return
    if (item.seek !== config.seek) {
      item.seek = config.seek
      if (config.seek || config.position > 0) a.currentTime = config.position
      item.last = a.currentTime
      item.progressAt = performance.now()
    }
    if (config.paused) {
      if (!a.paused) a.pause()
    } else if (a.paused && !a.ended && !item.starting) {
      item.starting = true
      item.progressAt = performance.now()
      a.play().catch(error => {
        if (current !== item || error.name === 'AbortError') return
        item.error = error.name === 'NotAllowedError' ? 'blocked' : 'decode'
        refresh()
      }).finally(() => { item.starting = false })
    }
  }

  function sync(config) {
    if (!config) return close()
    if (current?.url !== config.url) {
      close()
      const audio = new Audio()
      const events = new AbortController()
      const item = current = {audio, events, url:config.url, config, last:0, progressAt:performance.now()}
      const on = (name, fn) => audio.addEventListener(name, fn, {signal:events.signal})
      on('loadedmetadata', () => { apply(item, item.config); refresh() })
      for (const name of ['playing','pause','ended','error','seeked']) on(name, refresh)
      // No remote address, media credential, or video playlist enters the page.
      if (!/^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{48}(?:\/index\.m3u8)?$/.test(config.url)) {
        item.error = 'source'
        return
      }
      audio.preload = 'auto'
      audio.volume = config.volume
      audio.src = config.url
    }
    current.config = config
    current.audio.volume = config.volume
    apply(current, config)
  }

  function sample() {
    if (!current) return
    const {audio:a, config:c} = current
    const position = a.currentTime
    const ready = a.readyState >= 2 && current.seek === c.seek && !a.seeking
    if (position !== current.last || (ready && c.paused)) current.progressAt = performance.now()
    current.last = position
    const error = current.error || (a.error ? (a.error.code === 2 ? 'network' : 'decode')
      : performance.now()-current.progressAt > 24000 ? 'timeout' : '')
    return {id:c.id, seek:current.seek, position, duration:Number.isFinite(a.duration) ? a.duration : 0,
      ready, playing:!a.paused && !a.ended, ended:a.ended, error}
  }

  window.addEventListener('pagehide', close)
  return {sync, sample, close}
}
