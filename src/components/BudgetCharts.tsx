import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { BudgetRecord } from '../types/budget';
import {
  formatCompactTHB,
  formatCurrencyTHB,
  getPrimaryFiscalQuarter,
} from '../utils/formatters';

interface BudgetChartsProps {
  totalBudget: number;
  totalDisbursed: number;
  records: BudgetRecord[];
  fiscalYear: string;
}

export const BudgetCharts: React.FC<BudgetChartsProps> = ({
  totalBudget,
  totalDisbursed,
  records,
  fiscalYear,
}) => {
  const [barMode, setBarMode] = useState<'summary' | 'quarterly'>('summary');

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

  const maxSummaryVal = Math.max(totalBudget, totalDisbursed, 1);
  const budgetBarHeightPct = totalBudget > 0 ? Math.max(4, (totalBudget / maxSummaryVal) * 100) : 0;
  const disbursedBarHeightPct =
    totalDisbursed > 0 ? Math.max(4, (totalDisbursed / maxSummaryVal) * 100) : 0;

  return (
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
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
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
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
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
          <div className="relative flex h-60 items-end pl-14 pr-4 pb-8 pt-4">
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
            <div className="relative z-10 grid h-full w-full grid-cols-2 items-end gap-8 px-6 sm:px-16">
              <div className="flex h-full flex-col items-center justify-end">
                {totalBudget > 0 && (
                  <span className="mb-1.5 font-mono-num text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                    {formatCompactTHB(totalBudget)}
                  </span>
                )}
                <div
                  className="w-16 rounded-t-lg bg-gradient-to-t from-blue-600 to-indigo-500 transition-all duration-300 sm:w-20"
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
                  className="w-16 rounded-t-lg bg-gradient-to-t from-rose-500 to-pink-500 transition-all duration-300 sm:w-20"
                  style={{ height: `${disbursedBarHeightPct}%` }}
                  title={`เบิกจ่าย: ฿${formatCurrencyTHB(totalDisbursed, true)}`}
                />
              </div>
            </div>

            {/* X-Axis Labels */}
            <div className="absolute right-4 bottom-0 left-14 grid grid-cols-2 gap-8 px-6 text-center text-[11px] text-slate-700 sm:px-16 dark:text-slate-200">
              <span className="truncate">งบประมาณรวม พ.ศ. {fiscalYear}</span>
              <span className="truncate">เบิกจ่าย</span>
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
          <div className="grid h-60 grid-cols-4 items-end gap-3 border-b border-slate-200 px-2 pb-3 pt-4 dark:border-slate-800">
            {quarterlyData.items.map((q) => {
              const planH = Math.round((q.planned / quarterlyData.maxQ) * 155);
              const disbH = Math.round((q.disbursed / quarterlyData.maxQ) * 155);
              return (
                <div key={q.key} className="flex h-full flex-col items-center justify-end">
                  <div className="flex w-full flex-1 items-end justify-center gap-1.5">
                    <div
                      className="w-5 rounded-t-sm bg-blue-600 transition-all duration-300 sm:w-6"
                      style={{ height: `${Math.max(4, planH)}px` }}
                      title={`${q.label} แผนงบ: ฿${formatCurrencyTHB(q.planned, true)}`}
                    />
                    <div
                      className="w-5 rounded-t-sm bg-rose-500 transition-all duration-300 sm:w-6"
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
  );
};
