import { IconDownload } from "@tabler/icons-react";
import { FormField } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

interface ReportHeaderProps {
  title: string;
  subtitle?: string;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onExportCsv?: () => void;
}

export function ReportHeader({
  title,
  subtitle,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onExportCsv,
}: ReportHeaderProps) {
  return (
    <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold sm:text-xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
      </div>

      <div className="grid w-full grid-cols-2 items-end gap-3 sm:flex sm:w-auto sm:flex-wrap">
        <div className="min-w-0 sm:w-40">
          <FormField
            label="De"
            type="date"
            value={dateFrom}
            onChange={(e) => onDateFromChange(e.target.value)}
          />
        </div>
        <div className="min-w-0 sm:w-40">
          <FormField
            label="Até"
            type="date"
            value={dateTo}
            onChange={(e) => onDateToChange(e.target.value)}
          />
        </div>
        {onExportCsv && (
          <Button
            type="button"
            variant="outline"
            onClick={onExportCsv}
            className="col-span-2 w-full sm:col-span-1 sm:w-auto"
          >
            <IconDownload size={16} className="mr-1.5 shrink-0" />
            Exportar CSV
          </Button>
        )}
      </div>
    </header>
  );
}
