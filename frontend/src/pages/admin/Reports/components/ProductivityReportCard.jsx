import React, { Fragment, useEffect, useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";
import toast from "react-hot-toast";
import dayjs from "dayjs";
import writeXlsxFile from "write-excel-file/browser";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Gauge,
  Loader2,
  MapPin,
  RefreshCcw,
  Wrench,
  CheckCircle,
} from "lucide-react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";

import { useTheme } from "../../../../context/ThemeContext";
import { useTechniciansProductivityStats } from "../../../../hooks/useStats";
import Card from "./Card";
import ChartLoader from "./ChartLoader";

// ── helpers ──────────────────────────────────────────────────────────────────

const toShort = (totalSeconds = 0) => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
};

const toHours = (seconds = 0) => Math.round((seconds / 3600) * 10) / 10;

const utilization = (row) =>
  row.attendanceSeconds > 0
    ? `${Math.round((row.complaintSeconds / row.attendanceSeconds) * 100)}%`
    : "—";

const periodLabel = (period, interval) => {
  if (interval === "month") return dayjs(`${period}-01`).format("MMM YYYY");
  if (interval === "week") {
    const start = dayjs(period);
    return `${start.format("D MMM")} – ${start.add(6, "day").format("D MMM YYYY")}`;
  }
  return dayjs(period).format("ddd, D MMM YYYY");
};

const INTERVALS = [
  { key: "day", label: "Daily" },
  { key: "week", label: "Weekly" },
  { key: "month", label: "Monthly" },
];

// ── component ────────────────────────────────────────────────────────────────

