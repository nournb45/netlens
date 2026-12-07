import { useEffect, useRef } from 'react'

/**
 * "Trou" dans l'interface React à travers lequel le contenu web réel
 * (rendu nativement par le WebContentsView de l'onglet actif, géré côté
 * main) devient visible. On ne dessine rien ici : on mesure juste ce
 * rectangle et on le transmet au processus principal, qui positionne la
 * vue native exactement par-dessus.
 */
export function ContentHole(): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const report = (): void => {
      const rect = el.getBoundingClientRect()
      void window.api.tabs.updateBounds({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height
      })
    }

    const observer = new ResizeObserver(report)
    observer.observe(el)
    window.addEventListener('resize', report)
    report()

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', report)
      void window.api.tabs.updateBounds({ x: 0, y: 0, width: 0, height: 0 })
    }
  }, [])

  return <div ref={ref} className="h-full w-full" />
}
