// Use a fresh observation after foregrounding: a background intersection is stale.
export function observeImpression(card: Element, onSeen: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let observer: IntersectionObserver | undefined
  function reset() {
    clearTimeout(timer)
    timer = undefined
  }
  function restart() {
    reset()
    observer?.disconnect()
    observer = undefined
    if (document.visibilityState !== 'visible') return
    observer = new IntersectionObserver((entries, current) => {
      if (current !== observer) return
      for (const entry of entries) {
        if (document.visibilityState !== 'visible' || !entry.isIntersecting || entry.intersectionRatio < 0.5) reset()
        else if (!timer) {
          timer = setTimeout(() => {
            if (card.isConnected && document.visibilityState === 'visible') onSeen()
            stop()
          }, 1000)
        }
      }
    }, { threshold: 0.5 })
    observer.observe(card)
  }
  function stop() {
    reset()
    observer?.disconnect()
    observer = undefined
    document.removeEventListener('visibilitychange', restart)
  }
  document.addEventListener('visibilitychange', restart)
  restart()
  return stop
}
