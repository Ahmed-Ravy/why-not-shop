import type { SalesSeriesPoint } from '../../types/database'

export function SalesChart({ data }: { data: SalesSeriesPoint[] }) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-zinc-500">
        No sales data yet.
      </div>
    )
  }

  const maxSales = Math.max(...data.map((d) => Number(d.sales)), 100)
  const width = 600
  const height = 180
  const padX = 28
  const padY = 20
  const innerW = width - padX * 2
  const innerH = height - padY * 2

  const points = data.map((d, idx) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (idx / (data.length - 1)) * innerW
    const y = padY + innerH - (Number(d.sales) / maxSales) * innerH
    return { x, y, ...d }
  })

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ')
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height + 24}`}
        className="h-48 w-full min-w-[320px]"
        role="img"
        aria-label="Sales overview chart"
      >
        <defs>
          <linearGradient id="wnsSalesGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a855f7" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padY + innerH * (1 - t)
          return (
            <g key={t}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#27272a"
                strokeDasharray="3 3"
              />
              <text
                x={4}
                y={y + 3}
                fill="#71717a"
                fontSize="9"
              >
                {Math.round(maxSales * t)}
              </text>
            </g>
          )
        })}

        <path d={areaPath} fill="url(#wnsSalesGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="#a855f7"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((p) => (
          <g key={p.day}>
            <circle
              cx={p.x}
              cy={p.y}
              r="3.5"
              fill="#c084fc"
              stroke="#09090b"
              strokeWidth="1.5"
            />
            <text
              x={p.x}
              y={height + 10}
              fill="#a1a1aa"
              fontSize="9"
              textAnchor="middle"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}
