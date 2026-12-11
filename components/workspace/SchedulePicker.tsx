"use client";

import { useState } from "react";
import { CaretDownIcon, CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";

export function SchedulePicker({ label, value, options, placeholder, disabled, onChange }: {
  label: string; value: string; options: { value: string; label: string }[];
  placeholder: string; disabled?: boolean; onChange: (value: string) => void;
}) {
  return <div className="workspace-schedule-field"><span>{label}</span><details className="workspace-schedule-picker" onToggle={event => {
    const picker = event.currentTarget;
    if (!picker.open) return;
    const body = picker.closest(".workspace-schedule-body");
    if (!body) return;
    const pickerBounds = picker.getBoundingClientRect();
    const bodyBounds = body.getBoundingClientRect();
    const below = bodyBounds.bottom - pickerBounds.bottom;
    const above = pickerBounds.top - bodyBounds.top;
    const side = below < 230 && above > below ? "up" : "down";
    picker.dataset.side = side;
    picker.style.setProperty("--schedule-menu-space", `${Math.max(70, (side === "up" ? above : below) - 12)}px`);
  }}>
    <summary aria-label={label} aria-disabled={disabled} onClick={event => { if (disabled) event.preventDefault(); }}><span>{options.find(option => option.value === value)?.label ?? placeholder}</span><CaretDownIcon size={15} /></summary>
    <div className="workspace-schedule-picker-options" role="group" aria-label={label}>
      {options.map(option => <button key={option.value} type="button" disabled={disabled} aria-pressed={option.value === value} onClick={event => {
        onChange(option.value);
        event.currentTarget.closest("details")?.removeAttribute("open");
      }}>{option.label}</button>)}
    </div>
  </details></div>;
}

export function ScheduleDatePicker({ value, disabled, onChange }: {
  value: string; disabled?: boolean; onChange: (value: string) => void;
}) {
  const [month, setMonth] = useState(() => {
    const selected = value ? new Date(`${value}T12:00:00`) : new Date();
    return new Date(selected.getFullYear(), selected.getMonth(), 1);
  });
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return <div className="workspace-schedule-field"><span>Execution date</span><details className="workspace-schedule-picker workspace-schedule-calendar">
    <summary aria-label="Execution date" aria-disabled={disabled} onClick={event => { if (disabled) event.preventDefault(); }}><span>{value || "Choose date"}</span><CaretDownIcon size={15} /></summary>
    <div className="workspace-schedule-calendar-popup">
      <div className="workspace-schedule-calendar-head"><button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><CaretLeftIcon size={16} /></button><strong>{new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(month)}</strong><button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><CaretRightIcon size={16} /></button></div>
      <div className="workspace-schedule-calendar-days">{["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(day => <span key={day}>{day}</span>)}{Array.from({ length: firstDay }, (_, index) => <span key={`empty-${index}`} />)}{Array.from({ length: days }, (_, index) => {
        const day = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`;
        return <button key={day} type="button" disabled={disabled || day < today} aria-pressed={day === value} onClick={event => { onChange(day); event.currentTarget.closest("details")?.removeAttribute("open"); }}>{index + 1}</button>;
      })}</div>
    </div>
  </details></div>;
}

export function ScheduleTimePicker({ value, disabled, onChange }: {
  value: string; disabled?: boolean; onChange: (value: string) => void;
}) {
  const [hour = "00", minute = "00"] = value.split(":");
  const hour24 = Number(hour);
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  function choose(nextHour: number, nextMinute: string, nextPeriod: string) {
    const next24 = nextHour % 12 + (nextPeriod === "PM" ? 12 : 0);
    onChange(`${String(next24).padStart(2, "0")}:${nextMinute}`);
  }

  return <div className="workspace-schedule-time"><span>Execution time</span>
    <div className="workspace-schedule-time-fields" role="group" aria-label="Execution time">
      <select aria-label="Hour" value={value ? String(hour12) : ""} disabled={disabled} onChange={event => choose(Number(event.target.value), minute, period)}>
        <option value="" disabled>Hour</option>
        {Array.from({ length: 12 }, (_, index) => index + 1).map(nextHour => <option key={nextHour} value={nextHour}>{String(nextHour).padStart(2, "0")}</option>)}
      </select>
      <span aria-hidden="true">:</span>
      <select aria-label="Minute" value={value ? minute : ""} disabled={disabled} onChange={event => choose(hour12, event.target.value, period)}>
        <option value="" disabled>Min</option>
        {Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0")).map(nextMinute => <option key={nextMinute} value={nextMinute}>{nextMinute}</option>)}
      </select>
      <select aria-label="AM or PM" value={value ? period : ""} disabled={disabled} onChange={event => choose(hour12, minute, event.target.value)}>
        <option value="" disabled>AM/PM</option><option value="AM">AM</option><option value="PM">PM</option>
      </select>
    </div>
  </div>;
}
