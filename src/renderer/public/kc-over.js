// The script of kc-over.html (ADR 0031).
{
  const { size } = top.kapecutEdits(location.href)
  const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
  Object.assign(document.getElementById('c'), { width: 2 * Math.round((size.w * scale) / 2), height: 2 * Math.round((size.h * scale) / 2) })
  window.TOTAL = 36000 // OVER_TOTAL in over.mjs
  window.renderAt = kcParts([], () => {}, { clear: true })
}
