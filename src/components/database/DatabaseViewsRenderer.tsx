import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronLeft, ChevronRight, ExternalLink, Plus } from 'lucide-react';
import type {
  CustomDatabase,
  DatabaseCellValue,
  DatabaseProperty,
  DatabaseRecord,
} from '../../types/workspace';
import {
  buildDatabaseChartData,
  extractDateSpan,
  formatCellDisplay,
  groupDatabaseRecords,
  resolveEffectiveValue,
} from '../../utils/workspaceLogic';
import { MAX_JEWEL_HEX } from '../../utils/themeStyles';
import { DatabaseCell, LinkedDbCacheEntry } from './DatabaseCell';

interface CalendarDatabaseViewProps {
  records: DatabaseRecord[];
  properties: DatabaseProperty[];
  datePropertyId?: string | null;
  titleProperty?: DatabaseProperty;
  onOpenPeek: (recordId: string) => void;
  onQuickCreateForDate: (dateIso: string) => Promise<void>;
}

export function CalendarDatabaseView({
  records,
  properties,
  datePropertyId,
  titleProperty,
  onOpenPeek,
  onQuickCreateForDate,
}: CalendarDatabaseViewProps) {
  const today = new Date();
  const [cursorMonth, setCursorMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );

  const effectiveDatePropId =
    datePropertyId ||
    properties.find((p) => p.type === 'date' || p.type === 'date_range')?.id ||
    null;

  const year = cursorMonth.getFullYear();
  const month = cursorMonth.getMonth();
  const monthLabel = cursorMonth.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const firstDayIdx = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const grid: (string | null)[] = [];
    for (let i = 0; i < firstDayIdx; i++) grid.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      grid.push(
        `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      );
    }
    while (grid.length % 7 !== 0) grid.push(null);
    return grid;
  }, [year, month]);

  const recordsByDate = useMemo(() => {
    const map = new Map<string, DatabaseRecord[]>();
    if (!effectiveDatePropId) return map;
    for (const r of records) {
      const span = extractDateSpan(r, effectiveDatePropId);
      if (!span) continue;
      const arr = map.get(span.start) ?? [];
      arr.push(r);
      map.set(span.start, arr);
    }
    return map;
  }, [records, effectiveDatePropId]);

  if (!effectiveDatePropId) {
    return (
      <div className="p-8 text-center text-xs text-[#5E574E] dark:text-[#A9A094]">
        Add a <strong>Date</strong> or <strong>Date Range</strong> property to display records on a calendar.
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-display font-bold text-sm sm:text-base">{monthLabel}</h4>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCursorMonth(new Date(year, month - 1, 1))}
            aria-label="Previous month"
            className="p-1.5 rounded-lg border border-[#181615]/25 dark:border-[#49423A] hover:bg-[#FAF5EA]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorMonth(new Date(today.getFullYear(), today.getMonth(), 1))}
            className="px-2.5 py-1 rounded-lg border border-[#181615]/25 dark:border-[#49423A] text-xs font-bold hover:bg-[#FAF5EA]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setCursorMonth(new Date(year, month + 1, 1))}
            aria-label="Next month"
            className="p-1.5 rounded-lg border border-[#181615]/25 dark:border-[#49423A] hover:bg-[#FAF5EA]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((dateIso, idx) => {
          if (!dateIso) {
            return (
              <div
                key={`empty_${idx}`}
                className="min-h-[88px] rounded-xl bg-[#FAF5EA]/40 dark:bg-[#141210]/40"
              />
            );
          }
          const dayNum = Number(dateIso.slice(8, 10));
          const dayItems = recordsByDate.get(dateIso) ?? [];
          const isToday =
            dateIso ===
            `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

          return (
            <div
              key={dateIso}
              className={`group min-h-[96px] rounded-xl border p-1.5 flex flex-col gap-1 ${
                isToday
                  ? 'border-2 border-[#2446F5] bg-[#EEF2FF]/60 dark:bg-[#1E293B]/60'
                  : 'border-[#181615]/15 dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#191614]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold tabular-nums">{dayNum}</span>
                <button
                  type="button"
                  onClick={() => onQuickCreateForDate(dateIso)}
                  title={`Add record for ${dateIso}`}
                  aria-label={`Add record on ${dateIso}`}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded hover:bg-[#F4A900]"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <div className="space-y-1 overflow-y-auto max-h-20">
                {dayItems.map((rec) => {
                  const title =
                    (titleProperty && String(rec.values[titleProperty.id] || '')) || 'Untitled';
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => onOpenPeek(rec.id)}
                      className="w-full text-left px-1.5 py-0.5 rounded bg-[#FFF4D6] dark:bg-[#272011] border border-[#181615]/30 text-[11px] font-semibold truncate hover:bg-[#F4A900] hover:text-[#181615]"
                    >
                      {title}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface TimelineDatabaseViewProps {
  records: DatabaseRecord[];
  properties: DatabaseProperty[];
  datePropertyId?: string | null;
  titleProperty?: DatabaseProperty;
  onOpenPeek: (recordId: string) => void;
}

export function TimelineDatabaseView({
  records,
  properties,
  datePropertyId,
  titleProperty,
  onOpenPeek,
}: TimelineDatabaseViewProps) {
  const effectiveDatePropId =
    datePropertyId ||
    properties.find((p) => p.type === 'date_range' || p.type === 'date')?.id ||
    null;

  const statusProp = properties.find((p) => p.type === 'status' || p.type === 'select');

  const { scheduled, unscheduled, minMs, totalDays } = useMemo(() => {
    const withSpan: { record: DatabaseRecord; start: string; end: string; startMs: number; endMs: number }[] = [];
    const withoutSpan: DatabaseRecord[] = [];
    if (effectiveDatePropId) {
      for (const r of records) {
        const sp = extractDateSpan(r, effectiveDatePropId);
        if (sp) {
          withSpan.push({
            record: r,
            start: sp.start,
            end: sp.end,
            startMs: Date.parse(sp.start),
            endMs: Date.parse(sp.end),
          });
        } else {
          withoutSpan.push(r);
        }
      }
    } else {
      withoutSpan.push(...records);
    }

    withSpan.sort((a, b) => a.startMs - b.startMs);
    const min = withSpan.length ? Math.min(...withSpan.map((x) => x.startMs)) : Date.now();
    const max = withSpan.length ? Math.max(...withSpan.map((x) => x.endMs)) : min + 86400000 * 14;
    const spanDays = Math.max(7, Math.ceil((max - min) / 86400000) + 1);
    return { scheduled: withSpan, unscheduled: withoutSpan, minMs: min, totalDays: spanDays };
  }, [records, effectiveDatePropId]);

  if (!effectiveDatePropId) {
    return (
      <div className="p-8 text-center text-xs text-[#5E574E] dark:text-[#A9A094]">
        Add a <strong>Date</strong> or <strong>Date Range</strong> property to render the Timeline schedule.
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      {scheduled.length === 0 ? (
        <p className="text-xs text-[#5E574E] dark:text-[#A9A094] text-center py-6">
          No records have dates assigned yet. Set dates in any record to plot its timeline bar.
        </p>
      ) : (
        <div className="overflow-x-auto space-y-2">
          <div className="min-w-[640px] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5E574E] dark:text-[#A9A094] px-2 pb-1 border-b border-[#181615]/15 dark:border-[#49423A]">
              <span>Start: {new Date(minMs).toISOString().slice(0, 10)}</span>
              <span>Span: {totalDays} days</span>
              <span>End: {new Date(minMs + (totalDays - 1) * 86400000).toISOString().slice(0, 10)}</span>
            </div>

            {scheduled.map((item) => {
              const offsetDays = Math.max(0, Math.round((item.startMs - minMs) / 86400000));
              const durationDays = Math.max(1, Math.round((item.endMs - item.startMs) / 86400000) + 1);
              const leftPct = (offsetDays / totalDays) * 100;
              const widthPct = Math.max(8, Math.min(100 - leftPct, (durationDays / totalDays) * 100));
              const title =
                (titleProperty && String(item.record.values[titleProperty.id] || '')) || 'Untitled';
              const statusVal = statusProp
                ? formatCellDisplay(statusProp, item.record.values[statusProp.id] ?? null)
                : '';

              return (
                <div
                  key={item.record.id}
                  className="grid grid-cols-12 items-center gap-3 py-1.5 border-b border-[#181615]/10 dark:border-[#49423A]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenPeek(item.record.id)}
                    className="col-span-4 text-left text-xs font-bold truncate hover:underline"
                  >
                    {title}
                  </button>
                  <div className="col-span-8 relative h-7 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onOpenPeek(item.record.id)}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      title={`${item.start} → ${item.end}`}
                      className="absolute top-1 bottom-1 px-2 rounded-md bg-[#2446F5] text-white text-[11px] font-bold flex items-center justify-between gap-1 truncate shadow-xs hover:bg-[#1B36C7]"
                    >
                      <span className="truncate">{statusVal || `${durationDays}d`}</span>
                      <span className="text-[10px] opacity-80 font-mono shrink-0">
                        {item.start.slice(5)}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {unscheduled.length > 0 && (
        <div className="pt-2 border-t border-[#181615]/15 dark:border-[#49423A]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094] mb-1.5">
            Unscheduled ({unscheduled.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {unscheduled.map((r) => {
              const title =
                (titleProperty && String(r.values[titleProperty.id] || '')) || 'Untitled';
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenPeek(r.id)}
                  className="px-2.5 py-1 rounded-lg border border-[#181615]/20 bg-[#FAF5EA] dark:bg-[#141210] text-xs font-semibold hover:bg-[#FFF4D6]"
                >
                  {title}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface GalleryDatabaseViewProps {
  records: DatabaseRecord[];
  properties: DatabaseProperty[];
  visibleProperties: DatabaseProperty[];
  titleProperty?: DatabaseProperty;
  allDatabases: CustomDatabase[];
  linkedDataByDbId: Record<string, LinkedDbCacheEntry>;
  onOpenPeek: (recordId: string) => void;
  onUpdateCell: (record: DatabaseRecord, propId: string, val: DatabaseCellValue) => Promise<void>;
}

export function GalleryDatabaseView({
  records,
  properties,
  visibleProperties,
  titleProperty,
  allDatabases,
  linkedDataByDbId,
  onOpenPeek,
  onUpdateCell,
}: GalleryDatabaseViewProps) {
  if (records.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-[#5E574E] dark:text-[#A9A094]">
        No records match the current filters.
      </div>
    );
  }

  return (
    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {records.map((rec) => {
        const title =
          (titleProperty && String(rec.values[titleProperty.id] || '')) || 'Untitled';
        const urlProp = properties.find((p) => p.type === 'url');
        const linkUrl = urlProp ? String(rec.values[urlProp.id] || '') : '';
        const isImageUrl = /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(linkUrl);

        return (
          <div
            key={rec.id}
            className="rounded-2xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#191614] overflow-hidden flex flex-col justify-between shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000]"
          >
            {isImageUrl && /^https?:\/\//i.test(linkUrl) && (
              <div className="h-32 bg-[#FAF5EA] dark:bg-[#141210] border-b-2 border-[#181615]/20 overflow-hidden">
                <img src={linkUrl} alt={title} className="w-full h-full object-cover" />
              </div>
            )}
            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenPeek(rec.id)}
                  className="font-display font-bold text-sm sm:text-base text-left hover:text-[#2446F5] line-clamp-2"
                >
                  {title}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPeek(rec.id)}
                  aria-label={`Open ${title}`}
                  className="p-1 rounded-lg hover:bg-[#FAF5EA] shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2 pt-1 border-t border-[#181615]/10 dark:border-[#49423A]">
                {visibleProperties
                  .filter((p) => p.id !== titleProperty?.id)
                  .slice(0, 4)
                  .map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[11px] font-bold text-[#5E574E] dark:text-[#A9A094] shrink-0">
                        {p.name}
                      </span>
                      <div className="min-w-0 flex-1 flex justify-end">
                        <DatabaseCell
                          property={p}
                          allProperties={properties}
                          record={rec}
                          allDatabases={allDatabases}
                          linkedDataByDbId={linkedDataByDbId}
                          onUpdateCell={(val) => onUpdateCell(rec, p.id, val)}
                          onUpdateOtherCell={(pid, val) => onUpdateCell(rec, pid, val)}
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface ChartDatabaseViewProps {
  records: DatabaseRecord[];
  properties: DatabaseProperty[];
  groupByPropertyId?: string | null;
}

export function ChartDatabaseView({
  records,
  properties,
  groupByPropertyId,
}: ChartDatabaseViewProps) {
  const groupableProps = properties.filter((p) =>
    ['status', 'select', 'multi_select', 'checkbox', 'person'].includes(p.type)
  );
  const numericProps = properties.filter(
    (p) => p.type === 'number' || p.type === 'formula'
  );

  const [chartType, setChartType] = useState<'bar' | 'pie'>('bar');
  const [groupId, setGroupId] = useState(
    groupByPropertyId || groupableProps[0]?.id || ''
  );
  const [metricAgg, setMetricAgg] = useState<'count' | 'sum' | 'avg'>('count');
  const [metricPropId, setMetricPropId] = useState(numericProps[0]?.id || '');

  const data = useMemo(
    () =>
      buildDatabaseChartData(
        records,
        properties,
        groupId || groupableProps[0]?.id || null,
        metricPropId || null,
        metricAgg
      ),
    [records, properties, groupId, groupableProps, metricPropId, metricAgg]
  );

  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 font-semibold">
            Group:
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="px-2 py-1 rounded-lg border border-[#181615]/25 bg-[#FAF5EA] dark:bg-[#141210]"
            >
              <option value="">All Records</option>
              {groupableProps.map((gp) => (
                <option key={gp.id} value={gp.id}>
                  {gp.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 font-semibold">
            Metric:
            <select
              value={metricAgg}
              onChange={(e) => setMetricAgg(e.target.value as 'count' | 'sum' | 'avg')}
              className="px-2 py-1 rounded-lg border border-[#181615]/25 bg-[#FAF5EA] dark:bg-[#141210]"
            >
              <option value="count">Record Count</option>
              {numericProps.length > 0 && <option value="sum">Sum of Field</option>}
              {numericProps.length > 0 && <option value="avg">Average of Field</option>}
            </select>
          </label>

          {metricAgg !== 'count' && numericProps.length > 0 && (
            <select
              aria-label="Numeric metric property"
              value={metricPropId}
              onChange={(e) => setMetricPropId(e.target.value)}
              className="px-2 py-1 rounded-lg border border-[#181615]/25 bg-[#FAF5EA] dark:bg-[#141210]"
            >
              {numericProps.map((np) => (
                <option key={np.id} value={np.id}>
                  {np.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setChartType('bar')}
            className={`px-2.5 py-1 rounded-lg border font-bold ${
              chartType === 'bar'
                ? 'bg-[#F4A900] text-[#181615] border-[#181615]'
                : 'border-[#181615]/20'
            }`}
          >
            Bar
          </button>
          <button
            type="button"
            onClick={() => setChartType('pie')}
            className={`px-2.5 py-1 rounded-lg border font-bold ${
              chartType === 'pie'
                ? 'bg-[#F4A900] text-[#181615] border-[#181615]'
                : 'border-[#181615]/20'
            }`}
          >
            Distribution
          </button>
        </div>
      </div>

      {data.length === 0 ? (
        <p className="text-xs text-[#5E574E] text-center py-8">No data available to chart.</p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'bar' ? (
              <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={metricAgg === 'avg'} />
                <Tooltip />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {data.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={MAX_JEWEL_HEX[idx % MAX_JEWEL_HEX.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            ) : (
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={95}
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {data.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={MAX_JEWEL_HEX[idx % MAX_JEWEL_HEX.length]}
                    />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export { groupDatabaseRecords, resolveEffectiveValue };
