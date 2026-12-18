"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const COLORS = {
  hadir: "#10b981",
  terlambat: "#f59e0b",
  izin: "#3b82f6",
  sakit: "#8b5cf6",
  alfa: "#ef4444",
};

const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid #e2e8f0",
  fontSize: 12,
};

export function AttendanceDonut({
  data,
}: {
  data: { name: string; value: number; key: string }[];
}) {
  const total = data.reduce((acc, d) => acc + d.value, 0);
  if (total === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted">
        Belum ada data hari ini
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius="62%"
          outerRadius="85%"
          paddingAngle={3}
          strokeWidth={0}
        >
          {data.map((d) => (
            <Cell key={d.key} fill={COLORS[d.key as keyof typeof COLORS]} />
          ))}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} />
        <Legend
          verticalAlign="bottom"
          iconType="circle"
          iconSize={8}
          formatter={(value) => (
            <span style={{ fontSize: 12, color: "#64748b" }}>{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function TrendArea({
  data,
}: {
  data: { date: string; hadir: number; terlambat: number; alfa: number }[];
}) {
  const total = data.reduce((acc, d) => acc + d.hadir + d.terlambat + d.alfa, 0);
  if (total === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted">
        Belum ada data tren
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ left: -18, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="gHadir" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COLORS.hadir} stopOpacity={0.35} />
            <stop offset="100%" stopColor={COLORS.hadir} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gAlfa" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COLORS.alfa} stopOpacity={0.3} />
            <stop offset="100%" stopColor={COLORS.alfa} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend
          iconType="circle"
          iconSize={8}
          formatter={(value) => (
            <span style={{ fontSize: 12, color: "#64748b" }}>{value}</span>
          )}
        />
        <Area type="monotone" dataKey="hadir" name="Hadir" stroke={COLORS.hadir} fill="url(#gHadir)" strokeWidth={2} />
        <Area type="monotone" dataKey="terlambat" name="Terlambat" stroke={COLORS.terlambat} fill="transparent" strokeWidth={2} />
        <Area type="monotone" dataKey="alfa" name="Alfa" stroke={COLORS.alfa} fill="url(#gAlfa)" strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function ClassBars({
  data,
}: {
  data: { name: string; hadir: number; alfa: number }[];
}) {
  const total = data.reduce((acc, d) => acc + d.hadir + d.alfa, 0);
  if (data.length === 0 || total === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted">
        Belum ada data kelas
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ left: -18, right: 8, top: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
        <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend
          iconType="circle"
          iconSize={8}
          formatter={(value) => (
            <span style={{ fontSize: 12, color: "#64748b" }}>{value}</span>
          )}
        />
        <Bar dataKey="hadir" name="Hadir" fill={COLORS.hadir} radius={[6, 6, 0, 0]} maxBarSize={28} />
        <Bar dataKey="alfa" name="Alfa" fill={COLORS.alfa} radius={[6, 6, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}
