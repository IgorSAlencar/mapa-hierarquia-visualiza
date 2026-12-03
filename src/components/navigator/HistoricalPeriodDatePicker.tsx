import React, { useMemo, useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { ptBR } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { localIsoDate } from "@/lib/visitRoutesApi";
import CalendarMonthMenu from "./CalendarMonthMenu";

interface HistoricalPeriodDatePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  align?: "start" | "end";
  futureHint?: boolean;
  minDate?: string;
  maxDate?: string;
  shortcutLabel?: string;
  accent?: "blue" | "red";
  disabled?: boolean;
  required?: boolean;
  clearable?: boolean;
  size?: "compact" | "comfortable";
  monthNavigation?: boolean;
}

const ACCENTS = {
  blue: {
    trigger:
      "hover:border-blue-300 hover:bg-blue-50/40 focus-visible:border-blue-400 focus-visible:ring-blue-100",
    open: "border-blue-400 bg-blue-50/50 ring-2 ring-blue-100",
    icon: "bg-blue-50 text-blue-600",
    text: "text-blue-600",
    popover: "border-blue-100 shadow-blue-950/15",
    hover: "hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700",
    selected: "bg-blue-600 shadow-blue-200 hover:bg-blue-700 focus:bg-blue-600",
    today: "border-blue-300 bg-blue-50 text-blue-700",
    footer: "border-blue-100 bg-blue-50/50",
    shortcut: "text-blue-700 hover:bg-blue-100",
  },
  red: {
    trigger:
      "hover:border-[#CC092F]/40 hover:bg-[#CC092F]/5 focus-visible:border-[#CC092F] focus-visible:ring-[#CC092F]/15",
    open: "border-[#CC092F] bg-[#CC092F]/5 ring-2 ring-[#CC092F]/15",
    icon: "bg-[#CC092F]/5 text-[#CC092F]",
    text: "text-[#CC092F]",
    popover: "border-[#CC092F]/15 shadow-[#900F15]/15",
    hover:
      "hover:border-[#CC092F]/25 hover:bg-[#CC092F]/5 hover:text-[#900F15]",
    selected:
      "bg-[#CC092F] shadow-[#CC092F]/20 hover:bg-[#900F15] focus:bg-[#CC092F] aria-selected:bg-[#CC092F] aria-selected:text-white",
    today: "border-[#CC092F]/40 bg-[#CC092F]/5 text-[#900F15]",
    footer: "border-[#CC092F]/10 bg-[#CC092F]/5",
    shortcut: "text-[#900F15] hover:bg-[#CC092F]/10",
  },
};

function parseLocalDate(value: string): Date | undefined {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day);
}

function toLocalIsoDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function compactDateLabel(value: string): string {
  const parsed = parseLocalDate(value);
  if (!parsed) return "Selecionar";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

const HistoricalPeriodDatePicker: React.FC<HistoricalPeriodDatePickerProps> = ({
  label,
  value,
  onChange,
  align = "start",
  futureHint = false,
  minDate,
  maxDate,
  shortcutLabel,
  accent = "blue",
  disabled = false,
  required = false,
  clearable = false,
  size = "compact",
  monthNavigation = false,
}) => {
  const comfortable = size === "comfortable";
  const [open, setOpen] = useState(false);
  const selectedDate = useMemo(() => parseLocalDate(value), [value]);
  const firstAllowedDate = minDate ? parseLocalDate(minDate) : undefined;
  const lastAllowedDate = maxDate ? parseLocalDate(maxDate) : undefined;
  const colors = ACCENTS[accent];
  const shortcut = maxDate ?? localIsoDate();
  const shortcutDate = minDate && shortcut < minDate ? minDate : shortcut;

  const selectDate = (date: Date) => {
    if (disabled) return;
    const next = toLocalIsoDate(date);
    if (minDate && next < minDate) return;
    if (maxDate && next > maxDate) return;
    onChange(next);
    setOpen(false);
  };

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <span className={cn("font-semibold uppercase tracking-wide text-slate-500", comfortable ? "text-xs" : "text-[10px]")}>
          {label}
          {required && (
            <span className={cn("ml-1", colors.text)} aria-hidden>
              *
            </span>
          )}
        </span>
        {futureHint && (
          <span
            className={cn("truncate font-semibold", comfortable ? "text-[11px]" : "text-[9px]", colors.text)}
          >
            aceita datas futuras
          </span>
        )}
      </div>

      <Popover
        open={open && !disabled}
        onOpenChange={(next) => setOpen(next && !disabled)}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={`${label}: ${compactDateLabel(value)}`}
            aria-expanded={open}
            className={cn(
              "group flex h-11 w-full min-w-0 items-center gap-2 rounded-xl border bg-white px-2.5 text-left outline-none transition",
              "border-slate-200 focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-50",
              colors.trigger,
              open && colors.open,
            )}
          >
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                colors.icon,
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            </span>
            <span className={cn("min-w-0 flex-1 truncate font-bold capitalize text-slate-800", comfortable ? "text-sm" : "text-xs")}>
              {compactDateLabel(value)}
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform",
                open && cn("rotate-180", colors.text),
              )}
              aria-hidden
            />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align={align}
          side="bottom"
          sideOffset={7}
          collisionPadding={12}
          aria-label={`Calendário: ${label}`}
          className={cn(
            "w-[min(276px,calc(100vw-24px))] overflow-hidden rounded-2xl bg-white p-0 shadow-xl",
            colors.popover,
          )}
        >
          <Calendar
            components={monthNavigation ? { CaptionLabel: CalendarMonthMenu } : undefined}
            mode="single"
            locale={ptBR}
            selected={selectedDate}
            defaultMonth={selectedDate ?? firstAllowedDate}
            disabled={[
              ...(firstAllowedDate ? [{ before: firstAllowedDate }] : []),
              ...(lastAllowedDate ? [{ after: lastAllowedDate }] : []),
            ]}
            fromDate={firstAllowedDate}
            toDate={lastAllowedDate}
            onSelect={(date) => {
              if (date) selectDate(date);
            }}
            initialFocus
            className="p-3"
            classNames={{
              month: "w-full space-y-2.5",
              caption: "relative flex h-8 items-center justify-center",
              caption_label: cn("font-bold capitalize text-slate-800", comfortable ? "text-sm" : "text-xs"),
              nav: "flex items-center",
              nav_button: cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white p-0 text-slate-500 opacity-100 transition [&>svg]:mx-auto [&>svg]:shrink-0",
                colors.hover,
              ),
              nav_button_previous: "absolute left-0",
              nav_button_next: "absolute right-0",
              table: "w-full border-collapse",
              head_row: "flex justify-between",
              head_cell:
                cn("w-8 rounded-md text-center font-bold uppercase text-slate-400", comfortable ? "text-[11px]" : "text-[9px]"),
              row: "mt-1 flex w-full justify-between",
              cell: "relative h-8 w-8 p-0 text-center text-xs focus-within:relative focus-within:z-20",
              day: cn(
                "h-8 w-8 rounded-lg p-0 font-semibold text-slate-700 transition",
                comfortable ? "text-[13px]" : "text-[11px]",
                colors.hover,
              ),
              day_selected: cn(
                "text-white shadow-sm hover:text-white focus:text-white",
                colors.selected,
              ),
              day_today: cn("border font-bold", colors.today),
              day_outside: "text-slate-300 opacity-55",
              day_disabled:
                "text-slate-300 opacity-50 cursor-not-allowed hover:bg-transparent hover:text-slate-300",
            }}
          />

          <div
            className={cn(
              "flex items-center justify-between gap-2 border-t px-3 py-2",
              colors.footer,
            )}
          >
            <span className={cn("font-medium text-slate-500", comfortable ? "text-xs" : "text-[10px]")}>
              {maxDate
                ? `Até ${compactDateLabel(maxDate)}`
                : futureHint
                  ? "Datas futuras disponíveis"
                  : "Escolha o dia"}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              {clearable && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className={cn("rounded-lg px-2 py-1.5 font-semibold text-slate-500 transition hover:bg-slate-100", comfortable ? "text-xs" : "text-[10px]")}
                >
                  Limpar
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  selectDate(parseLocalDate(shortcutDate) ?? new Date())
                }
                className={cn(
                  "rounded-lg px-2.5 py-1.5 font-bold transition",
                  comfortable ? "text-xs" : "text-[10px]",
                  colors.shortcut,
                )}
              >
                {shortcutLabel ??
                  (maxDate
                    ? "Última data permitida"
                    : shortcutDate !== shortcut
                      ? "Primeira data disponível"
                      : "Ir para hoje")}
              </button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};

export default HistoricalPeriodDatePicker;
