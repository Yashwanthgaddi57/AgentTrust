"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { TimeseriesPoint } from "@/lib/types";

export function DecisionChart({ data }: { data: TimeseriesPoint[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
          <defs>
            {[
              ["allow", "#10b981"],
              ["deny", "#ef4444"],
              ["approval", "#f59e0b"],
            ].map(([id, color]) => (
              <linearGradient key={id} id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                <stop offset="95%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(value: string) => value.slice(5)}
            tick={{ fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0b1220",
              border: "1px solid #1e293b",
              borderRadius: 8,
              fontSize: 11,
              color: "#e2e8f0",
            }}
            labelStyle={{ color: "#94a3b8" }}
          />
          <Legend wrapperStyle={{ fontSize: 10 }} iconType="circle" iconSize={6} />
          <Area type="monotone" dataKey="ALLOW" stackId="1" stroke="#10b981" fill="url(#fill-allow)" strokeWidth={1.5} />
          <Area type="monotone" dataKey="REQUIRE_APPROVAL" stackId="1" stroke="#f59e0b" fill="url(#fill-approval)" strokeWidth={1.5} />
          <Area type="monotone" dataKey="DENY" stackId="1" stroke="#ef4444" fill="url(#fill-deny)" strokeWidth={1.5} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
