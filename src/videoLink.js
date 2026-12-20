// Turns a pasted YouTube or Instagram video address into one clean link, or returns null if it is not a video.
export function cleanVideoLink(value) {
  const text = value.trim()
  let url
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const path = url.pathname.split('/').filter(Boolean)

  if (host === 'instagram.com') {
    const start = path.findIndex((part) => ['reel', 'reels', 'p', 'tv'].includes(part))
    const id = start >= 0 && start <= 1 ? path[start + 1] : ''
    return /^[\w-]{5,}$/.test(id || '') ? `https://www.instagram.com/${path[start] === 'p' ? 'p' : 'reel'}/${id}/` : null
  }

  let id = ''
  if (host === 'youtu.be') id = path[0]
  else if (host === 'youtube.com') id = path[0] === 'watch' ? url.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : ''
  else if (host === 'studio.youtube.com' && path[0] === 'video') id = path[1]
  if (!/^[\w-]{11}$/.test(id || '')) return null
  return path[0] === 'shorts' ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`
}

export function youtubeId(value) {
  return cleanVideoLink(value)?.match(/^https:\/\/www\.youtube\.com\/(?:shorts\/|watch\?v=)([\w-]{11})$/)?.[1] || ''
}
