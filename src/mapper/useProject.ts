import { useEffect, useRef, useState } from 'react'
import { initial, parseProject, serialize, type Id, type Project } from './project'

const storageKey = 'lecoroom.301.mapper.v6'
const exportsByPath = import.meta.glob<string>(
  ['../../301-cameras.json', '../../room_imgs/301-cameras.json'],
  { eager: true, query: '?raw', import: 'default' },
)
const seed = exportsByPath['../../301-cameras.json'] ?? exportsByPath['../../room_imgs/301-cameras.json']
type Snapshot = { project: Project; id: Id }
function load() {
  try {
    const stored = localStorage.getItem(storageKey) ?? localStorage.getItem('lecoroom.301.mapper.v5')
    if (stored) return { project: parseProject(stored), failed: false }
    const legacy =
      localStorage.getItem('lecoroom.301.mapper.v4') ??
      localStorage.getItem('lecoroom.301.mapper.v3') ??
      localStorage.getItem('lecoroom.301.mapper.v2') ??
      localStorage.getItem('lecoroom.301.mapper.v1')
    if (legacy) {
      const saved = parseProject(legacy)
      // A visit to the unedited v1 tool also created a local draft.
      if (!seed || serialize(saved) !== serialize(initial)) return { project: saved, failed: false }
    }
    return { project: seed ? parseProject(seed) : initial, failed: false }
  } catch {
    try {
      return { project: seed ? parseProject(seed) : initial, failed: true }
    } catch {
      return { project: initial, failed: true }
    }
  }
}

export function useProject() {
  const [start] = useState(load)
  const [project, setProject] = useState(start.project)
  const [id, select] = useState<Id>(() => project.cameras.find((c) => !c.confirmed)?.id ?? 'A')
  const [failed, setFailed] = useState(start.failed)
  const undo = useRef<Snapshot[]>([])
  const redo = useRef<Snapshot[]>([])
  const gesture = useRef(false)
  const recorded = useRef(false)

  useEffect(() => {
    if (project === start.project && start.failed && !undo.current.length) return
    const save = () => {
      try {
        localStorage.setItem(storageKey, serialize(project))
        setFailed(false)
      } catch {
        setFailed(true)
      }
    }
    save()
  }, [project, start])

  // A pointer drag or continuous slider gesture is one undo step.
  function begin() {
    gesture.current = true
    recorded.current = false
  }
  function end() {
    gesture.current = false
  }
  function change(next: Project) {
    if (next === project && !(gesture.current && recorded.current)) return
    if (!gesture.current || !recorded.current) {
      undo.current = [...undo.current.slice(-99), { project, id }]
      recorded.current = true
      redo.current = []
    }
    setProject(next)
  }
  function canTravel(forward: boolean, locked: boolean) {
    const last = (forward ? redo : undo).current.at(-1)
    return !!last && (!locked || last.project.cameras === project.cameras)
  }
  function travel(forward = false, locked = false) {
    if (!canTravel(forward, locked)) return
    end()
    const [from, to] = forward ? [redo, undo] : [undo, redo]
    const saved = from.current.pop()
    if (!saved) return
    to.current.push({ project, id })
    select(saved.id)
    setProject(saved.project)
  }
  return {
    project,
    id,
    select,
    change,
    failed,
    begin,
    end,
    travel,
    canTravel,
  }
}

export type Editor = ReturnType<typeof useProject>
