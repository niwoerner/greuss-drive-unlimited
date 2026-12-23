type Region = { id: string, name: string, spawn: [number, number, number] | null }

export async function drivingRegion(params: URLSearchParams) {
  const request = params.get('world')
  if (!params.has('drive') || (request && !/^village(?:-[a-z]+)?$/.test(request))) return
  const index = await fetch(import.meta.env.BASE_URL + 'village-index.json')
    .then(r => r.ok ? r.json() as Promise<{ worlds: Region[] }> : undefined)
    .catch(() => undefined)
  if (!index?.worlds) return
  const current = index.worlds.find(r => r.id === (request || 'village'))
  if (!current?.spawn) return
  return {
    id: current.id,
    spawn: current.spawn,
    addMenu(panel: HTMLElement) {
      const select = document.createElement('select')
      select.setAttribute('aria-label', 'Driving area')
      select.style.cssText = 'background:#22333b;color:white;border:1px solid #718289;border-radius:4px;padding:3px 6px;font:inherit'
      for (const { id, name, spawn } of index.worlds) {
        if (spawn) select.add(new Option(name,id,false,id === current.id))
      }
      select.addEventListener('change', () => {
        const url = new URL(location.href)
        url.searchParams.set('world',select.value)
        url.searchParams.delete('map')
        location.assign(url)
      })
      const title = panel.querySelector('header b')
      if (title) title.replaceChildren(select)
      else panel.prepend(select)
    }
  }
}
