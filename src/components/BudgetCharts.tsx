import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart } from 'lucide-react';
import {
  BudgetRecord,
  EXPENSE_CATEGORIES,
} from '../types/budget';
import {
  formatCompactTHB,
  formatCurrencyTHB,
  formatPercent,
  getPrimaryFiscalQuarter,
} from '../utils/formatters';

interface BudgetChartsProps {
  totalBudget: number;
  totalDisbursed: number;
  records: BudgetRecord[];
  fiscalYear: string;
}

const SECTION_COLORS = ['#2563EB', '#EC4899', '#10B981', '#F59E0B', '#8B5CF6'];

function resolveSectionGroupLabel(r: BudgetRecord): string {
  const sec = (r.budgetSection || '').trim();
  const out = (r.outputName || '').trim();
  if (sec === 'งบฝึกอบรม') {
    return 'งบฝึกอบรม';
  }
  if (out.includes('ผลผลิตที่ 1')) {
    return 'งบดำเนินงาน · ผลผลิตที่ 1';
  }
  if (out.includes('ผลผลิตที่ 2')) {
    return 'งบดำเนินงาน · ผลผลิตที่ 2';
  }
  return sec || 'งบดำเนินงาน / อื่นๆ';
}

export const BudgetCharts: React.FC<BudgetChartsProps> = ({
  totalBudget,
  totalDisbursed,
  records,
  fiscalYear,
}) => {
  const [barMode, setBarMode] = useState<'summary' | 'quarterly'>('summary');
  const [donutMode, setDonutMode] = useState<'section' | 'category'>('section');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  // Bar Chart Y-axis ticks (matching clean ฿0 - ฿max gridlines)
  const barChartTicks = useMemo(() => {
    const maxVal = Math.max(totalBudget, totalDisbursed, 1);
    const steps = 5;
    return Array.from({ length: steps + 1 }, (_, idx) => {
      const val = (maxVal / steps) * (steps - idx);
      return { val, label: val === 0 ? '฿0' : `฿${formatCompactTHB(val)}` };
    });
  }, [totalBudget, totalDisbursed]);

  const quarterlyData = useMemo(() => {
    const quarters: Array<{ key: 'Q1' | 'Q2' | 'Q3' | 'Q4'; label: string }> = [
      { key: 'Q1', label: 'Q1 ต.ค.-ธ.ค.' },
      { key: 'Q2', label: 'Q2 ม.ค.-มี.ค.' },
      { key: 'Q3', label: 'Q3 เม.ย.-มิ.ย.' },
      { key: 'Q4', label: 'Q4 ก.ค.-ก.ย.' },
    ];
    const items = quarters.map((q) => {
      const qRecs = records.filter(
        (r) => r.status !== 'ชะลอ/ยกเลิก' && getPrimaryFiscalQuarter(r) === q.key
      );
      const planned = qRecs.reduce((s, r) => s + r.plannedAmount, 0);
      const disbursed = qRecs.reduce((s, r) => s + r.disbursedAmount, 0);
      return { ...q, planned, disbursed };
    });
    const maxQ = Math.max(...items.map((i) => Math.max(i.planned, i.disbursed)), 1);
    return { items, maxQ };
  }, [records]);

  const donutItems = useMemo(() => {
    const active = records.filter((r) => r.status !== 'ชะลอ/ยกเลิก');
    if (donutMode === 'category') {
      return EXPENSE_CATEGORIES.map((cat) => {
        const disbursed = active
          .filter((r) => r.category === cat.name)
          .reduce((s, r) => s + r.disbursedAmount, 0);
        return {
          key: cat.name,
          shortName: cat.shortName,
          color: cat.color,
          disbursed,
        };
      });
    }

    const grouped = new Map<string, number>();
    for (const r of active) {
      const label = resolveSectionGroupLabel(r);
      grouped.set(label, (grouped.get(label) || 0) + r.disbursedAmount);
    }
    if (grouped.size === 0) {
      return [
        {
          key: 'งบดำเนินงาน · ผลผลิตที่ 1',
          shortName: 'งบดำเนินงาน · ผลผลิตที่ 1',
          color: SECTION_COLORS[0],
          disbursed: 0,
        },
        {
          key: 'งบดำเนินงาน · ผลผลิตที่ 2',
          shortName: 'งบดำเนินงาน · ผลผลิตที่ 2',
          color: SECTION_COLORS[2],
          disbursed: 0,
        },
        {
          key: 'งบฝึกอบรม',
          shortName: 'งบฝึกอบรม',
          color: SECTION_COLORS[1],
          disbursed: 0,
        },
      ];
    }

    return Array.from(grouped.entries()).map(([label, disbursed], idx) => ({
      key: label,
      shortName: label,
      color: SECTION_COLORS[idx % SECTION_COLORS.length],
      disbursed,
    }));
  }, [donutMode, records]);

  const sumDisbursedByGroup = useMemo(
    () => donutItems.reduce((s, c) => s + c.disbursed, 0),
    [donutItems]
  );

  const donutSegments = useMemo(() => {
    if (sumDisbursedByGroup <= 0) return [];
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return donutItems
      .filter((c) => c.disbursed > 0)
      .map((c) => {
        const ratio = c.disbursed / sumDisbursedByGroup;
        const dash = ratio * circumference;
        const seg = {
          ...c,
          pct: ratio * 100,
          dashArray: `${dash} ${circumference - dash}`,
          dashOffset: -offset,
        };
        offset += dash;
        return seg;
      });
  }, [donutItems, sumDisbursedByGroup]);

  const maxSummaryVal = Math.max(totalBudget, totalDisbursed, 1);
  const budgetBarHeightPct = totalBudget > 0 ? Math.max(4, (totalBudget / maxSummaryVal) * 100) : 0;
  const disbursedBarHeightPct =
    totalDisbursed > 0 ? Math.max(4, (totalDisbursed / maxSummaryVal) * 100) : 0;

  const activeDonutItem = hoveredKey
    ? donutItems.find((c) => c.key === hoveredKey)
    : null;

  return (
    <div className="grid grid-cols-1 gap-5 lg:col-span-8 lg:grid-cols-2">
      {/* Middle Column: Bar Chart (งบประมาณรวม vs เบิกจ่ายจริง) */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3 className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              งบประมาณรวม vs เบิกจ่ายจริง (พ.ศ. {fiscalYear})
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setBarMode('summary')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                barMode === 'summary'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              ภาพรวม
            </button>
            <button
              type="button"
              onClick={() => setBarMode('quarterly')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                barMode === 'quarterly'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              รายไตรมาส
            </button>
          </div>
        </div>

        {barMode === 'summary' ? (
          <div className="mt-2 flex flex-1 flex-col justify-end">
            <div className="relative flex h-64 items-end pl-14 pr-4 pb-8 pt-4">
              {/* Horizontal Gridlines & Y-Axis Labels */}
              <div className="pointer-events-none absolute inset-x-0 top-4 bottom-8 flex flex-col justify-between">
                {barChartTicks.map((t, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-12 text-right font-mono-num text-[10px] text-slate-500 dark:text-slate-300">
                      {t.label}
                    </span>
                    <div className="h-px flex-1 bg-slate-100 dark:bg-slate-800" />
                  </div>
                ))}
              </div>

              {/* Vertical Bars */}
              <div className="relative z-10 grid h-full w-full grid-cols-2 items-end gap-6 px-4 sm:px-8">
                <div className="flex h-full flex-col items-center justify-end">
                  {totalBudget > 0 && (
                    <span className="mb-1.5 font-mono-num text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                      {formatCompactTHB(totalBudget)}
                    </span>
                  )}
                  <div
                    className="w-14 rounded-t-lg bg-gradient-to-t from-blue-600 to-indigo-500 transition-all duration-300 sm:w-16"
                    style={{ height: `${budgetBarHeightPct}%` }}
                    title={`งบประมาณรวม พ.ศ. ${fiscalYear}: ฿${formatCurrencyTHB(totalBudget, true)}`}
                  />
                </div>

                <div className="flex h-full flex-col items-center justify-end">
                  {totalDisbursed > 0 && (
                    <span className="mb-1.5 font-mono-num text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                      {formatCompactTHB(totalDisbursed)}
                    </span>
                  )}
                  <div
                    className="w-14 rounded-t-lg bg-gradient-to-t from-rose-500 to-pink-500 transition-all duration-300 sm:w-16"
                    style={{ height: `${disbursedBarHeightPct}%` }}
                    title={`เบิกจ่ายสะสมแล้ว: ฿${formatCurrencyTHB(totalDisbursed, true)}`}
                  />
                </div>
              </div>

              {/* X-Axis Labels */}
              <div className="absolute right-4 bottom-0 left-14 grid grid-cols-2 gap-6 px-4 text-center text-[11px] text-slate-700 sm:px-8 dark:text-slate-200">
                <span className="truncate">งบประมาณรวม พ.ศ. {fiscalYear}</span>
                <span className="truncate">เบิกจ่ายสะสมแล้ว</span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
              <span>
                งบรวม:{' '}
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  ฿{formatCurrencyTHB(totalBudget, true)}
                </strong>
              </span>
              <span>
                เบิกจ่าย:{' '}
                <strong className="font-mono-num text-rose-600 dark:text-rose-300">
                  ฿{formatCurrencyTHB(totalDisbursed, true)}
                </strong>
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-2 flex flex-1 flex-col justify-end">
            <div className="grid h-64 grid-cols-4 items-end gap-3 border-b border-slate-200 px-2 pb-3 pt-4 dark:border-slate-800">
              {quarterlyData.items.map((q) => {
                const planH = Math.round((q.planned / quarterlyData.maxQ) * 165);
                const disbH = Math.round((q.disbursed / quarterlyData.maxQ) * 165);
                return (
                  <div key={q.key} className="flex h-full flex-col items-center justify-end">
                    <div className="flex w-full flex-1 items-end justify-center gap-1.5">
                      <div
                        className="w-4 rounded-t-sm bg-blue-600 transition-all duration-300 sm:w-5"
                        style={{ height: `${Math.max(4, planH)}px` }}
                        title={`${q.label} แผนงบ: ฿${formatCurrencyTHB(q.planned, true)}`}
                      />
                      <div
                        className="w-4 rounded-t-sm bg-rose-500 transition-all duration-300 sm:w-5"
                        style={{ height: `${Math.max(4, disbH)}px` }}
                        title={`${q.label} เบิกจ่าย: ฿${formatCurrencyTHB(q.disbursed, true)}`}
                      />
                    </div>
                    <span className="mt-2 text-center text-[11px] font-medium text-slate-700 dark:text-slate-200">
                      {q.key}
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-600 dark:text-slate-300">
                      {formatCompactTHB(q.disbursed)}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-center gap-5 text-xs text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
                แผนงบตามไตรมาส
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                เบิกจ่าย / ดำเนินการแล้ว
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Right Column: Donut Chart (สัดส่วนการเบิกจ่ายตามแผนงาน / หมวดงบ) */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2 min-w-0">
            <PieChart className="h-4 w-4 shrink-0 text-rose-500" />
            <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              สัดส่วนการเบิกจ่ายตามแผนงาน / หมวดงบ
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setDonutMode('section');
                setHoveredKey(null);
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                donutMode === 'section'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              ผลผลิต/งบ
            </button>
            <button
              type="button"
              onClick={() => {
                setDonutMode('category');
                setHoveredKey(null);
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                donutMode === 'category'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              หมวดรายจ่าย
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center gap-5 py-2">
          <div className="relative flex h-44 w-44 items-center justify-center">
            <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
              <circle
                cx="75"
                cy="75"
                r="58"
                fill="none"
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="22"
              />
              {donutSegments.map((seg) => (
                <circle
                  key={seg.key}
                  cx="75"
                  cy="75"
                  r="58"
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={hoveredKey === seg.key ? '26' : '22'}
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                  className="cursor-pointer transition-all duration-200"
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                />
              ))}
            </svg>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
              {sumDisbursedByGroup <= 0 ? (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-300">0%</span>
              ) : (
                <>
                  <span className="text-[10px] text-slate-600 dark:text-slate-300 truncate max-w-[92px]">
                    {activeDonutItem ? activeDonutItem.shortName : 'เบิกจ่ายรวม'}
                  </span>
                  <span className="mt-0.5 font-mono-num text-xs font-semibold text-slate-900 dark:text-white">
                    ฿{formatCompactTHB(activeDonutItem ? activeDonutItem.disbursed : sumDisbursedByGroup)}
                  </span>
                  {activeDonutItem && (
                    <span className="font-mono-num text-[10px] text-slate-600 dark:text-slate-300">
                      {formatPercent((activeDonutItem.disbursed / sumDisbursedByGroup) * 100)}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {sumDisbursedByGroup <= 0 ? (
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
              <span>ยังไม่มีรายการเบิกจ่าย</span>
            </div>
          ) : (
            <div className="w-full space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              {donutItems.map((cat) => {
                const share =
                  sumDisbursedByGroup > 0 ? (cat.disbursed / sumDisbursedByGroup) * 100 : 0;
                return (
                  <div
                    key={cat.key}
                    onMouseEnter={() => setHoveredKey(cat.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs transition-colors ${
                      hoveredKey === cat.key ? 'bg-slate-100 dark:bg-slate-800' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {cat.shortName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono-num">
                      <span className="font-medium text-slate-900 dark:text-white">
                        ฿{formatCompactTHB(cat.disbursed)}
                      </span>
                      <span className="w-11 text-right text-slate-600 dark:text-slate-300">
                        {formatPercent(share)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
