import { animate as animeAnimate, stagger } from "animejs"
import { motion } from "motion/react"
import { useEffect } from "react"
import {
  GanttAxis,
  GanttBars,
  GanttChart,
  GanttDependencies,
  GanttGrid,
  GanttLabels,
  GanttToday,
  GanttTooltip,
  GanttWeekends,
} from "@/components/charts/gantt"

const day = (offset: number) => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return d
}

const config = {
  plan: { label: "기획", color: "var(--chart-2)" },
  produce: { label: "생산", color: "var(--chart-1)" },
  ship: { label: "출하", gradient: { from: "var(--chart-4)", to: "var(--chart-5)" } },
}

const tasks = [
  { id: "order", name: "수주 확정", segments: [{ kind: "plan", start: day(-4), end: day(1) }], progress: 1 },
  { id: "material", name: "자재 입고", segments: [{ kind: "plan", start: day(1), end: day(6) }], progress: 0.4, dependencies: ["order"] },
  { id: "line-a", name: "A라인 생산", segments: [{ kind: "produce", start: day(4), end: day(14) }], progress: 0.1, dependencies: [{ id: "material", type: "SS" as const }] },
  { id: "qc", name: "품질 검사", segments: [{ kind: "produce", start: day(14), end: day(18) }], progress: 0, dependencies: ["line-a"] },
  { id: "ship", name: "출하", segments: [{ kind: "ship", start: day(18), end: day(20) }], progress: 0, dependencies: ["qc"] },
]

export default function App() {
  useEffect(() => {
    const a = animeAnimate(".anime-dot", {
      translateY: [0, -12, 0],
      delay: stagger(120),
      loop: true,
    })
    return () => {
      a.revert()
    }
  }, [])

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-4xl flex-col gap-8 p-6 md:p-10">
      <motion.h1
        className="text-3xl font-semibold"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        Production Planner
      </motion.h1>

      <div className="flex gap-2" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="anime-dot size-3 rounded-full bg-primary" />
        ))}
      </div>

      <section className="rounded-xl border p-4">
        <GanttChart barHeight={22} config={config} data={tasks} rowHeight={46}>
          <GanttLabels title="작업" width={140} />
          <GanttAxis position="top" />
          <GanttToday />
          <GanttWeekends />
          <GanttGrid fadeVertical strokeDasharray="3 3" />
          <GanttDependencies strokeDasharray="4 4" />
          <GanttBars radius={11} startLabel={false} track={false} />
          <GanttAxis position="bottom" />
          <GanttTooltip />
        </GanttChart>
      </section>
    </main>
  )
}
