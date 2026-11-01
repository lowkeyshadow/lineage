import { useMemo, useState } from 'react';
import {
  Archive,
  Braces,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  Network,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Lineage, Person, Relationship, User } from '../../lib/types';
import {
  downloadBlob,
  downloadFile,
  generateCsv,
  generateGedcom,
  generateJson,
  generateMediaArchiveZip,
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
  user?: User | null;
  onUpgradePlan?: () => void;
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
  user,
  onUpgradePlan,
}: ExportModalProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const [packingZip, setPackingZip] = useState(false);
  const [packingStatus, setPackingStatus] = useState<string | null>(null);

  const isPro = user?.plan === 'pro' || user?.plan === 'patron';
  const photoCount = useMemo(
    () => persons.filter((p) => Boolean(p.photoKey)).length,
    [persons],
  );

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

  const handleDownloadMediaZip = async () => {
    if (!lineage || packingZip) return;
    setPackingZip(true);
    setPackingStatus('Preparing media archive…');
    try {
      const blob = await generateMediaArchiveZip(
        lineage,
        persons,
        relationships,
        (status) => setPackingStatus(status),
      );
      const slug = slugify(lineage.name);
      downloadBlob(blob, `${slug}-media-archive.zip`);
      window.minilytics?.('goal', 'export_completed', { format: 'media_zip' });
    } catch (err) {
      console.error('Failed to export media archive', err);
    } finally {
      setPackingZip(false);
      setPackingStatus(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export lineage"
      description="Download your family tree in standard genealogical and archival formats."
      size="lg"
    >
      <div className="space-y-4">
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
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-ink dark:text-zinc-100">
                        {format.title}
                      </h3>
                      <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Free
                      </span>
                    </div>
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

        {/* 5th Card: Bulk Media Archive (Pro Gated) */}
        <div className="relative overflow-hidden rounded-2xl border border-sepia/30 bg-gradient-to-br from-sepia/[0.04] to-sepia/[0.08] p-4 shadow-sm dark:border-sepia/40 dark:from-sepia/10 dark:to-sepia/5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sepia/20 text-sepia dark:bg-sepia/30 dark:text-sepia-200">
                <Archive className="h-5 w-5" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-ink dark:text-zinc-100">
                    Bulk Media Archive (.zip)
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-sepia px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-parchment">
                    <Sparkles className="h-2.5 w-2.5" /> Pro
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink/70 dark:text-zinc-300">
                  Packages all {photoCount} original ancestor portraits, GEDCOM file, and JSON manifest into a compressed archival zip.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-sepia/15 px-2 py-0.5 text-[10px] font-medium text-sepia dark:text-sepia-200">
                    {photoCount} portraits
                  </span>
                  <span className="rounded-full bg-sepia/15 px-2 py-0.5 text-[10px] font-medium text-sepia dark:text-sepia-200">
                    Full ZIP package
                  </span>
                </div>
              </div>
            </div>

            <div className="shrink-0 pt-2 sm:pt-0">
              {isPro ? (
                <button
                  type="button"
                  onClick={handleDownloadMediaZip}
                  disabled={packingZip}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-sepia px-4 text-xs font-semibold text-parchment shadow-md shadow-sepia/15 transition hover:bg-sepia/90 disabled:opacity-50 dark:bg-sepia dark:hover:bg-sepia/80 touch-manipulation"
                >
                  {packingZip ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{packingStatus || 'Packing…'}</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Archive (.zip)</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onUpgradePlan}
                  data-ml-goal="pricing_cta"
                  data-ml-goal-plan="pro"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-sepia/40 bg-white/80 px-4 text-xs font-semibold text-sepia shadow-sm transition hover:bg-white dark:border-sepia/50 dark:bg-zinc-800 dark:text-sepia-300 dark:hover:bg-zinc-700 touch-manipulation"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Unlock with Pro ($5/year)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
