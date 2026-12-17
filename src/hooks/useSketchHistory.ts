import { useCallback, useState } from 'react'
import type { SketchItem } from '../types'

export function useSketchHistory(initial: SketchItem[] = []) {
  const [items, setItems] = useState<SketchItem[]>(initial)
  const [past, setPast] = useState<SketchItem[][]>([])
  const [future, setFuture] = useState<SketchItem[][]>([])

  const commit = useCallback((next: SketchItem[] | ((prev: SketchItem[]) => SketchItem[])) => {
    setItems((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next
      setPast((p) => [...p.slice(-79), prev])
      setFuture([])
      return resolved
    })
  }, [])

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p
      const previous = p[p.length - 1]
      setItems((current) => {
        setFuture((f) => [current, ...f].slice(0, 80))
        return previous
      })
      return p.slice(0, -1)
    })
  }, [])

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f
      const [next, ...rest] = f
      setItems((current) => {
        setPast((p) => [...p, current].slice(-80))
        return next
      })
      return rest
    })
  }, [])

  const reset = useCallback((next: SketchItem[] = []) => {
    setItems(next)
    setPast([])
    setFuture([])
  }, [])

  /** Nach Live-Drag: Undo-Snapshot = Zustand vor dem Verschieben */
  const commitFrom = useCallback((from: SketchItem[], to: SketchItem[]) => {
    setPast((p) => [...p.slice(-79), from])
    setItems(to)
    setFuture([])
  }, [])

  return {
    items,
    setItems: commit,
    replaceItems: setItems,
    commitFrom,
    undo,
    redo,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    reset,
  }
}