const ProductivityReportCard = () => {
  const { isDarkMode } = useTheme();
  const [from, setFrom] = useState(() => dayjs().startOf("month").format("YYYY-MM-DD"));
  const [to, setTo] = useState(() => dayjs().format("YYYY-MM-DD"));
  const [interval, setPeriodInterval] = useState("day");
  const [expanded, setExpanded] = useState(() => new Set());
  const [isExporting, setIsExporting] = useState(false);

  const muiTheme = useMemo(
    () => createTheme({ palette: { mode: isDarkMode ? "dark" : "light" } }),
    [isDarkMode],
  );

  const rangeValid = Boolean(from && to && !dayjs(to).isBefore(dayjs(from)));
  const params = rangeValid ? { from, to, interval } : null;
  const statsQuery = useTechniciansProductivityStats(params, { enabled: rangeValid });

  const report = statsQuery.data?.data;
  const rows = useMemo(() => report?.technicians ?? [], [report]);
  const reportInterval = report?.interval ?? interval;

  useEffect(() => {
    if (statsQuery.error) {
      toast.error(statsQuery.error?.response?.data?.message || "Failed to load productivity report");
    }
  }, [statsQuery.error]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, r) => ({
          attendanceSeconds: sum.attendanceSeconds + r.attendanceSeconds,
          complaintSeconds: sum.complaintSeconds + r.complaintSeconds,
          otherSeconds: sum.otherSeconds + r.otherSeconds,
          resolvedCount: sum.resolvedCount + r.resolvedCount,
        }),
        { attendanceSeconds: 0, complaintSeconds: 0, otherSeconds: 0, resolvedCount: 0 },
      ),
    [rows],
  );

  const chartRows = useMemo(() => rows.filter((r) => r.attendanceSeconds > 0), [rows]);

  const chartOption = useMemo(() => {
    const axisLabelColor = isDarkMode ? "#d1d5db" : "#6b7280";
    const axisLineColor = isDarkMode ? "#334155" : "#e5e7eb";
    const splitLineColor = isDarkMode ? "#1f2937" : "#f3f4f6";
    const font = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    // Reversed so the busiest technician sits at the top of the category axis.
    const ordered = [...chartRows].reverse();

    return {
      backgroundColor: "transparent",
      textStyle: { fontFamily: font, color: isDarkMode ? "#f9fafb" : "#111827" },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        confine: true,
        backgroundColor: isDarkMode ? "rgba(17,24,39,0.98)" : "rgba(255,255,255,0.98)",
        borderColor: isDarkMode ? "#475569" : "#e5e7eb",
        textStyle: { color: isDarkMode ? "#f9fafb" : "#111827", fontSize: 13 },
        formatter: (items) => {
          const row = ordered[items?.[0]?.dataIndex];
          if (!row) return "";
          return `<div style="padding:2px 0">
            <div style="font-weight:600;margin-bottom:6px">${row.technicianName}</div>
            <div>Attendance: <b>${toShort(row.attendanceSeconds)}</b></div>
            <div style="color:#10b981">On complaints: <b>${toShort(row.complaintSeconds)}</b></div>
            <div style="color:#f59e0b">Travel / other: <b>${toShort(row.otherSeconds)}</b></div>
            <div>Utilization: <b>${utilization(row)}</b> · Resolved: <b>${row.resolvedCount}</b></div>
          </div>`;
        },
      },
      legend: {
        top: 0,
        textStyle: { color: isDarkMode ? "#e5e7eb" : "#374151", fontWeight: 600, fontSize: 13 },
      },
      grid: { left: 16, right: 40, top: 40, bottom: 16, containLabel: true },
      xAxis: {
        type: "value",
        name: "hours",
        nameTextStyle: { color: axisLabelColor },
        axisLine: { lineStyle: { color: axisLineColor } },
        splitLine: { lineStyle: { color: splitLineColor } },
        axisLabel: { color: axisLabelColor, fontSize: 12 },
      },
      yAxis: {
        type: "category",
        data: ordered.map((r) => r.technicianName),
        axisLine: { lineStyle: { color: axisLineColor } },
        axisLabel: { color: axisLabelColor, fontSize: 12, width: 130, overflow: "truncate" },
      },
      series: [
        {
          name: "On complaints",
          type: "bar",
          stack: "time",
          barMaxWidth: 26,
          itemStyle: { color: "#10b981" },
          data: ordered.map((r) => toHours(r.complaintSeconds)),
        },
        {
          name: "Travel / other",
          type: "bar",
          stack: "time",
          barMaxWidth: 26,
          itemStyle: { color: "#f59e0b", borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            color: isDarkMode ? "#e5e7eb" : "#374151",
            fontSize: 11,
            fontWeight: 600,
            formatter: ({ dataIndex }) => `${toHours(ordered[dataIndex]?.attendanceSeconds)}h`,
          },
          data: ordered.map((r) => toHours(r.otherSeconds)),
        },
      ],
    };
  }, [chartRows, isDarkMode]);

  const toggle = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleDownload = async () => {
    if (isExporting || rows.length === 0) return;
    setIsExporting(true);
    try {
      const data = rows.flatMap((r) =>
        r.periods.map((p) => ({ technician: r.technicianName, ...p })),
      );
      const schema = [
        { column: "Technician", type: String, width: 24, value: (r) => r.technician },
        { column: "Period", type: String, width: 26, value: (r) => periodLabel(r.period, reportInterval) },
        { column: "Days Worked", type: Number, width: 12, value: (r) => r.daysWorked },
        { column: "Attendance (h)", type: Number, width: 14, value: (r) => toHours(r.attendanceSeconds) },
        { column: "Counted (h)", type: Number, width: 13, value: (r) => toHours(r.countedSeconds) },
        { column: "On Complaints (h)", type: Number, width: 17, value: (r) => toHours(r.complaintSeconds) },
        { column: "Travel / Other (h)", type: Number, width: 17, value: (r) => toHours(r.otherSeconds) },
        { column: "Utilization", type: String, width: 12, value: (r) => utilization(r) },
        { column: "Resolved", type: Number, width: 10, value: (r) => r.resolvedCount },
        { column: "Check-out Missed (days)", type: Number, width: 22, value: (r) => r.missedCheckoutDays ?? 0 },
        { column: "Overtime Pending", type: Number, width: 16, value: (r) => r.overtimePending },
      ];
      await writeXlsxFile(data, {
        schema,
        getHeaderStyle: () => ({
          fontWeight: "bold",
          textColor: "#ffffff",
          backgroundColor: "#1f4e78",
          align: "center",
        }),
        fileName: `technician-productivity-${report?.from ?? from}-to-${report?.to ?? to}-${reportInterval}.xlsx`,
      });
      toast.success(`Downloaded ${data.length} rows`);
    } catch (error) {
      console.error("Failed to export productivity report:", error);
      toast.error("Failed to download productivity report");
    } finally {
      setIsExporting(false);
    }
  };

  const summaryCards = [
    { title: "Attendance", value: toShort(totals.attendanceSeconds), icon: Clock, bg: "from-blue-600 to-blue-700" },
    { title: "On Complaints", value: toShort(totals.complaintSeconds), icon: Wrench, bg: "from-green-500 to-emerald-600" },
    { title: "Travel / Other", value: toShort(totals.otherSeconds), icon: MapPin, bg: "from-amber-500 to-orange-500" },
    { title: "Utilization", value: utilization(totals), icon: Gauge, bg: "from-purple-500 to-purple-600" },
    { title: "Resolved", value: totals.resolvedCount, icon: CheckCircle, bg: "from-teal-500 to-cyan-600" },
  ];

  const th = `px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${isDarkMode ? "text-gray-400" : "text-gray-500"}`;
  const td = `px-4 py-3 text-sm whitespace-nowrap ${isDarkMode ? "text-gray-300" : "text-gray-700"}`;
  const strong = isDarkMode ? "text-white" : "text-gray-900";
  const loading = statsQuery.isLoading && rangeValid;
  const chartHeight = Math.max(260, chartRows.length * 46 + 70);

  return (
    <Card isDarkMode={isDarkMode}>
      <div className="p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className={`text-xl font-bold ${strong}`}>Technicians: Attendance vs Complaint Time</h2>
            <p className={`${isDarkMode ? "text-gray-400" : "text-gray-600"} text-sm`}>
              How much of each technician's checked-in time went into complaints
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownload}
              disabled={isExporting || rows.length === 0}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold transition-colors border disabled:opacity-50 disabled:cursor-not-allowed ${
                isDarkMode ? "border-white/10 bg-[#111] text-gray-200 hover:bg-white/10" : "border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              }`}
            >
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download
            </button>
            <button
              onClick={() => statsQuery.refetch()}
              disabled={statsQuery.isFetching || !rangeValid}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold transition-colors border disabled:opacity-60 disabled:cursor-not-allowed ${
                isDarkMode ? "border-white/10 bg-[#111] text-gray-200 hover:bg-white/10" : "border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              }`}
            >
              <RefreshCcw className={`h-4 w-4 ${statsQuery.isFetching ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* filters */}
        <ThemeProvider theme={muiTheme}>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <div className="flex flex-wrap items-center gap-3">
              <ToggleButtonGroup
                size="small"
                exclusive
                value={interval}
                onChange={(_, v) => v && setPeriodInterval(v)}
              >
                {INTERVALS.map((i) => (
                  <ToggleButton key={i.key} value={i.key}>{i.label}</ToggleButton>
                ))}
              </ToggleButtonGroup>
              <DatePicker
                label="From"
                value={dayjs(from)}
                onChange={(v) => v?.isValid() && setFrom(v.format("YYYY-MM-DD"))}
                slotProps={{ textField: { size: "small" } }}
              />
              <DatePicker
                label="To"
                value={dayjs(to)}
                onChange={(v) => v?.isValid() && setTo(v.format("YYYY-MM-DD"))}
                slotProps={{ textField: { size: "small" } }}
              />
            </div>
          </LocalizationProvider>
        </ThemeProvider>
        {!rangeValid && (
          <p className="text-sm text-red-500">"To" must be on or after "From".</p>
        )}

        {/* summary */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {summaryCards.map((card) => (
            <div
              key={card.title}
              className={`p-4 rounded-2xl border ${isDarkMode ? "bg-[#111] border-white/10" : "bg-white border-gray-200"}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className={`text-xs font-medium mb-1 ${isDarkMode ? "text-gray-400" : "text-gray-500"}`}>{card.title}</p>
                  <p className={`text-xl font-bold font-mono tabular-nums ${strong}`}>{card.value}</p>
                </div>
                <div className={`w-10 h-10 flex-shrink-0 bg-gradient-to-r ${card.bg} rounded-xl flex items-center justify-center`}>
                  <card.icon className="h-5 w-5 text-white" />
                </div>
              </div>
            </div>
          ))}
        </div>

        <p className={`${isDarkMode ? "text-gray-400" : "text-gray-600"} text-xs leading-5`}>
          <b>On complaints</b> is checked-in time while a complaint was in progress (Start Work → resolved); overlapping complaints count once,
          and a complaint spanning several days counts only on the day it was started and the day it was resolved.
          {" "}<b>Travel / other</b> is the rest of the checked-in time — travel, waiting and idle time together.
          {" "}<b>Counted</b> caps each day at {toShort(report?.thresholdSeconds ?? 8 * 3600)} unless an admin approved the overtime.
          {" "}Hours belong to the day the session started. A session longer than {report?.maxSessionHours ?? 16}h is a missed check-out:
          it is counted as {toShort(report?.thresholdSeconds ?? 8 * 3600)} and flagged in red.
          {" "}A session still running counts after the technician takes a break or checks out.
        </p>

        {/* chart */}
        <div className={`rounded-2xl border ${isDarkMode ? "border-white/10" : "border-gray-200"} p-3 relative`}>
          {loading && <ChartLoader isDarkMode={isDarkMode} />}
          {!loading && chartRows.length === 0 ? (
            <div className={`py-16 text-center text-sm ${isDarkMode ? "text-gray-500" : "text-gray-400"}`}>
              No technician attendance in this range.
            </div>
          ) : (
            <div className={loading ? "opacity-20" : "opacity-100 transition-opacity duration-300"} style={{ height: chartHeight }}>
              <ReactECharts option={chartOption} style={{ height: "100%", width: "100%" }} notMerge lazyUpdate />
            </div>
          )}
        </div>

        {/* table */}
        <div className={`rounded-2xl border overflow-hidden ${isDarkMode ? "bg-[#111] border-white/10" : "bg-white border-gray-200"}`}>
          {rows.length === 0 ? (
            <div className={`py-12 text-center text-sm ${isDarkMode ? "text-gray-500" : "text-gray-400"}`}>
              {loading ? "Loading…" : "No data for the selected range."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className={isDarkMode ? "bg-white/5" : "bg-gray-50"}>
                  <tr>
                    <th className={th}>Technician</th>
                    <th className={th}>Days</th>
                    <th className={th}>Attendance</th>
                    <th className={th}>Counted</th>
                    <th className={th}>On Complaints</th>
                    <th className={th}>Travel / Other</th>
                    <th className={th}>Utilization</th>
                    <th className={th}>Resolved</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const open = expanded.has(r.technicianId);
                    return (
                      <Fragment key={r.technicianId}>
                        <tr
                          onClick={() => toggle(r.technicianId)}
                          className={`border-t cursor-pointer transition-colors ${isDarkMode ? "border-white/10 hover:bg-white/5" : "border-gray-100 hover:bg-gray-50"}`}
                        >
                          <td className={`${td} font-semibold ${strong}`}>
                            <span className="inline-flex items-center gap-1.5">
                              {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                              {r.technicianName}
                            </span>
                            {r.missedCheckoutDays > 0 && (
                              <p className="text-xs font-medium text-red-500 ml-5">
                                {r.missedCheckoutDays} day{r.missedCheckoutDays !== 1 ? "s" : ""} check-out missed
                              </p>
                            )}
                            {r.overtimePending > 0 && (
                              <p className="text-xs font-medium text-amber-600 ml-5">
                                {r.overtimePending} overtime day{r.overtimePending !== 1 ? "s" : ""} pending
                              </p>
                            )}
                          </td>
                          <td className={td}>{r.daysWorked}</td>
                          <td className={`${td} font-mono font-semibold ${strong}`}>{toShort(r.attendanceSeconds)}</td>
                          <td className={`${td} font-mono`}>{toShort(r.countedSeconds)}</td>
                          <td className={`${td} font-mono text-green-600`}>{toShort(r.complaintSeconds)}</td>
                          <td className={`${td} font-mono text-amber-600`}>{toShort(r.otherSeconds)}</td>
                          <td className={`${td} font-semibold`}>{utilization(r)}</td>
                          <td className={td}>{r.resolvedCount}</td>
                        </tr>
                        {open &&
                          r.periods.map((p) => (
                            <tr key={p.period} className={isDarkMode ? "bg-white/[0.03]" : "bg-gray-50/70"}>
                              <td className={`${td} pl-11 text-xs`}>
                                {periodLabel(p.period, reportInterval)}
                                {p.missedCheckoutDays > 0 && (
                                  <span className="ml-2 font-medium text-red-500">
                                    {reportInterval === "day" ? "check-out missed" : `${p.missedCheckoutDays} missed check-out`}
                                  </span>
                                )}
                              </td>
                              <td className={`${td} text-xs`}>{p.daysWorked}</td>
                              <td className={`${td} text-xs font-mono`}>{toShort(p.attendanceSeconds)}</td>
                              <td className={`${td} text-xs font-mono`}>{toShort(p.countedSeconds)}</td>
                              <td className={`${td} text-xs font-mono text-green-600`}>{toShort(p.complaintSeconds)}</td>
                              <td className={`${td} text-xs font-mono text-amber-600`}>{toShort(p.otherSeconds)}</td>
                              <td className={`${td} text-xs`}>{utilization(p)}</td>
                              <td className={`${td} text-xs`}>{p.resolvedCount}</td>
                            </tr>
                          ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
};

export default ProductivityReportCard;
