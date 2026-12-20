import type {IControl} from 'maplibre-gl'

export class WindControl implements IControl {
  private container: HTMLElement | null = null
  private button: HTMLButtonElement | null = null
  private enabled: boolean
  private onToggle: () => void

  constructor(enabled: boolean, onToggle: () => void) {
    this.enabled = enabled
    this.onToggle = onToggle
  }

  onAdd() {
    this.container = document.createElement('div')
    this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group'

    this.button = document.createElement('button')
    this.button.type = 'button'
    this.button.innerHTML = windIcon
    this.button.addEventListener('click', this.onToggle)
    this.update(this.enabled)

    this.container.appendChild(this.button)
    return this.container
  }

  onRemove() {
    this.container?.remove()
    this.container = null
    this.button = null
  }

  update(enabled: boolean) {
    this.enabled = enabled
    if (this.button) {
      const label = 'Tuulihavainnot'
      this.button.className = enabled ? 'wind-ctrl wind-ctrl--enabled' : 'wind-ctrl'
      this.button.title = label
      this.button.setAttribute('aria-label', label)
      this.button.setAttribute('aria-pressed', String(enabled))
    }
  }
}

const windIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"/></svg>`
