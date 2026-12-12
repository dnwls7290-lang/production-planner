import { useCallback, useEffect, useRef, useState } from "react"

/**
 * 값이 바뀔 때마다 이전 값을 기억해 되돌리기/다시 실행을 지원
 * - 1초 안에 연달아 바뀐 것(한 칸에 숫자를 치는 중)은 한 번으로 묶음
 */
export function useUndo<T>(value: T | undefined, apply: (v: T) => void, limit = 100) {
  const past = useRef<T[]>([])
  const future = useRef<T[]>([])
  const prev = useRef(value)
  const lastPush = useRef(0)
  const skip = useRef(false)
  const [counts, setCounts] = useState({ undo: 0, redo: 0 })
  const bump = () => setCounts({ undo: past.current.length, redo: future.current.length })

  useEffect(() => {
    const old = prev.current
    prev.current = value
    if (old === value || old === undefined) return
    if (skip.current) {
      skip.current = false
      return
    }
    const now = Date.now()
    if (now - lastPush.current > 1000 || !past.current.length) {
      past.current.push(old)
      if (past.current.length > limit) past.current.shift()
    }
    lastPush.current = now
    future.current = []
    bump()
  }, [value, limit])

  const undo = useCallback(() => {
    const v = past.current.pop()
    if (v === undefined || prev.current === undefined) return
    future.current.push(prev.current)
    skip.current = true
    lastPush.current = 0
    apply(v)
    bump()
  }, [apply])

  const redo = useCallback(() => {
    const v = future.current.pop()
    if (v === undefined || prev.current === undefined) return
    past.current.push(prev.current)
    skip.current = true
    lastPush.current = 0
    apply(v)
    bump()
  }, [apply])

  // Ctrl+Z / Ctrl+Y (Mac은 ⌘)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === "z" && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [undo, redo])

  return { undo, redo, canUndo: counts.undo > 0, canRedo: counts.redo > 0 }
}
