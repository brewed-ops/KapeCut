// For the still and final checks only, in a plain browser where KapeCut's /kc-video.js does not load:
// await page.addInitScript({ path: '<this skill folder>/kc-video-stand-in.js' })
// Same shape as kcVideo in KapeCut, built on <video> seeking. Good for a still; KapeCut's own decoder draws the Export.
// What a Scene asked for, for the final check: it compares it with the clip's voice.
window.kcVideoAsked = []
window.kcVideo = (src) => {
  const v = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', src })
  const video = {
    ready: new Promise((ok, fail) => {
      v.onloadeddata = ok
      v.onerror = () => fail(new Error('kcVideo stand-in: cannot load ' + src))
    }).then(() => void Object.assign(video, { duration: v.duration, width: v.videoWidth, height: v.videoHeight })),
  }
  let queue = video.ready // one seek at a time, after the load, or a second call would take the first one's seeked
  video.frameAt = (t) => (
    window.kcVideoAsked.push([new URL(src, location.href).href, t]),
    (queue = queue.then(
      () =>
        new Promise((ok, fail) => {
          v.onseeked = () => ok(v)
          v.onerror = () => fail(new Error('kcVideo stand-in: cannot seek ' + src))
          v.currentTime = Math.min(Math.max(0, t), v.duration)
        }),
    ))
  )
  return video
}
window.kcVideo.seeThrough = true // as KapeCut's own
