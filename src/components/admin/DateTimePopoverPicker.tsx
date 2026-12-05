'use client';

import React, { useMemo, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';

interface DateTimePopoverPickerProps {
  id: string;
  value: string; // 'YYYY-MM-DDTHH:mm' or ''
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  allowClear?: boolean;
}

function parseLocalValue(value: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toLocalString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = [0, 15, 30, 45];
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export default function DateTimePopoverPicker({
  id,
  value,
  onChange,
  placeholder = 'Select date & time',
  allowClear = false,
}: DateTimePopoverPickerProps) {
  const parsed = parseLocalValue(value);
  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(() => parsed || new Date());

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(viewMonth), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [viewMonth]);

  const selectedHour = parsed ? parsed.getHours() : 14;
  const selectedMinute = parsed ? parsed.getMinutes() : 0;

  const pickDay = (day: Date) => {
    const next = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      selectedHour,
      selectedMinute,
      0
    );
    onChange(toLocalString(next));
  };

  const pickHour = (hour: number) => {
    const base = parsed || new Date();
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      hour,
      selectedMinute,
      0
    );
    onChange(toLocalString(next));
  };

  const pickMinute = (minute: number) => {
    const base = parsed || new Date();
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      selectedHour,
      minute,
      0
    );
    onChange(toLocalString(next));
  };

  const today = new Date();

  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen && parsed) setViewMonth(parsed);
        setOpen(nextOpen);
      }}
    >
      <div className="relative flex items-center">
        <Popover.Trigger asChild>
          <button
            id={id}
            type="button"
            className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-sm text-slate-900 transition hover:border-navy/50 focus:outline-none focus:ring-2 focus:ring-navy"
          >
            <span className="flex items-center gap-2 truncate">
              <CalendarIcon className="h-4 w-4 shrink-0 text-navy" aria-hidden="true" />
              {parsed ? (
                <span className="truncate font-medium">
                  {format(parsed, 'EEE, d MMM yyyy · HH:mm')}
                </span>
              ) : (
                <span className="text-slate-400">{placeholder}</span>
              )}
            </span>
          </button>
        </Popover.Trigger>

        {allowClear && parsed ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            aria-label="Clear date"
            className="absolute right-2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-[80] w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl focus:outline-none"
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewMonth((m) => subMonths(m, 1))}
              aria-label="Previous month"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-slate-900">
              {format(viewMonth, 'MMMM yyyy')}
            </span>
            <button
              type="button"
              onClick={() => setViewMonth((m) => addMonths(m, 1))}
              aria-label="Next month"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold text-slate-500">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {days.map((day) => {
              const inMonth = isSameMonth(day, viewMonth);
              const isSelected = parsed ? isSameDay(day, parsed) : false;
              const isToday = isSameDay(day, today);
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => pickDay(day)}
                  className={`h-8 w-8 rounded-lg font-medium transition ${
                    isSelected
                      ? 'bg-navy text-white font-bold shadow-xs'
                      : isToday
                        ? 'border border-navy/40 bg-blue-50 text-navy font-semibold'
                        : inMonth
                          ? 'text-slate-800 hover:bg-slate-100'
                          : 'text-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {format(day, 'd')}
                </button>
              );
            })}
          </div>

          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Clock className="h-3.5 w-3.5 text-navy" />
              Time
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Hour"
                value={selectedHour}
                onChange={(e) => pickHour(Number(e.target.value))}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-900"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
              <select
                aria-label="Minute"
                value={MINUTES.includes(selectedMinute) ? selectedMinute : 0}
                onChange={(e) => pickMinute(Number(e.target.value))}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-900"
              >
                {MINUTES.map((m) => (
                  <option key={m} value={m}>
                    :{String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setViewMonth(now);
                pickDay(now);
              }}
              className="text-xs font-semibold text-navy hover:underline"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-hover"
            >
              Done
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
