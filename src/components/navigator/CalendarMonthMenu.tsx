import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useDayPicker, useNavigation, type CaptionLabelProps } from "react-day-picker";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const monthFormatter = new Intl.DateTimeFormat("pt-BR", { month: "long" });
const captionFormatter = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });

export default function CalendarMonthMenu({ id, displayMonth }: CaptionLabelProps) {
  const { goToMonth } = useNavigation();
  const { fromDate, toDate, classNames } = useDayPicker();
  const [year, setYear] = useState(displayMonth.getFullYear());
  const firstYear = fromDate?.getFullYear() ?? 1900;
  const lastYear = toDate?.getFullYear() ?? 9998;
  const caption = captionFormatter.format(displayMonth);

  return (
    <DropdownMenu onOpenChange={(open) => { if (open) setYear(displayMonth.getFullYear()); }}>
      <DropdownMenuTrigger asChild>
        <button
          id={id}
          type="button"
          aria-label={`Escolher mês e ano: ${caption}`}
          className={cn(classNames.caption_label, "inline-flex items-center gap-1 rounded-md px-2 py-1 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#CC092F]/30")}
        >
          {caption}<ChevronDown size={13} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" sideOffset={6} aria-label="Meses do ano" className="w-[268px] rounded-xl p-2">
        <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
          <button type="button" aria-label="Ano anterior" disabled={year <= firstYear}
            onClick={() => setYear((current) => current - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span className="text-sm font-semibold text-slate-800" aria-live="polite">{year}</span>
          <button type="button" aria-label="Próximo ano" disabled={year >= lastYear}
            onClick={() => setYear((current) => current + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, month) => {
            const date = new Date(year, month, 1);
            const monthKey = year * 12 + month;
            const disabled = (fromDate && monthKey < fromDate.getFullYear() * 12 + fromDate.getMonth()) ||
              (toDate && monthKey > toDate.getFullYear() * 12 + toDate.getMonth());
            const selected = year === displayMonth.getFullYear() && month === displayMonth.getMonth();
            return (
              <DropdownMenuItem key={month} disabled={Boolean(disabled)}
                onSelect={() => goToMonth(date)}
                className={cn("justify-center rounded-lg px-1 py-2.5 text-xs capitalize", selected && "bg-[#CC092F]/10 font-semibold text-[#CC092F]")}
                aria-current={selected ? "date" : undefined}>
                {monthFormatter.format(date)}
              </DropdownMenuItem>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
