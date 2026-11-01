import { useMemo, useState } from 'react';
import {
  Braces,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Network,
  Users,
} from 'lucide-react';
import type { Lineage, Person, Relationship } from '../../lib/types';
import {
  downloadFile,
  generateCsv,
  generateGedcom,
  generateJson,
  generateSvg,
} from '../../lib/export';
import { cn } from '../../lib/utils';
import { Modal } from '../ui/Modal';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  lineage: Lineage | null;
  persons: Person[];
  relationships: Relationship[];
}

interface ExportFormat {
  id: 'gedcom' | 'svg' | 'json' | 'csv';
  title: string;
  description: string;
  icon: typeof FileText;
  filename: string;
  mimeType: string;
  content: string;
  badges: string[];
  preview: string;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'lineage'
  );
}

function previewOf(content: string): string {
  const flattened = content.replace(/\s+/g, ' ').trim();
  return flattened.length > 140 ? `${flattened.slice(0, 140)}…` : flattened;
}

export function ExportModal({
  open,
  onClose,
  lineage,
  persons,
  relationships,
}: ExportModalProps) {
  const [copied, setCopied] = useState<string | null>(null);

  const formats = useMemo<ExportFormat[]>(() => {
    if (!lineage) return [];

    const slug = slugify(lineage.name);
    const individualCount = persons.length;
    const familyCount = relationships.filter(
      (relationship) => relationship.type === 'spouse',
    ).length;

    const gedcom = generateGedcom(lineage, persons, relationships);
    const svg = generateSvg(lineage, persons, relationships);
    const json = generateJson(lineage, persons, relationships);
    const csv = generateCsv(persons);

    return [
      {
        id: 'gedcom',
        title: 'GEDCOM 5.5.1 (.ged)',
        description:
          'Universal genealogy format for Ancestry, MyHeritage, FamilySearch, Gramps.',
        icon: FileText,
        filename: `${slug}.ged`,
        mimeType: 'text/vnd.familysearch.gedcom',
        content: gedcom,
        badges: [
          `${individualCount} individuals`,
          `${familyCount} families`,
          'GEDCOM 5.5.1',
        ],
        preview: previewOf(gedcom),
      },
      {
        id: 'svg',
        title: 'High-Res Vector SVG (.svg)',
        description:
          '4K vector diagram of your family tree for printing or archiving.',
        icon: Network,
        filename: `${slug}.svg`,
        mimeType: 'image/svg+xml',
        content: svg,
        badges: [
          `${individualCount} nodes`,
          `${relationships.length} connections`,
          'Vector / 4K',
        ],
        preview: previewOf(svg),
      },
      {
        id: 'json',
        title: 'Lineage JSON (.json)',
        description:
          'Full tree backup with all coordinates and metadata.',
        icon: Braces,
        filename: `${slug}.json`,
        mimeType: 'application/json',
        content: json,
        badges: [
          `${individualCount} persons`,
          `${relationships.length} relationships`,
          'Complete backup',
        ],
        preview: previewOf(json),
      },
      {
        id: 'csv',
        title: 'Spreadsheet CSV (.csv)',
        description: 'Tabular summary for Excel or Google Sheets.',
        icon: FileSpreadsheet,
        filename: `${slug}.csv`,
        mimeType: 'text/csv',
        content: csv,
        badges: [`${individualCount} rows`, '10 columns', 'CSV UTF-8'],
        preview: previewOf(csv),
      },
    ];
  }, [lineage, persons, relationships]);

  if (!lineage) return null;

  const copyFormat = async (format: ExportFormat) => {
    try {
      await navigator.clipboard.writeText(format.content);
      setCopied(format.id);
      window.setTimeout(() => {
        setCopied((value) => (value === format.id ? null : value));
      }, 1800);
    } catch {
      setCopied(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export lineage"
      description="Download a portable copy of your family tree in the format you need."
      size="lg"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {formats.map((format) => {
          const Icon = format.icon;
          const isCopied = copied === format.id;
          return (
            <div
              key={format.id}
              className="flex flex-col gap-3 rounded-2xl border border-ink/10 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sepia/10 text-sepia dark:bg-sepia/20 dark:text-sepia-300">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-ink dark:text-zinc-100">
                    {format.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink/60 dark:text-zinc-400">
                    {format.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {format.badges.map((badge) => (
                  <span
                    key={badge}
                    className="inline-flex items-center gap-1 rounded-full border border-ink/10 bg-ink/5 px-2 py-0.5 text-[10px] font-medium text-ink/60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
                  >
                    <Users className="h-2.5 w-2.5" />
                    {badge}
                  </span>
                ))}
              </div>

              <p className="line-clamp-2 rounded-lg bg-ink/[0.03] px-2.5 py-1.5 font-mono text-[10px] leading-relaxed text-ink/45 dark:bg-zinc-950/50 dark:text-zinc-500">
                {format.preview}
              </p>

              <div className="mt-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      format.content,
                      format.filename,
                      format.mimeType,
                    )
                  }
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink px-3 text-xs font-medium text-parchment transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 touch-manipulation"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => copyFormat(format)}
                  title={`Copy ${format.title} contents`}
                  className={cn(
                    'inline-flex h-9 w-9 items-center justify-center rounded-full border transition touch-manipulation',
                    isCopied
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-ink/15 bg-white text-ink/60 hover:bg-ink/5 hover:text-ink dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100',
                  )}
                  aria-label={`Copy ${format.title} contents`}
                >
                  {isCopied ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
