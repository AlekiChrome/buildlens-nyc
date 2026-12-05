"use client"

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import type { Analytics } from "@/lib/types"

const BOROUGH_COLORS: Record<string, string> = {
  Manhattan: "#1e2a32",
  Bronx: "#a9782a",
  Brooklyn: "#d85a2a",
  Queens: "#0f6b64",
  "Staten Island": "#6f8f8b",
}

const tooltipStyle = {
  background: "#faf7f0",
  border: "1px solid #d9d1c3",
  borderRadius: 8,
  fontSize: 12,
}

export function PermitTrend({ data }: { data: Analytics["permitsByMonth"] }) {
  const thinned = data.filter((_, index) => index % 2 === 0 || index === data.length - 1)
  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={thinned} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e7e0d2" vertical={false} />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#5e574c" }} interval={5} />
          <YAxis tick={{ fontSize: 11, fill: "#5e574c" }} width={36} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {Object.entries(BOROUGH_COLORS).map(([borough, color]) => (
            <Bar key={borough} dataKey={borough} stackId="permits" fill={color} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function TimelineChart({
  data,
  color,
  label,
}: {
  data: { month: string; count: number }[]
  color: string
  label: string
}) {
  const thinned = data.length > 48 ? data.filter((_, index) => index % 2 === 0) : data
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={thinned} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e7e0d2" vertical={false} />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#5e574c" }} interval={6} />
          <YAxis tick={{ fontSize: 11, fill: "#5e574c" }} width={36} />
          <Tooltip contentStyle={tooltipStyle} />
          <Line type="monotone" dataKey="count" name={label} stroke={color} strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function DurationChart({ data }: { data: Analytics["jobTypes"] }) {
  const rows = data.filter((row) => row.medianDays != null).slice(0, 8)
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="#e7e0d2" horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11, fill: "#5e574c" }} />
          <YAxis type="category" dataKey="code" width={48} tick={{ fontSize: 12, fill: "#1c1915" }} />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="medianDays" name="Median days, filing to issuance" fill="#0f6b64" radius={3} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function SeasonChart({ data }: { data: Analytics["seasonality"] }) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const rows = data.map((row) => ({ ...row, name: months[row.month - 1] || row.month }))
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e7e0d2" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#5e574c" }} />
          <YAxis tick={{ fontSize: 11, fill: "#5e574c" }} width={36} />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="average" name="Average permits" fill="#1e2a32" radius={3} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
