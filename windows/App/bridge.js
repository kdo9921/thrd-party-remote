(() => {
  if (window !== window.top || location.origin !== 'https://studio.invalid' || location.pathname !== '/index.html') return
  window.thrWindows = true
  const pending = new Map()
  let serial = 0
  window.thrPost = request => new Promise((resolve, reject) => {
    const id = ++serial
    pending.set(id, {resolve, reject})
    try { chrome.webview.postMessage({id, request}) }
    catch (e) { pending.delete(id); reject(e) }
  })
  chrome.webview.addEventListener('message', ({data}) => {
    const entry = pending.get(data.id)
    if (!entry) return
    pending.delete(data.id)
    if (data.error) entry.reject(new Error(data.error))
    else entry.resolve(data.result)
  })
  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style')
    style.textContent = `
      :root { --script: "Brush Script MT", "Segoe Script", "Gabriola", cursive }
      .badge { font-family: var(--script) }
      body { font-family: "Segoe UI", "Malgun Gothic", sans-serif }
    `
    document.head.append(style)
  })
})()
